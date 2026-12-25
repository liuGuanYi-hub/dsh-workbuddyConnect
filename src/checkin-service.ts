/**
 * Daily check-in across the effective account (desktop sign-in or active slot)
 * plus every other parked account, deduplicated by upstream account identity.
 *
 * Rules:
 * - Read status first; claim only when `active === true` AND `today_checked_in === false`.
 * - Near-expiry tokens refresh before the call, persisted back to the slot they
 *   came from; an explicit 401 refreshes once and retries once.
 * - Sequential requests avoid upstream rate limits, bounded by one total sweep budget.
 * - Results and per-account confirmed-day markers persist to disk so a restart
 *   remembers today's state and automatic mode does not loop.
 */

import { isUpstreamUnauthorized, type WorkBuddyCredential } from './auth.ts'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  claimCheckin,
  readCheckinStatus,
  type WorkBuddyCheckinClaim,
  type WorkBuddyCheckinStatus,
} from './checkin.ts'
import { localDayKey, type WorkBuddyCheckinStore } from './checkin-store.ts'
import type { WorkBuddyRegion } from './upstream.ts'

export interface WorkBuddyCheckinTarget {
  /** Stable id (slot id, or a `desktop-` id for an unparked desktop sign-in). */
  id: string
  /** Account identity key (`uid:enterpriseId`). */
  accountKey: string
  label?: string
  credential: WorkBuddyCredential
  slotId?: string
  desktop?: boolean
}

export interface WorkBuddyCheckinRow {
  id: string
  accountKey: string
  label?: string
  status: WorkBuddyCheckinStatus['state']
  outcome: 'claimed' | 'skipped' | 'failed'
  credit?: number
  dailyCredit?: number
  streakDays?: number
  reason?: string
}

export interface WorkBuddyCheckinSweep {
  checkedAtMs: number
  trigger: 'manual' | 'auto'
  rows: readonly WorkBuddyCheckinRow[]
}

export interface WorkBuddyCheckinTransports {
  status: (credential: WorkBuddyCredential, region: WorkBuddyRegion, signal: AbortSignal) => Promise<WorkBuddyCheckinStatus>
  claim: (credential: WorkBuddyCredential, region: WorkBuddyRegion, signal: AbortSignal) => Promise<WorkBuddyCheckinClaim>
}

export interface WorkBuddyCheckinServiceOptions {
  /** Minimum targets: current credential plus parked slots, already deduplicated. */
  resolveTargets: () => Promise<WorkBuddyCheckinTarget[]>
  /** Refresh a target's token near expiry (and write back to its own slot). */
  resolveCredential: (target: WorkBuddyCheckinTarget) => Promise<WorkBuddyCredential>
  /** Force one refresh after a 401. */
  refreshCredential: (target: WorkBuddyCheckinTarget) => Promise<WorkBuddyCredential>
  region: WorkBuddyRegion
  /** Record persistence (optional so unit tests without fs still run). */
  records?: WorkBuddyCheckinStore
  /** Cross-process single-flight lock file path; prevents duplicate auto claims. */
  lockPath?: string
  transports?: WorkBuddyCheckinTransports
  maxAccounts?: number
  timeoutMs?: number
  /** Total sweep budget; defaults to 150 seconds. */
  sweepBudgetMs?: number
  now?: () => number
}

export const CHECKIN_MAX_ACCOUNTS = 10
export const CHECKIN_DEFAULT_SWEEP_BUDGET_MS = 150_000

function unauthorizedResult(result: WorkBuddyCheckinStatus | WorkBuddyCheckinClaim): boolean {
  return isUpstreamUnauthorized({ code: result.code }) || result.code === 401
}

export class WorkBuddyCheckinService {
  private readonly options: WorkBuddyCheckinServiceOptions
  private readonly now: () => number
  private inflight: Promise<WorkBuddyCheckinSweep> | undefined
  private readonly controller = new AbortController()
  private last: WorkBuddyCheckinSweep | undefined

  constructor(options: WorkBuddyCheckinServiceOptions) {
    this.options = options
    this.now = options.now ?? (() => Date.now())
    this.last = options.records?.last()
  }

  isRunning(): boolean {
    return this.inflight !== undefined
  }

  lastOutcome(): WorkBuddyCheckinSweep | undefined {
    return this.last
  }

  targets(): Promise<WorkBuddyCheckinTarget[]> {
    return this.options.resolveTargets()
  }

  /** Sweep stopping: abort any in-flight requests so they do not write late. */
  dispose(): void {
    this.controller.abort(new Error('plugin stopping'))
  }

  async sweepAll(trigger: 'manual' | 'auto' = 'manual'): Promise<WorkBuddyCheckinSweep> {
    const inflight = this.inflight
    if (inflight !== undefined) return inflight
    const execute = (): Promise<WorkBuddyCheckinSweep> => {
      const run = this.run(trigger).finally(() => {
        this.inflight = undefined
      })
      this.inflight = run
      return run
    }
    if (this.options.lockPath === undefined) return execute()
    try {
      // Short non-blocking-style lock: if another DSH process is already running
      // an automatic sweep, the inner single-flight or the short timeout returns.
      await mkdir(dirname(this.options.lockPath), { recursive: true, mode: 0o700 })
      return await withFileLock(this.options.lockPath, execute, { waitMs: 5_000 })
    } catch {
      const sweep: WorkBuddyCheckinSweep = {
        checkedAtMs: this.now(),
        trigger,
        rows: [],
      }
      this.last = sweep
      return sweep
    }
  }

  /** Today marker for an account identity key, used by the auto scheduler. */
  confirmedToday(accountKey: string, nowMs = this.now()): boolean {
    return this.options.records?.day(nowMs).states[accountKey] !== undefined
  }

  recordAutoStart(nowMs = this.now()): void {
    this.options.records?.recordAutoStart(nowMs)
  }

  private async run(trigger: 'manual' | 'auto'): Promise<WorkBuddyCheckinSweep> {
    const budgetController = new AbortController()
    const onDispose = (): void => { budgetController.abort(this.controller.signal.reason) }
    this.controller.signal.addEventListener('abort', onDispose, { once: true })
    const timer = setTimeout(
      () => budgetController.abort(new Error('check-in sweep budget exhausted')),
      this.options.sweepBudgetMs ?? CHECKIN_DEFAULT_SWEEP_BUDGET_MS,
    )
    timer.unref?.()
    try {
      let targets: WorkBuddyCheckinTarget[] = []
      try {
        targets = await this.options.resolveTargets()
      } catch (error: unknown) {
        targets = []
      }
      const cap = this.options.maxAccounts ?? CHECKIN_MAX_ACCOUNTS
      const selected = targets.slice(0, cap)
      const transports = this.options.transports ?? this.defaultTransports()
      const rows: WorkBuddyCheckinRow[] = []
      for (const target of selected) {
        if (budgetController.signal.aborted) {
          rows.push({
            id: target.id, accountKey: target.accountKey,
            ...target.label === undefined ? {} : { label: target.label },
            status: 'unknown', outcome: 'failed', reason: '签到超时或已取消（未处理完剩余账号）',
          })
          continue
        }
        rows.push(await this.sweepOne(target, transports, budgetController.signal))
      }
      const sweep: WorkBuddyCheckinSweep = { checkedAtMs: this.now(), trigger, rows }
      this.last = sweep
      this.options.records?.recordLast(sweep.checkedAtMs, trigger, rows)
      return sweep
    } finally {
      clearTimeout(timer)
      this.controller.signal.removeEventListener('abort', onDispose)
    }
  }

  private defaultTransports(): WorkBuddyCheckinTransports {
    const timeoutMs = this.options.timeoutMs
    return {
      status: (credential, region, signal) => readCheckinStatus(credential, {
        region, signal, ...(timeoutMs === undefined ? {} : { timeoutMs }),
      }),
      claim: (credential, region, signal) => claimCheckin(credential, {
        region, signal, ...(timeoutMs === undefined ? {} : { timeoutMs }),
      }),
    }
  }

  private async withAuth<T>(
    target: WorkBuddyCheckinTarget,
    operation: (credential: WorkBuddyCredential) => Promise<T>,
    unauthorized: (value: T) => boolean,
  ): Promise<T> {
    let cred: WorkBuddyCredential
    try {
      cred = await this.options.resolveCredential(target)
    } catch (error) {
      throw new Error(`凭据刷新失败：${String(error instanceof Error ? error.message : error).slice(0, 140)}`)
    }
    const first = await operation(cred)
    if (!unauthorized(first)) return first
    let refreshed: WorkBuddyCredential
    try {
      refreshed = await this.options.refreshCredential(target)
    } catch (error) {
      throw new Error(`令牌失效且刷新失败：${String(error instanceof Error ? error.message : error).slice(0, 140)}`)
    }
    return await operation(refreshed)
  }

  private async sweepOne(
    target: WorkBuddyCheckinTarget,
    transports: WorkBuddyCheckinTransports,
    signal: AbortSignal,
  ): Promise<WorkBuddyCheckinRow> {
    const base = {
      id: target.id,
      accountKey: target.accountKey,
      ...target.label === undefined ? {} : { label: target.label },
    }
    let status: WorkBuddyCheckinStatus
    try {
      status = await this.withAuth(target, credential => transports.status(credential, this.options.region, signal), unauthorizedResult)
    } catch (error) {
      return { ...base, status: 'unknown', outcome: 'failed', reason: String(error instanceof Error ? error.message : error).slice(0, 180) }
    }
    const statusDetail: Partial<WorkBuddyCheckinRow> = {
      ...status.dailyCredit === undefined ? {} : { dailyCredit: status.dailyCredit },
      ...status.streakDays === undefined ? {} : { streakDays: status.streakDays },
    }
    if (status.state === 'unavailable') {
      return { ...base, ...statusDetail, status: 'unavailable', outcome: 'skipped', reason: status.reason ?? 'no check-in activity for this account' }
    }
    if (status.state === 'checked-in') {
      this.options.records?.recordOutcome(this.now(), target.accountKey, 'checked-in')
      return { ...base, ...statusDetail, status: 'checked-in', outcome: 'skipped', reason: status.reason ?? 'already checked in today' }
    }
    if (status.state === 'unknown') {
      return { ...base, ...statusDetail, status: 'unknown', outcome: 'failed', ...status.reason === undefined ? {} : { reason: status.reason } }
    }
    let claim: WorkBuddyCheckinClaim
    try {
      claim = await this.withAuth(target, credential => transports.claim(credential, this.options.region, signal), unauthorizedResult)
    } catch (error) {
      return { ...base, ...statusDetail, status: 'claimable', outcome: 'failed', reason: String(error instanceof Error ? error.message : error).slice(0, 180) }
    }
    if (claim.state === 'claimed') {
      this.options.records?.recordOutcome(this.now(), target.accountKey, 'claimed')
      return {
        ...base,
        ...statusDetail,
        ...(claim.credit !== undefined ? { credit: claim.credit } : claim.dailyCredit !== undefined ? { credit: claim.dailyCredit } : {}),
        ...claim.streakDays === undefined ? {} : { streakDays: claim.streakDays },
        status: 'checked-in',
        outcome: 'claimed',
      }
    }
    if (claim.state === 'already') {
      this.options.records?.recordOutcome(this.now(), target.accountKey, 'checked-in')
      return { ...base, ...statusDetail, status: 'checked-in', outcome: 'skipped', reason: claim.reason ?? 'already checked in today' }
    }
    if (claim.state === 'unavailable') {
      return { ...base, ...statusDetail, status: 'unavailable', outcome: 'skipped', reason: claim.reason ?? 'not eligible' }
    }
    return { ...base, ...statusDetail, status: 'claimable', outcome: 'failed', ...claim.reason === undefined ? {} : { reason: claim.reason } }
  }
}

export { localDayKey }
