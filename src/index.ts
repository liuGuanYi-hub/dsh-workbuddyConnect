/**
 * WorkBuddy models for DeepSeek Harness, reusing the WorkBuddy desktop apps'
 * sign-in. Registers one provider per product variant — `workbuddy` for the CN
 * app and `workbuddy-ai` for the international one — while streaming, tool
 * calls, compaction, and permissions stay Harness-owned.
 *
 * The two variants are assembled by the same factory and differ only in their
 * {@link WorkBuddyVariant} descriptor: each gets its own credential store,
 * catalog, upstream client, shim, adapter, probe state, and routes. Neither
 * variant's startup, catalog fetch, or credential state can stop the other from
 * registering — a user with only one app installed sees only that group.
 *
 * @module dsh-workbuddy-connect
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { resolveImageAttachmentAccess } from '@deepseek-ai/dsh-llm'
import type { SettingsNamespace } from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-attachment'
import { WorkBuddyCredentialStore, type WorkBuddyCredential, type WorkBuddyStoreOptions } from './auth.ts'
import { atRestKeyProviderFor, WorkBuddyAtRestKeyProvider } from './desktop-credential-protection.ts'
import { FALLBACK_WORKBUDDY_AI_MODELS, FALLBACK_WORKBUDDY_MODELS, WorkBuddyCatalog } from './catalog.ts'
import { workbuddyCatalogPath, WorkBuddyCatalogStore } from './catalog-store.ts'
import { WorkBuddyVisibilityStore, workbuddyVisibilityPath } from './visibility-store.ts'
import { FALLBACK_DEEPSEEK_REFERENCE_RATE, defaultHiddenModelIds } from './visibility-defaults.ts'
import { WorkBuddyQuotaStore, workbuddyQuotaPath } from './quota-state.ts'
import { WorkBuddyQuotaCheckService } from './quota-check-service.ts'
import { WorkBuddyQuotaCheckStore, workbuddyQuotaCheckPath } from './quota-check-store.ts'
import { WorkBuddyCheckinService } from './checkin-service.ts'
import type { WorkBuddyCheckinTarget } from './checkin-service.ts'
import { WorkBuddyCheckinStore, workbuddyCheckinPath } from './checkin-store.ts'
import { slotIdForUid } from './accounts-store.ts'
import { AUTO_SWITCH_DEFAULT_COOLDOWN_MS, AUTO_SWITCH_DEFAULT_THRESHOLD } from './auto-switch.ts'
import { WorkBuddyAutoSwitchService } from './auto-switch-service.ts'
import { QUOTA_CHECK_MODEL } from './quota-check.ts'
import { createWorkBuddyAdapter } from './adapter.ts'
import { createWorkBuddyShim } from './shim.ts'
import { WorkBuddyProbeService } from './probe-service.ts'
import { newestFirst, WorkBuddyProbeStore, workbuddyProbePath } from './probe-store.ts'
import { WorkBuddyUpstreamClient } from './upstream.ts'
import { piAiVersionWarning } from './pi-ai-guard.ts'
import { registerWorkBuddyStatusRoute } from './web-status.ts'
import { registerWorkBuddyUpdateRoute } from './update-route.ts'
import { createProbeKey, registerWorkBuddyProbeRoute } from './probe-route.ts'
import { registerWorkBuddyAccountsRoute, workBuddyAccountsSection } from './accounts-route.ts'
import type { WorkBuddyAccountStore } from './accounts-store.ts'
import type { WorkBuddyModelInfo } from './catalog.ts'
import type { WorkBuddyWebAutoSwitchSection, WorkBuddyWebCatalog, WorkBuddyWebCheckinSection, WorkBuddyWebProbeSection, WorkBuddyWebQuotaCheckSection } from './status-paths.ts'
import { clearHostHeartbeat, writeHostHeartbeat } from './host-heartbeat.ts'
import { WORKBUDDY_CONNECT_VERSION } from './version.ts'
import { legacySettingsOf, modernSettingsOf, resolveModernSettingsEntryId } from './legacy-settings.ts'
import { CN_VARIANT, WORKBUDDY_VARIANTS, type WorkBuddyVariant } from './variants.ts'

export { WORKBUDDY_PROVIDER, WORKBUDDY_STREAM_IDLE_TIMEOUT_MS, createWorkBuddyAdapter, type WorkBuddyAdapter } from './adapter.ts'
export { createWorkBuddyShim, type WorkBuddyShim } from './shim.ts'
export {
  FALLBACK_WORKBUDDY_AI_MODELS,
  FALLBACK_WORKBUDDY_MODELS,
  WorkBuddyCatalog,
  type WorkBuddyModelInfo,
} from './catalog.ts'
export {
  WORKBUDDY_CATALOG_FILENAME,
  workbuddyCatalogPath,
  WorkBuddyCatalogStore,
} from './catalog-store.ts'
export {
  WORKBUDDY_VISIBILITY_FILENAME,
  WorkBuddyVisibilityStore,
  workbuddyVisibilityPath,
} from './visibility-store.ts'
export {
  deepSeekReferenceRate,
  defaultHiddenModelIds,
  isDeepSeekModel,
  isFreeModel,
  modelCreditsRate,
} from './visibility-defaults.ts'
export {
  fingerprintModel,
  WorkBuddyProbeStore,
  workbuddyProbePath,
  WORKBUDDY_PROBE_FILENAME,
  type WorkBuddyProbeRecord,
  type WorkBuddyProbeValidation,
} from './probe-store.ts'
export {
  PROBE_EFFORT_CANDIDATES,
  randomSentinel,
  probeModel,
  type ProbeAttempt,
  type ProbeOutcome,
  type ProbeSender,
} from './probe.ts'
export { WorkBuddyProbeService, type WorkBuddyProbeStatus } from './probe-service.ts'
export {
  AI_VARIANT,
  CN_VARIANT,
  variantFor,
  WORKBUDDY_VARIANTS,
  type WorkBuddyVariant,
} from './variants.ts'
export {
  appUserAgent,
  installedAppVersion,
  readBundleVersion,
  resolveAppVersion,
  validAppVersion,
  WORKBUDDY_APP_VERSION_FILENAME,
  type AppVersionInfo,
  type WorkBuddyAppVersionSource,
} from './app-version.ts'
export {
  CN_APP_VERSION_FILENAME,
  FALLBACK_CN_APP_VERSION,
  chatUserAgent,
  fallbackChatIdentity,
  readCliVersion,
  resolveChatIdentity,
  validCliVersion,
  type ChatIdentity,
  type ResolveChatIdentityOptions,
} from './client-identity.ts'
export {
  defaultDesktopAuthCandidates,
  defaultDesktopAuthPath,
  desktopAuthCandidatesFor,
  parseWorkBuddyAuth,
  WORKBUDDY_AUTH_FILE_ENV,
  WORKBUDDY_AUTH_FILENAME,
  WorkBuddyCredentialStore,
  workbuddyOwnAuthPath,
  type WorkBuddyAuthStatus,
  type WorkBuddyCredential,
} from './auth.ts'
export {
  classifyUpstreamError,
  modelWithCurrentPromotion,
  normalizeCredits,
  parseModelCatalog,
  prepareChatBody,
  prepareCnChatBody,
  prepareInternationalChatBody,
  regionOf,
  WorkBuddyUpstreamClient,
  type UpstreamErrorKind,
  type WorkBuddyCatalogFetch,
  type WorkBuddyChatResult,
  type WorkBuddyCredits,
  type WorkBuddyEffort,
  type WorkBuddyModelBilling,
  type WorkBuddyModelReasoning,
  type WorkBuddyPromotion,
  type WorkBuddyRefreshOutcome,
  type WorkBuddyUpstreamModel,
} from './upstream.ts'
export {
  WORKBUDDY_HOST_HEARTBEAT_FILENAME,
  clearHostHeartbeat,
  isHeartbeatProcessAlive,
  processStartTimeMs,
  readHostHeartbeat,
  workbuddyHostHeartbeatPath,
  type WorkBuddyHostHeartbeat,
} from './host-heartbeat.ts'

/** Stable Cordis plugin name. */
export const name = 'llm-workbuddy'

/** The model registry required before the provider can register. */
export const inject = ['llm']

/**
 * Settings namespace owning the CN card's section.
 *
 * DSH 0.1.2 dropped the `settingsNamespace()` branding function: a namespace is
 * now a nominal string, validated by the type system where it is used rather
 * than at runtime by a function call. The brand is compile-time only, so this
 * stays the plain string it always was — every comparison, descriptor lookup,
 * and `dsh` config file still sees `'workbuddy'`. It is cast once here so the
 * public constant carries the seam's type without pulling the brand helper
 * into this package (upstream DSH plugins, `dsh-llm-pi-ai` included, pass
 * their namespaces as plain string literals).
 */
export const WORKBUDDY_SETTINGS_NS = 'workbuddy' as SettingsNamespace

/**
 * Settings namespace owning the international section.
 *
 * One namespace per variant, not one shared: each section owns only its own
 * fields (`authFile` vs `authFileAI` and `useMaximumContextWindow`), and the
 * sections are what `settings.yaml` and the TUI `/settings` read. On DSH 0.1.5
 * they carry one more duty — the settings Plugins tab dispatches a card by
 * rendering `settings.plugin.item` with `entryKey = ns` for each namespace the
 * Host serves, so each variant's card needs a served section whose namespace
 * equals its id. DSH 0.1.6+ ignores that pairing (its Plugins page renders the
 * bundle's single `plugins.bundle.config` entry, keyed by package name), which
 * costs nothing: a section that names no card renders no duplicate.
 */
export const WORKBUDDY_AI_SETTINGS_NS = 'workbuddy-ai' as SettingsNamespace

/**
 * How often the credential files are re-checked, in milliseconds.
 *
 * A startup-only catalog fetch cannot notice a sign-in that happens while DSH
 * is already running, so the model group would not appear until a restart. This
 * poll is a cheap existence/parse read of at most a few local files: it never
 * contacts the network and never runs a reasoning probe.
 *
 * `DSH_WORKBUDDY_POLL_MS` overrides it. That exists so the sweep can be
 * exercised end to end in tests and shortened while diagnosing a slow sign-in
 * on a real machine; it is not a product setting and no UI exposes it. The
 * value is clamped to a sane range so a mistaken override cannot turn the poll
 * into a busy loop.
 */
const CREDENTIAL_POLL_MS = 30_000

/** Floor and ceiling for the overridable poll interval. */
const MIN_POLL_MS = 100
const MAX_POLL_MS = 24 * 60 * 60 * 1000

/**
 * How often the automatic-switch balance sweep runs.
 *
 * Five minutes, and separate from {@link CREDENTIAL_POLL_MS} on purpose: the
 * credential sweep asks the local credential store a question whose answer only
 * changes when the desktop app is re-signed (30s is plenty), while a balance
 * sweep makes one HTTP request per parked account (five minutes is plenty).
 * Deliberately not derived from the credential interval: the override exists to
 * speed up credential reconciliation in tests, and silently multiplying that
 * into upstream traffic would be the wrong coupling.
 *
 * Overridden by `DSH_WORKBUDDY_AUTO_SWITCH_MS`, clamped to the same floor and
 * ceiling as the other interval so a mistaken value cannot become a busy loop.
 */
const AUTO_SWITCH_POLL_MS = 5 * 60 * 1000

/** Resolve the auto-switch interval, honoring the override when usable. */
function autoSwitchPollMs(): number {
  const override = Number(process.env['DSH_WORKBUDDY_AUTO_SWITCH_MS'])
  if (!Number.isFinite(override) || override < MIN_POLL_MS) return AUTO_SWITCH_POLL_MS
  return Math.min(override, MAX_POLL_MS)
}

/** Resolve the sweep interval, honoring the override when it is usable. */
function credentialPollMs(): number {
  const override = Number(process.env['DSH_WORKBUDDY_POLL_MS'])
  if (!Number.isFinite(override) || override < MIN_POLL_MS) return CREDENTIAL_POLL_MS
  return Math.min(override, MAX_POLL_MS)
}

/**
 * How long to wait before retrying a catalog fetch that failed.
 *
 * The credential sweep deliberately does not re-fetch a catalog it already has
 * (a same-identity token rotation carries no new model information). But a
 * *failed* fetch must not be treated the same way: without a retry, one
 * transient network blip at startup would leave the group on the built-in
 * fallback roster until the user noticed and pressed refresh. This bound keeps
 * that recovery automatic while still honoring the "not every round" rule — at
 * most one attempt per interval, and none at all once a live catalog lands.
 *
 * Expressed as a multiple of the sweep rather than a fixed duration so the two
 * stay in proportion under the `DSH_WORKBUDDY_POLL_MS` override.
 */
const CATALOG_RETRY_SWEEPS = 10

/** Plugin configuration. */
export interface Config {
  /** Explicit WorkBuddy (CN) desktop auth-file path, overriding env and platform defaults. */
  authFile?: string
  /** Explicit WorkBuddy AI (international) desktop auth-file path, overriding env and platform defaults. */
  authFileAI?: string
  /**
   * Whether the user has authorized sending probe requests about reasoning
   * efforts. Off by default: a probe spends real credit, so nothing is sent
   * until the user explicitly agrees.
   */
  probeConsent?: boolean
  /** Use the largest context window the international catalog explicitly offers. */
  useMaximumContextWindow?: boolean
  /**
   * Whether to move to another parked account automatically when the served
   * one runs low on credit.
   *
   * Off by default, and for a reason that is not merely conservative: this is
   * the one setting that changes which account the user's work is billed to
   * *without being asked*. Somebody holding two accounts deliberately (a work
   * one and a personal one) would not want them silently mixed.
   */
  autoSwitchAccount?: boolean
  /**
   * Remaining credit at or below which the served account is abandoned.
   *
   * Read per sweep, so changing it applies to the next sweep rather than to the
   * next restart. Defaults to {@link AUTO_SWITCH_DEFAULT_THRESHOLD}.
   */
  autoSwitchThreshold?: number
  /** Whether to run daily check-in automatically (off by default). */
  autoCheckin?: boolean
}

/** Explicit CN desktop auth-file path (shared by the plugin schema and its section). */
const AUTH_FILE_FIELD = z.string().description('WorkBuddy desktop auth file (defaults to the app\'s own location)')
/** Explicit international desktop auth-file path (shared by the plugin schema and its section). */
const AUTH_FILE_AI_FIELD = z.string().description('WorkBuddy AI desktop auth file (defaults to the app\'s own location)')
/** Probe authorization (shared by the plugin schema and the CN section). */
const PROBE_CONSENT_FIELD = z.boolean().default(false)
  .description('Authorize reasoning-effort probes (each probe sends real requests that may consume credit)')
const MAXIMUM_CONTEXT_WINDOW_FIELD = z.boolean().default(true).volatile()
  .description('Use the largest context window declared by WorkBuddy AI when alternatives are available (on by default)')
/**
 * Automatic account switching, off by default.
 *
 * Lives in the CN section only, like `probeConsent`: it is this fork's own
 * feature rather than an upstream one, and putting it in both sections would
 * register a second namespace entry for a setting `merged()` collapses to one
 * value anyway — two controls writing one field is how a UI starts lying about
 * its own state.
 */
const AUTO_SWITCH_FIELD = z.boolean().default(false).volatile()
  .description('Move to another parked account automatically when the served one runs low on credit')
/** The remaining-credit floor for {@link AUTO_SWITCH_FIELD}, in upstream credit units. */
const AUTO_SWITCH_THRESHOLD_FIELD = z.number().default(AUTO_SWITCH_DEFAULT_THRESHOLD).volatile()
  .description('Switch away when the served account\'s remaining credit is at or below this value')
/** Daily automatic check-in, off by default because it performs a write without a click. */
const AUTO_CHECKIN_FIELD = z.boolean().default(false).volatile()
  .description('Run daily check-in automatically once per day for the signed-in and parked accounts (off by default)')

/**
 * Read a boolean preference off a resolved Config. Fields marked `.volatile()`
 * materialize as cosmokit volatile containers (`{ get() }`) so the host can
 * live-update them without remounting the plugin; plain hosts and values set
 * through this plugin are plain booleans. Both spellings answer here.
 */
function plainConfigBoolean(value: unknown): boolean | undefined {
  if (value !== null && typeof value === 'object' && typeof (value as { get?: unknown }).get === 'function') {
    return plainConfigBoolean((value as { get: () => unknown }).get())
  }
  return value === undefined ? undefined : value === true
}

/** Number counterpart of {@link plainConfigBoolean}, for volatile numeric fields. */
function plainConfigNumber(value: unknown): number | undefined {
  if (value !== null && typeof value === 'object' && typeof (value as { get?: unknown }).get === 'function') {
    return plainConfigNumber((value as { get: () => unknown }).get())
  }
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/** Unwrap every volatile container on a resolved Config into plain values. */
function plainConfigOf(config: Config): Config {
  const next: Config = { ...config }
  const maxWindow = plainConfigBoolean(config.useMaximumContextWindow)
  if (maxWindow !== undefined) next.useMaximumContextWindow = maxWindow
  const autoSwitch = plainConfigBoolean(config.autoSwitchAccount)
  if (autoSwitch !== undefined) next.autoSwitchAccount = autoSwitch
  const threshold = plainConfigNumber(config.autoSwitchThreshold)
  if (threshold !== undefined) next.autoSwitchThreshold = threshold
  const autoCheckin = plainConfigBoolean(config.autoCheckin)
  if (autoCheckin !== undefined) next.autoCheckin = autoCheckin
  return next
}

// The schema's output carries volatile containers for the live-editable
// fields; the public Config type keeps plain values because every reader
// unwraps through plainConfigOf / plainConfigBoolean / plainConfigNumber.
export const Config: z<Config> = z.object({
  authFile: AUTH_FILE_FIELD,
  authFileAI: AUTH_FILE_AI_FIELD,
  probeConsent: PROBE_CONSENT_FIELD,
  useMaximumContextWindow: MAXIMUM_CONTEXT_WINDOW_FIELD,
  autoSwitchAccount: AUTO_SWITCH_FIELD,
  autoSwitchThreshold: AUTO_SWITCH_THRESHOLD_FIELD,
  autoCheckin: AUTO_CHECKIN_FIELD,
}) as unknown as z<Config>

/**
 * The CN side's settings section: only the fields that side edits.
 *
 * The section's namespace is what serves these fields to `settings.yaml` and
 * the TUI `/settings`, and it keeps them apart from the international side's.
 * `probeConsent` lives here because it predates the second variant; it gates no
 * current code path (only manual, per-click-confirmed probes run), so it is left
 * where existing users set it rather than moved and re-asked.
 */
const CN_SECTION: z<Config> = z.object({
  authFile: AUTH_FILE_FIELD,
  probeConsent: PROBE_CONSENT_FIELD,
  autoSwitchAccount: AUTO_SWITCH_FIELD,
  autoSwitchThreshold: AUTO_SWITCH_THRESHOLD_FIELD,
}) as unknown as z<Config>

/** The international card's settings section and its context-window preference. */
const AI_SECTION: z<Config> = z.object({
  authFileAI: AUTH_FILE_AI_FIELD,
  useMaximumContextWindow: MAXIMUM_CONTEXT_WINDOW_FIELD,
  autoCheckin: AUTO_CHECKIN_FIELD,
}) as unknown as z<Config>

/** One variant's live runtime, assembled by {@link createVariantRuntime}. */
interface VariantRuntime {
  variant: WorkBuddyVariant
  store: WorkBuddyCredentialStore
  client: WorkBuddyUpstreamClient
  catalog: WorkBuddyCatalog
  probeStore: WorkBuddyProbeStore
  probeService: WorkBuddyProbeService
  /**
   * The last catalogs that loaded, keyed by account.
   *
   * Sits between the live fetch and the built-in roster in the degradation
   * order: a restart, or a fetch that fails while offline, serves what this
   * account was last actually shown instead of the one-off snapshot compiled
   * into the plugin.
   */
  savedCatalogs: WorkBuddyCatalogStore
  /**
   * This variant's per-account hidden-model preferences (issue #36). One file
   * per variant, keyed by account: a model id one account hid never hides for
   * another, and switching accounts switches the whole list in one read.
   */
  visibilityStore: WorkBuddyVisibilityStore
  /**
   * This variant's recorded quota refusals, keyed by account.
   *
   * Written from the shim, where the upstream's `hard_credit` answer is
   * observed, and read by the status route so the card can mark an account that
   * has run dry. One file per variant: the two products bill separately, so a
   * CN account's exhaustion says nothing about an international one.
   */
  quotaStore: WorkBuddyQuotaStore
  /**
   * The on-demand quota sweep over every parked account.
   *
   * Constructed per variant because each variant bills against a different
   * upstream: an exhaustion observed on the CN endpoint must never mark a
   * parked international account as spent, nor the reverse.
   */
  quotaCheckService: WorkBuddyQuotaCheckService
  /**
   * The daily check-in sweep over the effective account and parked accounts.
   *
   * Per variant because the two endpoints answer different status documents
   * (CN `checkin-status` vs international `checkin-activity-status`) and run
   * separate reward activities: a CN claim says nothing about an international
   * account's day. Undefined on a host without a slot store, which is the
   * capability signal the card keys its controls on.
   */
  checkinService: WorkBuddyCheckinService
  /** Persistent record store backing today's check-in markers and last sweep. */
  checkinStore: WorkBuddyCheckinStore
  /**
   * Automatic switching between this variant's parked accounts.
   *
   * Per variant for the same reason every other per-variant store is: the two
   * products bill against separate upstreams, so a threshold reached on one is
   * not a reason to move the other. Undefined on a host without a slot store —
   * with nothing parked there is nothing to switch to.
   */
  autoSwitchService: WorkBuddyAutoSwitchService | undefined
  /**
   * This variant's parked accounts, or undefined on a host without a slot
   * store (the credential store has none). Read per call, so a capture or
   * switch changes what the card lists without rebuilding the runtime.
   */
  accountStore: WorkBuddyAccountStore | undefined
  /**
   * The visibility account key currently in effect (`uid:enterpriseId`), or
   * undefined when signed out or the credential carries no uid. Read per call,
   * so an account switch changes the answer without rebuilding anything.
   */
  account: () => string | undefined
  /** The static roster this variant falls back to. */
  fallback: readonly WorkBuddyModelInfo[]
  /**
   * Where the served models came from, in degradation order:
   * `live` (fetched now) → `saved` (this account's last successful fetch) →
   * `fallback` (the roster compiled into the plugin).
   */
  catalogSource: 'live' | 'saved' | 'fallback'
  /** When the served catalog was fetched, for `live` and `saved`. */
  catalogFetchedAtMs: number | undefined
  /** Why the last catalog attempt failed, when it did. */
  catalogError: string | undefined
  /** When the last catalog attempt started, for the retry backoff. */
  lastFetchAtMs: number
  /**
   * Bumped whenever this variant's catalog generation changes — an account
   * switch, a sign-out, or a new fetch superseding an older one. A request
   * carries the generation it started under and refuses to write back if the
   * generation has moved on, so a slow answer can never resurrect data the
   * plugin has since decided to drop (spec §5: late responses are discarded).
   */
  catalogGeneration: number
  /**
   * The in-flight catalog fetch, scoped to the identity and generation it began
   * under. A caller may only join the same scope; an account change cancels the
   * old request and immediately starts one for the newly adopted account.
   */
  inflightFetch: CatalogFetch | undefined
  /** Notify the model directory that this variant's answers changed. */
  invalidate: () => void
  /** Whether the provider registered successfully. */
  registered: boolean
}

/** One catalog request plus the identity state it is allowed to update. */
interface CatalogFetch {
  identity: string
  generation: number
  controller: AbortController
  promise: Promise<void>
}

/** Stable identity key used by credentials, probe records, and catalog entries. */
function credentialIdentity(credential: Pick<WorkBuddyCredential, 'uid' | 'enterpriseId'>): string {
  return `${credential.uid}:${credential.enterpriseId ?? ''}`
}

/**
 * The account key model-visibility preferences are stored under: the stable
 * identity, but only when it carries a uid.
 *
 * A credential whose desktop document carried no `account.uid` normalizes to
 * an empty string; keying preferences on the resulting `":enterpriseId"` would
 * silently share one bucket between every such account. Those accounts get no
 * per-account preferences at all — everything stays visible and the control
 * route explains the refusal — which is the only honest degradation: it never
 * applies one account's hidden list to another.
 */
export function visibilityAccountOf(credential: Pick<WorkBuddyCredential, 'uid' | 'enterpriseId'>): string | undefined {
  return credential.uid === '' ? undefined : credentialIdentity(credential)
}

/**
 * Default hidden ids for a variant: the CN variant evaluates the catalog alone
 * (failing open); the international variant passes the known 0.11 reference so
 * a live catalog without a priced DeepSeek row still hides expensive models.
 */
function defaultHiddenFor(runtime: VariantRuntime): readonly string[] {
  return defaultHiddenModelIds(
    runtime.catalog.current(),
    runtime.variant.region === 'global' ? FALLBACK_DEEPSEEK_REFERENCE_RATE : undefined,
  )
}

/**
 * Model ids hidden from the picker for one account: its own saved list once
 * it has one (even an explicit empty list), otherwise the default policy
 * evaluated against the catalog currently being served.
 */
function effectiveHiddenModels(runtime: VariantRuntime, account: string): readonly string[] {
  return runtime.visibilityStore.has(account)
    ? runtime.visibilityStore.disabled(account)
    : defaultHiddenFor(runtime)
}

/** Read the configured explicit auth-file path for one variant. */
function configuredAuthFile(config: Config, variant: WorkBuddyVariant): string | undefined {
  return variant.id === CN_VARIANT.id ? config.authFile : config.authFileAI
}

/**
 * The static catalog a variant serves before its first successful fetch.
 *
 * Each variant has its own roster: the two endpoints share several model ids
 * but not their billing, context windows, or reasoning sets, so one shared
 * fallback would misdescribe whichever variant it was not captured from.
 */
function fallbackFor(variant: WorkBuddyVariant): readonly WorkBuddyModelInfo[] {
  return variant.id === CN_VARIANT.id ? FALLBACK_WORKBUDDY_MODELS : FALLBACK_WORKBUDDY_AI_MODELS
}

/** Build one variant's stores and probe state. */
function createVariantRuntime(
  config: Config,
  variant: WorkBuddyVariant,
  current: () => Config,
  identityOf: (variantId: string) => string | undefined,
  accountOf: (variantId: string) => string | undefined,
  keyProvider: WorkBuddyStoreOptions['keyProvider'],
): VariantRuntime {
  const client = new WorkBuddyUpstreamClient()
  const configured = configuredAuthFile(config, variant)
  const store = new WorkBuddyCredentialStore({
    variant,
    ...configured === undefined ? {} : { desktopPath: configured },
    ...keyProvider === undefined ? {} : { keyProvider },
    refresh: credential => client.refreshToken(credential),
  })
  const fallback = fallbackFor(variant)
  const catalog = new WorkBuddyCatalog(fallback)
  if (variant.id !== CN_VARIANT.id) catalog.setUseMaximumContextWindow(plainConfigBoolean(config.useMaximumContextWindow) === true)
  // Start hidden: a variant must serve no models until an account has actually
  // been adopted, so a signed-out variant is empty rather than showing a roster
  // whose models could only fail. `adoptIdentity` is what reveals it, and it
  // treats "never seen, still signed out" as no change — which is only correct
  // if the pre-adoption state is already hidden.
  catalog.setVisible(false)
  const probeStore = new WorkBuddyProbeStore({
    pluginVersion: WORKBUDDY_CONNECT_VERSION,
    path: workbuddyProbePath(variant.probeFilename),
  })
  // One file per variant, for the same reason the probe records are split: the
  // two endpoints disagree about rates and windows for shared model ids, so a
  // saved CN roster must never be served as an international one.
  const savedCatalogs = new WorkBuddyCatalogStore(
    workbuddyCatalogPath(variant.catalogFilename),
  )
  const visibilityStore = new WorkBuddyVisibilityStore(
    workbuddyVisibilityPath(variant.visibilityFilename),
  )
  const quotaStore = new WorkBuddyQuotaStore(
    workbuddyQuotaPath(variant.quotaFilename),
  )
  const quotaCheckStore = new WorkBuddyQuotaCheckStore(
    workbuddyQuotaCheckPath(variant.quotaCheckFilename),
  )
  const quotaCheckService = new WorkBuddyQuotaCheckService({
    accounts: store.accountStore(),
    quota: quotaStore,
    checks: quotaCheckStore,
    // Reuses the reasoning-effort probe's sender: it already builds the exact
    // minimal request (streaming, `max_tokens: 1`, correct per-region identity
    // headers) and stops at the first event, and it takes the credential as a
    // parameter — which is what lets one sweep test accounts other than the
    // one currently being served.
    send: (credential, model, signal) => client.probeEffort(credential, model, undefined, signal),
  })
  const probeService = new WorkBuddyProbeService({
    store: probeStore,
    catalog,
    credentials: store,
    client,
    // The two endpoints answer a rejected effort with different codes; each
    // runtime reads only the vocabulary measured on its own endpoint.
    region: variant.id === CN_VARIANT.id ? 'cn' : 'global',
    consent: () => current().probeConsent === true,
    // Observations are per account: the service reads and writes its records
    // against this identity, so one account's detected levels never answer for
    // another's, and an in-flight sweep cannot store under a new account.
    account: () => identityOf(variant.id),
  })
  // Daily check-in covers the effective account (even with no parked slots)
  // plus every other parked slot, deduplicated by account identity.
  const accountStore = store.accountStore()
  const checkinStore = new WorkBuddyCheckinStore({
    path: workbuddyCheckinPath(variant.checkinFilename),
  })
  const resolveCheckinTargets = async (): Promise<WorkBuddyCheckinTarget[]> => {
    const targets: WorkBuddyCheckinTarget[] = []
    const seenAccounts = new Set<string>()
    const seenSlotIds = new Set<string>()
    const pushSlot = (slot: { id: string, label?: string, credential: WorkBuddyCredential }): void => {
      if (seenSlotIds.has(slot.id)) return
      const accountKey = credentialIdentity(slot.credential)
      if (accountKey !== ':' && seenAccounts.has(accountKey)) return
      seenSlotIds.add(slot.id)
      if (accountKey !== ':') seenAccounts.add(accountKey)
      targets.push({
        id: slot.id,
        accountKey,
        ...(slot.label !== undefined ? { label: slot.label } : {}),
        credential: slot.credential,
        slotId: slot.id,
      })
    }
    if (accountStore !== undefined) {
      const activeSlotId = await accountStore.activeId().catch(() => undefined)
      const slots = await accountStore.list().catch(() => [])
      const active = slots.find(slot => slot.id === activeSlotId)
      if (active !== undefined) pushSlot(active)
      for (const slot of slots) {
        if (slot.id !== activeSlotId) pushSlot(slot)
      }
    }
    // Desktop sign-in (never the active slot's copy), so slot mode and single-
    // account mode both reach the app account that isn't parked, deduplicated.
    try {
      const desktopOrCurrent = (await store.desktopCredential()) ?? (await store.current())
      if (desktopOrCurrent === undefined) return targets
      const accountKey = credentialIdentity(desktopOrCurrent)
      if (accountKey === ':' || !seenAccounts.has(accountKey)) {
        if (accountKey !== ':') seenAccounts.add(accountKey)
        targets.push({
          id: `desktop-${slotIdForUid(desktopOrCurrent.uid || accountKey)}`,
          accountKey,
          ...(desktopOrCurrent.nickname !== undefined ? { label: desktopOrCurrent.nickname } : {}),
          credential: desktopOrCurrent,
          desktop: true,
        })
      }
    } catch {
      // No desktop sign-in: the parked targets above still check in.
    }
    return targets
  }
  const checkinService = new WorkBuddyCheckinService({
    resolveTargets: resolveCheckinTargets,
    resolveCredential: target => {
      return store.resolveStored(target.credential)
    },
    refreshCredential: target => {
      return store.refreshStoredForce(target.credential)
    },
    region: variant.id === CN_VARIANT.id ? 'cn' : 'global',
    records: checkinStore,
    lockPath: workbuddyCheckinPath(`${variant.checkinFilename ?? '.workbuddy-checkin.json'}.sweep-lock`),
  })
  // Automatic switching over the same slots. Built on the *billing* reader,
  // not on the probe sender above: `fetchCredits` answers "how much is left"
  // for any credential for free, which is what makes a scheduled sweep
  // affordable — a sweep built on `probeEffort` would spend one real request
  // per account every time it ran.
  //
  // `onChange` is bound at start time, because it needs `adoptIdentity` and
  // therefore the running plugin's state; until then a switch still lands on
  // disk, which is the part that must never be optional.
  const autoSwitchService = accountStore === undefined
    ? undefined
    : new WorkBuddyAutoSwitchService({
        accounts: accountStore,
        readCredits: credential => client.fetchCredits(credential),
        resolveCredential: credential => store.resolveStored(credential),
        refreshCredential: credential => store.refreshStoredForce(credential),
        quota: quotaStore,
        region: variant.id === CN_VARIANT.id ? 'cn' : 'global',
        // Read per sweep, so a settings change applies without a restart.
        enabled: () => plainConfigBoolean(current().autoSwitchAccount) === true,
        threshold: () => plainConfigNumber(current().autoSwitchThreshold) ?? AUTO_SWITCH_DEFAULT_THRESHOLD,
        // The plugin's own logger is only available once a context is being
        // started, and this runtime is built before that. `console.warn` is the
        // honest fallback: a diagnostic that reaches the host log is better than
        // one silently dropped, and every message passed here is already
        // sanitised of token material by the service.
        logger: { warn: (...args: unknown[]) => { console.warn(...args) } },
      })
  return {
    variant,
    store,
    // The credential store owns the slot store, so the card's switcher and the
    // resolution path can never disagree about which accounts exist.
    accountStore: store.accountStore(),
    client,
    catalog,
    probeStore,
    probeService,
    savedCatalogs,
    visibilityStore,
    quotaStore,
    quotaCheckService,
    checkinService,
    checkinStore,
    autoSwitchService,
    account: () => accountOf(variant.id),
    fallback,
    catalogSource: 'fallback',
    catalogFetchedAtMs: undefined,
    catalogError: undefined,
    lastFetchAtMs: 0,
    catalogGeneration: 0,
    inflightFetch: undefined,
    invalidate: () => {},
    registered: false,
  }
}

/**
 * The automatic-switch section.
 *
 * Unlike the quota and check-in sections this one is returned even before the
 * first sweep: the enable toggle and the threshold are configuration, and a
 * user who has just turned the feature on needs to see that acknowledged rather
 * than an absent section that reads as "unsupported".
 */
function autoSwitchSection(runtime: VariantRuntime, config: Config): WorkBuddyWebAutoSwitchSection | undefined {
  const service = runtime.autoSwitchService
  if (service === undefined) return undefined
  const last = service.lastOutcome()
  const record = service.lastSwitchRecord()
  const decision = last?.decision
  return {
    enabled: plainConfigBoolean(config.autoSwitchAccount) === true,
    threshold: plainConfigNumber(config.autoSwitchThreshold) ?? AUTO_SWITCH_DEFAULT_THRESHOLD,
    cooldownMs: AUTO_SWITCH_DEFAULT_COOLDOWN_MS,
    running: service.isRunning(),
    checkedAt: last?.checkedAtMs ?? 0,
    rows: (last?.rows ?? []).map(row => ({
      id: row.id,
      ...row.label === undefined ? {} : { label: row.label },
      active: row.active,
      ...row.remaining === undefined ? {} : { remaining: row.remaining },
      ...row.unlimited === true ? { unlimited: true } : {},
      ...row.error === undefined ? {} : { error: row.error },
    })),
    // A decided-but-failed switch reports its error beside the decision, so the
    // card can say "tried and could not" rather than "did nothing".
    ...decision?.action === 'switch' ? { moveReason: decision.reason } : {},
    ...decision?.action === 'stay' ? { stayReason: decision.reason } : {},
    ...last?.switched === true && last.decision.action === 'switch' ? { movedTo: last.decision.targetId } : {},
    ...record === undefined ? {} : { movedFrom: record.fromId, lastSwitchAt: record.atMs },
    ...last?.switchError === undefined ? {} : { switchError: last.switchError },
    switchCount: service.totalSwitches(),
  }
}

/** The catalog provenance the card displays. */
function catalogSection(runtime: VariantRuntime): WorkBuddyWebCatalog {  const fetch = runtime.client.lastCatalog
  return {
    // The source is what the models on screen actually came from, so the card
    // can distinguish a fresh fetch from a saved one from the built-in roster —
    // "stale" and "offline" are different problems for the user.
    source: runtime.catalogSource,
    // The served catalog's own fetch time, which for a saved list is when it
    // was fetched, not when the process started.
    ...runtime.catalogFetchedAtMs === undefined ? {} : { fetchedAt: runtime.catalogFetchedAtMs },
    ...fetch?.appVersion === undefined ? {} : { appVersion: fetch.appVersion.version },
    ...runtime.catalogError === undefined ? {} : { error: runtime.catalogError },
  }
}

/**
 * The on-demand quota-check section, or undefined before any sweep has run.
 *
 * `undefined` rather than an empty result list on purpose: the card must be
 * able to tell "this capability has never been exercised" from "it ran and
 * found nothing", and an empty list would read as the latter — a clean bill
 * of health the plugin has not actually earned.
 */
function quotaCheckSection(runtime: VariantRuntime): WorkBuddyWebQuotaCheckSection | undefined {
  const last = runtime.quotaCheckService.lastOutcome()
  if (last === undefined && !runtime.quotaCheckService.isRunning()) return undefined
  return {
    model: last?.model ?? QUOTA_CHECK_MODEL,
    checkedAt: last?.checkedAt ?? 0,
    running: runtime.quotaCheckService.isRunning(),
    results: (last?.results ?? []).map(result => ({
      id: result.id,
      ...result.label === undefined ? {} : { label: result.label },
      state: result.state,
      status: result.status,
      ...result.reason === undefined ? {} : { reason: result.reason },
      checkedAt: last?.checkedAt ?? 0,
    })),
  }
}

/**
 * The daily check-in section, or undefined before any sweep has run.
 *
 * Same rule as the quota section: `undefined` means "never exercised", which is
 * a different statement from "ran and found nothing to claim", and the card
 * must be able to tell them apart before it offers a control that spends a
 * request per parked account.
 */
function checkinSection(runtime: VariantRuntime, config: Config, settingsAvailable: boolean): WorkBuddyWebCheckinSection {
  const service = runtime.checkinService
  const last = service.lastOutcome()
  const isRunning = service.isRunning()
  return {
    checkedAt: last?.checkedAtMs ?? 0,
    ...(last?.trigger !== undefined ? { trigger: last.trigger } : {}),
    running: isRunning,
    rows: (last?.rows ?? []).map(row => ({
      id: row.id,
      accountKey: row.accountKey,
      ...row.label === undefined ? {} : { label: row.label },
      status: row.status,
      outcome: row.outcome,
      ...row.credit === undefined ? {} : { credit: row.credit },
      ...row.dailyCredit === undefined ? {} : { dailyCredit: row.dailyCredit },
      ...row.streakDays === undefined ? {} : { streakDays: row.streakDays },
      ...row.reason === undefined ? {} : { reason: row.reason },
    })),
    ...(settingsAvailable
      ? { autoEnabled: plainConfigBoolean(config.autoCheckin) === true }
      : {}),
  }
}

/**
 * Whether a model can be probed by hand: it reasons and the upstream declares
 * no effort set for it.
 *
 * Deliberately *not* filtered by whether a result already exists. Dropping a
 * model once it has been detected made the list shrink with use, so
 * re-detecting one model — after an upstream change, say — meant clearing every
 * other result first. The list stays stable and the card marks which entries
 * already have an answer.
 */
function isProbeCandidate(info: WorkBuddyModelInfo): boolean {
  if (info.reasoning?.supports !== true) return false
  return (info.reasoning.supportedEfforts?.length ?? 0) === 0
}

/** Compact probe state for one card: consent, candidates, observations. */
function probeSection(runtime: VariantRuntime, consent: boolean): WorkBuddyWebProbeSection {
  const models = runtime.catalog.current()
  // Read results through the *same* judgement the adapter uses, rather than
  // straight from the store. A raw record can be stale in ways the adapter
  // already discounts — its catalog row changed, it aged past the TTL, or the
  // upstream has since declared an effort set (which always wins) — and showing
  // one would have the card promise levels the model picker does not offer. A
  // model the upstream dropped leaves the catalog entirely, so it drops out
  // here too.
  const results = models.flatMap(info => {
    const record = runtime.probeService.recordFor(info.id)
    if (record === undefined) return []
    return [{
      id: info.id,
      name: info.name,
      validation: record.validation,
      efforts: record.efforts,
      probedAt: record.probedAtMs,
    }]
  })
  return {
    consent,
    running: runtime.probeService.isRunning(),
    candidates: models.filter(isProbeCandidate).map(info => info.id),
    // Newest first: a detection the user just ran belongs at the top, not
    // appended below every earlier one.
    results: newestFirst(results),
  }
}

/**
 * Start one variant: its loopback endpoint, provider registration, and
 * configuration-card wiring.
 *
 * Registration waits for the shim to hold a port, because the provider's
 * models read the shim origin at construction time. A failure here is
 * contained to this variant: the caller logs it and the other keeps working.
 *
 * @returns whether the provider registered.
 */
async function startVariant(ctx: Context, runtime: VariantRuntime): Promise<boolean> {
  const { variant, store, client, catalog, probeService } = runtime
  const shim = createWorkBuddyShim({
    store,
    client,
    catalog,
    logger: ctx.logger,
    // Quota refusals are observed here, at the one place an upstream chat
    // answer is actually seen, and recorded against the account that earned
    // them. The parked accounts ride along so an exhaustion refusal can name a
    // concrete alternative rather than only describing the workflow.
    quota: runtime.quotaStore,
    ...runtime.accountStore === undefined ? {} : { accounts: runtime.accountStore },
    // The second trigger. The balance sweep runs on a timer and can be minutes
    // stale; a `hard_credit` answer is the earliest honest evidence that this
    // account cannot serve, so it is acted on immediately rather than waiting
    // for the next sweep. Fire-and-forget: the refusal below is what the user
    // is blocked on, and a switch landing just after it still fixes every later
    // request.
    ...runtime.autoSwitchService === undefined ? {} : {
      onCreditRefusal: (account: string | undefined) => {
        void runtime.autoSwitchService?.onRefusal(account).catch(() => {
          // `onRefusal` already absorbs its own failures; this guard exists so a
          // future edit cannot start producing unhandled rejections on the chat
          // path, where nothing would ever observe them.
        })
      },
    },
  })
  try {
    await shim.ready
  } catch (error: unknown) {
    ctx.logger.error(`dsh-workbuddy-connect: ${variant.displayName} loopback endpoint failed to start`, error)
    return false
  }

  try {
    // Constructed only once the listener holds a port: the provider's models
    // read the shim origin at construction time.
    const workbuddy = createWorkBuddyAdapter({
      providerId: variant.id,
      displayName: variant.displayName,
      // From the variant descriptor, never inferred: it selects the CN-only
      // `onlyReasoning` rule that keeps an always-failing `off` out of the
      // picker (#87).
      region: variant.region,
      shim,
      store,
      catalog,
      resolveAttachments: () => ctx.get('attachments'),
      resolveImageAccess: (attachments, ref) => resolveImageAttachmentAccess(
        attachments,
        hostPath => ctx.get('fs')?.processPathFromHostPath(hostPath),
        ref,
      ),
      observe: modelId => probeService.recordFor(modelId),
      // Hidden ids resolve per read from the store by the *current* account:
      // an account switch or a toggle changes the answer after the next
      // invalidate, and a signed-out or uid-less variant hides nothing.
      hidden: () => {
        const account = runtime.account()
        return account === undefined ? [] : effectiveHiddenModels(runtime, account)
      },
    })
    runtime.invalidate = () => {
      workbuddy.invalidate()
      ctx.emit('llm/adapters-updated')
    }

    // Only the adapter registers. The plugin deliberately contributes NO
    // `registerConfigurableProviders` directory entry — on either DSH
    // generation: the Models settings page (present since 0.1.2, joining the
    // same way on 0.1.5 and 0.1.6) builds its rows from that registration, so
    // omitting it keeps the WorkBuddy providers off that page (its editor has
    // no fields to offer them) while the adapter keeps serving models and the
    // sections keep serving `settings.yaml` and the TUI. A live route with no
    // directory entry joins with an empty `settingsNs`, which every page reads
    // as unconfigured and does not render. Nothing else consumes the
    // directory: the model picker's group headings come from the adapter's own
    // provider metadata and catalog, and `/model` resolves through the
    // adapter, so both are unaffected.
    const releaseAdapter = ctx.llm.registerAdapter([variant.id], workbuddy.adapter)
    try {
      ctx.effect(() => () => {
        releaseAdapter()
        void shim.close()
      })
    } catch {
      // `ctx.effect` throws when the context is already disposed, so the
      // disposer it would have registered never runs: release this variant's
      // own registration (and its shim) here instead.
      releaseAdapter()
      void shim.close()
    }
    runtime.registered = true
    return true
  } catch (error: unknown) {
    ctx.logger.error(`dsh-workbuddy-connect: ${variant.displayName} provider registration failed`, error)
    void shim.close()
    return false
  }
}

/**
 * Start both variants: their loopback endpoints, the `workbuddy` and
 * `workbuddy-ai` providers, their configuration cards, and their
 * credential-driven catalog lifecycles.
 *
 * Each variant registers unconditionally; what varies is whether its catalog is
 * *visible*. An empty catalog is how DSH hides a model group (the host filters
 * out groups with no models), which keeps a sign-in that happens after startup
 * working without re-registering the provider.
 */
export function apply(ctx: Context, config: Config): void {
  // Report a shadowed pi-ai copy once, at load. See pi-ai-guard.ts: the plugin
  // still runs, but a mismatched generation otherwise surfaces only as an
  // opaque PI_AI_ERROR on the first request (issue #92).
  const piAiWarning = piAiVersionWarning()
  if (piAiWarning !== undefined) ctx.logger.warn(`dsh-workbuddy-connect: ${piAiWarning}`)

  // Live configuration source: starts as the applied config and is replaced by
  // the settings section's source once one is installed, so edits reach the
  // probe consent gate without a restart.
  let current = (): Config => plainConfigOf(config)

  /** Timers and in-flight work belonging to this plugin instance. */
  let stopped = false
  const timers: NodeJS.Timeout[] = []
  /**
   * The account identity each variant last published a catalog for. Keeps a
   * same-identity token rotation from re-fetching, and lets a late response
   * from a previous identity be discarded instead of overwriting a newer one.
   */
  const lastIdentities = new Map<string, string>()
  /**
   * The visibility account key each variant last adopted, parallel to
   * {@link lastIdentities}: same credential, second key — undefined both when
   * signed out and when the credential carried no uid, which is exactly the
   * case that must not fall back to a shared preference bucket.
   */
  const lastAccounts = new Map<string, string>()

  // One at-rest key provider per variant, built by the shared helper the CLI
  // entry uses too. Product identity (env var, bundle id, registry name, exe
  // basename) lives on the variant's electron profile, so each provider can
  // only ever resolve — and execute — its own product's Electron: the two apps
  // currently seal credentials under the same at-rest key on a machine, but
  // that coincidence is never relied on. Discovery is platform-gated (macOS
  // and Windows for both products, Linux none); an explicit per-product env
  // var stays authoritative and never falls back.
  const atRestKeysFor = (variant: WorkBuddyVariant): WorkBuddyAtRestKeyProvider => atRestKeyProviderFor(variant)
  const runtimes = WORKBUDDY_VARIANTS.map(variant => createVariantRuntime(
    config,
    variant,
    () => current(),
    id => lastIdentities.get(id),
    id => lastAccounts.get(id),
    atRestKeysFor(variant),
  ))

  // Same-origin routes backing each Plugin-configuration card; the webServer
  // service is optional (a headless profile serves no browser).
  const probeKey = createProbeKey()
  /**
   * Whether the desktop app currently holds a sign-in that `capture` could
   * archive, plus why not when it does not.
   *
   * Answered as a doctor-style probe rather than by throwing: the card needs
   * to *disable* the capture control and say which app to sign into, and a
   * sign-out is an ordinary state, not a failure of the status document.
   */
  const captureAvailability = async (): Promise<{ ok: boolean, hint?: string }> => {
    // Any one variant's store can answer this: the question is whether the
    // desktop app has a readable credential at all, and both variants read the
    // same shared auth directory with per-variant filenames.
    for (const runtime of runtimes) {
      try {
        if (await runtime.store.desktopCredential() !== undefined) return { ok: true }
      } catch (error: unknown) {
        // A region mismatch or an unreadable file is exactly the case the hint
        // has to explain; keep going in case the other product is fine.
        const message = error instanceof Error ? error.message : String(error)
        if (runtimes.length === 1) return { ok: false, hint: message.slice(0, 300) }
      }
    }
    return {
      ok: false,
      hint: `Sign in once in the ${runtimes[0]?.variant.appName ?? 'WorkBuddy'} desktop app, then capture the account.`,
    }
  }
  let setMaximumContextWindow: ((enabled: boolean) => Promise<{ state: string; reason?: string }>) | undefined
  /**
   * Persists the automatic-switch preference, installed with the settings
   * sections below. Undefined while no settings service exists, in which case
   * the card's toggle reports "settings are unavailable" rather than silently
   * accepting a click that would not survive a restart.
   */
  let setAutoSwitchPreference: (enabled: boolean, threshold?: number) => Promise<void> = async () => {
    throw new Error('settings are unavailable')
  }
  let setAutoCheckinPreference: (enabled: boolean) => Promise<void> = async () => {
    throw new Error('settings are unavailable')
  }
  /**
   * Whether this host's settings service carries the 0.1.2-era section API.
   * Decided once, inside the `settings` inject: DSH 0.1.7 removed
   * `installSection` (and `update`) with no replacement this plugin can drive.
   * The maximum-context getter answers `undefined` while this is false, and a
   * status document without the field is what keeps the card from rendering a
   * checkbox that could not be saved.
   */
  let legacySettingsAvailable = false
  /**
   * Whether the modern DSH 0.2.x SettingsForms service carries this plugin's
   * live-editable preference and can persist writes. Set by the `settings`
   * inject below; the maximum-context getter answers `undefined` until either
   * settings generation is available.
   */
  let settingsAvailable = false
  /**
   * Point a variant at an account identity, invalidating whatever the previous
   * one left behind.
   *
   * One helper for all four transitions (sweep sign-in, sweep sign-out, manual
   * refresh, manual refresh sign-out) because each of them used to do its own
   * partial version, and the manual path forgot pieces the sweep did. Every
   * transition bumps {@link VariantRuntime.catalogGeneration}, which is what
   * makes an in-flight request from before the change refuse to write back.
   *
   * Probe observations are kept across an account change: the store nests them
   * per account, so the departing account's records simply stop being served
   * (every read is account-scoped) and are found intact if that account
   * returns. The "signed out, then in as someone else" sequence that used to
   * look like a first sighting is still safe — a record only ever answers for
   * the account stamped on it, so the new account inherits nothing. Visibility
   * preferences are kept for the same reason, and read through the new
   * account's key immediately: the picker re-lists after the invalidate below
   * and a returning account finds its own hidden list back in force.
   *
   * @param identity - the account now in effect, or `undefined` when signed out.
   * @param account - the visibility key for that same credential (`undefined`
   * also when the credential carries no uid); stored alongside the identity so
   * preference reads never guess it from the identity string.
   */
  const adoptIdentity = (runtime: VariantRuntime, identity: string | undefined, account: string | undefined): void => {
    const id = runtime.variant.id
    const known = lastIdentities.get(id)
    if (known === identity) return
    const hadCredential = known !== undefined
    if (identity === undefined) lastIdentities.delete(id)
    else lastIdentities.set(id, identity)
    if (account === undefined) lastAccounts.delete(id)
    else lastAccounts.set(id, account)
    // Any change of identity invalidates in-flight work and the catalog it was
    // serving; recorded probe answers stay on disk, keyed by account and
    // re-judged on every read.
    runtime.catalogGeneration += 1
    runtime.inflightFetch?.controller.abort()
    runtime.inflightFetch = undefined
    if (hadCredential && known !== identity) {
      runtime.invalidate()
    }
    if (identity === undefined) {
      // Signed out: hide the group, and drop the models so they are not left
      // registered-but-invisible if visibility ever flips back. The signed-out
      // account's saved catalog is forgotten as well — it is that account's
      // data, and it is keyed by identity so nothing else can serve it, but
      // keeping it would only be useful if that same account returned, and the
      // file is not a place to accumulate departed accounts' catalogs.
      if (known !== undefined) runtime.savedCatalogs.delete(known)
      runtime.catalog.set(runtime.fallback)
      runtime.catalogSource = 'fallback'
      runtime.catalogFetchedAtMs = undefined
      runtime.catalogError = undefined
      if (runtime.catalog.setVisible(false)) runtime.invalidate()
      return
    }
    // Serve this account's best-known catalog until a fetch lands. The saved
    // catalog is preferred over the built-in roster: the roster is a snapshot
    // taken once, while the saved one is what this account (from this source)
    // was actually served. This covers both a switch and a restart — on a
    // restart `hadCredential` is false, and the saved catalog is exactly what
    // stops the group from falling back to the compiled-in list.
    const saved = runtime.savedCatalogs.get(identity)
    if (saved !== undefined) {
      runtime.catalog.set([...saved.models])
      runtime.catalogSource = 'saved'
      runtime.catalogFetchedAtMs = saved.fetchedAtMs
    } else {
      runtime.catalog.set(runtime.fallback)
      runtime.catalogSource = 'fallback'
      runtime.catalogFetchedAtMs = undefined
    }
    runtime.catalogError = undefined
    runtime.catalog.setVisible(true)
    runtime.invalidate()
  }

  ctx.inject(['webServer'], webCtx => {
    // One update route for the whole bundle: it answers this npm package's
    // public version metadata only, so it is per-plugin, not per-variant.
    registerWorkBuddyUpdateRoute(webCtx, { currentVersion: WORKBUDDY_CONNECT_VERSION })
    for (const runtime of runtimes) {
      registerWorkBuddyStatusRoute(webCtx, {
        path: runtime.variant.statusPath,
        store: runtime.store,
        client: runtime.client,
        models: () => runtime.catalog.current(),
        catalog: () => catalogSection(runtime),
        probe: () => probeSection(runtime, current().probeConsent === true),
        probeKey,
        // The full per-account hidden list — stale ids included — so the card's
        // checkboxes answer exactly what the picker filter reads. Absent (and
        // the card renders no controls) when no uid-keyed account is in effect.
        visibility: () => {
          const account = runtime.account()
          return account === undefined
            ? undefined
            : { account, disabled: effectiveHiddenModels(runtime, account) }
        },
        // Parked accounts and the active pointer, so the card can render a
        // switcher without a second request. Absent when this host has no
        // account store; a store with no slots answers an empty list, which is
        // what lets the card offer the first capture. Rows also carry the
        // recorded exhaustion verdict, so an account that has run dry is marked
        // in the list the user switches from.
        accounts: () => workBuddyAccountsSection(runtime.accountStore, captureAvailability, runtime.quotaStore),
        // The sweep's capability signal and its results. Advertised only where
        // there is a slot store to sweep: a host without parked accounts has
        // nothing for the button to act on, so it omits the field and the card
        // renders no button rather than one that can only answer "no accounts".
        ...runtime.accountStore === undefined ? {} : { quotaCheckModel: QUOTA_CHECK_MODEL },
        // Results of the last on-demand sweep, so a reload keeps showing what
        // the user paid a request to learn. Absent until one has run.
        quotaCheck: () => quotaCheckSection(runtime),
        // Daily check-in: presence of the getter is the card's capability
        // signal. It is present only where a sweep could actually run, so a
        // card on a slotless host renders no button rather than one that can
        // only answer "not supported".
        checkin: () => checkinSection(runtime, current(), legacySettingsAvailable || settingsAvailable),
        // Automatic switching: same capability-signal rule, but the section is
        // present even before a sweep because it carries the enable toggle and
        // the threshold. A slotless host omits the getter entirely.
        ...runtime.autoSwitchService === undefined ? {} : { autoSwitch: () => autoSwitchSection(runtime, current()) },
        ...runtime.variant.id === CN_VARIANT.id ? {} : {
          // Presence of this field in the document is the card's capability
          // signal, so the getter answers `undefined` — not merely `false` —
          // on a host that cannot persist the preference. See
          // {@link legacySettingsAvailable} and {@link settingsAvailable}.
          useMaximumContextWindow: () => legacySettingsAvailable || settingsAvailable
            ? plainConfigBoolean(current().useMaximumContextWindow) === true
            : undefined,
        },
      })
      registerWorkBuddyProbeRoute(webCtx, {
        path: runtime.variant.probePath,
        probe: async modelId => {
          // The authenticated manual endpoint is called only after per-model confirmation.
          const result = await runtime.probeService.probe(modelId, true)
          if (result.state === 'ok') runtime.invalidate()
          return result
        },
        clear: () => { runtime.probeStore.clear(); runtime.invalidate() },
        refresh: async () => {
          if (stopped) return { state: 'failed', reason: 'plugin is stopping' }
          // Re-read the credential first: the user pressed this because the list
          // looks wrong, and a sign-in that happened since the last sweep is the
          // common cause. Re-registering is unnecessary — visibility is what
          // changes, and the sweep owns that.
          let credential
          try {
            credential = await runtime.store.current()
          } catch (error: unknown) {
            // A refused credential (wrong region, unreadable file) is a report,
            // not a crash out of the route.
            return {
              state: 'failed',
              reason: error instanceof Error ? error.message.slice(0, 300) : String(error),
            }
          }
          if (credential === undefined) {
            adoptIdentity(runtime, undefined, undefined)
            return { state: 'signed-out' }
          }
          const identity = credentialIdentity(credential)
          // Same transition the sweep performs: a switch reached through the
          // manual path must drop the previous account's data *now*, not when
          // the fetch lands, or a failed fetch leaves those models pickable.
          adoptIdentity(runtime, identity, visibilityAccountOf(credential))
          await fetchCatalog(runtime, identity)
          return runtime.catalogError === undefined
            ? { state: 'refreshed', reason: `${runtime.catalog.current().length} models` }
            : { state: 'failed', reason: runtime.catalogError }
        },
        ...runtime.variant.id === CN_VARIANT.id ? {} : {
          setMaximumContextWindow: async enabled => {
            if (setMaximumContextWindow === undefined) return { state: 'failed', reason: 'settings are unavailable' }
            return setMaximumContextWindow(enabled)
          },
        },
        setModelVisibility: async (modelId, visible, expectedAccount) => {
          // Refused rather than bucketed: a signed-out variant, or a
          // credential with no uid, has no account to key the preference by,
          // and writing it anywhere else would let one account's hidden list
          // answer for another.
          const account = runtime.account()
          if (account === undefined) {
            return { state: 'failed', reason: 'model visibility needs a signed-in account with a stable user id' }
          }
          // Expected-account guard: the card names the account its checkboxes
          // were rendered from. A card still showing account A while the
          // desktop has already switched to B must not land A's toggle in B's
          // bucket — refuse, and the card refreshes into B's own section.
          if (expectedAccount !== account) {
            return { state: 'stale-account', reason: 'the signed-in account changed' }
          }
          try {
            // The first toggle for an account snapshots the default policy
            // into the saved list, so the models it was hiding stay hidden.
            const defaults = runtime.visibilityStore.has(account)
              ? []
              : defaultHiddenFor(runtime)
            runtime.visibilityStore.setVisible(account, modelId, visible, defaults)
          } catch (error: unknown) {
            // A toggle that did not persist must not be reported as saved.
            return { state: 'failed', reason: error instanceof Error ? error.message.slice(0, 300) : String(error) }
          }
          runtime.invalidate()
          return { state: 'updated' }
        },
        checkQuota: async model => {
          // The probe route's own rule, applied here: a model id the live
          // catalog does not list would be refused by the upstream in a way that
          // says nothing about quota — and unlike a probe, that mistake costs
          // one wasted request per parked account, not one. The default target
          // is never gated on the catalog, so the card's button works even
          // before a catalog has been fetched.
          if (model !== undefined && runtime.catalog.current().find(info => info.id === model) === undefined) {
            return { state: 'failed', reason: `unknown model: ${model}` }
          }
          const outcome = await runtime.quotaCheckService.checkAll(model ?? QUOTA_CHECK_MODEL)
          return { state: 'checked', model: outcome.model }
        },
        // Guarded like the quota sweep: every parked account gets one status
        // read and the claimable ones one claim, so this is not a read-only
        // action and stays behind the control route's key and loopback guard.
        checkin: async () => {
          if (stopped) return { state: 'failed', reason: 'plugin is stopping' }
          const sweep = await runtime.checkinService.sweepAll('manual')
          const claimed = sweep.rows.filter(row => row.outcome === 'claimed').length
          const failed = sweep.rows.filter(row => row.outcome === 'failed').length
          return { state: 'checked', reason: `${claimed} claimed, ${failed} failed of ${sweep.rows.length}` }
        },
        setAutoCheckin: async (enabled: boolean) => {
          if (stopped) return { state: 'failed', reason: 'plugin is stopping' }
          try {
            await setAutoCheckinPreference(enabled)
          } catch (error: unknown) {
            return { state: 'failed', reason: error instanceof Error ? error.message.slice(0, 300) : String(error) }
          }
          return { state: 'updated' }
        },
        // Automatic switching: the preference write and a manual sweep. Both are
        // guarded by this route's key for the same reason the accounts route is
        // — either one can change which account pays for the next request.
        ...runtime.autoSwitchService === undefined ? {} : {
          setAutoSwitch: async (enabled: boolean, threshold?: number) => {
            if (stopped) return { state: 'failed', reason: 'plugin is stopping' }
            try {
              await setAutoSwitchPreference(enabled, threshold)
            } catch (error: unknown) {
              // A preference that did not persist must not read as saved.
              return { state: 'failed', reason: error instanceof Error ? error.message.slice(0, 300) : String(error) }
            }
            return { state: 'updated' }
          },
          autoSwitchNow: async () => {
            if (stopped) return { state: 'failed', reason: 'plugin is stopping' }
            const sweep = await runtime.autoSwitchService!.sweep()
            const moved = sweep.switched
            // The sweep always completes; `state` only distinguishes "ran" from
            // "could not run", and the rows carry the verdict either way.
            return {
              state: 'checked',
              reason: moved
                ? `switched (${sweep.decision.action === 'switch' ? sweep.decision.reason : 'unknown'})`
                : `stayed (${sweep.decision.action === 'stay' ? sweep.decision.reason : 'unknown'})`,
            }
          },
        },
      }, probeKey)
      // The same re-resolution the accounts route performs, installed on the
      // automatic-switcher: a switch it performs must make the catalog,
      // visibility rules and picker follow the new account immediately, exactly
      // as a manual switch does. Sharing this body is what keeps the two paths
      // from drifting.
      const afterAccountChange = async (): Promise<void> => {
        try {
          const credential = await runtime.store.current()
          if (credential === undefined) {
            adoptIdentity(runtime, undefined, undefined)
            return
          }
          adoptIdentity(runtime, credentialIdentity(credential), visibilityAccountOf(credential))
        } catch (error: unknown) {
          // A refused credential (region mismatch) is reported by the next
          // status read; it must not escape the route's response.
          ctx.logger.warn(`dsh-workbuddy-connect: account change could not be applied: ${String(error)}`)
        }
      }
      runtime.autoSwitchService?.setOnChange(afterAccountChange)
      // The switching write route. Guarded by the same in-process key as probe
      // control: a switch decides which account every later request is billed
      // to, so it is not left to the read-only status route's loopback gate.
      registerWorkBuddyAccountsRoute(webCtx, {
        variantId: runtime.variant.id,
        accounts: runtime.accountStore,
        desktopCredential: () => runtime.store.desktopCredential(),
        // A capture or switch changes which account is served, so the catalog,
        // visibility section and picker must re-resolve exactly as they do for
        // a sign-in the sweep noticed.
        onChange: afterAccountChange,
        key: probeKey,
      })
    }
  })


  // Each settings section is what makes its namespace "served", which is how
  // `settings.yaml` and the TUI `/settings` read this plugin's fields — and,
  // on DSH 0.1.5, how the settings Plugins tab finds this plugin's cards (the
  // tab dispatches `settings.plugin.item` by served namespace, one card per
  // namespace, and never interprets one). One section per variant: each owns
  // its own fields, so a shared namespace would collapse the two variants'
  // distinct settings onto one — and on 0.1.5 their two cards onto one.
  // (The Models settings page does not join on these on any version — the
  // plugin registers no configurable-provider directory entry, so that page
  // lists neither provider.)
  //
  // DSH 0.1.2 moved the helper from a free function (`installSettingsSection`)
  // onto the provider service (`settings.installSection`), so the wiring now has
  // to wait for a settings service to exist — exactly what the inject below
  // does. Without one the plugin still serves its models; it simply has no
  // user-editable sections, as before.
  ctx.inject(['settings'], settingsCtx => {
    /*
     * DSH 0.1.7 removed the provider-service section API (`installSection`,
     * `update`) without a replacement this plugin can drive, and DSH 0.2.0
     * replaced the whole service with a Config-derived *forms* facade
     * (`describe`/`update`/`mutate`, with no section installation at all).
     * Calling the old API there would throw mid-inject, so it is
     * feature-detected through the structural type above: a host carrying the
     * section API installs both legacy sections, a host carrying the forms
     * facade binds this plugin's own profile entry and persists the
     * live-editable fields through `update`, and anything older degrades to a
     * settings-less provider — provider, picker, visibility, and the context
     * rows all keep working; only the settings controls are absent, and
     * without an exception.
     *
     * The guard reads the API off a narrowed view rather than indexing the
     * service directly, because `installSection` is not a member of the 0.2.0
     * `SettingsForms` type at all: an `in`/`typeof` probe on that type is a
     * compile error, and a cast to `any` would hide the very drift this
     * detection exists to survive.
     */
    const legacy = legacySettingsOf(settingsCtx.settings)
    if (legacy !== undefined) {
      legacySettingsAvailable = true
      /** Section sources; each falls back to its own slice when its side unloads. */
      const sources: { cn: () => Config, ai: () => Config } = {
        cn: () => config,
        ai: () => config,
      }
      /** Merge both sections into the whole config the rest of the plugin reads. */
      const merged = (): Config => {
        const cn = plainConfigOf(sources.cn())
        const ai = plainConfigOf(sources.ai())
        return {
          ...cn.authFile === undefined ? {} : { authFile: cn.authFile },
          ...cn.probeConsent === undefined ? {} : { probeConsent: cn.probeConsent },
          ...ai.authFileAI === undefined ? {} : { authFileAI: ai.authFileAI },
          ...ai.useMaximumContextWindow === undefined ? {} : { useMaximumContextWindow: ai.useMaximumContextWindow },
          // Auto-switch is edited from the CN section only, but `merged()` is what
          // every variant reads — so an international card shows the same values
          // the CN card wrote, rather than a second copy that could drift.
          ...cn.autoSwitchAccount === undefined ? {} : { autoSwitchAccount: cn.autoSwitchAccount },
          ...cn.autoSwitchThreshold === undefined ? {} : { autoSwitchThreshold: cn.autoSwitchThreshold },
          ...ai.autoCheckin === undefined ? {} : { autoCheckin: ai.autoCheckin },
        }
      }
      const applyMaximumContextWindow = (next: Config): void => {
        const runtime = runtimes.find(candidate => candidate.variant.id !== CN_VARIANT.id)
        if (runtime?.catalog.setUseMaximumContextWindow(plainConfigBoolean(next.useMaximumContextWindow) === true)) runtime.invalidate()
      }
      const repointStores = (): void => {
        const next = merged()
        applyMaximumContextWindow(next)
        for (const runtime of runtimes) {
          runtime.store.setDesktopPath(configuredAuthFile(next, runtime.variant))
        }
      }
      const initialConfig = plainConfigOf(config)
      legacy.installSection(ctx, WORKBUDDY_SETTINGS_NS, CN_SECTION, initialConfig, {
        setSource(source: () => Config) { sources.cn = source; current = merged },
        onChange: repointStores,
      })
      legacy.installSection(ctx, WORKBUDDY_AI_SETTINGS_NS, AI_SECTION, initialConfig, {
        setSource(source: () => Config) { sources.ai = source; current = merged },
        onChange: repointStores,
      })
      // No install-time apply here: the real 0.1.5/0.1.6 `installSection` fires
      // `onChange()` once synchronously at install (dsh-settings 0.1.6 calls it
      // unconditionally right after `setSource`), so a restored preference
      // already reaches `repointStores` through that first notification.
      // Calling it again would only repeat the work.
      setMaximumContextWindow = async enabled => {
        await legacy.update(WORKBUDDY_AI_SETTINGS_NS, { useMaximumContextWindow: enabled })
        return { state: 'updated' }
      }
      // Both fields live in the CN section, so one update carries them. The
      // threshold is sent only when the caller named one: omitting it must leave
      // the stored value alone rather than resetting it to the default.
      setAutoSwitchPreference = async (enabled, threshold) => {
        await legacy.update(WORKBUDDY_SETTINGS_NS, {
          autoSwitchAccount: enabled,
          ...threshold === undefined ? {} : { autoSwitchThreshold: threshold },
        })
      }
      setAutoCheckinPreference = async enabled => {
        await legacy.update(WORKBUDDY_AI_SETTINGS_NS, { autoCheckin: enabled })
      }
      return
    }
    const modern = modernSettingsOf(settingsCtx.settings)
    if (modern !== undefined) {
      /**
       * The live preferences as the host's own Config reports them.
       *
       * The forms layer is the single source of truth on a 0.2.x host: a write
       * lands in the profile document and comes back through `describe()`, so
       * nothing has to be mirrored in memory here (and a mirror is exactly how
       * runtime and saved state drift apart). The persisted defaults already
       * apply — the preference fields default to true/false/10 and the
       * composition handed this plugin its resolved `config`.
       */
      let liveConfig: Config = {
        ...plainConfigOf(config),
        useMaximumContextWindow: plainConfigBoolean(config.useMaximumContextWindow) ?? true,
        autoSwitchAccount: plainConfigBoolean(config.autoSwitchAccount) ?? false,
        autoSwitchThreshold: plainConfigNumber(config.autoSwitchThreshold) ?? AUTO_SWITCH_DEFAULT_THRESHOLD,
        autoCheckin: plainConfigBoolean(config.autoCheckin) ?? false,
      }
      /** Whether {@link liveConfig} came from a settings descriptor. */
      let liveConfigBound = false
      /**
       * Read this plugin's own entry out of the host's forms.
       *
       * The namespace on a 0.2.x host is the *profile entry id* — not the
       * `SettingsNamespace` the 0.1.x sections were installed under — so it is
       * whatever the user named this plugin in the profile composition.
       * `describe()` hands out serialized forms and no fiber reference, so
       * identity comes from the entry id the loader attached to this plugin's
       * own fiber; the package-name literal is the only fallback.
       */
      const settingsEntryId = (): string | undefined => {
        try {
          const fiber = ctx.fiber as unknown as {
            entry?: { options?: { id?: unknown }, id?: unknown }
          } | undefined
          const entry = fiber?.entry
          const ownEntryId = entry?.options?.id ?? entry?.id
          return resolveModernSettingsEntryId(
            modern.describe(),
            typeof ownEntryId === 'string' ? ownEntryId : undefined,
          )
        } catch (error: unknown) {
          ctx.logger.warn(`dsh-workbuddy-connect: reading this plugin's settings entry failed: ${String(error)}`)
          return undefined
        }
      }
      /** Apply whatever the settings document now says. */
      const applyModernConfig = (): void => {
        if (!liveConfigBound) return
        const runtime = runtimes.find(candidate => candidate.variant.id !== CN_VARIANT.id)
        if (runtime?.catalog.setUseMaximumContextWindow(plainConfigBoolean(liveConfig.useMaximumContextWindow) === true)) runtime.invalidate()
      }
      setMaximumContextWindow = async enabled => {
        const ns = settingsEntryId()
        if (ns === undefined) return { state: 'failed', reason: 'no configurable settings entry for this plugin' }
        try {
          await modern.update(ns, { useMaximumContextWindow: enabled })
          const value = modern.describe().find(entry => entry.ns === ns)?.value as Record<string, unknown> | undefined
          if (plainConfigBoolean(value?.['useMaximumContextWindow']) !== enabled) {
            return { state: 'failed', reason: 'the settings document did not accept the context-window preference' }
          }
        } catch (error: unknown) {
          return { state: 'failed', reason: error instanceof Error ? error.message.slice(0, 300) : String(error) }
        }
        liveConfig = { ...liveConfig, useMaximumContextWindow: enabled }
        current = () => liveConfig
        applyModernConfig()
        return { state: 'updated' }
      }
      setAutoSwitchPreference = async (enabled, threshold) => {
        const ns = settingsEntryId()
        if (ns === undefined) throw new Error('no configurable settings entry for this plugin')
        await modern.update(ns, {
          autoSwitchAccount: enabled,
          ...threshold === undefined ? {} : { autoSwitchThreshold: threshold },
        })
        const value = modern.describe().find(entry => entry.ns === ns)?.value as Record<string, unknown> | undefined
        if (plainConfigBoolean(value?.['autoSwitchAccount']) !== enabled
          || (threshold !== undefined && plainConfigNumber(value?.['autoSwitchThreshold']) !== threshold)) {
          throw new Error('the settings document did not accept the automatic-switch preference')
        }
        liveConfig = {
          ...liveConfig,
          autoSwitchAccount: enabled,
          ...threshold === undefined ? {} : { autoSwitchThreshold: threshold },
        }
        current = () => liveConfig
      }
      setAutoCheckinPreference = async enabled => {
        const ns = settingsEntryId()
        if (ns === undefined) throw new Error('no configurable settings entry for this plugin')
        await modern.update(ns, { autoCheckin: enabled })
        const value = modern.describe().find(entry => entry.ns === ns)?.value as Record<string, unknown> | undefined
        if (plainConfigBoolean(value?.['autoCheckin']) !== enabled) {
          throw new Error('the settings document did not accept the automatic check-in preference')
        }
        liveConfig = { ...liveConfig, autoCheckin: enabled }
        current = () => liveConfig
      }
      let retry: ReturnType<typeof setTimeout> | undefined
      let retryIndex = 0
      let bindingStopped = false
      const retryDelays = [250, 500, 1000, 2000, 4000, 8000]
      const clearRetry = (): void => {
        if (retry !== undefined) clearTimeout(retry)
        retry = undefined
      }
      /**
       * Bind the live preferences once the loader has attached this plugin's
       * profile entry. The entry can appear after the settings service starts,
       * so a failed read backs off and retries, and document updates rebind.
       */
      const bindModernConfig = (): void => {
        if (bindingStopped) return
        try {
          const ns = settingsEntryId()
          const entry = ns === undefined ? undefined : modern.describe().find(desc => desc.ns === ns)
          const schema = entry?.schema === undefined ? undefined : new z(entry.schema as never)
          const dict = schema?.dict as Record<string, { type?: string }> | undefined
          settingsAvailable = dict?.['useMaximumContextWindow']?.type === 'boolean'
          if (settingsAvailable) {
            const value = (entry?.value ?? {}) as Record<string, unknown>
            liveConfig = {
              ...liveConfig,
              useMaximumContextWindow: plainConfigBoolean(value['useMaximumContextWindow']) ?? plainConfigBoolean(liveConfig.useMaximumContextWindow) ?? true,
              autoSwitchAccount: plainConfigBoolean(value['autoSwitchAccount']) ?? plainConfigBoolean(liveConfig.autoSwitchAccount) ?? false,
              autoSwitchThreshold: plainConfigNumber(value['autoSwitchThreshold']) ?? plainConfigNumber(liveConfig.autoSwitchThreshold) ?? AUTO_SWITCH_DEFAULT_THRESHOLD,
              autoCheckin: plainConfigBoolean(value['autoCheckin']) ?? plainConfigBoolean(liveConfig.autoCheckin) ?? false,
            }
            liveConfigBound = true
            current = () => liveConfig
            applyModernConfig()
            clearRetry()
            return
          }
        } catch (error: unknown) {
          settingsAvailable = false
          ctx.logger.warn(`dsh-workbuddy-connect: reading the stored context-window preference failed: ${String(error)}`)
        }
        if (retry === undefined && retryIndex < retryDelays.length) {
          retry = setTimeout(() => {
            retry = undefined
            bindModernConfig()
          }, retryDelays[retryIndex++])
        }
      }
      settingsCtx.effect(() => () => {
        bindingStopped = true
        clearRetry()
        settingsAvailable = false
      })
      settingsCtx.effect(() => ctx.on('settings/document-updated', () => {
        bindModernConfig()
      }))
      bindModernConfig()
      return
    }
    ctx.logger.warn('dsh-workbuddy-connect: host settings service has no installSection or SettingsForms API; per-variant settings and the maximum-context preference are unavailable')
  })

  ctx.effect(() => () => {
    stopped = true
    for (const timer of timers) clearInterval(timer)
    timers.length = 0
    for (const runtime of runtimes) runtime.checkinService.dispose()
    void clearHostHeartbeat()
  })

  /**
   * Fetch one variant's catalog for the current credential.
   *
   * Shared by the credential sweep and the card's manual refresh, and written
   * so that concurrent callers cost one request and cannot interleave badly:
   *
   * - **One request at a time.** A second caller joins the in-flight fetch
   *   instead of starting its own (spec §5: one catalog request per variant at
   *   a time).
   * - **Generation-checked write-back.** The request records the generation it
   *   started under and writes nothing if the generation moved on — which is
   *   what a slow answer from a superseded account must not do. Checking only
   *   the *identity* was not enough: two refreshes for the same account can
   *   still finish out of order, and the older one would win.
   * - **`resolve()`, not `current()`.** Only `resolve()` performs the locked,
   *   single-flight token renewal. Reading `current()` meant an expired token
   *   made every catalog request fail until something else happened to refresh
   *   it, leaving the group on the fallback roster.
   */
  const fetchCatalog = async (runtime: VariantRuntime, identity: string): Promise<void> => {
    const inflight = runtime.inflightFetch
    const generation = runtime.catalogGeneration
    if (inflight !== undefined && inflight.identity === identity && inflight.generation === generation) {
      return inflight.promise
    }
    // A caller should normally reach this only after `adoptIdentity()` has
    // already cancelled a previous generation. Keep this guard local as well:
    // no stale request may prevent the current account from fetching now.
    inflight?.controller.abort()
    const controller = new AbortController()
    let run: Promise<void>
    run = (async (): Promise<void> => {
      let models: readonly WorkBuddyModelInfo[]
      try {
        const credential = await runtime.store.resolve()
        const resolvedIdentity = credentialIdentity(credential)
        // `current()` established the identity that owns this fetch, but
        // `resolve()` reads the desktop file again. The App can switch accounts
        // between those reads; never send or persist B's directory as A's.
        if (resolvedIdentity !== identity) {
          adoptIdentity(runtime, resolvedIdentity, visibilityAccountOf(credential))
          await fetchCatalog(runtime, resolvedIdentity)
          return
        }
        models = await runtime.client.fetchModels(credential, controller.signal)
        // The account can also change while the upstream request is in flight.
        // Re-read before publishing so the just-finished document still belongs
        // to the account that is currently selected in the desktop App.
        const latest = await runtime.store.current()
        const latestIdentity = latest === undefined ? undefined : credentialIdentity(latest)
        if (latestIdentity !== identity) {
          adoptIdentity(runtime, latestIdentity, latest === undefined ? undefined : visibilityAccountOf(latest))
          if (latestIdentity !== undefined) await fetchCatalog(runtime, latestIdentity)
          return
        }
      } catch (error: unknown) {
        // Report only if this attempt is still the current one; a failure from
        // a superseded attempt must not overwrite the newer state's error.
        if (stopped || runtime.catalogGeneration !== generation) return
        runtime.lastFetchAtMs = Date.now()
        runtime.catalogError = error instanceof Error ? error.message.slice(0, 300) : String(error)
        ctx.logger.warn(
          `dsh-workbuddy-connect: ${runtime.variant.displayName} catalog unavailable; serving the fallback list`,
          error,
        )
        runtime.invalidate()
        return
      }
      if (stopped || runtime.catalogGeneration !== generation) return
      runtime.lastFetchAtMs = Date.now()
      runtime.catalog.set([...models])
      runtime.catalogSource = 'live'
      runtime.catalogFetchedAtMs = runtime.client.lastCatalog?.fetchedAtMs ?? Date.now()
      runtime.catalogError = undefined
      // Remember it for this account, so a restart — or a later fetch that
      // fails — can serve what this account was actually shown rather than the
      // snapshot compiled into the plugin.
      if (lastIdentities.get(runtime.variant.id) === identity) {
        runtime.savedCatalogs.set(identity, {
          source: runtime.client.lastCatalog?.source ?? 'unknown',
          fetchedAtMs: runtime.client.lastCatalog?.fetchedAtMs ?? Date.now(),
          models: [...models],
          ...runtime.client.lastCatalog?.appVersion === undefined
            ? {}
            : { appVersion: runtime.client.lastCatalog.appVersion.version },
        })
      }
      runtime.invalidate()
    })().finally(() => {
      if (runtime.inflightFetch?.promise === run) runtime.inflightFetch = undefined
    })
    runtime.inflightFetch = { identity, generation, controller, promise: run }
    return run
  }

  /**
   * Reconcile one variant with its credentials.
   *
   * Four transitions matter, and each is a different action:
   *
   * - **none → some** (first sighting): reveal the group and fetch a catalog.
   * - **none → some, identity changed**: additionally drop the previous
   *   account's observations, so another user's probe answers cannot be read as
   *   the new account's.
   * - **some → none**: hide the group and stop serving its models.
   * - **same identity**: nothing to do — the store refreshes tokens on demand,
   *   and re-fetching on every rotation would hit the catalog endpoint for no
   *   new information.
   */
  const syncVariant = async (runtime: VariantRuntime): Promise<void> => {
    if (stopped || !runtime.registered) return
    const credential = await runtime.store.current().catch((error: unknown) => {
      // A region mismatch or an unreadable file is reported, not swallowed as
      // "signed out": the user needs to know which file to fix.
      ctx.logger.warn(`dsh-workbuddy-connect: ${runtime.variant.displayName} credential read failed`, error)
      return undefined
    })
    if (stopped) return

    if (credential === undefined) {
      adoptIdentity(runtime, undefined, undefined)
      return
    }

    const identity = credentialIdentity(credential)
    const known = lastIdentities.get(runtime.variant.id)
    if (known === identity && runtime.catalog.isVisible()) {
      // Same account, already showing something. One case still needs a fetch:
      // an earlier attempt failed, so the group is on the fallback roster and
      // nothing else will ever replace it. Retry on a slow backoff rather than
      // every sweep, so a persistent outage does not become a request loop.
      // Any non-live source is stale: both the saved catalog and the built-in
      // roster are worth replacing with a fresh fetch on the same backoff.
      const stale = runtime.catalogSource !== 'live'
      const due = Date.now() - runtime.lastFetchAtMs >= credentialPollMs() * CATALOG_RETRY_SWEEPS
      if (stale && due) await fetchCatalog(runtime, identity)
      return
    }

    adoptIdentity(runtime, identity, visibilityAccountOf(credential))
    await fetchCatalog(runtime, identity)
  }

  /** Run one reconcile sweep across both variants. */
  const syncAll = async (): Promise<void> => {
    for (const runtime of runtimes) await syncVariant(runtime)
  }

  /**
   * Run one automatic-switch sweep per variant.
   *
   * Deliberately separate from {@link syncAll} rather than folded into it. The
   * two answer different questions and fail differently: `syncVariant` reconciles
   * which account the *desktop app* is signed into, while this may itself change
   * the served account — and a switch performed here must be followed by a
   * reconcile, not run concurrently with one. Running them in sequence means the
   * reconcile always sees the account the switch just selected.
   *
   * Cheap when the feature is off: the service reads its own `enabled` flag per
   * sweep and returns without touching the network, so a disabled plugin costs
   * one boolean check rather than one billing read per account.
   */
  const autoSwitchAll = async (): Promise<void> => {
    if (stopped) return
    for (const runtime of runtimes) {
      const service = runtime.autoSwitchService
      if (service === undefined) continue
      try {
        const sweep = await service.sweep()
        if (!sweep.switched) continue
        ctx.logger.info(
          `dsh-workbuddy-connect: ${runtime.variant.displayName} auto-switch moved accounts`
          + ` (${sweep.decision.action === 'switch' ? sweep.decision.reason : 'unknown'})`,
        )
        // The served account changed underneath the plugin: re-resolve it so the
        // model list, visibility rules and picker all follow the new account
        // immediately rather than at the next reconcile.
        await syncVariant(runtime)
      } catch (error: unknown) {
        // One variant's failure must not stop the other's, and nothing here may
        // escape into the interval callback.
        ctx.logger.warn(`dsh-workbuddy-connect: ${runtime.variant.displayName} auto-switch sweep failed`, error)
      }
    }
  }

  /**
   * Daily automatic check-in. Off by default; runs once per local calendar day
   * after a 10-minute startup grace window, and skips accounts already confirmed
   * on disk today (so restarting DSH never claims twice). At most three sweeps
   * per day per variant, spaced by 30 minutes, so transient network failures
   * can recover without hammering the upstream.
   */
  const AUTO_CHECKIN_GRACE_MS = 10 * 60 * 1000
  const startedAtMs = Date.now()
  let autoCheckinBusy = false
  const autoCheckinAll = async (): Promise<void> => {
    if (stopped || autoCheckinBusy || Date.now() - startedAtMs < AUTO_CHECKIN_GRACE_MS) return
    if (plainConfigBoolean(current().autoCheckin) !== true) return
    autoCheckinBusy = true
    try {
      for (const runtime of runtimes) {
        if (stopped || plainConfigBoolean(current().autoCheckin) !== true) break
        const nowMs = Date.now()
        const day = runtime.checkinStore.day(nowMs)
        if (day.autoRuns >= 3 || (day.lastAutoAtMs > 0 && nowMs - day.lastAutoAtMs < 30 * 60 * 1000)) continue
        const targets = await runtime.checkinService.targets().catch(() => [])
        if (targets.length === 0) continue
        const pending = targets.filter(target => !runtime.checkinService.confirmedToday(target.accountKey, nowMs))
        if (pending.length === 0) continue
        runtime.checkinService.recordAutoStart(nowMs)
        try {
          const sweep = await runtime.checkinService.sweepAll('auto')
          const claimed = sweep.rows.filter(row => row.outcome === 'claimed').length
          ctx.logger.info(`dsh-workbuddy-connect: ${runtime.variant.displayName} automatic check-in finished (${claimed} claimed of ${sweep.rows.length})`)
        } catch (error: unknown) {
          ctx.logger.warn(`dsh-workbuddy-connect: ${runtime.variant.displayName} automatic check-in failed`, error)
        }
      }
    } finally {
      autoCheckinBusy = false
    }
  }

  void Promise.all(runtimes.map(async runtime => startVariant(ctx, runtime))).then(() => {
    if (stopped) return
    // The host bundle is live: write a heartbeat so the status CLI can report
    // host health without a browser. Cleared on disposal; a stale heartbeat
    // after a crash is detected by PID in the reader. Written when at least one
    // variant registered, since that is what "the host bundle serves models"
    // means for this plugin.
    if (runtimes.some(runtime => runtime.registered)) void writeHostHeartbeat()

    void syncAll()
    const timer = setInterval(() => { void syncAll() }, credentialPollMs())
    timer.unref?.()
    timers.push(timer)
    /**
     * The balance sweep runs on its own, longer cadence.
     *
     * Reusing the credential poll's 30s would mean one billing read per parked
     * account every half minute — free at the upstream, but pointless: credit
     * does not drain that fast relative to a 49-credit floor, and each sweep is
     * a burst of HTTP requests. A few minutes is frequent enough to catch a
     * half-spent account before it empties, and rare enough to stay invisible.
     *
     * The first sweep is delayed by one interval rather than run at start: on a
     * cold start the credential store is still resolving, and a sweep that
     * fires before the first reconcile would read the slots twice for nothing.
     */
    const autoSwitchTimer = setInterval(() => { void autoSwitchAll() }, autoSwitchPollMs())
    autoSwitchTimer.unref?.()
    timers.push(autoSwitchTimer)
    const autoCheckinTimer = setInterval(() => { void autoCheckinAll() }, 10 * 60 * 1000)
    autoCheckinTimer.unref?.()
    timers.push(autoCheckinTimer)
  })
}
