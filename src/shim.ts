/**
 * Loopback OpenAI-compatible endpoint. The pi-ai provider points here; the
 * shim applies the WorkBuddy wire quirks (forced streaming, string
 * `tool_choice`, CLI-shaped headers) and forwards to the real upstream.
 * It binds 127.0.0.1 only and never serves another interface.
 *
 * Inbound hardening: the loopback bind alone is not a trust boundary (any
 * local process or a DNS-rebinding page can reach 127.0.0.1), so every
 * request must carry a loopback Host header, browser-sent Origins must be
 * loopback, chat POSTs must be application/json, and the Authorization
 * header must carry the shim's per-process shared secret. The plugin's
 * own client satisfies all four by construction; local attackers cannot
 * read the secret out of the plugin process's memory.
 *
 * @module dsh-workbuddy-connect/shim
 */

import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { WorkBuddyCredential, WorkBuddyCredentialStore } from './auth.ts'
import type { WorkBuddyCatalog } from './catalog.ts'
import { bindToUsablePort, hostIsLoopback, originIsLoopback } from './loopback.ts'
import { quotaAccountOf, type WorkBuddyQuotaStore } from './quota-state.ts'
import { quotaExhaustedHint } from './quota-hint.ts'
import type { WorkBuddyAccountStore } from './accounts-store.ts'
import { describeUpstreamRejection, prepareChatBody, prepareCnChatBody, prepareInternationalChatBody, regionOf, WorkBuddyUpstreamClient, type UpstreamErrorKind } from './upstream.ts'

/** Minimal logger surface the plugin context already provides. */
export interface ShimLogger {
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

/** What the plugin needs from a running shim. */
export interface WorkBuddyShim {
  /** Resolves once the listener is up; rejects if listening failed. */
  ready: Promise<void>
  /** The shim origin, e.g. `http://127.0.0.1:39271`; valid after ready. */
  baseUrl(): string
  /**
   * The per-process shared secret the plugin's own client must carry as
   * `Authorization: Bearer <token>`. Lives only in memory; the adapter
   * resolves this instead of the upstream access token, because the shim
   * resolves the real credential itself via the store.
   */
  token(): string
  /** Stop serving and destroy open connections. */
  close(): Promise<void>
}

/** Constructor dependencies. */
export interface WorkBuddyShimOptions {
  store: WorkBuddyCredentialStore
  client: Pick<WorkBuddyUpstreamClient, 'chatStream'>
  catalog: WorkBuddyCatalog
  logger?: ShimLogger
  /**
   * Recorded quota refusals. When present, a `hard_credit` failure is recorded
   * against the account that produced it, and a later success clears the
   * verdict for the account that succeeded.
   */
  quota?: WorkBuddyQuotaStore
  /**
   * This variant's parked accounts, consulted only to name a concrete
   * alternative in the exhaustion hint. Absent on a host with no slot store,
   * where the hint falls back to describing the capture flow.
   */
  accounts?: WorkBuddyAccountStore
  /**
   * Called when the upstream refuses a request for insufficient credit, with
   * the `uid:enterpriseId` key of the account that was refused.
   *
   * Runs beside the hint rather than replacing it: the hint explains to the user
   * what happened, while this hook is what turns the refusal into a *repair* by
   * moving to another account. Deliberately fire-and-forget — the caller is
   * already composing an error response, and awaiting a switch would delay the
   * error the user is waiting for. Any failure is the hook's own to log, never
   * this response's to report.
   */
  onCreditRefusal?: (account: string | undefined) => void
}

const REQUEST_BODY_LIMIT = 64 * 1024 * 1024

/** Chat-completion POSTs must carry a JSON body type (simple-request CSRF drops here). */
function isJsonContentType(req: IncomingMessage): boolean {
  const type = req.headers['content-type']
  return typeof type === 'string' && type.trim().toLowerCase().startsWith('application/json')
}

/** HTTP status each upstream failure class surfaces as. */
const KIND_STATUS: Readonly<Record<UpstreamErrorKind, number>> = {
  hard_credit: 402,
  soft_rate: 429,
  session_dead: 401,
  not_found: 502,
  server: 502,
  client: 400,
}

/**
 * Write the exact body the upstream refused, next to the credential store.
 *
 * One `displayMsg.zh` covers several unrelated 400s on this gateway, and `msg`
 * only separates the classes — neither says which sentence or which parameter
 * tripped the check. Reconstructing a body from the host's session log has
 * already produced one wrong conclusion (a 200-character probe passed while the
 * real 8.6 KB prompt failed), so the refused body is kept verbatim, locally, and
 * diffed against a working one afterwards. Unconditional on purpose: a
 * diagnostic that must be switched on is never on when it is needed. Overwrites
 * on every failure, and a write failure never replaces the error the caller is
 * waiting for.
 *
 * The `body` argument must be the **wire** body: the region-specific
 * preparation happens one layer down, inside `chatStream`, so dumping the
 * pre-region body shows fingerprints the request no longer carries. That
 * mismatch sent the 2026-11-10 investigation after a phrase that had already
 * been rewritten away.
 */
async function dumpRefusedRequest(
  result: { status: number, kind: UpstreamErrorKind, message: string },
  body: string,
  account: string | undefined,
  region: 'cn' | 'global',
): Promise<void> {
  try {
    const dir = process.env['DSH_HOME'] ?? join(homedir(), '.dsh')
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, 'workbuddy-last-failure.json'),
      JSON.stringify({
        at: new Date().toISOString(),
        account,
        region,
        status: result.status,
        kind: result.kind,
        message: result.message,
        bodyBytes: body.length,
        body,
      }, null, 2),
      'utf8',
    )
  } catch {
    // Diagnostics never replace the real error.
  }
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) })
  res.end(payload)
}

function writeOpenAIError(res: ServerResponse, status: number, kind: string, message: string): void {
  writeJson(res, status, { error: { message, type: kind, code: kind } })
}

/** Whether an upstream failure body is an HTML gateway page (e.g. APISIX 401) rather than JSON. */
function isHtmlBody(body: string): boolean {
  return /^\s*</u.test(body)
}

/**
 * What the user can do when a 401 outlived the one-shot recovery. Deliberately
 * says which account and where to sign in: "API 密钥无效" alone sent the user
 * looking for an API key that this plugin never uses.
 */
function sessionRemedy(credential: WorkBuddyCredential): string {
  const name = credential.nickname?.trim() || credential.uid
  const subject = name === '' ? 'The WorkBuddy sign-in' : `The WorkBuddy sign-in for ${name}`
  return ` ${subject} is no longer accepted upstream and could not be refreshed automatically;`
    + ' sign in again with this account in the WorkBuddy desktop app, then retry.'
}

/** Read a request body with a size cap; over-limit bodies fail the request. */
function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > REQUEST_BODY_LIMIT) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

/**
 * Start the loopback endpoint. Requests carry any bearer; the loopback bind
 * is the boundary, and the upstream credential comes from the store alone.
 */
export function createWorkBuddyShim(options: WorkBuddyShimOptions): WorkBuddyShim {
  const { store, client, catalog, quota, accounts, onCreditRefusal } = options
  const logger = options.logger

  // Per-process shared secret. Lives only in memory; the adapter resolves it
  // as the OpenAI apiKey, which pi-ai sends as `Authorization: Bearer ...`.
  // The shim never forwards it upstream — the real credential comes from the
  // store. A local attacker who can hit the port still cannot forge this.
  const SHARED_SECRET = randomBytes(32).toString('base64url')

  /** Constant-time bearer check; absent or mismatched bearers are rejected. */
  function bearerOk(req: IncomingMessage): boolean {
    const header = req.headers.authorization
    if (typeof header !== 'string') return false
    const match = /^Bearer\s+(.+)$/i.exec(header.trim())
    if (match === null) return false
    const presented = match[1] as string
    const expected = SHARED_SECRET
    const a = Buffer.from(presented)
    const b = Buffer.from(expected)
    if (a.length !== b.length) return false
    return timingSafeEqual(a, b)
  }

  const server: Server = createServer((req, res) => {
    void handle(req, res)
  })

  const ready = bindToUsablePort(server, {
    host: '127.0.0.1',
    onBlockedPort: (port, attempt) => {
      logger?.warn(`dsh-workbuddy-connect: port ${port} is blocked for fetch; rebinding (attempt ${attempt})`)
    },
  }).then(() => undefined)

  const baseUrl = (): string => {
    const address = server.address()
    if (address === null || typeof address === 'string') {
      throw new Error('workbuddy shim has no listening address')
    }
    return `http://127.0.0.1:${address.port}`
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      // Inbound hardening: every request must name the loopback host, and
      // browser-sent origins must be loopback too. The plugin's own client
      // always satisfies both; DNS-rebinding pages and cross-origin POSTs
      // do not.
      if (!hostIsLoopback(req.headers.host)) {
        writeOpenAIError(res, 403, 'host_not_allowed', 'Host header must name the loopback interface')
        return
      }
      if (!originIsLoopback(req.headers.origin)) {
        writeOpenAIError(res, 403, 'origin_not_allowed', 'Origin must be a loopback origin')
        return
      }
      if (!bearerOk(req)) {
        writeOpenAIError(res, 401, 'unauthorized', 'missing or invalid Authorization bearer')
        return
      }
      const url = req.url ?? '/'
      if (req.method === 'GET' && (url === '/healthz' || url === '/healthz/')) {
        writeJson(res, 200, { ok: true })
        return
      }
      if (req.method === 'GET' && (url === '/v1/models' || url === '/v1/models/')) {
        writeJson(res, 200, {
          object: 'list',
          data: catalog.current().map(model => ({
            id: model.id,
            object: 'model',
            created: 0,
            owned_by: 'workbuddy',
          })),
        })
        return
      }
      if (req.method === 'POST' && (url === '/v1/chat/completions' || url === '/v1/chat/completions/')) {
        await chatCompletions(req, res)
        return
      }
      writeOpenAIError(res, 404, 'not_found', `no such route: ${req.method} ${url}`)
    } catch (error: unknown) {
      if (!res.headersSent) {
        writeOpenAIError(res, 500, 'internal', String(error))
      } else {
        res.end()
      }
    }
  }

  async function chatCompletions(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isJsonContentType(req)) {
      writeOpenAIError(res, 415, 'unsupported_media_type', 'Content-Type must be application/json')
      return
    }
    let credential
    try {
      credential = await store.resolve()
    } catch (error: unknown) {
      writeOpenAIError(res, 401, 'not_signed_in', String(error))
      return
    }

    const raw = (await readBody(req)).toString('utf8')
    const prepared = prepareChatBody(raw)

    // The account every later request would be billed to, as the same
    // `uid:enterpriseId` key the visibility and catalog stores use. Tracked as
    // the credential changes below so the success and failure paths agree on
    // which account they are talking about even if the user switches
    // mid-request or a 401 recovery swaps the token.
    let account = quotaAccountOf(credential)

    const controller = new AbortController()
    req.on('close', () => controller.abort())
    let result = await client.chatStream(credential, prepared, controller.signal)

    // A 401 rejects the token, not its printed expiry: the sign-in can be ended
    // server-side (signed out, expired, or replaced by a later login) while
    // `expiresAtMs` is still days away, so `resolve()` never refreshed it. Ask
    // the store for a replacement — a newer same-account desktop token or one
    // forced refresh — and replay the same body exactly once when one exists.
    if (!result.ok && result.status === 401) {
      const recovered = await store.recoverFromUnauthorized(credential)
      if (recovered !== undefined) {
        credential = recovered
        account = quotaAccountOf(credential)
        result = await client.chatStream(credential, prepared, controller.signal)
      }
    }

    if (!result.ok) {
      const detail = isHtmlBody(result.message)
        ? result.kind === 'session_dead'
          ? 'the WorkBuddy gateway rejected the access token (session signed out, expired, or replaced elsewhere)'
          : 'the upstream gateway rejected the request (HTML error page omitted)'
        : describeUpstreamRejection(result.message)
      const region = regionOf(credential.domain)
      // The region's preparation runs inside `chatStream`, one layer down, so
      // the dump has to replay it — otherwise the file shows a body the
      // gateway never saw.
      const wireBody = region === 'global' ? prepareInternationalChatBody(prepared) : prepareCnChatBody(prepared)
      await dumpRefusedRequest(result, wireBody, account, region)
      // The host adapter classifies any error text containing a bare
      // `401`/`403` word as AUTH, which would mask business errors (safety
      // review, illegal request) behind an "invalid API key" banner. Only
      // session failures keep the status note — every 401 classifies as
      // session_dead, so genuine auth errors stay recognisable. Known
      // residue: an extracted display text that itself names 403 still trips
      // the host heuristic; the real text wins over hiding the number.
      const statusNote = (result.status === 401 || result.status === 403) && result.kind !== 'session_dead'
        ? ''
        : ` (http ${result.status})`
      const remedy = result.kind === 'hard_credit'
        ? await exhaustionRemedy(account)
        : result.kind === 'session_dead'
          ? sessionRemedy(credential)
          : undefined
      // Ask the auto-switcher to repair the situation, without waiting for it:
      // the error below is what the user is blocked on, and a switch that lands
      // after it has been written still fixes every later request. `void` plus a
      // local try/catch keeps a misbehaving hook from turning this refusal into
      // an unhandled rejection.
      if (result.kind === 'hard_credit' && onCreditRefusal !== undefined) {
        try {
          onCreditRefusal(account)
        } catch (error: unknown) {
          logger?.warn('dsh-workbuddy-connect: credit-refusal hook threw', error)
        }
      }
      writeOpenAIError(
        res,
        KIND_STATUS[result.kind],
        result.kind,
        `workbuddy upstream ${result.kind}${statusNote}: ${detail}${remedy ?? ''}`,
      )
      return
    }

    // A request that succeeded is the earliest honest evidence that a recorded
    // refusal no longer holds — the upstream's cycle reset is not observable
    // any other way. Best-effort: a failure to clear costs a stale card badge,
    // never the response the user is waiting for.
    if (quota !== undefined) {
      try {
        quota.clear(account)
      } catch (error: unknown) {
        logger?.warn('dsh-workbuddy-connect: could not clear quota verdict', error)
      }
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    let sawDone = false
    const body = Readable.fromWeb(result.response.body as Parameters<typeof Readable.fromWeb>[0])
    body.on('data', (chunk: Buffer) => {
      if (chunk.includes('[DONE]')) sawDone = true
    })
    body.on('error', (error: unknown) => {
      logger?.warn('dsh-workbuddy-connect: upstream stream failed mid-flight', error)
      if (!sawDone && res.writable) res.end('data: [DONE]\n\n')
    })
    body.pipe(res)
  }

  /**
   * Record an exhaustion refusal and build the "switch accounts" sentence.
   *
   * Order matters: the verdict is written *before* the alternatives are chosen,
   * so the account that just ran dry is excluded from its own recommendation
   * list by the same filter that excludes any earlier casualty.
   *
   * Never throws. This runs while an error response is already being composed,
   * and a failure to consult the slot store must not replace a useful refusal
   * with an opaque 500 — the caller gets the bare refusal instead.
   */
  async function exhaustionRemedy(account: string | undefined): Promise<string | undefined> {
    if (quota === undefined) return undefined
    try {
      if (account !== undefined && !quota.recordExhausted(account)) {
        logger?.warn('dsh-workbuddy-connect: could not persist quota verdict')
      }
      const slots = accounts === undefined ? [] : await accounts.list()
      const exhaustedName = slots
        .filter(slot => quotaAccountOf(slot.credential) === account)
        .map(slot => slot.label?.trim() || slot.credential.nickname?.trim() || slot.id)
        .find(name => name !== '')
      return ` ${quotaExhaustedHint({
        accounts: slots,
        quota,
        exhaustedAccount: account,
        ...exhaustedName === undefined ? {} : { exhaustedName },
      })}`
    } catch (error: unknown) {
      logger?.warn('dsh-workbuddy-connect: could not build the quota remedy hint', error)
      return undefined
    }
  }

  return {
    ready,
    baseUrl,
    token: () => SHARED_SECRET,
    close: () => new Promise<void>((resolve, reject) => {
      server.close(() => resolve())
      server.closeAllConnections()
      server.once('error', reject)
    }),
  }
}
