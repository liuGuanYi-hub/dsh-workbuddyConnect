/**
 * Probe control route: the only state-changing endpoint the plugin exposes.
 *
 * Two guards, because they stop different things (see `docs/reasoning-effort-probe-plan.md`
 * §6.4 and the v0.3.1 note in AGENTS.md about their exact scope):
 *
 * 1. **Loopback Host + Origin**, shared with the status route. This drops
 *    DNS-rebinding pages, whose requests arrive addressed to the attacker's
 *    domain.
 * 2. **An in-process random key**, minted per process and handed only to the
 *    same-origin card. Loopback alone is *not* authentication — any local
 *    process can write `Host: 127.0.0.1` — so a route that spends the user's
 *    credit must prove the caller was told the key.
 *
 * A probe request is never accepted with a prompt, a model id outside the
 * live catalog, or a sentinel from the browser: it is assembled entirely
 * host-side. (Scope: the `probe` action only — `set-model-visibility`
 * deliberately accepts a model id the current catalog no longer lists, since
 * a hidden id is kept for when the model returns.)
 *
 * @module dsh-workbuddy-connect/probe-route
 */

import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { hostIsLoopback, originIsLoopback } from './loopback.ts'
import { WORKBUDDY_PROBE_PATH } from './status-paths.ts'
import type { WorkBuddyProbeAction } from './status-paths.ts'

/** Largest control body accepted; these payloads are a few dozen bytes. */
const MAX_BODY_BYTES = 4096

/** Constructor dependencies. */
export interface WorkBuddyProbeRouteOptions {
  /**
   * Run a probe for one model. Resolves to a short status string, never a raw
   * upstream body.
   */
  probe: (modelId: string) => Promise<{ state: string; reason?: string }>
  /** Drop every recorded observation. */
  clear: () => void
  /**
   * Re-read the credential and re-fetch the model catalog for this variant.
   *
   * It lives on this route rather than the status GET because it is a write
   * that spends a request against the upstream: the read-only status route's
   * loopback guard protects against a rebinding *page*, which is not the same
   * as authorizing an action. Requires the same in-process key as `probe`.
   */
  refresh?: () => Promise<{ state: string; reason?: string }>
  /** Persist and apply the international context-window preference. */
  setMaximumContextWindow?: (enabled: boolean) => Promise<{ state: string; reason?: string }>
  /**
   * Hide or show one model in the picker for the signed-in account. The
   * handler refuses (with a reason, not a crash) when no account with a stable
   * uid is in effect, when the expected account no longer matches (a stale
   * card from before an account switch), or when the preference file cannot
   * be written — a toggle the user pressed must never be reported as saved
   * when it was not.
   */
  setModelVisibility?: (modelId: string, visible: boolean, expectedAccount: string) => Promise<{ state: string; reason?: string }>
  /**
   * Test every parked account against one model and report which still have
   * quota. Optional because it exists only where the host has an account store:
   * a host without slots has nothing to sweep, and the card renders no button.
   *
   * `model` is optional — omitting it means the model the plugin serves by
   * default. It is accepted but never required from the browser, so a card
   * cannot aim the sweep at an arbitrary model id and burn credit there.
   */
  checkQuota?: (model: string | undefined) => Promise<{ state: string; model?: string; reason?: string }>
  /**
   * Read every parked account's daily check-in state and claim whatever reward
   * is still unclaimed. Optional because it exists only where the host has an
   * account store.
   *
   * It takes no argument on purpose: the sweep is defined over the parked
   * slots, and the only thing a browser could vary — which accounts to claim
   * for — is exactly what must not be caller-controlled.
   */
  checkin?: () => Promise<{ state: string; reason?: string }>
  /** Persist the daily automatic check-in switch (off by default). */
  setAutoCheckin?: (enabled: boolean) => Promise<{ state: string; reason?: string }>
  /**
   * Persist the automatic-switch preference (and optionally the threshold).
   *
   * A write like the others: it changes which account later requests are billed
   * to, which is the same authority the accounts route guards.
   */
  setAutoSwitch?: (enabled: boolean, threshold?: number) => Promise<{ state: string; reason?: string }>
  /**
   * Run one balance sweep right now, instead of waiting for the timer.
   *
   * Costs nothing at the upstream (it reads billing documents, not chat), but it
   * can switch accounts, so it stays on the guarded write route.
   */
  autoSwitchNow?: () => Promise<{ state: string; reason?: string }>
  /**
   * Route path to mount. Defaults to the CN variant's path so existing callers
   * and tests keep their behaviour; the international variant passes its own.
   */
  path?: string
}

/** Mint the per-process control key. */
export function createProbeKey(): string {
  return randomBytes(24).toString('hex')
}

/**
 * Constant-time key comparison; a length mismatch is a failure, not a crash.
 */
function keyMatches(expected: string, presented: string | undefined): boolean {
  if (presented === undefined || presented.length !== expected.length) return false
  const a = Buffer.from(expected)
  const b = Buffer.from(presented)
  return a.length === b.length && timingSafeEqual(a, b)
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) })
  res.end(payload)
}

/** Read the request body with a hard ceiling. */
async function readBody(req: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string)
    total += buffer.length
    if (total > MAX_BODY_BYTES) return undefined
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Parse and shape-check an action; unknown fields are ignored, not trusted. */
function parseAction(text: string): WorkBuddyProbeAction | undefined {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return undefined
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined
  const wrapped = parsed as Record<string, unknown>
  const action = wrapped['action']
  if (action === 'clear') return { action: 'clear' }
  // No payload: the variant is already known from the route the request arrived
  // on, so the browser cannot ask this route to refresh a different provider.
  if (action === 'refresh') return { action: 'refresh' }
  if (action === 'set-maximum-context-window') {
    return typeof wrapped['enabled'] === 'boolean'
      ? { action: 'set-maximum-context-window', enabled: wrapped['enabled'] }
      : undefined
  }
  if (action === 'set-model-visibility') {
    const model = wrapped['model']
    const account = wrapped['account']
    // `account` is required, not optional-with-fallback: a write that does not
    // name the account it expects cannot be guarded, and there is no honest
    // fallback account to assume.
    if (typeof model !== 'string' || model.trim() === '') return undefined
    if (typeof wrapped['visible'] !== 'boolean') return undefined
    if (typeof account !== 'string' || account === '') return undefined
    return { action: 'set-model-visibility', model: model.trim(), visible: wrapped['visible'], account }
  }
  if (action === 'check-quota') {
    // Optional, not ignorable: a `model` that is present but unusable is a
    // malformed request, and silently falling back to the default would run a
    // sweep the caller never asked for and spend credit against another model.
    const model = wrapped['model']
    if (model === undefined) return { action: 'check-quota' }
    if (typeof model !== 'string' || model.trim() === '') return undefined
    return { action: 'check-quota', model: model.trim() }
  }
  // No payload at all: which accounts to claim for follows from the parked
  // slots, and a caller-supplied subset is exactly what must not be honoured.
  if (action === 'checkin') return { action: 'checkin' }
  if (action === 'set-auto-checkin') {
    if (typeof wrapped['enabled'] !== 'boolean') return undefined
    return { action: 'set-auto-checkin', enabled: wrapped['enabled'] }
  }
  if (action === 'auto-switch-now') return { action: 'auto-switch-now' }
  if (action === 'set-auto-switch') {
    const enabled = wrapped['enabled']
    if (typeof enabled !== 'boolean') return undefined
    const threshold = wrapped['threshold']
    // The threshold is optional; when present it must be a usable number.
    // Negative or non-finite values are rejected rather than clamped: a floor of
    // "-1" would mean "switch always", which is never what a user meant to ask
    // for and would drain accounts in a loop.
    if (threshold === undefined) return { action: 'set-auto-switch', enabled }
    if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0) return undefined
    return { action: 'set-auto-switch', enabled, threshold }
  }
  if (action === 'probe') {
    const model = wrapped['model']
    if (typeof model !== 'string' || model.trim() === '') return undefined
    return { action: 'probe', model: model.trim() }
  }
  return undefined
}

/**
 * The control route's handler, extracted so tests can mount it on a bare
 * server with a known key.
 */
export function workBuddyProbeHandler(
  deps: WorkBuddyProbeRouteOptions,
  key: string,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    if (req.method !== 'POST') {
      json(res, 405, { error: 'method not allowed' })
      return
    }
    if (!hostIsLoopback(req.headers.host) || !originIsLoopback(req.headers.origin)) {
      json(res, 403, { error: 'request-not-trusted' })
      return
    }
    if (!keyMatches(key, req.headers['x-workbuddy-probe-key'] as string | undefined)) {
      json(res, 403, { error: 'invalid-probe-key' })
      return
    }
    const body = await readBody(req)
    if (body === undefined) {
      json(res, 413, { error: 'body too large' })
      return
    }
    const action = parseAction(body)
    if (action === undefined) {
      json(res, 400, { error: 'invalid action' })
      return
    }
    try {
      if (action.action === 'clear') {
        deps.clear()
        json(res, 200, { state: 'cleared' })
        return
      }
      if (action.action === 'refresh') {
        if (deps.refresh === undefined) {
          json(res, 404, { error: 'refresh-not-supported' })
          return
        }
        json(res, 200, await deps.refresh())
        return
      }
      if (action.action === 'set-maximum-context-window') {
        if (deps.setMaximumContextWindow === undefined) {
          json(res, 404, { error: 'context-window-setting-not-supported' })
          return
        }
        json(res, 200, await deps.setMaximumContextWindow(action.enabled === true))
        return
      }
      if (action.action === 'set-model-visibility') {
        if (deps.setModelVisibility === undefined) {
          json(res, 404, { error: 'visibility-setting-not-supported' })
          return
        }
        json(res, 200, await deps.setModelVisibility(
          action.model as string,
          action.visible === true,
          action.account as string,
        ))
        return
      }
      if (action.action === 'check-quota') {
        if (deps.checkQuota === undefined) {
          json(res, 404, { error: 'quota-check-not-supported' })
          return
        }
        // Held open until the sweep finishes, because this card has no polling:
        // the response arriving *is* the signal that the results are ready, and
        // the refresh below then reads them from the status document.
        json(res, 200, await deps.checkQuota(action.model))
        return
      }
      if (action.action === 'checkin') {
        if (deps.checkin === undefined) {
          json(res, 404, { error: 'checkin-not-supported' })
          return
        }
        // Same shape as the quota sweep: the response is the completion signal.
        json(res, 200, await deps.checkin())
        return
      }
      if (action.action === 'set-auto-checkin') {
        if (deps.setAutoCheckin === undefined) {
          json(res, 404, { error: 'auto-checkin-not-supported' })
          return
        }
        json(res, 200, await deps.setAutoCheckin(action.enabled === true))
        return
      }
      if (action.action === 'set-auto-switch') {
        if (deps.setAutoSwitch === undefined) {
          json(res, 404, { error: 'auto-switch-not-supported' })
          return
        }
        json(res, 200, await deps.setAutoSwitch(action.enabled === true, action.threshold))
        return
      }
      if (action.action === 'auto-switch-now') {
        if (deps.autoSwitchNow === undefined) {
          json(res, 404, { error: 'auto-switch-not-supported' })
          return
        }
        json(res, 200, await deps.autoSwitchNow())
        return
      }
      json(res, 200, await deps.probe(action.model as string))
    } catch (error: unknown) {
      json(res, 500, { error: error instanceof Error ? error.message : String(error) })
    }
  }
}

/** Mount the POST probe-control route on an optional webServer context. */
export function registerWorkBuddyProbeRoute(
  ctx: Context,
  deps: WorkBuddyProbeRouteOptions,
  key: string,
): void {
  const path = deps.path ?? WORKBUDDY_PROBE_PATH
  ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'exact',
      path,
      handler: workBuddyProbeHandler(deps, key),
    })
    return () => {
      dispose()
    }
  }, 'dsh-workbuddy-connect: probe control route')
}
