/**
 * Persisted daily check-in state.
 *
 * Survives DSH restarts so the card remembers today's last sweep and the daily
 * automatic scheduler knows which accounts have already confirmed their reward
 * today, without guessing from a volatile in-memory flag. Carries no tokens.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'

const FORMAT_VERSION = 1
export const WORKBUDDY_CHECKIN_FILENAME = '.workbuddy-checkin.json'

import type { WorkBuddyCheckinRow, WorkBuddyCheckinSweep } from './checkin-service.ts'

export type CheckinAccountDayState = 'checked-in' | 'claimed'

interface DayRecord {
  /** Account key (`uid:enterpriseId`) -> confirmed state for that local day. */
  states: Record<string, CheckinAccountDayState>
  /** Number of automatic sweeps run on this local day. */
  autoRuns: number
  /** Last automatic sweep start, epoch milliseconds. */
  lastAutoAtMs: number
}

interface CheckinDocument {
  version: typeof FORMAT_VERSION
  last?: {
    checkedAtMs: number
    trigger: 'manual' | 'auto'
    rows: readonly Record<string, unknown>[]
  }
  days: Record<string, DayRecord>
}

export function localDayKey(ms: number): string {
  const date = new Date(ms)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function workbuddyCheckinPath(filename: string = WORKBUDDY_CHECKIN_FILENAME): string {
  return join(resolveDshHome(), filename)
}

export class WorkBuddyCheckinStore {
  private readonly path: string
  private document: CheckinDocument | undefined
  private loaded = false

  constructor(options: { path?: string } | string = {}) {
    this.path = typeof options === 'string' ? options : options.path ?? workbuddyCheckinPath()
  }

  private load(): CheckinDocument {
    if (this.loaded && this.document !== undefined) return this.document
    this.loaded = true
    this.document = { version: FORMAT_VERSION, days: {} }
    if (!existsSync(this.path)) return this.document
    try {
      const raw: unknown = JSON.parse(readFileSync(this.path, 'utf8'))
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return this.document
      const doc = raw as Record<string, unknown>
      if (doc['version'] !== FORMAT_VERSION) return this.document
      const daysRaw = typeof doc['days'] === 'object' && doc['days'] !== null ? doc['days'] as Record<string, unknown> : {}
      const days: Record<string, DayRecord> = {}
      for (const [day, value] of Object.entries(daysRaw)) {
        if (typeof value !== 'object' || value === null) continue
        const entry = value as Record<string, unknown>
        const statesRaw = typeof entry['states'] === 'object' && entry['states'] !== null
          ? entry['states'] as Record<string, unknown> : {}
        const states: Record<string, CheckinAccountDayState> = {}
        for (const [key, state] of Object.entries(statesRaw)) {
          if (state === 'checked-in' || state === 'claimed') states[key] = state
        }
        days[day] = {
          states,
          autoRuns: typeof entry['autoRuns'] === 'number' && Number.isFinite(entry['autoRuns']) ? entry['autoRuns'] : 0,
          lastAutoAtMs: typeof entry['lastAutoAtMs'] === 'number' && Number.isFinite(entry['lastAutoAtMs']) ? entry['lastAutoAtMs'] : 0,
        }
      }
      const lastRaw = typeof doc['last'] === 'object' && doc['last'] !== null ? doc['last'] as Record<string, unknown> : undefined
      const last = lastRaw !== undefined
        && typeof lastRaw['checkedAtMs'] === 'number'
        && (lastRaw['trigger'] === 'manual' || lastRaw['trigger'] === 'auto')
        && Array.isArray(lastRaw['rows'])
        ? { checkedAtMs: lastRaw['checkedAtMs'], trigger: lastRaw['trigger'] as 'manual' | 'auto', rows: lastRaw['rows'] as Record<string, unknown>[] }
        : undefined
      this.document = { version: FORMAT_VERSION, ...last === undefined ? {} : { last }, days }
      return this.document
    } catch {
      return this.document
    }
  }

  private persist(): boolean {
    const doc = this.load()
    // Keep only the three most recent local days so the file never grows forever.
    const keptDays = Object.keys(doc.days).sort().slice(-3)
    const days: Record<string, DayRecord> = {}
    for (const key of keptDays) days[key] = doc.days[key]!
    const next: CheckinDocument = { version: FORMAT_VERSION, ...doc.last === undefined ? {} : { last: doc.last }, days }
    try {
      const directory = dirname(this.path)
      if (!existsSync(directory)) mkdirSync(directory, { recursive: true, mode: 0o700 })
      const temporary = resolve(`${this.path}.tmp`)
      writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 })
      renameSync(temporary, this.path)
      this.document = next
      return true
    } catch {
      return false
    }
  }

  day(ms: number): DayRecord {
    const doc = this.load()
    return doc.days[localDayKey(ms)] ?? { states: {}, autoRuns: 0, lastAutoAtMs: 0 }
  }

  recordOutcome(nowMs: number, accountKey: string, state: CheckinAccountDayState): void {
    const doc = this.load()
    const key = localDayKey(nowMs)
    const current = doc.days[key] ?? { states: {}, autoRuns: 0, lastAutoAtMs: 0 }
    current.states[accountKey] = state
    doc.days[key] = current
    this.persist()
  }

  recordAutoStart(nowMs: number): void {
    const doc = this.load()
    const key = localDayKey(nowMs)
    const current = doc.days[key] ?? { states: {}, autoRuns: 0, lastAutoAtMs: 0 }
    current.autoRuns += 1
    current.lastAutoAtMs = nowMs
    doc.days[key] = current
    this.persist()
  }

  recordLast(checkedAtMs: number, trigger: 'manual' | 'auto', rows: readonly WorkBuddyCheckinRow[]): void {
    const doc = this.load()
    doc.last = { checkedAtMs, trigger, rows: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[] }
    this.persist()
  }

  last(): WorkBuddyCheckinSweep | undefined {
    const last = this.load().last
    if (last === undefined) return undefined
    const rows: WorkBuddyCheckinRow[] = []
    for (const raw of last.rows) {
      if (typeof raw['id'] !== 'string' || typeof raw['accountKey'] !== 'string') continue
      const status = raw['status']
      const outcome = raw['outcome']
      if (status !== 'unavailable' && status !== 'claimable' && status !== 'checked-in' && status !== 'unknown') continue
      if (outcome !== 'claimed' && outcome !== 'skipped' && outcome !== 'failed') continue
      rows.push({
        id: raw['id'],
        accountKey: raw['accountKey'],
        ...typeof raw['label'] === 'string' ? { label: raw['label'] } : {},
        status,
        outcome,
        ...typeof raw['credit'] === 'number' ? { credit: raw['credit'] } : {},
        ...typeof raw['dailyCredit'] === 'number' ? { dailyCredit: raw['dailyCredit'] } : {},
        ...typeof raw['streakDays'] === 'number' ? { streakDays: raw['streakDays'] } : {},
        ...typeof raw['reason'] === 'string' ? { reason: raw['reason'] } : {},
      })
    }
    return { checkedAtMs: last.checkedAtMs, trigger: last.trigger, rows }
  }
}
