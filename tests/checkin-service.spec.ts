import { describe, expect, it } from 'vitest'
import { WorkBuddyCheckinService, CHECKIN_MAX_ACCOUNTS } from '../src/checkin-service.ts'
import type { WorkBuddyCheckinServiceOptions, WorkBuddyCheckinTarget } from '../src/checkin-service.ts'
import type { WorkBuddyCheckinTransports } from '../src/checkin-service.ts'
import type { WorkBuddyCredential } from '../src/auth.ts'
import type { WorkBuddyCheckinClaim, WorkBuddyCheckinStatus } from '../src/checkin.ts'
import { WorkBuddyCheckinStore } from '../src/checkin-store.ts'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function credential(uid: string): WorkBuddyCredential {
  return {
    accessToken: `at-${uid}`,
    refreshToken: `rt-${uid}`,
    expiresAtMs: Date.now() + 3_600_000,
    domain: 'www.codebuddy.cn',
    uid,
    source: 'dsh',
  }
}

function target(id: string, uid: string, label?: string): WorkBuddyCheckinTarget {
  return {
    id,
    accountKey: `${uid}:`,
    ...label === undefined ? {} : { label },
    credential: credential(uid),
    slotId: id,
  }
}

function transports(
  statuses: Record<string, WorkBuddyCheckinStatus>,
  claims: Record<string, WorkBuddyCheckinClaim> = {},
  calls: string[] = [],
): WorkBuddyCheckinTransports {
  return {
    status: async (cred) => {
      calls.push(`status:${cred.uid}`)
      return statuses[cred.uid] ?? { state: 'unknown', reason: 'no fixture' }
    },
    claim: async (cred) => {
      calls.push(`claim:${cred.uid}`)
      return claims[cred.uid] ?? { state: 'claimed', credit: 100 }
    },
  }
}

function makeService(
  targets: WorkBuddyCheckinTarget[],
  tr: WorkBuddyCheckinTransports,
  extra: Partial<WorkBuddyCheckinServiceOptions> = {},
): WorkBuddyCheckinService {
  return new WorkBuddyCheckinService({
    resolveTargets: async () => targets,
    resolveCredential: async target => target.credential,
    refreshCredential: async target => target.credential,
    region: 'cn',
    transports: tr,
    ...extra,
  })
}

describe('WorkBuddyCheckinService', () => {
  it('reads every target and claims only the claimable ones', async () => {
    const calls: string[] = []
    const service = makeService(
      [target('acct-1', 'uid-1', '一号'), target('acct-2', 'uid-2'), target('acct-3', 'uid-3')],
      transports({
        'uid-1': { state: 'claimable', dailyCredit: 100 },
        'uid-2': { state: 'checked-in', dailyCredit: 100 },
        'uid-3': { state: 'unavailable' },
      }, {
        'uid-1': { state: 'claimed', credit: 100, streakDays: 2 },
      }, calls),
    )
    const sweep = await service.sweepAll()

    expect(calls).toEqual(['status:uid-1', 'claim:uid-1', 'status:uid-2', 'status:uid-3'])
    expect(sweep.rows.map(row => ({ id: row.id, status: row.status, outcome: row.outcome }))).toEqual([
      { id: 'acct-1', status: 'checked-in', outcome: 'claimed' },
      { id: 'acct-2', status: 'checked-in', outcome: 'skipped' },
      { id: 'acct-3', status: 'unavailable', outcome: 'skipped' },
    ])
    expect(sweep.rows[0]).toMatchObject({ label: '一号', credit: 100, streakDays: 2 })
  })

  it('never claims an account whose state could not be read', async () => {
    const calls: string[] = []
    const service = makeService(
      [target('acct-1', 'uid-1')],
      transports({ 'uid-1': { state: 'unknown', reason: 'status 500' } }, {}, calls),
    )
    const sweep = await service.sweepAll()
    expect(calls).toEqual(['status:uid-1'])
    expect(sweep.rows[0]).toEqual({
      id: 'acct-1', accountKey: 'uid-1:', status: 'unknown', outcome: 'failed', reason: 'status 500',
    })
  })

  it('treats a "already taken" refusal as a skip, not a failure', async () => {
    const service = makeService(
      [target('acct-1', 'uid-1')],
      transports(
        { 'uid-1': { state: 'claimable' } },
        { 'uid-1': { state: 'already', reason: 'today already checked in' } },
      ),
    )
    const sweep = await service.sweepAll()
    expect(sweep.rows[0]).toMatchObject({ status: 'checked-in', outcome: 'skipped', reason: 'today already checked in' })
  })

  it('reports a refused claim with the upstream reason', async () => {
    const service = makeService(
      [target('acct-1', 'uid-1')],
      transports(
        { 'uid-1': { state: 'claimable' } },
        { 'uid-1': { state: 'failed', reason: 'activity ended' } },
      ),
    )
    const sweep = await service.sweepAll()
    expect(sweep.rows[0]).toMatchObject({ outcome: 'failed', reason: 'activity ended' })
  })

  it('degrades an unreadable target resolver to an empty sweep instead of throwing', async () => {
    const service = new WorkBuddyCheckinService({
      resolveTargets: async () => { throw new Error('ENOENT') },
      resolveCredential: async target => target.credential,
      refreshCredential: async target => target.credential,
      region: 'cn',
      transports: transports({}),
    })
    await expect(service.sweepAll()).resolves.toMatchObject({ rows: [] })
  })

  it('caps a sweep so a pathological store cannot fan out unbounded', async () => {
    const calls: string[] = []
    const targets = Array.from({ length: CHECKIN_MAX_ACCOUNTS + 3 }, (_, index) => target(`acct-${index}`, `uid-${index}`))
    const service = makeService(targets, transports({}, {}, calls))
    const sweep = await service.sweepAll()
    expect(sweep.rows).toHaveLength(CHECKIN_MAX_ACCOUNTS)
    expect(calls).toHaveLength(CHECKIN_MAX_ACCOUNTS)
  })

  it('shares one in-flight sweep between two presses', async () => {
    let statusCalls = 0
    const service = makeService([target('acct-1', 'uid-1')], {
      status: async () => { statusCalls += 1; return { state: 'unavailable' } },
      claim: async () => ({ state: 'claimed' }),
    })
    const [first, second] = await Promise.all([service.sweepAll(), service.sweepAll()])
    expect(statusCalls).toBe(1)
    expect(first).toBe(second)
  })

  it('refreshes the credential once on status 401 and retries the read', async () => {
    const calls: string[] = []
    const service = makeService([target('acct-1', 'uid-1')], {
      status: async cred => {
        calls.push(`status:${cred.accessToken}`)
        return cred.accessToken === 'at-uid-1'
          ? { state: 'unknown', reason: 'status 401', code: 401 }
          : { state: 'checked-in' }
      },
      claim: async () => ({ state: 'claimed' }),
    }, {
      refreshCredential: async target => ({ ...target.credential, accessToken: 'fresh-token' }),
    })
    const sweep = await service.sweepAll()
    expect(calls).toEqual(['status:at-uid-1', 'status:fresh-token'])
    expect(sweep.rows[0]).toMatchObject({ status: 'checked-in', outcome: 'skipped' })
  })

  it('persists the last sweep and confirmed-day markers so a restart remembers today', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'wb-checkin-store-'))
    try {
      const store = new WorkBuddyCheckinStore(join(dir, 'checkin.json'))
      const service = makeService(
        [target('acct-1', 'uid-1')],
        transports({ 'uid-1': { state: 'claimable' } }, { 'uid-1': { state: 'claimed', credit: 100 } }),
        { records: store },
      )
      const sweep = await service.sweepAll('auto')
      expect(sweep.trigger).toBe('auto')
      expect(service.confirmedToday('uid-1:')).toBe(true)
      const reloaded = new WorkBuddyCheckinStore(join(dir, 'checkin.json'))
      expect(reloaded.last()?.rows[0]).toMatchObject({ id: 'acct-1', outcome: 'claimed' })
      expect(reloaded.day(Date.now()).states['uid-1:']).toBe('claimed')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
