import { $ as readCliVersion, A as variantFor, B as parseModelCatalog, C as isUpstreamUnauthorized, D as AI_VARIANT, E as atRestKeyProviderFor, F as WorkBuddyUpstreamClient, G as workbuddyBillingHeaders, H as prepareCnChatBody, I as classifyUpstreamError, J as randomSentinel, K as PROBE_EFFORT_CANDIDATES, L as describeUpstreamRejection, N as WORKBUDDY_UPDATE_PATH, O as CN_VARIANT, P as accountsPathFor, Q as fallbackChatIdentity, R as modelWithCurrentPromotion, S as desktopAuthCandidatesFor, T as workbuddyOwnAuthPath, U as prepareInternationalChatBody, V as prepareChatBody, W as regionOf, X as FALLBACK_CN_APP_VERSION, Y as CN_APP_VERSION_FILENAME, Z as chatUserAgent, _ as WORKBUDDY_AUTH_FILENAME, a as readHostHeartbeat, at as readBundleVersion, b as defaultDesktopAuthCandidates, c as WORKBUDDY_CONNECT_VERSION, ct as WorkBuddyAccountError, d as WorkBuddyQuotaStore, et as resolveChatIdentity, f as quotaAccountOf, g as WorkBuddyCatalog, h as FALLBACK_WORKBUDDY_MODELS, i as processStartTimeMs, it as installedAppVersion, k as WORKBUDDY_VARIANTS, l as WorkBuddyQuotaCheckStore, m as FALLBACK_WORKBUDDY_AI_MODELS, n as clearHostHeartbeat, nt as WORKBUDDY_APP_VERSION_FILENAME, o as workbuddyHostHeartbeatPath, ot as resolveAppVersion, p as workbuddyQuotaPath, q as probeModel, r as isHeartbeatProcessAlive, rt as appUserAgent, s as writeHostHeartbeat, st as validAppVersion, t as WORKBUDDY_HOST_HEARTBEAT_FILENAME, tt as validCliVersion, u as workbuddyQuotaCheckPath, ut as slotIdForUid, v as WORKBUDDY_AUTH_FILE_ENV, w as parseWorkBuddyAuth, x as defaultDesktopAuthPath, y as WorkBuddyCredentialStore, z as normalizeCredits } from "./host-heartbeat-Ds9vXLbf.js";
import z from "@deepseek-ai/schemastery";
import { resolveImageAttachmentAccess, resolveRetryPolicy } from "@deepseek-ai/dsh-llm";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { withFileLock } from "@deepseek-ai/dsh-atomic-write";
import { resolveDshHome } from "@deepseek-ai/dsh-home-paths";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createProvider } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { PiAiAdapter } from "@deepseek-ai/dsh-llm-pi-ai";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
//#region src/catalog-store.ts
/**
* The last catalog that actually loaded, kept per variant and per account.
*
* Both the plan (§4 "降级顺序为同版同来源的最近成功目录 → 本版内置保守目录")
* and the README promise this fallback, and without it a restart always drops
* the user to the built-in roster even when a good catalog was fetched minutes
* earlier. The built-in roster is a snapshot taken once; a fetched catalog is
* what the upstream actually serves to this account.
*
* What it deliberately is *not*:
*
* - not a cache with a freshness policy — it never prevents a fetch, it only
*   answers when a fetch cannot;
* - not shared across accounts (a different account can see a different roster
*   and different promotions), nor across variants (the CN and international
*   endpoints disagree about rates and windows for the same model id);
* - not a place for secrets: model metadata only, never a token. The account
*   key is a `uid:enterpriseId` identity already visible in the status document.
*
* @module dsh-workbuddy-connect/catalog-store
*/
/** On-disk format this reader accepts; other versions are discarded. */
const CATALOG_FORMAT_VERSION = 1;
/** Basename of the CN variant's saved catalog inside the Harness home. */
const WORKBUDDY_CATALOG_FILENAME = ".workbuddy-catalog.json";
/** Plugin-owned saved-catalog path inside the Harness home. */
function workbuddyCatalogPath(filename = WORKBUDDY_CATALOG_FILENAME) {
	return join(resolveDshHome(), filename);
}
/** Whether a parsed value is a model row worth keeping. */
function isModel(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const row = value;
	return typeof row["id"] === "string" && row["id"] !== "" && typeof row["name"] === "string" && typeof row["contextWindow"] === "number" && Number.isFinite(row["contextWindow"]) && typeof row["maxTokens"] === "number" && Number.isFinite(row["maxTokens"]) && typeof row["supportsImages"] === "boolean";
}
/** Whether a parsed value is a saved catalog this reader can trust. */
function isSaved$1(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const entry = value;
	if (typeof entry["account"] !== "string" || entry["account"] === "") return false;
	if (typeof entry["source"] !== "string" || entry["source"] === "") return false;
	if (typeof entry["fetchedAtMs"] !== "number" || !Number.isFinite(entry["fetchedAtMs"])) return false;
	const models = entry["models"];
	if (!Array.isArray(models) || models.length === 0) return false;
	return models.every(isModel);
}
/**
* The last successful catalog per account, read once and written atomically.
*
* Malformed content reads as "nothing saved" rather than throwing: this file
* is an optimization for the offline and first-seconds cases, and a corrupt one
* must never be able to stop the plugin from serving models.
*/
var WorkBuddyCatalogStore = class {
	path;
	entries;
	constructor(options = {}) {
		this.path = typeof options === "string" ? options : options.path ?? workbuddyCatalogPath();
	}
	/** Resolved state-file path, for the CLI and tests. */
	filePath() {
		return this.path;
	}
	load() {
		if (this.entries !== void 0) return this.entries;
		const entries = {};
		if (existsSync(this.path)) try {
			const parsed = JSON.parse(readFileSync(this.path, "utf8"));
			if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
				const document = parsed;
				const raw = document["version"] === CATALOG_FORMAT_VERSION ? document["entries"] : void 0;
				if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
					for (const [key, value] of Object.entries(raw)) if (isSaved$1(value)) entries[key] = value;
				}
			}
		} catch {}
		this.entries = entries;
		return entries;
	}
	/** The saved catalog for one account, or `undefined` when there is none. */
	get(account) {
		const entry = this.load()[account];
		return entry === void 0 ? void 0 : entry;
	}
	/**
	* Remember a catalog for an account, replacing whatever was saved before.
	*
	* A failed write is swallowed: the plugin has already served these models,
	* and losing the *memory* of them is not worth surfacing.
	*/
	set(account, catalog) {
		const entries = this.load();
		entries[account] = {
			account,
			...catalog
		};
		this.persist();
	}
	/** Forget one account's catalog — used when that account signs out. */
	delete(account) {
		const entries = this.load();
		if (!(account in entries)) return;
		delete entries[account];
		this.persist();
	}
	persist() {
		const directory = dirname(this.path);
		try {
			if (!existsSync(directory)) mkdirSync(directory, { recursive: true });
			const document = {
				version: CATALOG_FORMAT_VERSION,
				entries: this.load()
			};
			const temporary = resolve(`${this.path}.tmp`);
			writeFileSync(temporary, `${JSON.stringify(document, null, 2)}\n`, { mode: 384 });
			renameSync(temporary, this.path);
		} catch {}
	}
};
//#endregion
//#region src/visibility-store.ts
/**
* Per-account model-visibility preferences: which models the signed-in account
* has hidden from the DSH model picker (issue #36).
*
* An absent account entry means "no preference yet": the plugin applies its
* default policy (free models, DeepSeek, and models cheaper than DeepSeek stay
* visible — see `visibility-defaults.ts`), re-evaluated against the catalog
* currently being served. Once the account has an explicit entry — even one
* with an empty `disabled` list, meaning "show everything" — that saved list is
* authoritative and catalog changes never override it. A model the upstream
* adds starts visible for an explicit account, and an id that temporarily
* disappears from the catalog is kept so it stays hidden when it returns.
* Entries are also kept across sign-outs, so returning to an account restores
* exactly what it left.
*
* A disabled *list*, deliberately not an enabled whitelist: the stored state
* is only the user's own deviations from visibility, and an id the upstream
* drops is not silently forgotten.
*
* One file per variant (the two endpoints share model ids but never
* preferences), keyed by the same `uid:enterpriseId` identity the saved
* catalogs and probe records use. Not a place for secrets: model-id strings
* only, never a token, and never written into the desktop auth file or the
* plugin-owned credential copy — hiding a model is a picker preference, not
* credential state.
*
* Why a plugin-owned file rather than a settings section: the settings sections
* are statically-typed schemastery objects, and `settings.yaml` is account-global
* — a per-uid dynamic map fits neither without weakening the schema or mixing
* one account's preferences into another's config. The saved-catalog and probe
* stores already persist per-account data this way, so this store follows them:
* version-tagged document, atomic write with `0o600`, and a malformed file that
* reads as "nothing saved" rather than throwing.
*
* @module dsh-workbuddy-connect/visibility-store
*/
/** On-disk format this reader accepts; other versions are discarded. */
const VISIBILITY_FORMAT_VERSION = 1;
/** Basename of the CN variant's visibility file inside the Harness home. */
const WORKBUDDY_VISIBILITY_FILENAME = ".workbuddy-model-visibility.json";
/** Plugin-owned visibility-file path inside the Harness home. */
function workbuddyVisibilityPath(filename = WORKBUDDY_VISIBILITY_FILENAME) {
	return join(resolveDshHome(), filename);
}
/** Whether a parsed value is a saved preference entry this reader can trust. */
function isSaved(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const entry = value;
	if (typeof entry["account"] !== "string" || entry["account"] === "") return false;
	if (typeof entry["updatedAtMs"] !== "number" || !Number.isFinite(entry["updatedAtMs"])) return false;
	const disabled = entry["disabled"];
	if (!Array.isArray(disabled)) return false;
	return disabled.every((id) => typeof id === "string" && id !== "");
}
/**
* The per-account hidden-model lists, read once and written atomically.
*
* Unlike the saved-catalog store, a failed *write* propagates: the caller
* reports it to the user rather than answering "hidden" for a preference that
* did not persist. Reads stay forgiving — a corrupt or unreadable file is
* treated as "no saved entry", which falls back to the default policy rather
* than throwing.
*/
var WorkBuddyVisibilityStore = class {
	path;
	accounts;
	constructor(options = {}) {
		this.path = typeof options === "string" ? options : options.path ?? workbuddyVisibilityPath();
	}
	/** Resolved state-file path, for the CLI and tests. */
	filePath() {
		return this.path;
	}
	load() {
		if (this.accounts !== void 0) return this.accounts;
		const accounts = {};
		if (existsSync(this.path)) try {
			const parsed = JSON.parse(readFileSync(this.path, "utf8"));
			if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
				const document = parsed;
				const raw = document["version"] === VISIBILITY_FORMAT_VERSION ? document["accounts"] : void 0;
				if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
					for (const [key, value] of Object.entries(raw)) if (isSaved(value)) accounts[key] = value;
				}
			}
		} catch {}
		this.accounts = accounts;
		return accounts;
	}
	/** Whether this account has an explicit saved list (even an empty one). */
	has(account) {
		return this.load()[account] !== void 0;
	}
	/** The model ids one account has hidden; empty when it never hid any. */
	disabled(account) {
		return this.load()[account]?.disabled ?? [];
	}
	/**
	* Show or hide one model for one account, persisting before committing.
	*
	* The first write for an account starts from `baseDisabled` — the default
	* policy computed for the catalog in effect — so a user's first toggle
	* records a full explicit list rather than discarding the models the policy
	* was already hiding. Later writes ignore `baseDisabled` and edit the saved
	* list. Showing the last hidden model keeps an explicit empty entry: an
	* absent entry would fall back to the default policy and re-hide models the
	* user just chose to show. Throws when the write fails, leaving the
	* in-memory state untouched so a re-read cannot lie about what was persisted.
	*/
	setVisible(account, model, visible, baseDisabled = []) {
		const current = this.load()[account]?.disabled ?? [...new Set(baseDisabled)];
		const next = visible ? current.filter((id) => id !== model) : [.../* @__PURE__ */ new Set([...current, model])];
		const accounts = { ...this.load() };
		accounts[account] = {
			account,
			disabled: next,
			updatedAtMs: Date.now()
		};
		this.persist(accounts);
		this.accounts = accounts;
	}
	persist(accounts) {
		const directory = dirname(this.path);
		if (!existsSync(directory)) mkdirSync(directory, { recursive: true });
		const document = {
			version: VISIBILITY_FORMAT_VERSION,
			accounts
		};
		const temporary = resolve(`${this.path}.tmp`);
		writeFileSync(temporary, `${JSON.stringify(document, null, 2)}\n`, { mode: 384 });
		renameSync(temporary, this.path);
	}
};
//#endregion
//#region src/visibility-defaults.ts
/**
* Default model-visibility policy: an account that has never customized its
* list sees only the models that are free, DeepSeek, or cheaper than DeepSeek.
*
* The policy is evaluated against the catalog a variant is currently serving,
* so it follows live prices and time-boxed promotions (`WorkBuddyCatalog.current()`
* already applies the promotion in force). It is never persisted on its own:
* an account with no saved visibility entry is evaluated fresh on every read,
* and the first toggle snapshots the result into an explicit list (see
* `visibility-store.ts`) so later catalog changes cannot undo the user's own
* choices.
*
* Reference price: the lowest positive credits rate among the catalog's
* DeepSeek models (both endpoints currently price DeepSeek-V4.1-Flash at
* `x0.11`). A model is "cheaper than DeepSeek" when its rate is strictly below
* that reference; a non-DeepSeek model priced at or above it stays hidden.
*
* When the catalog carries no priced DeepSeek model there is no reference to
* compare against and the policy hides nothing — failing open keeps a catalog
* whose price fields changed from emptying the picker.
*
* The international variant can pass {@link FALLBACK_DEEPSEEK_REFERENCE_RATE}
* as a fallback reference: its live catalog drops the DeepSeek rate during a
* promotion (the server writes the discounted price into the rate field, so
* the original is unknown) and its shipped fallback snapshot gained a priced
* DeepSeek row in fork.14. With the fallback reference the same default rule
* still hides expensive rows when the catalog alone cannot name a reference.
*
* @module dsh-workbuddy-connect/visibility-defaults
*/
/**
* Parse a model's credits multiplier into a number.
*
* Accepts the display spellings the catalog uses (`x0.11`, `x0.11 credits`,
* `0.11`) and returns `undefined` when no finite number can be read, so an
* absent or malformed rate is never mistaken for free.
*/
function modelCreditsRate(model) {
	const normalized = normalizeCredits(model.billing?.credits);
	if (normalized === void 0) return void 0;
	const match = /^x?\s*(\d+(?:\.\d+)?)$/iu.exec(normalized);
	if (match === null) return void 0;
	const value = Number(match[1]);
	return Number.isFinite(value) ? value : void 0;
}
/**
* Known paid DeepSeek rate used when the international catalog carries no
* priced DeepSeek row of its own: both endpoints price DeepSeek-V4.1-Flash at
* `x0.11` (fork.11 note). The CN variant keeps failing open in that case.
*/
const FALLBACK_DEEPSEEK_REFERENCE_RATE = .11;
/** Whether a model belongs to the DeepSeek family (by id or display name). */
function isDeepSeekModel(model) {
	return /deepseek/iu.test(model.id) || /deepseek/iu.test(model.name);
}
/** Whether a model costs nothing right now (flagged free or rated `x0.00`). */
function isFreeModel(model) {
	if (model.billing?.free === true) return true;
	const rate = modelCreditsRate(model);
	return rate !== void 0 && rate <= 0;
}
/**
* The price a model must beat to count as "cheaper than DeepSeek": the lowest
* positive rate among the catalog's DeepSeek models, or `undefined` when the
* catalog has no priced DeepSeek row to anchor the comparison.
*/
function deepSeekReferenceRate(models) {
	const rates = models.filter(isDeepSeekModel).map(modelCreditsRate).filter((rate) => rate !== void 0 && rate > 0);
	return rates.length === 0 ? void 0 : Math.min(...rates);
}
/**
* Model ids hidden under the default policy: everything that is neither free,
* nor DeepSeek, nor priced strictly below the DeepSeek reference rate.
*
* A model whose rate cannot be read is hidden once a reference exists: its
* price cannot be shown to be lower than DeepSeek's. Returns an empty list
* when no DeepSeek reference rate is available and no fallback reference was
* supplied (fail open).
*
* @param models - the catalog currently served.
* @param fallbackReferenceRate - reference to use when the catalog itself
*   carries no priced DeepSeek row (the international variant passes
*   {@link FALLBACK_DEEPSEEK_REFERENCE_RATE}).
*/
function defaultHiddenModelIds(models, fallbackReferenceRate) {
	const reference = deepSeekReferenceRate(models) ?? fallbackReferenceRate;
	if (reference === void 0) return [];
	return models.filter((model) => {
		if (isFreeModel(model) || isDeepSeekModel(model)) return false;
		const rate = modelCreditsRate(model);
		if (rate === void 0) return true;
		return rate >= reference;
	}).map((model) => model.id);
}
//#endregion
//#region src/quota-check.ts
/** Model the check targets by default: the one the user burns quota on. */
const QUOTA_CHECK_MODEL = "deepseek-v4.1-flash";
/**
* Interpret one attempt.
*
* The decision reads the upstream's *own* classification rather than a local
* status list, so a body that says "insufficient credit" is honoured even when
* it arrives as a 200-shaped envelope or an unexpected status — the same
* reasoning the chat path uses, and the reason `classifyUpstreamError` is
* shared rather than reimplemented here.
*/
function interpretQuotaCheck(attempt) {
	if (attempt.status === 200 && attempt.streamed) return { state: "available" };
	if (attempt.status === 0) return {
		state: "unknown",
		reason: attempt.detail ?? "transport error"
	};
	if (classifyUpstreamError(attempt.status, attempt.body ?? attempt.detail ?? "") === "hard_credit") return { state: "exhausted" };
	const code = attempt.errorCode === void 0 ? "" : ` (${attempt.errorCode})`;
	const detail = attempt.detail === void 0 ? "" : `: ${attempt.detail.slice(0, 200)}`;
	return {
		state: "unknown",
		reason: `status ${attempt.status}${code}${detail}`
	};
}
/**
* Check one account.
*
* A 200 that never streamed is *not* acceptance — it means the upstream opened
* a response and said nothing usable, which the probe treats as inconclusive
* and so does this. The timeout is owned here so a hung upstream cannot stall
* the sweep past one request.
*/
async function checkOneAccount(options) {
	const timeoutMs = options.timeoutMs ?? 3e4;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	let attempt;
	try {
		attempt = await options.send(controller.signal);
	} catch (error) {
		attempt = {
			status: 0,
			streamed: false,
			detail: `transport error: ${String(error)}`
		};
	} finally {
		clearTimeout(timer);
	}
	const interpreted = interpretQuotaCheck(attempt);
	return {
		id: options.id,
		...options.label === void 0 ? {} : { label: options.label },
		state: interpreted.state,
		status: attempt.status,
		...interpreted.reason === void 0 ? {} : { reason: interpreted.reason }
	};
}
/**
* Check several accounts, in order.
*
* Sequential on purpose, for the same reason the reasoning probe is: these are
* real requests against a rate-limited upstream, and a burst of parallel checks
* would be the one thing most likely to be answered with a 429 — which this
* module would then have to report as `unknown`, making a faster sweep less
* useful than a slower one.
*
* Never throws. One account's unexpected failure must not hide the others'
* results, because the whole value of the sweep is the comparison between them.
*/
async function checkAccounts(targets, options = {}) {
	const results = [];
	for (const target of targets) try {
		results.push(await checkOneAccount({
			id: target.id,
			...target.label === void 0 ? {} : { label: target.label },
			send: target.send,
			...options.timeoutMs === void 0 ? {} : { timeoutMs: options.timeoutMs }
		}));
	} catch (error) {
		results.push({
			id: target.id,
			...target.label === void 0 ? {} : { label: target.label },
			state: "unknown",
			status: 0,
			reason: `check failed: ${String(error).slice(0, 200)}`
		});
	}
	return results;
}
//#endregion
//#region src/quota-check-service.ts
/**
* Strip token-shaped content from an upstream's own words.
*
* A `reason` is built from the error body the upstream returned, and it leaves
* this process three times: to the card, into the persisted sweep file, and out
* through the CLI. The body is not expected to carry a credential — the plugin
* sends it in a header — but a free-text field written by a third party is not
* a place to assume, and the same redaction the account route and status route
* apply is applied here for exactly that reason.
*/
function redact(text) {
	return text.replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/gu, "[redacted token]").replace(/(\b(?:code|token|refresh_token|access_token)=)[^&\s]+/giu, "$1[redacted]");
}
/**
* Runs quota sweeps one at a time.
*
* A single in-flight promise is shared: a second press while the first sweep is
* talking to the upstream joins it rather than starting a competing set of
* requests, which is also what makes "is a sweep running?" answerable without a
* separate flag.
*/
var WorkBuddyQuotaCheckService = class {
	options;
	inflight;
	last;
	constructor(options) {
		this.options = options;
	}
	/** Whether a sweep is in flight right now. */
	isRunning() {
		return this.inflight !== void 0;
	}
	/**
	* The most recent sweep this process knows about.
	*
	* Falls back to the persisted one: the rows are the answer to a question the
	* user paid real requests for, so a host restart must not put them back to
	* "never checked". `running` still describes only this process.
	*/
	lastOutcome() {
		if (this.last !== void 0) return this.last;
		const stored = this.options.checks?.last();
		if (stored === void 0) return void 0;
		return {
			model: stored.model,
			checkedAt: stored.checkedAtMs,
			results: stored.results
		};
	}
	/**
	* Test every parked account against `model`.
	*
	* Never rejects: an unusable slot store or a credential that cannot be read
	* yields a `unknown` row for that account, because the value of the sweep is
	* the comparison between accounts and one bad row must not erase the rest.
	*/
	async checkAll(model) {
		const inflight = this.inflight;
		if (inflight !== void 0) return inflight;
		const run = this.run(model).finally(() => {
			this.inflight = void 0;
		});
		this.inflight = run;
		return run;
	}
	async run(model) {
		const checkedAt = Date.now();
		const slots = await this.readSlots();
		const results = (await checkAccounts(slots.map((slot) => ({
			id: slot.id,
			...slot.label === void 0 ? {} : { label: slot.label },
			send: (signal) => this.options.send(slot.credential, model, signal)
		})), { ...this.options.timeoutMs === void 0 ? {} : { timeoutMs: this.options.timeoutMs } })).map((result) => result.reason === void 0 ? result : {
			...result,
			reason: redact(result.reason)
		});
		for (const result of results) {
			const slot = slots.find((candidate) => candidate.id === result.id);
			if (slot === void 0) continue;
			const account = quotaAccountOf(slot.credential);
			if (result.state === "exhausted") this.options.quota.recordExhausted(account);
			else if (result.state === "available") this.options.quota.clear(account);
		}
		const outcome = {
			model,
			checkedAt,
			results
		};
		this.options.checks?.record({
			model,
			checkedAtMs: checkedAt,
			results
		});
		this.last = outcome;
		return outcome;
	}
	/** Read the parked slots, degrading to none when the store is unusable. */
	async readSlots() {
		const accounts = this.options.accounts;
		if (accounts === void 0) return [];
		try {
			return await accounts.list();
		} catch {
			return [];
		}
	}
};
/** Where the two endpoints live, per region. */
const CHECKIN_BASES = {
	cn: "https://www.codebuddy.cn",
	global: "https://www.workbuddy.ai"
};
/** The status path the region's desktop client calls. */
const CHECKIN_STATUS_PATH = {
	cn: "/v2/billing/meter/checkin-status",
	global: "/v2/billing/meter/checkin-activity-status"
};
/** The claim path; the same on both measured endpoints. */
const CHECKIN_CLAIM_PATH = "/v2/billing/meter/daily-checkin";
/**
* Official desktop client User-Agent for check-in calls. WorkBuddy 5.12+ sends
* `WORKBUDDY_CLIENT_USER_AGENT` on these two endpoints; honouring an explicitly
* configured one keeps requests aligned without guessing a build string.
*/
function checkinHeaders(credential) {
	const headers = workbuddyBillingHeaders(credential);
	const ua = process.env.WORKBUDDY_CLIENT_USER_AGENT?.trim();
	if (ua !== void 0 && ua !== "" && /^[\x20-\x7E]+$/u.test(ua)) headers["User-Agent"] = ua;
	return headers;
}
/** The default transport: one JSON POST, honouring the caller's signal. */
async function fetchJson(region, path, credential, signal) {
	const response = await fetch(`${CHECKIN_BASES[region]}${path}`, {
		method: "POST",
		headers: checkinHeaders(credential),
		body: JSON.stringify({}),
		signal
	});
	const text = await response.text();
	let document;
	try {
		document = text === "" ? void 0 : JSON.parse(text);
	} catch {
		document = void 0;
	}
	return {
		status: response.status,
		document,
		text
	};
}
/** Read a finite number off an unknown record. */
function numberAt(source, key) {
	const value = source[key];
	return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
/** Whether a value can be read field-by-field. */
function isRecord$1(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
/**
* Find the record that carries the activity fields.
*
* The CN endpoint wraps twice on some deployments (`{code,data:{data:{…}}}`)
* while the international one answers the fields at `data`; the shipped desktop
* reader looks through both, so this does too — but it still requires a
* recognisable field before treating a record as the activity, so an unrelated
* wrapper is never read as "no activity".
*/
function activityOf(document) {
	if (!isRecord$1(document)) return void 0;
	const candidates = [];
	const data = document["data"];
	if (isRecord$1(data)) {
		const inner = data["data"];
		if (isRecord$1(inner)) candidates.push(inner);
		candidates.push(data);
	}
	candidates.push(document);
	for (const candidate of candidates) if ("active" in candidate || "today_checked_in" in candidate) return candidate;
}
/**
* Interpret one status envelope.
*
* `active === false` is reported as `unavailable`, not as "already checked in":
* the CN endpoint was measured answering an all-false shell for personal
* accounts, and calling that "today is taken" would hide the fact that the
* account has no activity at all.
*/
function interpretCheckinStatus(response) {
	if (response.status !== 200) return {
		state: "unknown",
		reason: `status ${response.status}`,
		code: response.status
	};
	const envelope = isRecord$1(response.document) ? response.document : void 0;
	if (envelope === void 0) return {
		state: "unknown",
		reason: `non-JSON response: ${response.text.slice(0, 160)}`
	};
	const code = numberAt(envelope, "code");
	if (code !== void 0 && code !== 0) return {
		state: "unknown",
		reason: `code ${code}${typeof envelope["msg"] === "string" ? `: ${envelope["msg"].slice(0, 160)}` : ""}`,
		code
	};
	const activity = activityOf(response.document);
	if (activity === void 0) return {
		state: "unknown",
		reason: "no activity fields in the response"
	};
	const dailyCredit = numberAt(activity, "daily_credit");
	const todayCredit = numberAt(activity, "today_credit");
	const streakDays = numberAt(activity, "streak_days");
	const endTime = typeof activity["end_time"] === "string" && activity["end_time"] !== "" ? activity["end_time"] : void 0;
	const detail = {
		...dailyCredit === void 0 ? {} : { dailyCredit },
		...todayCredit === void 0 ? {} : { todayCredit },
		...streakDays === void 0 ? {} : { streakDays },
		...endTime === void 0 ? {} : { endTime }
	};
	if (activity["today_checked_in"] === true) return {
		state: "checked-in",
		...detail
	};
	if (activity["active"] === false) return {
		state: "unavailable",
		...detail
	};
	if (activity["active"] === true && activity["today_checked_in"] === false) return {
		state: "claimable",
		...detail
	};
	return {
		state: "unknown",
		reason: "activity state was not readable",
		...detail
	};
}
/**
* Interpret one claim envelope.
*
* The CN and international claim answers differ only in where the credit sits
* (`data.credit` on both, per the shipped readers), so one reader serves both.
* A non-zero `code` is the upstream's refusal; its `msg` is carried verbatim
* because "already checked in" and "activity ended" are both `code !== 0` and
* the user needs the distinction.
*/
function interpretCheckinClaim(response) {
	if (response.status !== 200) return {
		state: "failed",
		reason: `status ${response.status}`,
		code: response.status
	};
	if (!isRecord$1(response.document)) return {
		state: "failed",
		reason: `non-JSON response: ${response.text.slice(0, 160)}`
	};
	const envelope = response.document;
	const code = numberAt(envelope, "code");
	const message = typeof envelope["msg"] === "string" ? envelope["msg"] : void 0;
	if (code === 1001) return {
		state: "already",
		...message === void 0 ? {} : { reason: message.slice(0, 200) },
		code
	};
	if (code === 1002) return {
		state: "unavailable",
		...message === void 0 ? {} : { reason: message.slice(0, 200) },
		code
	};
	if (code !== void 0 && code !== 0) return {
		state: /(already|重复|已签|已领取|已签到|duplicate)/iu.test(message ?? "") ? "already" : "failed",
		...message === void 0 ? {} : { reason: message.slice(0, 200) },
		code
	};
	const data = isRecord$1(envelope["data"]) ? envelope["data"] : void 0;
	const credit = (data === void 0 ? void 0 : numberAt(data, "credit")) ?? numberAt(envelope, "credit");
	const bonusCredit = (data === void 0 ? void 0 : numberAt(data, "bonus_credit")) ?? numberAt(envelope, "bonus_credit");
	const dailyCredit = (data === void 0 ? void 0 : numberAt(data, "daily_credit")) ?? numberAt(envelope, "daily_credit");
	const creditDelayed = (data === void 0 ? void 0 : data["credit_delayed"]) ?? envelope["credit_delayed"];
	const streakDays = (data === void 0 ? void 0 : numberAt(data, "streak_days")) ?? numberAt(envelope, "streak_days");
	const isStreakDay = (data === void 0 ? void 0 : data["is_streak_day"]) ?? envelope["is_streak_day"];
	return {
		state: "claimed",
		...credit === void 0 ? {} : { credit },
		...bonusCredit === void 0 ? {} : { bonusCredit },
		...dailyCredit === void 0 ? {} : { dailyCredit },
		...typeof creditDelayed === "boolean" ? { creditDelayed } : {},
		...streakDays === void 0 ? {} : { streakDays },
		...typeof isStreakDay === "boolean" ? { isStreakDay } : {}
	};
}
function linkedController(timeoutMs, external) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(/* @__PURE__ */ new Error(`timed out after ${timeoutMs}ms`)), timeoutMs);
	const onExternalAbort = () => {
		controller.abort(external?.reason);
	};
	if (external !== void 0) {
		if (external.aborted) controller.abort(external.reason);
		else external.addEventListener("abort", onExternalAbort, { once: true });
	}
	return {
		controller,
		dispose: () => {
			clearTimeout(timer);
			external?.removeEventListener("abort", onExternalAbort);
		}
	};
}
function transportReason(prefix, error) {
	return `${prefix}: ${(error instanceof Error && error.name === "TimeoutError" ? "request timed out" : String(error)).slice(0, 160)}`;
}
/**
* Read one account's check-in state.
*
* Never throws: every failure becomes `unknown` with a reason, because a sweep
* over several accounts must not lose the accounts that did answer.
*/
async function readCheckinStatus(credential, options) {
	const { controller, dispose } = linkedController(options.timeoutMs ?? 2e4, options.signal);
	try {
		return interpretCheckinStatus(await (options.send ?? ((region, path, cred, signal) => fetchJson(region, path, cred, signal)))(options.region, CHECKIN_STATUS_PATH[options.region], credential, controller.signal));
	} catch (error) {
		return {
			state: "unknown",
			reason: transportReason("transport error", error)
		};
	} finally {
		dispose();
	}
}
/**
* Claim today's reward for one account.
*
* Never throws, for the same reason as {@link readCheckinStatus}. The caller is
* expected to have read the status first and skipped accounts that are already
* checked in or have no activity; this function does not second-guess that, so
* a direct call is exactly one claim request.
*/
async function claimCheckin(credential, options) {
	const { controller, dispose } = linkedController(options.timeoutMs ?? 2e4, options.signal);
	try {
		return interpretCheckinClaim(await (options.send ?? ((region, path, cred, signal) => fetchJson(region, path, cred, signal)))(options.region, CHECKIN_CLAIM_PATH, credential, controller.signal));
	} catch (error) {
		return {
			state: "failed",
			reason: transportReason("transport error", error)
		};
	} finally {
		dispose();
	}
}
//#endregion
//#region src/checkin-store.ts
/**
* Persisted daily check-in state.
*
* Survives DSH restarts so the card remembers today's last sweep and the daily
* automatic scheduler knows which accounts have already confirmed their reward
* today, without guessing from a volatile in-memory flag. Carries no tokens.
*/
const FORMAT_VERSION = 1;
const WORKBUDDY_CHECKIN_FILENAME = ".workbuddy-checkin.json";
function localDayKey(ms) {
	const date = new Date(ms);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function workbuddyCheckinPath(filename = WORKBUDDY_CHECKIN_FILENAME) {
	return join(resolveDshHome(), filename);
}
var WorkBuddyCheckinStore = class {
	path;
	document;
	loaded = false;
	constructor(options = {}) {
		this.path = typeof options === "string" ? options : options.path ?? workbuddyCheckinPath();
	}
	load() {
		if (this.loaded && this.document !== void 0) return this.document;
		this.loaded = true;
		this.document = {
			version: FORMAT_VERSION,
			days: {}
		};
		if (!existsSync(this.path)) return this.document;
		try {
			const raw = JSON.parse(readFileSync(this.path, "utf8"));
			if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return this.document;
			const doc = raw;
			if (doc["version"] !== FORMAT_VERSION) return this.document;
			const daysRaw = typeof doc["days"] === "object" && doc["days"] !== null ? doc["days"] : {};
			const days = {};
			for (const [day, value] of Object.entries(daysRaw)) {
				if (typeof value !== "object" || value === null) continue;
				const entry = value;
				const statesRaw = typeof entry["states"] === "object" && entry["states"] !== null ? entry["states"] : {};
				const states = {};
				for (const [key, state] of Object.entries(statesRaw)) if (state === "checked-in" || state === "claimed") states[key] = state;
				days[day] = {
					states,
					autoRuns: typeof entry["autoRuns"] === "number" && Number.isFinite(entry["autoRuns"]) ? entry["autoRuns"] : 0,
					lastAutoAtMs: typeof entry["lastAutoAtMs"] === "number" && Number.isFinite(entry["lastAutoAtMs"]) ? entry["lastAutoAtMs"] : 0
				};
			}
			const lastRaw = typeof doc["last"] === "object" && doc["last"] !== null ? doc["last"] : void 0;
			const last = lastRaw !== void 0 && typeof lastRaw["checkedAtMs"] === "number" && (lastRaw["trigger"] === "manual" || lastRaw["trigger"] === "auto") && Array.isArray(lastRaw["rows"]) ? {
				checkedAtMs: lastRaw["checkedAtMs"],
				trigger: lastRaw["trigger"],
				rows: lastRaw["rows"]
			} : void 0;
			this.document = {
				version: FORMAT_VERSION,
				...last === void 0 ? {} : { last },
				days
			};
			return this.document;
		} catch {
			return this.document;
		}
	}
	persist() {
		const doc = this.load();
		const keptDays = Object.keys(doc.days).sort().slice(-3);
		const days = {};
		for (const key of keptDays) days[key] = doc.days[key];
		const next = {
			version: FORMAT_VERSION,
			...doc.last === void 0 ? {} : { last: doc.last },
			days
		};
		try {
			const directory = dirname(this.path);
			if (!existsSync(directory)) mkdirSync(directory, {
				recursive: true,
				mode: 448
			});
			const temporary = resolve(`${this.path}.tmp`);
			writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, { mode: 384 });
			renameSync(temporary, this.path);
			this.document = next;
			return true;
		} catch {
			return false;
		}
	}
	day(ms) {
		return this.load().days[localDayKey(ms)] ?? {
			states: {},
			autoRuns: 0,
			lastAutoAtMs: 0
		};
	}
	recordOutcome(nowMs, accountKey, state) {
		const doc = this.load();
		const key = localDayKey(nowMs);
		const current = doc.days[key] ?? {
			states: {},
			autoRuns: 0,
			lastAutoAtMs: 0
		};
		current.states[accountKey] = state;
		doc.days[key] = current;
		this.persist();
	}
	recordAutoStart(nowMs) {
		const doc = this.load();
		const key = localDayKey(nowMs);
		const current = doc.days[key] ?? {
			states: {},
			autoRuns: 0,
			lastAutoAtMs: 0
		};
		current.autoRuns += 1;
		current.lastAutoAtMs = nowMs;
		doc.days[key] = current;
		this.persist();
	}
	recordLast(checkedAtMs, trigger, rows) {
		const doc = this.load();
		doc.last = {
			checkedAtMs,
			trigger,
			rows: JSON.parse(JSON.stringify(rows))
		};
		this.persist();
	}
	last() {
		const last = this.load().last;
		if (last === void 0) return void 0;
		const rows = [];
		for (const raw of last.rows) {
			if (typeof raw["id"] !== "string" || typeof raw["accountKey"] !== "string") continue;
			const status = raw["status"];
			const outcome = raw["outcome"];
			if (status !== "unavailable" && status !== "claimable" && status !== "checked-in" && status !== "unknown") continue;
			if (outcome !== "claimed" && outcome !== "skipped" && outcome !== "failed") continue;
			rows.push({
				id: raw["id"],
				accountKey: raw["accountKey"],
				...typeof raw["label"] === "string" ? { label: raw["label"] } : {},
				status,
				outcome,
				...typeof raw["credit"] === "number" ? { credit: raw["credit"] } : {},
				...typeof raw["dailyCredit"] === "number" ? { dailyCredit: raw["dailyCredit"] } : {},
				...typeof raw["streakDays"] === "number" ? { streakDays: raw["streakDays"] } : {},
				...typeof raw["reason"] === "string" ? { reason: raw["reason"] } : {}
			});
		}
		return {
			checkedAtMs: last.checkedAtMs,
			trigger: last.trigger,
			rows
		};
	}
};
function unauthorizedResult(result) {
	return isUpstreamUnauthorized({ code: result.code }) || result.code === 401;
}
var WorkBuddyCheckinService = class {
	options;
	now;
	inflight;
	controller = new AbortController();
	last;
	constructor(options) {
		this.options = options;
		this.now = options.now ?? (() => Date.now());
		this.last = options.records?.last();
	}
	isRunning() {
		return this.inflight !== void 0;
	}
	lastOutcome() {
		return this.last;
	}
	targets() {
		return this.options.resolveTargets();
	}
	/** Sweep stopping: abort any in-flight requests so they do not write late. */
	dispose() {
		this.controller.abort(/* @__PURE__ */ new Error("plugin stopping"));
	}
	async sweepAll(trigger = "manual") {
		const inflight = this.inflight;
		if (inflight !== void 0) return inflight;
		const execute = () => {
			const run = this.run(trigger).finally(() => {
				this.inflight = void 0;
			});
			this.inflight = run;
			return run;
		};
		if (this.options.lockPath === void 0) return execute();
		try {
			await mkdir(dirname(this.options.lockPath), {
				recursive: true,
				mode: 448
			});
			return await withFileLock(this.options.lockPath, execute, { waitMs: 5e3 });
		} catch {
			const sweep = {
				checkedAtMs: this.now(),
				trigger,
				rows: []
			};
			this.last = sweep;
			return sweep;
		}
	}
	/** Today marker for an account identity key, used by the auto scheduler. */
	confirmedToday(accountKey, nowMs = this.now()) {
		return this.options.records?.day(nowMs).states[accountKey] !== void 0;
	}
	recordAutoStart(nowMs = this.now()) {
		this.options.records?.recordAutoStart(nowMs);
	}
	async run(trigger) {
		const budgetController = new AbortController();
		const onDispose = () => {
			budgetController.abort(this.controller.signal.reason);
		};
		this.controller.signal.addEventListener("abort", onDispose, { once: true });
		const timer = setTimeout(() => budgetController.abort(/* @__PURE__ */ new Error("check-in sweep budget exhausted")), this.options.sweepBudgetMs ?? 15e4);
		timer.unref?.();
		try {
			let targets = [];
			try {
				targets = await this.options.resolveTargets();
			} catch (error) {
				targets = [];
			}
			const cap = this.options.maxAccounts ?? 10;
			const selected = targets.slice(0, cap);
			const transports = this.options.transports ?? this.defaultTransports();
			const rows = [];
			for (const target of selected) {
				if (budgetController.signal.aborted) {
					rows.push({
						id: target.id,
						accountKey: target.accountKey,
						...target.label === void 0 ? {} : { label: target.label },
						status: "unknown",
						outcome: "failed",
						reason: "签到超时或已取消（未处理完剩余账号）"
					});
					continue;
				}
				rows.push(await this.sweepOne(target, transports, budgetController.signal));
			}
			const sweep = {
				checkedAtMs: this.now(),
				trigger,
				rows
			};
			this.last = sweep;
			this.options.records?.recordLast(sweep.checkedAtMs, trigger, rows);
			return sweep;
		} finally {
			clearTimeout(timer);
			this.controller.signal.removeEventListener("abort", onDispose);
		}
	}
	defaultTransports() {
		const timeoutMs = this.options.timeoutMs;
		return {
			status: (credential, region, signal) => readCheckinStatus(credential, {
				region,
				signal,
				...timeoutMs === void 0 ? {} : { timeoutMs }
			}),
			claim: (credential, region, signal) => claimCheckin(credential, {
				region,
				signal,
				...timeoutMs === void 0 ? {} : { timeoutMs }
			})
		};
	}
	async withAuth(target, operation, unauthorized) {
		let cred;
		try {
			cred = await this.options.resolveCredential(target);
		} catch (error) {
			throw new Error(`凭据刷新失败：${String(error instanceof Error ? error.message : error).slice(0, 140)}`);
		}
		const first = await operation(cred);
		if (!unauthorized(first)) return first;
		let refreshed;
		try {
			refreshed = await this.options.refreshCredential(target);
		} catch (error) {
			throw new Error(`令牌失效且刷新失败：${String(error instanceof Error ? error.message : error).slice(0, 140)}`);
		}
		return await operation(refreshed);
	}
	async sweepOne(target, transports, signal) {
		const base = {
			id: target.id,
			accountKey: target.accountKey,
			...target.label === void 0 ? {} : { label: target.label }
		};
		let status;
		try {
			status = await this.withAuth(target, (credential) => transports.status(credential, this.options.region, signal), unauthorizedResult);
		} catch (error) {
			return {
				...base,
				status: "unknown",
				outcome: "failed",
				reason: String(error instanceof Error ? error.message : error).slice(0, 180)
			};
		}
		const statusDetail = {
			...status.dailyCredit === void 0 ? {} : { dailyCredit: status.dailyCredit },
			...status.streakDays === void 0 ? {} : { streakDays: status.streakDays }
		};
		if (status.state === "unavailable") return {
			...base,
			...statusDetail,
			status: "unavailable",
			outcome: "skipped",
			reason: status.reason ?? "no check-in activity for this account"
		};
		if (status.state === "checked-in") {
			this.options.records?.recordOutcome(this.now(), target.accountKey, "checked-in");
			return {
				...base,
				...statusDetail,
				status: "checked-in",
				outcome: "skipped",
				reason: status.reason ?? "already checked in today"
			};
		}
		if (status.state === "unknown") return {
			...base,
			...statusDetail,
			status: "unknown",
			outcome: "failed",
			...status.reason === void 0 ? {} : { reason: status.reason }
		};
		let claim;
		try {
			claim = await this.withAuth(target, (credential) => transports.claim(credential, this.options.region, signal), unauthorizedResult);
		} catch (error) {
			return {
				...base,
				...statusDetail,
				status: "claimable",
				outcome: "failed",
				reason: String(error instanceof Error ? error.message : error).slice(0, 180)
			};
		}
		if (claim.state === "claimed") {
			this.options.records?.recordOutcome(this.now(), target.accountKey, "claimed");
			return {
				...base,
				...statusDetail,
				...claim.credit !== void 0 ? { credit: claim.credit } : claim.dailyCredit !== void 0 ? { credit: claim.dailyCredit } : {},
				...claim.streakDays === void 0 ? {} : { streakDays: claim.streakDays },
				status: "checked-in",
				outcome: "claimed"
			};
		}
		if (claim.state === "already") {
			this.options.records?.recordOutcome(this.now(), target.accountKey, "checked-in");
			return {
				...base,
				...statusDetail,
				status: "checked-in",
				outcome: "skipped",
				reason: claim.reason ?? "already checked in today"
			};
		}
		if (claim.state === "unavailable") return {
			...base,
			...statusDetail,
			status: "unavailable",
			outcome: "skipped",
			reason: claim.reason ?? "not eligible"
		};
		return {
			...base,
			...statusDetail,
			status: "claimable",
			outcome: "failed",
			...claim.reason === void 0 ? {} : { reason: claim.reason }
		};
	}
};
/**
* Shortest interval between two automatic switches, in milliseconds.
*
* Without one, two accounts sitting either side of the threshold ping-pong: the
* decider is correct on every individual call and the aggregate behaviour is
* still nonsense. Ten minutes is long enough that a real working session
* produces at most a handful of moves, and short enough that an account that
* really has emptied is still abandoned promptly.
*/
const AUTO_SWITCH_DEFAULT_COOLDOWN_MS = 6e5;
/** Whether one observation could serve as the new account. */
function eligible(observation, active, threshold, region) {
	if (observation.id === active.id) return false;
	if (observation.expired === true) return false;
	if (observation.exhausted === true) return false;
	if (observation.unlimited === true) {
		if (region !== void 0 && observation.domain !== void 0) return regionOf(observation.domain) === region;
		return true;
	}
	if (observation.remaining === void 0) return false;
	if (observation.remaining <= threshold) return false;
	if (observation.remaining <= (active.remaining ?? 0)) return false;
	if (region !== void 0 && observation.domain !== void 0) {
		if (regionOf(observation.domain) !== region) return false;
	}
	return true;
}
/**
* Decide whether the served account should be abandoned, and for which one.
*
* Pure: same input, same output, no clock and no I/O. The caller supplies
* `coolingDown` rather than a timestamp pair precisely so the cooldown rule can
* be tested without waiting ten minutes.
*/
function decideAutoSwitch(input) {
	if (!input.enabled) return {
		action: "stay",
		reason: "disabled"
	};
	if (input.observations.length === 0) return {
		action: "stay",
		reason: "no-accounts"
	};
	const active = input.observations.find((observation) => observation.active);
	if (active === void 0) return {
		action: "stay",
		reason: "no-active-account"
	};
	const activeRemaining = active.remaining;
	if (active.unlimited === true) return {
		action: "stay",
		reason: "active-unlimited"
	};
	const refused = active.exhausted === true;
	if (!refused) {
		if (activeRemaining === void 0) return {
			action: "stay",
			reason: "active-balance-unknown"
		};
		if (activeRemaining > input.threshold) return {
			action: "stay",
			reason: "active-above-threshold",
			activeRemaining
		};
	}
	if (input.coolingDown && !refused) return {
		action: "stay",
		reason: "cooldown",
		...activeRemaining === void 0 ? {} : { activeRemaining }
	};
	const candidates = input.observations.filter((observation) => eligible(observation, active, input.threshold, input.region));
	if (candidates.length === 0) return {
		action: "stay",
		reason: input.observations.some((observation) => observation.id !== active.id && observation.remaining !== void 0) ? "no-better-account" : "nothing-to-gain",
		...activeRemaining === void 0 ? {} : { activeRemaining }
	};
	const best = [...candidates].sort((left, right) => {
		const leftUnlimited = left.unlimited === true ? 1 : 0;
		const rightUnlimited = right.unlimited === true ? 1 : 0;
		if (leftUnlimited !== rightUnlimited) return rightUnlimited - leftUnlimited;
		const delta = (right.remaining ?? 0) - (left.remaining ?? 0);
		if (delta !== 0) return delta;
		return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
	})[0];
	return {
		action: "switch",
		reason: refused ? "active-exhausted" : "active-below-threshold",
		targetId: best.id,
		...best.label === void 0 ? {} : { targetLabel: best.label },
		...activeRemaining === void 0 ? {} : { activeRemaining },
		...best.remaining === void 0 ? {} : { targetRemaining: best.remaining }
	};
}
/**
* Decide whether a *failed* chat request should immediately abandon its account.
*
* This is the second trigger, and it answers a different question from
* {@link decideAutoSwitch}: not "is this account running low" but "the upstream
* has just refused this account *right now*". It exists because the billing
* sweep runs on a timer, and a capped free tier can empty between two sweeps —
* the refusal is the earliest honest evidence, exactly as `quota-state` argues.
*
* Deliberately narrower than the balance path: it never consults a threshold,
* because there is nothing to weigh. The request already failed.
*/
function decideRefusalSwitch(input) {
	if (!input.enabled) return {
		action: "stay",
		reason: "disabled"
	};
	const active = input.observations.find((observation) => observation.active);
	if (active === void 0) return {
		action: "stay",
		reason: "no-active-account"
	};
	const activeRemaining = active.remaining;
	const candidates = input.observations.filter((observation) => eligible(observation, active, 49, input.region));
	if (candidates.length === 0) return {
		action: "stay",
		reason: "no-better-account",
		...activeRemaining === void 0 ? {} : { activeRemaining }
	};
	const best = [...candidates].sort((left, right) => {
		const leftUnlimited = left.unlimited === true ? 1 : 0;
		const rightUnlimited = right.unlimited === true ? 1 : 0;
		if (leftUnlimited !== rightUnlimited) return rightUnlimited - leftUnlimited;
		const delta = (right.remaining ?? 0) - (left.remaining ?? 0);
		if (delta !== 0) return delta;
		return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
	})[0];
	return {
		action: "switch",
		reason: "active-exhausted",
		targetId: best.id,
		...best.label === void 0 ? {} : { targetLabel: best.label },
		...activeRemaining === void 0 ? {} : { activeRemaining },
		...best.remaining === void 0 ? {} : { targetRemaining: best.remaining }
	};
}
//#endregion
//#region src/auto-switch-service.ts
/** Redact token-shaped content from an upstream message. */
function sanitise(error) {
	return (error instanceof Error ? error.message : String(error)).replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/gu, "[redacted token]").replace(/(\b(?:code|token|refresh_token|access_token)=)[^&\s]+/giu, "$1[redacted]").slice(0, 200);
}
/** Whether a slot's stored access token is already past its expiry. */
function slotExpired(slot, nowMs) {
	return slot.credential.expiresAtMs > 0 && slot.credential.expiresAtMs <= nowMs;
}
/**
* Reads every parked account's balance, decides, and switches.
*
* Sweeps are serialised through one in-flight promise: two concurrent sweeps
* would double the billing reads and — worse — could each pick a different
* target from the same stale view, so the second would overwrite the first.
*/
var WorkBuddyAutoSwitchService = class {
	options;
	/**
	* The post-switch hook, installable after construction.
	*
	* Held apart from {@link options} (which is readonly) because the hook needs
	* the applied plugin's state and is therefore only available later.
	*/
	onChange;
	inflight;
	lastSweep;
	lastSwitch;
	lastSwitchAtMs = 0;
	/**
	* Switches are counted so an oscillation is visible rather than silent. The
	* cooldown is the actual defence; this is what lets a user see that it keeps
	* happening instead of wondering why their account changed again.
	*/
	switchCount = 0;
	constructor(options) {
		this.options = options;
		this.onChange = options.onChange;
	}
	/** Whether a sweep is in flight right now. */
	isRunning() {
		return this.inflight !== void 0;
	}
	/** The most recent sweep this process performed. */
	lastOutcome() {
		return this.lastSweep;
	}
	/** The most recent switch this process performed, if any. */
	lastSwitchRecord() {
		return this.lastSwitch;
	}
	/**
	* Install the post-switch hook.
	*
	* Set separately rather than passed to the constructor because the hook needs
	* the running plugin's state (`adoptIdentity` lives inside the applied plugin
	* closure), while the service is built earlier, when the variant's stores are
	* assembled. A switch lands on disk either way; without this hook the host
	* would simply notice the new account at its next reconcile instead of
	* immediately.
	*/
	setOnChange(hook) {
		this.onChange = hook;
	}
	/** How many automatic switches this process has performed. */
	totalSwitches() {
		return this.switchCount;
	}
	now() {
		return this.options.now?.() ?? Date.now();
	}
	enabled() {
		return this.options.enabled?.() ?? false;
	}
	threshold() {
		const value = this.options.threshold?.() ?? 49;
		return Number.isFinite(value) && value >= 0 ? value : 49;
	}
	cooldownMs() {
		const value = this.options.cooldownMs ?? 6e5;
		return Number.isFinite(value) && value >= 0 ? value : AUTO_SWITCH_DEFAULT_COOLDOWN_MS;
	}
	async readBalance(credential) {
		let initial = credential;
		if (this.options.resolveCredential !== void 0) initial = await this.options.resolveCredential(credential);
		try {
			return await this.options.readCredits(initial);
		} catch (error) {
			if (!isUpstreamUnauthorized(error) || this.options.refreshCredential === void 0) throw error;
			const refreshed = await this.options.refreshCredential(initial);
			return await this.options.readCredits(refreshed);
		}
	}
	/** Whether the cooldown is still running. */
	coolingDown() {
		if (this.lastSwitchAtMs === 0) return false;
		return this.now() - this.lastSwitchAtMs < this.cooldownMs();
	}
	/**
	* One full sweep: read every balance, decide, and act.
	*
	* Never rejects. A sweep that cannot read anything reports rows with errors
	* and a `stay` decision, because the value of the sweep is what the user can
	* see about their accounts — losing that to an exception would hide the very
	* diagnosis they need.
	*/
	async sweep() {
		const inflight = this.inflight;
		if (inflight !== void 0) return inflight;
		const run = this.run().finally(() => {
			this.inflight = void 0;
		});
		this.inflight = run;
		return run;
	}
	async readSlots() {
		try {
			return await this.options.accounts.list();
		} catch (error) {
			this.options.logger?.warn("dsh-workbuddy-connect: auto-switch could not read the slot store", error);
			return [];
		}
	}
	/**
	* Observe one account.
	*
	* The returned row always describes the account; only `remaining` is absent
	* when the read failed. Keeping the failure in the row (rather than dropping
	* the account) is what lets the card show "could not read" instead of
	* silently listing four accounts when there are five.
	*/
	async observe(slot, activeId, nowMs) {
		const quotaAccount = quotaAccountOf(slot.credential);
		const exhausted = this.options.quota?.isExhausted(quotaAccount) === true;
		const base = {
			id: slot.id,
			...slot.label === void 0 ? {} : { label: slot.label },
			active: slot.id === activeId
		};
		const observationBase = {
			...base,
			...slot.credential.domain === "" ? {} : { domain: slot.credential.domain },
			...exhausted ? { exhausted: true } : {},
			...slotExpired(slot, nowMs) ? { expired: true } : {}
		};
		try {
			const credits = await this.readBalance(slot.credential);
			const unlimited = credits.unlimited === true;
			const remaining = unlimited ? void 0 : credits.total;
			return {
				row: {
					...base,
					...unlimited ? { unlimited: true } : {},
					...remaining === void 0 ? {} : { remaining }
				},
				observation: {
					...observationBase,
					...unlimited ? { unlimited: true } : {},
					...remaining === void 0 ? {} : { remaining }
				}
			};
		} catch (error) {
			const reason = sanitise(error);
			return {
				row: {
					...base,
					error: reason
				},
				observation: observationBase
			};
		}
	}
	async run() {
		const nowMs = this.now();
		const threshold = this.threshold();
		const slots = (await this.readSlots()).slice(0, this.options.maxAccounts ?? 10);
		const activeId = await this.options.accounts.activeId().catch(() => void 0);
		const rows = [];
		const observations = [];
		for (const slot of slots) {
			const observed = await this.observe(slot, activeId, nowMs);
			rows.push(observed.row);
			observations.push(observed.observation);
		}
		const decision = decideAutoSwitch({
			enabled: this.enabled(),
			threshold,
			coolingDown: this.coolingDown(),
			observations,
			...this.options.region === void 0 ? {} : { region: this.options.region }
		});
		const sweep = {
			checkedAtMs: nowMs,
			threshold,
			rows,
			decision,
			switched: false
		};
		if (decision.action !== "switch") {
			this.lastSweep = sweep;
			return sweep;
		}
		const performed = await this.commit(decision, activeId);
		const result = {
			...sweep,
			switched: performed.ok,
			...performed.error === void 0 ? {} : { switchError: performed.error }
		};
		this.lastSweep = result;
		return result;
	}
	/**
	* Perform one switch and record it.
	*
	* The cooldown clock is advanced only on success: a refused write means the
	* account did not actually change, and treating it as a switch would both
	* misreport the state and block the next, possibly successful, attempt.
	*/
	async commit(decision, fromId) {
		try {
			await this.options.accounts.setActive(decision.targetId);
		} catch (error) {
			const reason = sanitise(error);
			this.options.logger?.warn("dsh-workbuddy-connect: automatic account switch failed", reason);
			return {
				ok: false,
				error: reason
			};
		}
		const atMs = this.now();
		this.lastSwitchAtMs = atMs;
		this.switchCount += 1;
		this.lastSwitch = {
			atMs,
			fromId: fromId ?? "(unknown)",
			toId: decision.targetId,
			reason: decision.reason,
			...decision.activeRemaining === void 0 ? {} : { fromRemaining: decision.activeRemaining },
			...decision.targetRemaining === void 0 ? {} : { toRemaining: decision.targetRemaining }
		};
		try {
			await this.onChange?.();
		} catch (error) {
			this.options.logger?.warn("dsh-workbuddy-connect: account change could not be applied after an automatic switch", error);
		}
		return { ok: true };
	}
	/**
	* React to a chat request the upstream refused for insufficient credit.
	*
	* Deliberately separate from {@link sweep}: the sweep runs on a timer and can
	* be minutes stale, while this fires at the exact moment the account is known
	* to be unusable. It reuses the same decider for candidate selection so the
	* two triggers cannot disagree about which account is a good target, but it
	* skips the balance reads for the accounts it must not choose anyway.
	*
	* Also deliberately ignores the cooldown: an account the upstream has just
	* refused cannot serve the next request at all, so waiting out the timer would
	* only spread the failure over more turns.
	*
	* Never throws, and never lets a failure here replace the chat error the
	* caller is already reporting.
	*/
	async onRefusal(account) {
		if (!this.enabled()) return void 0;
		try {
			const slots = (await this.readSlots()).slice(0, this.options.maxAccounts ?? 10);
			if (slots.length < 2) return void 0;
			const nowMs = this.now();
			const observations = [];
			for (const slot of slots) {
				const slotAccount = quotaAccountOf(slot.credential);
				const isRefused = slotAccount !== void 0 && slotAccount === account;
				const observation = {
					id: slot.id,
					...slot.label === void 0 ? {} : { label: slot.label },
					active: isRefused,
					...slot.credential.domain === "" ? {} : { domain: slot.credential.domain },
					...slotExpired(slot, nowMs) ? { expired: true } : {},
					...this.options.quota?.isExhausted(slotAccount) === true ? { exhausted: true } : {}
				};
				if (!isRefused) try {
					const credits = await this.readBalance(slot.credential);
					const unlimited = credits.unlimited === true;
					observations.push({
						...observation,
						...unlimited ? { unlimited: true } : {},
						...unlimited ? {} : { remaining: credits.total }
					});
					continue;
				} catch {}
				observations.push(observation);
			}
			const decision = decideRefusalSwitch({
				enabled: true,
				observations,
				...this.options.region === void 0 ? {} : { region: this.options.region }
			});
			if (decision.action !== "switch") return void 0;
			return (await this.commit(decision, observations.find((o) => o.active)?.id)).ok ? this.lastSwitch : void 0;
		} catch (error) {
			this.options.logger?.warn("dsh-workbuddy-connect: automatic switch after a refusal failed", sanitise(error));
			return;
		}
	}
};
//#endregion
//#region src/adapter.ts
/**
* The `workbuddy` pi-ai provider: one loopback-backed adapter registered
* into the Harness LLM seam, assembled from public `dsh-llm-pi-ai`
* extension points the way `dsh-codex-connect` assembles its Codex route.
*
* @module dsh-workbuddy-connect/adapter
*/
/** Provider route this bundle owns. */
const WORKBUDDY_PROVIDER = "workbuddy";
/** Provider idle ceiling while one stream read is outstanding. */
const WORKBUDDY_STREAM_IDLE_TIMEOUT_MS = 3e5;
/**
* Image-request budgets at the dsh-llm-pi-ai defaults. The count, offload,
* and byte-divisor fields became required when 0.3.0-rc.2 split the image
* policy into count, byte, and pixel budgets (`maxRequestImages`,
* `imageOffloadCountQuantum`, `requestImageBudgetCount`). They bound requests
* to models whose catalog entry declares `supportsImages`; text-only models
* never receive images.
*/
const REQUEST_IMAGE_BUDGETS = {
	maxRequestImageBytes: 20971520,
	maxRequestImages: 50,
	imageOffloadCountQuantum: 10,
	requestImageBudgetCount: 20,
	requestImagePixelBudget: 4194304,
	maxImageBytes: 1048576
};
/**
* Inert pi-ai auth plane. The workbuddy route authenticates only through the
* shim shared secret resolved per request by `resolveApiKey`, so pi-ai's own
* credential lifecycle and ambient discovery must never manufacture a
* credential for it. `PiAiAdapterOptions.auth` is required since 0.1.1-rc.2;
* every ambient question here answers "nothing stored, nothing set".
*/
const INERT_AUTH = {
	credentials: {
		async read() {},
		async list() {
			return [];
		},
		async modify() {
			throw new Error("dsh-workbuddy-connect: the workbuddy route has no pi-ai credential lifecycle");
		},
		async delete() {}
	},
	authContext: {
		async env() {},
		async fileExists() {
			return false;
		}
	}
};
/** No per-token pricing is knowable for a subscription quota; report zero. */
const NO_COST = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0
};
/**
* Translate the request-image contract across the two attachment-service
* generations a link-installed plugin can straddle.
*
* A `link:` install resolves its platform imports from the *repository's*
* node_modules (Node follows the symlink's real path), so this adapter always
* runs against the pi-ai it was built with — while the attachment service
* comes from the host. Those two generations disagree on what
* `readImageRequest(ref, policyOrTarget)` receives:
*
* - dsh-attachment-local ≤0.1.5: a route policy `{ maxPixels, maxBytes }`,
*   and `validatePolicy` throws `Image request maxPixels must be a positive
*   integer.` when `maxPixels` is missing.
* - 0.1.6+: a per-image target `{ width, height, maxBytes }` with no
*   `maxPixels` at all, validated by `validateTarget`.
*
* A 0.1.6-built pi-ai on a 0.1.5 host therefore hands the old store a target
* the old store rejects, and every image-bearing request fails before it is
* sent. The wrapper below fills the route's own pixel budget into a target
* that lacks it: the 0.1.5 store then computes the same dimensions pi-ai's
* budget already chose, and a 0.1.6 store ignores the extra key.
*/
function withLegacyImageBudget(store) {
	return new Proxy(store, { get(target, property, receiver) {
		if (property === "imageHostPath") return target.imageHostPath.bind(target);
		if (property !== "readImageRequest") return Reflect.get(target, property, receiver);
		return (...args) => {
			const [ref, policy, signal] = args;
			const present = policy?.maxPixels;
			const withPixels = Number.isSafeInteger(present) && present > 0 ? policy : {
				...policy,
				maxPixels: REQUEST_IMAGE_BUDGETS.requestImagePixelBudget
			};
			return target.readImageRequest(ref, withPixels, signal);
		};
	} });
}
/**
* The suffix appended to a model's display name so its billing rate is visible
* wherever the name is shown.
*
* The separator is a middle dot rather than a hyphen or colon: model names
* already contain hyphens (`GLM-5.3-Flash`, `Deepseek-V4-Flash`), so a hyphen
* separator would be ambiguous about where the name ends and the rate begins.
*/
const RATE_SEPARATOR = " · ";
/**
* Append the billing rate to one model's display name.
*
* The rate AND the declared promo badges ride the *name* alone: since DSH
* 0.1.2 the composer's model seat (`ModelSelect`) renders `model.name` only —
* `description` is no longer read there at all (the 0.1.1-era client rendered
* it, which is why the badges used to be visible in the seat). The `/model`
* popup renders the name too, so a separate `description` copy would either
* duplicate (rate) or vanish (badges) depending on client generation.
*
* This is display-only and cannot affect routing: the wire request is built
* from `model.id` (pi-ai's completions API sets `model: model.id`), the
* selection a picker submits is `{provider, model: id, reasoningEffort}`, and
* `dsh-llm` validates `name` as a non-empty string without comparing its
* contents. Nothing in the host resolves a model *by* name.
*/
/**
* The catalog display suffix: the billing rate followed by the declared promo
* badges (`限时免费`, `夜间折扣`), or undefined when the row carries neither.
* The badge labels are the upstream's own spellings and the host seam has no
* locale service, so non-Chinese UIs see them verbatim — accepted until the
* picker grows a localized badge slot.
*/
function displaySuffix(info) {
	const parts = [normalizeCredits(info.billing?.credits), ...info.billing?.badges ?? []].filter((part) => part !== void 0 && part !== "");
	return parts.length === 0 ? void 0 : parts.join(" · ");
}
/** Append the catalog display suffix to one model's display name. */
function withCatalogDisplay(name, info) {
	const suffix = displaySuffix(info);
	return suffix === void 0 ? name : `${name}${RATE_SEPARATOR}${suffix}`;
}
/**
* Resolve a WorkBuddy model's reasoning capability into pi-ai's
* `thinkingLevelMap` (every level pinned to its wire spelling or `null` for
* unsupported), mirroring `dsh-llm-pi-ai`'s own `resolveModelReasoning`.
*
* Two sources, strictly ordered (`docs/reasoning-effort-probe-plan.md` §5):
*
* 1. **The declared set.** When the upstream declares a non-empty
*    `supportedEfforts`, exactly those values are offered and nothing else.
*    This always wins: an observation never widens or narrows a declared set.
* 2. **A local observation.** Rows without a declared set (the older
*    `{effort, summary}` shape) normally get no control at all — their
*    selectable set is client-side knowledge the catalog does not carry, and
*    the desktop app differs per model there. If the user authorized a probe
*    and it established that the upstream *validates* the parameter, the
*    verified spellings are offered.
*
* A `non-validating` observation deliberately yields no control: the upstream
* accepts values that cannot exist (measured on `glm-5.2`), so every per-level
* acceptance it produced would be a false positive.
*
* `off` is offered only when the upstream declares `canDisableThinking: true`.
* It is never probed — disabling thinking is a separate capability, and the
* per-model acceptance of `off` cannot be inferred from the row's shape.
*
* The CN endpoint vetoes `off` further, on models declaring `onlyReasoning`
* (#87) — see {@link region} below. That rule is deliberately region-scoped:
* the contradiction it resolves was measured on the CN catalog, and applying
* it everywhere would have changed which levels the international picker
* offers, which is outside this issue.
*
* The offered set is described internally as "verified accepted", never as
* "verified effective": acceptance proves the upstream did not reject the
* spelling, not that it changes what the model does.
*
* @param region - the endpoint this descriptor is for. Decides only whether
* the `onlyReasoning` veto applies; every other rule is shared. Passed from
* the variant descriptor, never inferred from a model id or a name.
*/
function reasoningFields(info, observed, region = "cn") {
	const reasoning = info.reasoning;
	if (reasoning === void 0 || reasoning.supports !== true) return { reasoning: false };
	const declared = reasoning.supportedEfforts;
	const efforts = declared !== void 0 && declared.length > 0 ? declared : observed?.validation === "validating" && observed.efforts.length > 0 ? observed.efforts : void 0;
	if (efforts === void 0) return { reasoning: false };
	return {
		reasoning: true,
		thinkingLevelMap: {
			off: reasoning.canDisableThinking === true && (region !== "cn" || reasoning.onlyReasoning !== true) && declared !== void 0 && declared.length > 0 ? "off" : null,
			minimal: null,
			low: efforts.includes("low") ? "low" : null,
			medium: efforts.includes("medium") ? "medium" : null,
			high: efforts.includes("high") ? "high" : null,
			xhigh: efforts.includes("xhigh") ? "xhigh" : null,
			max: efforts.includes("max") ? "max" : null
		}
	};
}
/** Build one pi-ai model descriptor pointing at the loopback shim. */
function toPiModel(info, baseUrl, observed, providerId, region) {
	return {
		id: info.id,
		name: info.name,
		api: "openai-completions",
		provider: providerId,
		baseUrl,
		input: info.supportsImages === true ? ["text", "image"] : ["text"],
		...reasoningFields(info, observed, region),
		cost: NO_COST,
		contextWindow: info.contextWindow,
		maxTokens: info.maxTokens,
		compat: { maxTokensField: "max_tokens" }
	};
}
/**
* Assemble the adapter. The provider's `getModels` reads the live catalog,
* and every model's `baseUrl` is re-resolved per read so the shim's
* ephemeral port applies from the first snapshot after startup.
*
* The profile is constructed by hand rather than through dsh-llm-pi-ai's
* internal `resolveProfiles()`: that helper is not part of the package's
* public export surface (root entry, `lib/` deep imports blocked by the
* exports map, `src/` not shipped), so hand-assembly is the only supported
* path and every newly required field must be adopted here explicitly —
* `modelErrors` since 0.1.5-alpha.2 (#12).
*/
function createWorkBuddyAdapter(options) {
	const { shim, store, catalog, resolveAttachments, resolveImageAccess, observe, hidden } = options;
	const providerId = options.providerId ?? "workbuddy";
	const displayName = options.displayName ?? "WorkBuddy";
	const region = options.region ?? "cn";
	const buildModels = () => {
		const baseUrl = `${shim.baseUrl()}/v1`;
		return catalog.current().map((info) => toPiModel(info, baseUrl, observe?.(info.id), providerId, region));
	};
	const provider = {
		...createProvider({
			id: providerId,
			name: displayName,
			auth: { apiKey: {
				name: "WorkBuddy OAuth bearer token",
				async resolve({ credential }) {
					const apiKey = credential?.key;
					return apiKey === void 0 || apiKey.length === 0 ? void 0 : {
						auth: { apiKey },
						source: "WorkBuddy"
					};
				}
			} },
			models: buildModels(),
			api: openAICompletionsApi()
		}),
		getModels: () => buildModels()
	};
	const profile = {
		provider: providerId,
		displayName,
		streamIdleTimeoutMs: WORKBUDDY_STREAM_IDLE_TIMEOUT_MS,
		retryPolicy: resolveRetryPolicy(void 0, "dsh-workbuddy-connect retryPolicy"),
		configuredMaxTokens: /* @__PURE__ */ new Map(),
		modelErrors: /* @__PURE__ */ new Map(),
		...REQUEST_IMAGE_BUDGETS,
		piProvider: provider
	};
	let profiles = /* @__PURE__ */ new Map([[providerId, profile]]);
	return {
		adapter: new WorkBuddyPiAiAdapter(catalog, hidden ?? (() => []), {
			profiles: () => profiles,
			auth: INERT_AUTH,
			resolveApiKey: async () => shim.token(),
			...resolveAttachments === void 0 ? {} : { resolveAttachments: () => {
				const store = resolveAttachments();
				return store === void 0 ? void 0 : withLegacyImageBudget(store);
			} },
			...resolveImageAccess === void 0 ? {} : { resolveImageAccess }
		}),
		invalidate: () => {
			profiles = /* @__PURE__ */ new Map([[providerId, profile]]);
		}
	};
}
/**
* The WorkBuddy route's adapter: `PiAiAdapter` with the billing rate folded
* into the catalog answers it returns to the DSH model pickers.
*
* `PiAiAdapter.listModels()` and `.resolveModel()` build their answers straight
* from the pi-ai descriptors, which carry no billing fact, so the rate is
* layered on here by looking the model up in the live catalog. Both overrides
* delegate to `super` and then rewrite only the display fields, so streaming,
* capability resolution, and effort mapping stay exactly as `dsh-llm-pi-ai`
* implements them.
*
* A model missing from the catalog (an id the shim would serve but the last
* upstream refresh did not list) falls through with its name untouched rather
* than being dropped: catalog membership is advisory, and the seam tolerates
* serving an unlisted id.
*/
var WorkBuddyPiAiAdapter = class extends PiAiAdapter {
	catalog;
	hidden;
	constructor(catalog, hidden, options) {
		super(options);
		this.catalog = catalog;
		this.hidden = hidden;
	}
	/** Catalog entry for one model id, or undefined when the catalog omits it. */
	infoFor(model) {
		return this.catalog.current().find((entry) => entry.id === model);
	}
	async listModels(provider) {
		const models = await super.listModels(provider);
		const hidden = new Set(this.hidden());
		return models.flatMap((model) => {
			if (hidden.has(model.id)) return [];
			const info = this.infoFor(model.id);
			if (info === void 0) return [model];
			return [{
				...model,
				name: withCatalogDisplay(model.name, info)
			}];
		});
	}
	async resolveModel(provider, model, signal) {
		const resolved = await super.resolveModel(provider, model, signal);
		const info = this.infoFor(model);
		if (info === void 0) return resolved;
		return {
			...resolved,
			name: withCatalogDisplay(resolved.name, info)
		};
	}
};
//#endregion
//#region src/loopback.ts
/** Loopback hostnames a local plugin surface may be addressed by. */
const LOOPBACK_HOSTS = /* @__PURE__ */ new Set([
	"127.0.0.1",
	"localhost",
	"[::1]"
]);
/**
* Ports fetch refuses to connect to, per the fetch standard's port blocking
* table (https://fetch.spec.whatwg.org/#port-blocking). Kept in sync with the
* `badPorts` table undici ships: only the entries a host's ephemeral range can
* actually reach matter, but carrying the whole list costs nothing and keeps
* the check honest on machines with a customised range.
*/
const FETCH_BLOCKED_PORTS = /* @__PURE__ */ new Set([
	1,
	7,
	9,
	11,
	13,
	15,
	17,
	19,
	20,
	21,
	22,
	23,
	25,
	37,
	42,
	43,
	53,
	69,
	77,
	79,
	87,
	95,
	101,
	102,
	103,
	104,
	109,
	110,
	111,
	113,
	115,
	117,
	119,
	123,
	135,
	137,
	139,
	143,
	161,
	179,
	389,
	427,
	465,
	512,
	513,
	514,
	515,
	526,
	530,
	531,
	532,
	540,
	548,
	554,
	556,
	563,
	587,
	601,
	636,
	989,
	990,
	993,
	995,
	1719,
	1720,
	1723,
	2049,
	3659,
	4045,
	4190,
	5060,
	5061,
	6e3,
	6566,
	6665,
	6666,
	6667,
	6668,
	6669,
	6679,
	6697,
	10080
]);
/** Whether fetch (and therefore pi-ai) refuses to connect to `port`. */
function isFetchBlockedPort(port) {
	return FETCH_BLOCKED_PORTS.has(port);
}
/**
* Bind `server` to an ephemeral port fetch will actually connect to, and
* resolve with the address it ended up on.
*
* `listen(0)` lets the OS hand out any free ephemeral port, and a handful of
* the ports it can hand out are on the fetch standard's bad-port list: fetch
* refuses to connect to them and fails with `TypeError: fetch failed` before a
* socket is opened. The shim is only ever reached through fetch (pi-ai calls
* it), so settling on one of those ports leaves the plugin with an endpoint
* that answers raw HTTP and rejects every real request. The port is not
* negotiable at request time, so the only fix is to bind again.
*
* A blocked port is closed and rebound; a listen error is fatal, as it was
* before, because nothing about picking another port would fix it.
*/
async function bindToUsablePort(server, options) {
	const maxAttempts = Math.max(1, options.maxAttempts ?? 16);
	const isPortBlocked = options.isPortBlocked ?? isFetchBlockedPort;
	let lastBlockedPort = 0;
	for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
		const address = await listenOnEphemeralPort(server, options.host);
		if (!isPortBlocked(address.port)) return address;
		lastBlockedPort = address.port;
		options.onBlockedPort?.(address.port, attempt);
		await closeQuietly(server);
	}
	throw new Error(`could not bind a fetch-reachable loopback port after ${maxAttempts} attempts (last blocked port: ${lastBlockedPort})`);
}
/** One `listen(0)` on `host`, resolving with the address the OS handed out. */
function listenOnEphemeralPort(server, host) {
	return new Promise((resolve, reject) => {
		const cleanup = () => {
			server.off("listening", onListening);
			server.off("error", onError);
		};
		const onListening = () => {
			cleanup();
			const address = server.address();
			if (address === null || typeof address === "string") {
				reject(/* @__PURE__ */ new Error("workbuddy shim has no listening address"));
				return;
			}
			resolve(address);
		};
		const onError = (error) => {
			cleanup();
			reject(error);
		};
		server.once("listening", onListening);
		server.once("error", onError);
		server.listen(0, host);
	});
}
/** Close between attempts; a listener that already closed is not an error here. */
function closeQuietly(server) {
	return new Promise((resolve) => {
		server.closeAllConnections();
		server.close(() => resolve());
	});
}
/** Strip the optional :port from a Host header value, IPv6-bracket aware. */
function hostnameOfHost(host) {
	let hostname = host.trim().toLowerCase();
	if (hostname.startsWith("[")) {
		const end = hostname.indexOf("]");
		return end === -1 ? hostname : hostname.slice(0, end + 1);
	}
	const colon = hostname.lastIndexOf(":");
	if (colon !== -1 && !hostname.slice(0, colon).includes(":") && /^\d+$/.test(hostname.slice(colon + 1))) hostname = hostname.slice(0, colon);
	return hostname;
}
/**
* The request's Host header must name the loopback interface. A DNS-rebinding
* page (attacker domain re-resolved to 127.0.0.1) sends its own domain in
* Host, so this check drops those before any routing happens.
*/
function hostIsLoopback(host) {
	if (host === void 0 || host.trim() === "") return false;
	return LOOPBACK_HOSTS.has(hostnameOfHost(host));
}
/**
* A browser-sent Origin (present header) must be loopback. Non-browser
* clients (the plugin's own fetch calls) send no Origin at all and pass.
*/
function originIsLoopback(origin) {
	if (origin === void 0 || origin.trim() === "") return true;
	try {
		const { hostname } = new URL(origin);
		return LOOPBACK_HOSTS.has(hostname) || hostname === "::1";
	} catch {
		return false;
	}
}
//#endregion
//#region src/quota-hint.ts
/**
* How many alternatives the hint names before summarising the rest.
*
* Two is deliberate: the point is to make the *next step* obvious, and a list
* of every parked account would bury that step in an error message. The card is
* where the full list belongs.
*/
const MAX_NAMED_ALTERNATIVES = 2;
/**
* The display name for one account: its label, else its nickname, else a
* shortened slot id.
*
* A slot always has *some* name to show — a bare "switch to another account"
* with no noun is not actionable — and the id is the last resort because it is
* at least the exact string the user would type on the command line.
*/
function quotaHintAccountName(account) {
	const label = account.label?.trim() ?? "";
	if (label !== "") return label;
	const nickname = account.nickname?.trim() ?? "";
	if (nickname !== "") return nickname;
	return account.id;
}
/**
* Every parked account that could plausibly serve the next request.
*
* Excluded: the account that was just refused, and any account carrying its own
* live exhaustion verdict — recommending an account the plugin has just watched
* run dry would send the user in a circle.
*/
function quotaHintAlternatives(slots, exhaustedAccount, quota) {
	const candidates = [];
	for (const slot of slots) {
		const identity = quotaAccountOf(slot.credential);
		if (identity !== void 0 && identity === exhaustedAccount) continue;
		if (quota.isExhausted(identity)) continue;
		candidates.push({
			id: slot.id,
			...slot.label === void 0 ? {} : { label: slot.label },
			...slot.credential.nickname === void 0 ? {} : { nickname: slot.credential.nickname }
		});
	}
	return candidates;
}
/**
* Build the sentence appended to a `hard_credit` refusal.
*
* @param options.accounts - every parked account, in the order the card lists them.
* @param options.quota - recorded verdicts, used to avoid recommending a spent account.
* @param options.exhaustedAccount - the `uid:enterpriseId` key that was refused.
* @param options.exhaustedName - how to name the refused account; omitted when unkeyable.
* @returns one line of guidance, always non-empty.
*/
function quotaExhaustedHint(options) {
	const head = `积分/额度已用尽${options.exhaustedName === void 0 ? "" : ` (${options.exhaustedName})`}，本账号暂时无法继续请求 DeepSeek v4.1 Flash。`;
	const alternatives = quotaHintAlternatives(options.accounts, options.exhaustedAccount, options.quota);
	if (alternatives.length === 0) return `${head} ${options.accounts.length === 0 ? "还没有停放其他账号：请先在 WorkBuddy 桌面 App 登录另一个账号，再到插件卡片里「捕获」它。" : "已停放的账号目前也都标记为额度用尽：请登录并捕获一个新账号，或等额度周期重置后重试。"}`;
	const named = alternatives.slice(0, MAX_NAMED_ALTERNATIVES).map(quotaHintAccountName);
	const remaining = alternatives.length - named.length;
	const more = remaining > 0 ? `（另有 ${remaining} 个可切换账号）` : "";
	return `${head} 检测到 ${alternatives.length} 个尚未用尽的其他账号，可切换后继续：${named.join("、")}${more}。命令行：accounts use <id>；或打开插件卡片 → WorkBuddy →「多账号」区。`;
}
//#endregion
//#region src/shim.ts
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
const REQUEST_BODY_LIMIT = 67108864;
/** Chat-completion POSTs must carry a JSON body type (simple-request CSRF drops here). */
function isJsonContentType(req) {
	const type = req.headers["content-type"];
	return typeof type === "string" && type.trim().toLowerCase().startsWith("application/json");
}
/** HTTP status each upstream failure class surfaces as. */
const KIND_STATUS = {
	hard_credit: 402,
	soft_rate: 429,
	session_dead: 401,
	not_found: 502,
	server: 502,
	client: 400
};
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
async function dumpRefusedRequest(result, body, account, region) {
	try {
		const dir = process.env["DSH_HOME"] ?? join(homedir(), ".dsh");
		await mkdir(dir, { recursive: true });
		await writeFile(join(dir, "workbuddy-last-failure.json"), JSON.stringify({
			at: (/* @__PURE__ */ new Date()).toISOString(),
			account,
			region,
			status: result.status,
			kind: result.kind,
			message: result.message,
			bodyBytes: body.length,
			body
		}, null, 2), "utf8");
	} catch {}
}
function writeJson(res, status, body) {
	const payload = JSON.stringify(body);
	res.writeHead(status, {
		"Content-Type": "application/json",
		"Content-Length": Buffer.byteLength(payload)
	});
	res.end(payload);
}
function writeOpenAIError(res, status, kind, message) {
	writeJson(res, status, { error: {
		message,
		type: kind,
		code: kind
	} });
}
/** Whether an upstream failure body is an HTML gateway page (e.g. APISIX 401) rather than JSON. */
function isHtmlBody(body) {
	return /^\s*</u.test(body);
}
/**
* What the user can do when a 401 outlived the one-shot recovery. Deliberately
* says which account and where to sign in: "API 密钥无效" alone sent the user
* looking for an API key that this plugin never uses.
*/
function sessionRemedy(credential) {
	const name = credential.nickname?.trim() || credential.uid;
	return ` ${name === "" ? "The WorkBuddy sign-in" : `The WorkBuddy sign-in for ${name}`} is no longer accepted upstream and could not be refreshed automatically; sign in again with this account in the WorkBuddy desktop app, then retry.`;
}
/** Read a request body with a size cap; over-limit bodies fail the request. */
function readBody$2(req) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		let size = 0;
		req.on("data", (chunk) => {
			size += chunk.length;
			if (size > REQUEST_BODY_LIMIT) {
				reject(/* @__PURE__ */ new Error("request body too large"));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => resolve(Buffer.concat(chunks)));
		req.on("error", reject);
	});
}
/**
* Start the loopback endpoint. Requests carry any bearer; the loopback bind
* is the boundary, and the upstream credential comes from the store alone.
*/
function createWorkBuddyShim(options) {
	const { store, client, catalog, quota, accounts, onCreditRefusal } = options;
	const logger = options.logger;
	const SHARED_SECRET = randomBytes(32).toString("base64url");
	/** Constant-time bearer check; absent or mismatched bearers are rejected. */
	function bearerOk(req) {
		const header = req.headers.authorization;
		if (typeof header !== "string") return false;
		const match = /^Bearer\s+(.+)$/i.exec(header.trim());
		if (match === null) return false;
		const presented = match[1];
		const expected = SHARED_SECRET;
		const a = Buffer.from(presented);
		const b = Buffer.from(expected);
		if (a.length !== b.length) return false;
		return timingSafeEqual(a, b);
	}
	const server = createServer((req, res) => {
		handle(req, res);
	});
	const ready = bindToUsablePort(server, {
		host: "127.0.0.1",
		onBlockedPort: (port, attempt) => {
			logger?.warn(`dsh-workbuddy-connect: port ${port} is blocked for fetch; rebinding (attempt ${attempt})`);
		}
	}).then(() => void 0);
	const baseUrl = () => {
		const address = server.address();
		if (address === null || typeof address === "string") throw new Error("workbuddy shim has no listening address");
		return `http://127.0.0.1:${address.port}`;
	};
	async function handle(req, res) {
		try {
			if (!hostIsLoopback(req.headers.host)) {
				writeOpenAIError(res, 403, "host_not_allowed", "Host header must name the loopback interface");
				return;
			}
			if (!originIsLoopback(req.headers.origin)) {
				writeOpenAIError(res, 403, "origin_not_allowed", "Origin must be a loopback origin");
				return;
			}
			if (!bearerOk(req)) {
				writeOpenAIError(res, 401, "unauthorized", "missing or invalid Authorization bearer");
				return;
			}
			const url = req.url ?? "/";
			if (req.method === "GET" && (url === "/healthz" || url === "/healthz/")) {
				writeJson(res, 200, { ok: true });
				return;
			}
			if (req.method === "GET" && (url === "/v1/models" || url === "/v1/models/")) {
				writeJson(res, 200, {
					object: "list",
					data: catalog.current().map((model) => ({
						id: model.id,
						object: "model",
						created: 0,
						owned_by: "workbuddy"
					}))
				});
				return;
			}
			if (req.method === "POST" && (url === "/v1/chat/completions" || url === "/v1/chat/completions/")) {
				await chatCompletions(req, res);
				return;
			}
			writeOpenAIError(res, 404, "not_found", `no such route: ${req.method} ${url}`);
		} catch (error) {
			if (!res.headersSent) writeOpenAIError(res, 500, "internal", String(error));
			else res.end();
		}
	}
	async function chatCompletions(req, res) {
		if (!isJsonContentType(req)) {
			writeOpenAIError(res, 415, "unsupported_media_type", "Content-Type must be application/json");
			return;
		}
		let credential;
		try {
			credential = await store.resolve();
		} catch (error) {
			writeOpenAIError(res, 401, "not_signed_in", String(error));
			return;
		}
		const raw = (await readBody$2(req)).toString("utf8");
		const prepared = prepareChatBody(raw);
		let account = quotaAccountOf(credential);
		const controller = new AbortController();
		req.on("close", () => controller.abort());
		let result = await client.chatStream(credential, prepared, controller.signal);
		if (!result.ok && result.status === 401) {
			const recovered = await store.recoverFromUnauthorized(credential);
			if (recovered !== void 0) {
				credential = recovered;
				account = quotaAccountOf(credential);
				result = await client.chatStream(credential, prepared, controller.signal);
			}
		}
		if (!result.ok) {
			const detail = isHtmlBody(result.message) ? result.kind === "session_dead" ? "the WorkBuddy gateway rejected the access token (session signed out, expired, or replaced elsewhere)" : "the upstream gateway rejected the request (HTML error page omitted)" : describeUpstreamRejection(result.message);
			const region = regionOf(credential.domain);
			const wireBody = region === "global" ? prepareInternationalChatBody(prepared) : prepareCnChatBody(prepared);
			await dumpRefusedRequest(result, wireBody, account, region);
			const statusNote = (result.status === 401 || result.status === 403) && result.kind !== "session_dead" ? "" : ` (http ${result.status})`;
			const remedy = result.kind === "hard_credit" ? await exhaustionRemedy(account) : result.kind === "session_dead" ? sessionRemedy(credential) : void 0;
			if (result.kind === "hard_credit" && onCreditRefusal !== void 0) try {
				onCreditRefusal(account);
			} catch (error) {
				logger?.warn("dsh-workbuddy-connect: credit-refusal hook threw", error);
			}
			writeOpenAIError(res, KIND_STATUS[result.kind], result.kind, `workbuddy upstream ${result.kind}${statusNote}: ${detail}${remedy ?? ""}`);
			return;
		}
		if (quota !== void 0) try {
			quota.clear(account);
		} catch (error) {
			logger?.warn("dsh-workbuddy-connect: could not clear quota verdict", error);
		}
		res.writeHead(200, {
			"Content-Type": "text/event-stream",
			"Cache-Control": "no-cache",
			"Connection": "keep-alive",
			"X-Accel-Buffering": "no"
		});
		let sawDone = false;
		const body = Readable.fromWeb(result.response.body);
		body.on("data", (chunk) => {
			if (chunk.includes("[DONE]")) sawDone = true;
		});
		body.on("error", (error) => {
			logger?.warn("dsh-workbuddy-connect: upstream stream failed mid-flight", error);
			if (!sawDone && res.writable) res.end("data: [DONE]\n\n");
		});
		body.pipe(res);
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
	async function exhaustionRemedy(account) {
		if (quota === void 0) return void 0;
		try {
			if (account !== void 0 && !quota.recordExhausted(account)) logger?.warn("dsh-workbuddy-connect: could not persist quota verdict");
			const slots = accounts === void 0 ? [] : await accounts.list();
			const exhaustedName = slots.filter((slot) => quotaAccountOf(slot.credential) === account).map((slot) => slot.label?.trim() || slot.credential.nickname?.trim() || slot.id).find((name) => name !== "");
			return ` ${quotaExhaustedHint({
				accounts: slots,
				quota,
				exhaustedAccount: account,
				...exhaustedName === void 0 ? {} : { exhaustedName }
			})}`;
		} catch (error) {
			logger?.warn("dsh-workbuddy-connect: could not build the quota remedy hint", error);
			return;
		}
	}
	return {
		ready,
		baseUrl,
		token: () => SHARED_SECRET,
		close: () => new Promise((resolve, reject) => {
			server.close(() => resolve());
			server.closeAllConnections();
			server.once("error", reject);
		})
	};
}
//#endregion
//#region src/probe-store.ts
/**
* Local record of reasoning-effort probes.
*
* What this stores is an *observation*, never a claim about the upstream: a
* model's row is only consulted when the catalog carries no explicit
* `supportedEfforts` set, and it always loses to a declared set. The plan this
* implements (`docs/reasoning-effort-probe-plan.md` §5) requires that a result
* is invalidated whenever the model's catalog row changes, so every record
* carries a fingerprint of the fields the probe depended on.
*
* The file lives beside the plugin's own credential copy under `$DSH_HOME`,
* never in the desktop app's files, and carries no token, prompt, or response
* body — only model ids, effort spellings, and timestamps.
*
* @module dsh-workbuddy-connect/probe-store
*/
/** Basename of the probe record inside the Harness home. */
const WORKBUDDY_PROBE_FILENAME = ".workbuddy-probe.json";
/**
* On-disk format this reader accepts; other versions are discarded.
*
* Version 2 nested the records under the account that produced them
* (`records[account][modelId]`), so two accounts no longer overwrite each
* other's observations for the same model. Version 1 files (flat, one record
* per model) are deliberately not migrated: they read as empty and the
* affected models are re-probed on demand, which keeps the reader free of
* half-understood compatibility paths.
*/
const PROBE_FORMAT_VERSION = 2;
/**
* How long an observation stays usable. Conservative on purpose: the plan's
* whole argument is that upstream metadata moves fast, so a result that has
* outlived its fingerprint's usefulness should not quietly keep granting a
* picker entry.
*/
const DEFAULT_TTL_MS = 12096e5;
/**
* Plugin-owned probe record path inside the Harness home.
*
* One file per variant. Same-named models exist on both endpoints (the
* international catalog repeats `glm-5.3`, `glm-5.2`, `hy3`, `kimi-k2.6`), and
* {@link fingerprintModel} covers only `id`/`reasoning`/`supportsImages` —
* never the provider — so a single shared file would let one variant's
* observation answer for the other. The paths differ; the format does not.
*/
function workbuddyProbePath(filename = WORKBUDDY_PROBE_FILENAME) {
	return join(resolveDshHome(), filename);
}
/**
* Fingerprint the catalog fields a probe depends on.
*
* Deliberately excludes display-only fields (`name`, `billing`, `contextWindow`)
* so a rename or a promo badge does not throw away a valid observation, and
* deliberately includes the whole reasoning object so any change to the
* declared shape re-probes.
*/
function fingerprintModel(info) {
	const basis = JSON.stringify({
		id: info.id,
		reasoning: info.reasoning ?? null,
		supportsImages: info.supportsImages ?? null
	});
	return createHash("sha256").update(basis).digest("hex").slice(0, 16);
}
/** Read-and-validate the documents on disk; anything malformed reads as empty. */
function readDocument(path) {
	if (!existsSync(path)) return void 0;
	let parsed;
	try {
		parsed = JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return;
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return void 0;
	const wrapped = parsed;
	if (wrapped["version"] !== PROBE_FORMAT_VERSION) return void 0;
	const records = wrapped["records"];
	if (typeof records !== "object" || records === null || Array.isArray(records)) return void 0;
	return parsed;
}
/** One record's shape check; a bad row is dropped rather than trusted. */
function isRecord(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const wrapped = value;
	const validation = wrapped["validation"];
	if (validation !== "validating" && validation !== "non-validating" && validation !== "unknown") return false;
	if (typeof wrapped["fingerprint"] !== "string") return false;
	if (typeof wrapped["probedAtMs"] !== "number" || !Number.isFinite(wrapped["probedAtMs"])) return false;
	if (typeof wrapped["pluginVersion"] !== "string") return false;
	if (typeof wrapped["account"] !== "string" || wrapped["account"] === "") return false;
	const efforts = wrapped["efforts"];
	if (!Array.isArray(efforts) || efforts.some((effort) => typeof effort !== "string")) return false;
	return true;
}
/**
* The plugin's probe records: read once, written atomically, keyed by the
* account that produced each observation, and never trusted across a
* fingerprint change or past the TTL.
*/
var WorkBuddyProbeStore = class {
	path;
	ttlMs;
	pluginVersion;
	now;
	records;
	constructor(options) {
		const opts = typeof options === "string" ? {
			path: options,
			pluginVersion: "0.0.0"
		} : options;
		this.path = opts.path ?? workbuddyProbePath();
		this.ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
		this.pluginVersion = opts.pluginVersion;
		this.now = opts.now ?? (() => Date.now());
	}
	/** Resolved state-file path, for the CLI and tests. */
	filePath() {
		return this.path;
	}
	load() {
		if (this.records === void 0) {
			const document = readDocument(this.path);
			const records = {};
			for (const [account, bucket] of Object.entries(document?.records ?? {})) {
				if (typeof bucket !== "object" || bucket === null || Array.isArray(bucket)) continue;
				const parsed = {};
				for (const [modelId, record] of Object.entries(bucket)) if (isRecord(record)) parsed[modelId] = record;
				records[account] = parsed;
			}
			this.records = records;
		}
		return this.records;
	}
	/**
	* The usable record for one account and model, or `undefined` when there is
	* none, it is expired, it was taken against a different catalog row, or it
	* belongs to a different account.
	*
	* @param account - the account in effect, as `uid:enterpriseId`. Records are
	*   only returned for the account that produced them.
	*/
	get(modelId, fingerprint, account) {
		const record = this.load()[account]?.[modelId];
		if (record === void 0) return void 0;
		if (record.fingerprint !== fingerprint) return void 0;
		if (record.account !== account) return void 0;
		if (this.now() - record.probedAtMs > this.ttlMs) return void 0;
		return record;
	}
	/**
	* Store one observation under the account stamped on it. Only a decisive
	* answer (`validating` / `non-validating`) replaces an existing decisive
	* record *of the same account*: a transient `unknown` must not erase
	* knowledge the user already paid for.
	*/
	set(modelId, record) {
		const records = this.load();
		const bucket = records[record.account] ?? (records[record.account] = {});
		const existing = bucket[modelId];
		if (record.validation === "unknown" && existing !== void 0 && existing.fingerprint === record.fingerprint && existing.validation !== "unknown") return;
		bucket[modelId] = record;
		this.persist();
	}
	/** Drop every record of every account; used by the card's explicit "clear" action. */
	clear() {
		this.records = {};
		this.persist();
	}
	/** Every record currently held, grouped by account, for status display. */
	all() {
		const records = this.load();
		return Object.fromEntries(Object.entries(records).map(([account, bucket]) => [account, { ...bucket }]));
	}
	/** Build a record stamped with this store's clock, version, and account. */
	record(fingerprint, validation, efforts, account) {
		return {
			fingerprint,
			validation,
			efforts: validation === "validating" ? [...efforts] : [],
			probedAtMs: this.now(),
			pluginVersion: this.pluginVersion,
			account
		};
	}
	/**
	* Write through a temporary file and rename, so a crash mid-write cannot
	* leave a half-parsed document that reads as "no records" and silently drops
	* every observation.
	*/
	persist() {
		const directory = dirname(this.path);
		try {
			if (!existsSync(directory)) mkdirSync(directory, { recursive: true });
			const document = {
				version: PROBE_FORMAT_VERSION,
				records: this.load()
			};
			const temporary = resolve(`${this.path}.tmp`);
			writeFileSync(temporary, `${JSON.stringify(document, null, 2)}\n`, { mode: 384 });
			renameSync(temporary, this.path);
		} catch {}
	}
};
/**
* Order observations newest-first for display.
*
* The store keeps insertion order so the file reads chronologically, but the
* card wants the most recent detection at the top: a sweep the user just ran
* should not appear below every earlier one, which is what appending to an
* insertion-ordered list does.
*/
function newestFirst(records) {
	return [...records].sort((a, b) => b.probedAt - a.probedAt);
}
//#endregion
//#region src/probe-service.ts
/**
* Serial probe runner. One instance is shared by the manual API and any
* future automatic trigger, so the two can never overlap.
*/
var WorkBuddyProbeService = class {
	options;
	queue = Promise.resolve();
	pending = /* @__PURE__ */ new Map();
	running = false;
	constructor(options) {
		this.options = options;
	}
	/** Whether a sweep is in flight right now. */
	isRunning() {
		return this.running;
	}
	/**
	* The record the adapter may use for this model, or `undefined`.
	*
	* Applies the plan's precedence (§5): a declared set always wins, so a model
	* that declares `supportedEfforts` is never answered from an observation.
	*/
	recordFor(modelId) {
		const info = this.options.catalog.current().find((model) => model.id === modelId);
		if (info === void 0) return void 0;
		if (info.reasoning?.supportedEfforts !== void 0 && info.reasoning.supportedEfforts.length > 0) return;
		const account = this.options.account();
		if (account === void 0) return void 0;
		return this.options.store.get(modelId, fingerprintModel(info), account);
	}
	/**
	* Probe one model, serially.
	*
	* The authenticated manual route supplies one-request consent after UI
	* confirmation. Other callers must pass the configured consent gate.
	* Manual consent never changes the automatic-probing configuration.
	* Explicit requests bypass historical results, but share an ongoing run.
	*/
	async probe(modelId, manualConsent = false) {
		if (!manualConsent && !this.options.consent()) return {
			state: "unavailable",
			reason: "probing is not authorized"
		};
		if (this.options.catalog.current().find((model) => model.id === modelId) === void 0) return {
			state: "unavailable",
			reason: `unknown model: ${modelId}`
		};
		const account = this.options.account();
		if (account === void 0) return {
			state: "unavailable",
			reason: "no WorkBuddy credential"
		};
		const pendingKey = JSON.stringify([account, modelId]);
		const pending = this.pending.get(pendingKey);
		if (pending !== void 0) return pending;
		const run = this.queue.then(async () => {
			const current = this.options.catalog.current().find((model) => model.id === modelId);
			if (current === void 0) return {
				state: "unavailable",
				reason: `unknown model: ${modelId}`
			};
			if (!manualConsent && !this.options.consent()) return {
				state: "unavailable",
				reason: "probing is not authorized"
			};
			if (current.reasoning?.supports !== true || (current.reasoning.supportedEfforts?.length ?? 0) > 0) return {
				state: "unavailable",
				reason: "model does not need detection"
			};
			const cached = this.recordFor(modelId);
			if (!manualConsent && cached !== void 0 && cached.validation !== "unknown") return {
				state: "ok",
				validation: cached.validation,
				efforts: cached.efforts,
				requests: 0
			};
			if (this.options.account() !== account) return {
				state: "unavailable",
				reason: "account changed before detection"
			};
			const credential = await this.options.credentials.current();
			if (credential === void 0) return {
				state: "unavailable",
				reason: "no WorkBuddy credential"
			};
			const send = this.options.send === void 0 ? (effort, signal) => this.options.client.probeEffort(credential, modelId, effort, signal) : this.options.send(modelId);
			this.running = true;
			try {
				const outcome = await probeModel({
					send,
					region: this.options.region,
					...this.options.sentinel === void 0 ? {} : { sentinel: this.options.sentinel }
				});
				if (this.options.account() !== account) return {
					state: "unavailable",
					reason: "account changed during detection"
				};
				const record = this.options.store.record(fingerprintModel(current), outcome.validation, outcome.efforts, account);
				this.options.store.set(modelId, record);
				if (outcome.validation === "unknown") return {
					state: "unavailable",
					reason: outcome.reason
				};
				return {
					state: "ok",
					validation: outcome.validation,
					efforts: record.efforts,
					requests: outcome.requests
				};
			} finally {
				this.running = false;
			}
		});
		this.queue = run.catch(() => void 0);
		this.pending.set(pendingKey, run);
		try {
			return await run;
		} finally {
			this.pending.delete(pendingKey);
		}
	}
};
//#endregion
//#region src/pi-ai-guard.ts
/**
* Confirm the pi-ai copy this plugin actually loaded is the generation the DSH
* 0.4.0-rc.1 host was built against.
*
* #92's failure mode: a pnpm profile with `nodeLinker: hoisted` and
* `autoInstallPeers: false` installs no peer for us, so a co-installed
* plugin's older pi-ai sits at the profile root and wins bare-specifier
* resolution. The host then adds a system message (pi-ai 0.87's
* `collapseSystemMessages`) and the older copy answers `estimateMessageTokens`
* by reading `.length` off a block it does not model — every request dies at
* `PI_AI_ERROR` before any upstream HTTP. Declaring pi-ai as a regular
* dependency (package.json) is the fix; this module exists so a future
* regression reports *what* it loaded instead of that opaque crash.
*
* It is deliberately a warning, not a throw. The plugin is mid-load at this
* point, and a hard failure here would take down a host that may still be able
* to serve other providers. The message is the product; the operator decides.
*
* @module dsh-workbuddy-connect/pi-ai-guard
*/
/** The pi-ai generation this plugin is built and tested against. */
const REQUIRED_PI_AI_VERSION = "1.11.0";
/**
* Read the version of the pi-ai copy Node resolves for *this* module.
*
* The package's exports map does not open `./package.json`, so the manifest
* cannot be imported. Instead the module's own specifier is resolved and the
* resulting file is walked up to the directory whose `package.json` names
* `@earendil-works/pi-ai`. That reads the copy actually loaded rather than a
* guess from the install tree.
*
* @returns The resolved version, or undefined when it cannot be determined.
*/
function resolvedPiAiVersion() {
	let entry;
	try {
		entry = import.meta.resolve("@earendil-works/pi-ai");
	} catch {
		return;
	}
	let dir = dirname(fileURLToPath(entry));
	for (let step = 0; step < 5; step += 1) {
		try {
			const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
			if (manifest.name === "@earendil-works/pi-ai" && typeof manifest.version === "string") return manifest.version;
		} catch {}
		const parent = dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
}
/**
* One line describing a pi-ai copy that is not the required generation, or
* undefined when the resolved version matches or cannot be read.
*
* The cause is left open on purpose. A hoisted profile root is the case #92
* measured, but an updater or installer can just as easily leave the wrong copy
* in place, and this diagnostic cannot tell them apart from a version string.
* Naming both versions and the remedy is what the reader can act on; naming only
* versions and the fix also keeps any filesystem path out of logs and reports.
*
* Carries no plugin prefix: callers log it under their own.
*
* @param resolved - Version to report on. Read from the live module graph when
* omitted; pass it explicitly to describe a hypothetical copy.
*/
function piAiVersionWarning(resolved) {
	const version = arguments.length === 0 ? resolvedPiAiVersion() : resolved;
	if (version === void 0 || version === "1.11.0") return void 0;
	return `loaded @earendil-works/pi-ai ${version}, but this plugin is built for ${REQUIRED_PI_AI_VERSION}. The wrong copy is being resolved — check the profile's pi-ai install (a pnpm profile with nodeLinker "hoisted" and autoInstallPeers false can expose another package's older copy). Reinstalling the plugin so it installs its own ${REQUIRED_PI_AI_VERSION} copy resolves it`;
}
//#endregion
//#region src/web-status.ts
/** Redact token-like content before it crosses to the browser. */
function safeMessage$1(error) {
	return (error instanceof Error ? error.message : String(error)).replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/gu, "[redacted token]").replace(/(\b(?:code|token|refresh_token|access_token)=)[^&\s]+/giu, "$1[redacted]").slice(0, 500);
}
function json$3(res, status, body) {
	const payload = JSON.stringify(body);
	res.writeHead(status, {
		"Content-Type": "application/json",
		"Content-Length": Buffer.byteLength(payload)
	});
	res.end(payload);
}
/**
* The request must be addressed to the loopback interface, and a
* browser-attached Origin must be loopback too. The Host check drops
* DNS-rebinding pages (their Host is the attacker's domain, not loopback);
* the card's same-origin fetches carry no Origin and pass on Host alone.
*/
function loopbackRequest(req) {
	return hostIsLoopback(req.headers.host) && originIsLoopback(req.headers.origin);
}
/**
* Assemble the card's status document. Sign-in state is read-only; credit is
* a live billing answer whose failure degrades to `creditsError` rather than
* failing the whole document.
*/
async function workBuddyWebStatus(deps) {
	const authStatus = await deps.store.status();
	if (authStatus.state !== "signed-in") return {
		status: "signed-out",
		...authStatus.reason === void 0 ? {} : { reason: authStatus.reason },
		...authStatus.reasonCode === void 0 ? {} : { reasonCode: authStatus.reasonCode }
	};
	const status = {
		status: "signed-in",
		...authStatus.nickname === void 0 ? {} : { nickname: authStatus.nickname },
		...authStatus.domain === void 0 || authStatus.domain === "" ? {} : { domain: authStatus.domain },
		...authStatus.source === void 0 ? {} : { source: authStatus.source },
		...authStatus.expiresAtMs === void 0 ? {} : { expiresAt: authStatus.expiresAtMs }
	};
	const modelsField = deps.models().map((model) => {
		const rate = normalizeCredits(model.billing?.credits);
		const supported = model.supportedContextWindows ?? [];
		const maxContextWindow = supported.length > 0 ? Math.max(...supported) : void 0;
		const defaultContextWindow = model.defaultContextWindow ?? model.contextWindow;
		return {
			id: model.id,
			name: model.name,
			...model.billing?.free === true ? { free: true } : {},
			...model.billing?.badges !== void 0 && model.billing.badges.length > 0 ? { badges: model.billing.badges } : {},
			...rate === void 0 ? {} : { credits: rate },
			...model.billing?.rateUnknown === true ? { rateUnknown: true } : {},
			...(model.reasoning?.supportedEfforts?.length ?? 0) > 0 ? { declaredEfforts: model.reasoning.supportedEfforts } : {},
			...model.reasoning?.defaultEffort !== void 0 ? { defaultEffort: model.reasoning.defaultEffort } : {},
			...typeof model.contextWindow === "number" && model.contextWindow > 0 ? { contextWindow: model.contextWindow } : {},
			...typeof defaultContextWindow === "number" && defaultContextWindow > 0 && defaultContextWindow < model.contextWindow ? { defaultContextWindow } : {},
			...maxContextWindow === void 0 || maxContextWindow <= defaultContextWindow ? {} : { maxContextWindow },
			...typeof model.maxInputTokens === "number" && model.maxInputTokens > 0 ? { maxInputTokens: model.maxInputTokens } : {}
		};
	});
	const catalog = deps.catalog?.();
	const withCatalog = catalog === void 0 ? status : {
		...status,
		catalog
	};
	const visibility = deps.visibility?.();
	const withVisibility = visibility === void 0 ? withCatalog : {
		...withCatalog,
		visibility
	};
	const statusWithModels = modelsField.length > 0 ? {
		...withVisibility,
		models: modelsField
	} : withVisibility;
	let probed = statusWithModels;
	if (deps.probe !== void 0) {
		const maximumContextWindow = deps.useMaximumContextWindow?.();
		probed = {
			...statusWithModels,
			probe: deps.probe(),
			...deps.probeKey === void 0 ? {} : { probeKey: deps.probeKey },
			...maximumContextWindow === void 0 ? {} : { useMaximumContextWindow: maximumContextWindow }
		};
	}
	const accounts = deps.accounts === void 0 ? void 0 : await deps.accounts();
	const withAccounts = accounts === void 0 ? probed : {
		...probed,
		accounts
	};
	const quotaCheck = deps.quotaCheck?.();
	let checkin;
	try {
		checkin = deps.checkin?.();
	} catch {
		checkin = void 0;
	}
	let autoSwitch;
	if (deps.autoSwitch !== void 0) try {
		autoSwitch = deps.autoSwitch();
	} catch {
		autoSwitch = void 0;
	}
	const withQuotaCheck = {
		...withAccounts,
		...deps.quotaCheckModel === void 0 ? {} : { quotaCheckModel: deps.quotaCheckModel },
		...quotaCheck === void 0 ? {} : { quotaCheck },
		...checkin === void 0 ? {} : { checkin },
		...autoSwitch === void 0 ? {} : { autoSwitch }
	};
	try {
		const credential = await deps.store.current();
		if (credential !== void 0) {
			const credits = await deps.client.fetchCredits(credential);
			return {
				...withQuotaCheck,
				credits
			};
		}
	} catch (error) {
		return {
			...withQuotaCheck,
			creditsError: safeMessage$1(error)
		};
	}
	return withQuotaCheck;
}
/** The status route's request handler, extracted so tests can mount it on a bare server. */
function workBuddyStatusHandler(deps) {
	return async (req, res) => {
		if (req.method !== "GET") {
			json$3(res, 405, { error: "method not allowed" });
			return;
		}
		if (!loopbackRequest(req)) {
			json$3(res, 403, { error: "request-not-trusted" });
			return;
		}
		try {
			json$3(res, 200, await workBuddyWebStatus(deps));
		} catch (error) {
			json$3(res, 500, { error: safeMessage$1(error) });
		}
	};
}
/** Mount the GET status route on an optional webServer context. */
function registerWorkBuddyStatusRoute(ctx, deps) {
	const path = deps.path ?? "/plugins/dsh-workbuddy-connect/status";
	ctx.effect(() => {
		const dispose = ctx.webServer.register({
			kind: "exact",
			path,
			handler: workBuddyStatusHandler(deps)
		});
		return () => {
			dispose();
		};
	}, "dsh-workbuddy-connect: Web status route");
}
//#endregion
//#region src/update.ts
/**
* Public update metadata and bounded version checking for WorkBuddy Connect.
*
* Two upstreams, strictly layered so the judgement never depends on the
* enrichment: npm's dist-tags decide whether a newer release exists, and only
* then is GitHub's release list consulted — one request that feeds both the
* "versions behind" count and the per-release notes. Every upstream answer is
* treated as untrusted input: bodies are size-capped while streaming, releases
* are re-validated on the browser side by {@link parseWorkBuddyUpdateResult}
* before anything renders.
*
* This module is host/browser shared and dependency-free by design (the client
* bundle's runtime imports stay React + local modules only).
*
* @module dsh-workbuddy-connect/update
*/
const WORKBUDDY_REPOSITORY_URL = "https://github.com/corrinehu/dsh-workbuddy-connect";
const WORKBUDDY_UPDATE_NPM_METADATA_URL = `https://registry.npmjs.org/-/package/dsh-workbuddy-connect/dist-tags`;
const WORKBUDDY_UPDATE_RELEASES_API_URL = `${WORKBUDDY_REPOSITORY_URL.replace("https://github.com", "https://api.github.com/repos")}/releases?per_page=100`;
const WORKBUDDY_RELEASE_PAGE_BASE = `${WORKBUDDY_REPOSITORY_URL}/releases/tag/`;
const WORKBUDDY_UPDATE_MAX_METADATA_BYTES = 65536;
const WORKBUDDY_UPDATE_MAX_RELEASES_BYTES = 1048576;
/** GitHub caps one page at 100 releases; ours is far below that today. */
const RELEASES_LIST_MAX = 100;
const RELEASE_NAME_MAX_CHARS = 200;
const RELEASE_NOTES_MAX_CHARS = 16e3;
/** Parse one exact SemVer version, accepting the conventional leading `v`. */
function parseWorkBuddyVersion(raw) {
	if (typeof raw !== "string") return void 0;
	const normalized = raw.startsWith("v") ? raw.slice(1) : raw;
	const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u.exec(normalized);
	if (match === null) return void 0;
	const rawPrerelease = match[4] === void 0 ? [] : match[4].split(".");
	if (rawPrerelease.some((identifier) => /^\d+$/u.test(identifier) && !/^(0|[1-9]\d*)$/u.test(identifier))) return void 0;
	const prerelease = rawPrerelease.map((identifier) => /^(0|[1-9]\d*)$/u.test(identifier) ? Number(identifier) : identifier);
	if (prerelease.some((identifier) => typeof identifier === "number" && !Number.isSafeInteger(identifier))) return void 0;
	const parsed = {
		major: Number(match[1]),
		minor: Number(match[2]),
		patch: Number(match[3]),
		prerelease
	};
	return [
		parsed.major,
		parsed.minor,
		parsed.patch
	].every(Number.isSafeInteger) ? parsed : void 0;
}
/**
* One canonical spelling per SemVer value: leading `v` and build metadata
* fold away, so `v0.6.4`, `0.6.4`, and `0.6.4+build` dedupe as one release.
* Returns `undefined` for unparseable input; callers drop those first.
*/
function canonicalWorkBuddyVersion(version) {
	const parsed = parseWorkBuddyVersion(version);
	if (parsed === void 0) return void 0;
	return `${String(parsed.major)}.${String(parsed.minor)}.${String(parsed.patch)}` + (parsed.prerelease.length === 0 ? "" : `-${parsed.prerelease.join(".")}`);
}
function compareIdentifiers(left, right) {
	if (typeof left === "number" && typeof right === "number") return left < right ? -1 : left > right ? 1 : 0;
	if (typeof left === "number") return -1;
	if (typeof right === "number") return 1;
	return left < right ? -1 : left > right ? 1 : 0;
}
/** Compare two versions using SemVer precedence (build metadata ignored). */
function compareWorkBuddyVersions(left, right) {
	const a = parseWorkBuddyVersion(left);
	const b = parseWorkBuddyVersion(right);
	if (a === void 0 || b === void 0) throw new TypeError("invalid WorkBuddy Connect version");
	for (const [aPart, bPart] of [
		[a.major, b.major],
		[a.minor, b.minor],
		[a.patch, b.patch]
	]) if (aPart !== bPart) return aPart < bPart ? -1 : 1;
	if (a.prerelease.length === 0 && b.prerelease.length !== 0) return 1;
	if (a.prerelease.length !== 0 && b.prerelease.length === 0) return -1;
	for (let index = 0; index < Math.max(a.prerelease.length, b.prerelease.length); index += 1) {
		const aPart = a.prerelease[index];
		const bPart = b.prerelease[index];
		if (aPart === void 0) return -1;
		if (bPart === void 0) return 1;
		const comparison = compareIdentifiers(aPart, bPart);
		if (comparison !== 0) return comparison;
	}
	return 0;
}
function boundedText(value, maxBytes) {
	if (new TextEncoder().encode(value).byteLength > maxBytes) throw new RangeError("update response is too large");
	return value;
}
async function readBoundedText(response, maxBytes) {
	if (response.body === null) return boundedText(await response.text(), maxBytes);
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	const chunks = [];
	let total = 0;
	try {
		while (true) {
			const next = await reader.read();
			if (next.done) break;
			total += next.value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				throw new RangeError("update response is too large");
			}
			chunks.push(decoder.decode(next.value, { stream: true }));
		}
		chunks.push(decoder.decode());
		return chunks.join("");
	} finally {
		reader.releaseLock();
	}
}
async function fetchBounded(fetchImpl, url, maxBytes, timeoutMs, headers) {
	const controller = new AbortController();
	const timer = setTimeout(() => {
		controller.abort(/* @__PURE__ */ new Error("update request timed out"));
	}, timeoutMs);
	try {
		const response = await fetchImpl(url, {
			headers,
			signal: controller.signal
		});
		return {
			response,
			text: await readBoundedText(response, maxBytes)
		};
	} finally {
		clearTimeout(timer);
	}
}
/** Strip control characters, normalize newlines, and cap the length. */
function cleanReleaseText(value, maxLength) {
	if (typeof value !== "string" || value.length === 0) return void 0;
	const clean = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, "").replace(/\r\n?/gu, "\n").trim().slice(0, maxLength);
	return clean.length === 0 ? void 0 : clean;
}
function cleanPublishedAt(value) {
	return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/iu.test(value) ? value.slice(0, 64) : void 0;
}
/**
* The `latest` dist-tag only. Pre-release channels are not this plugin's
* release line, so recommending one would be wrong even when newer.
*/
function latestDistTag(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
	const tags = value["dist-tags"] ?? value;
	if (typeof tags !== "object" || tags === null || Array.isArray(tags)) return void 0;
	const candidate = tags["latest"];
	return typeof candidate === "string" && parseWorkBuddyVersion(candidate) !== void 0 ? candidate : void 0;
}
function releasePageUrl(version) {
	return `${WORKBUDDY_RELEASE_PAGE_BASE}v${version}`;
}
/**
* Parse GitHub's release-list page into the in-range releases, newest first.
* Unknown entry shapes are skipped, never fatal: the count and the notes both
* degrade per-entry rather than dropping the whole judgement.
*/
function releasesInRange(currentVersion, latestVersion, value) {
	if (!Array.isArray(value) || value.length > RELEASES_LIST_MAX) return void 0;
	const releases = [];
	const seen = /* @__PURE__ */ new Set();
	for (const raw of value) {
		if (typeof raw !== "object" || raw === null || Array.isArray(raw)) continue;
		const entry = raw;
		const tag = entry["tag_name"];
		if (typeof tag !== "string") continue;
		if (parseWorkBuddyVersion(tag) === void 0) continue;
		if (compareWorkBuddyVersions(tag, currentVersion) <= 0 || compareWorkBuddyVersions(tag, latestVersion) > 0) continue;
		const canonical = canonicalWorkBuddyVersion(tag);
		if (canonical === void 0 || seen.has(canonical)) continue;
		seen.add(canonical);
		const name = cleanReleaseText(entry["name"], RELEASE_NAME_MAX_CHARS);
		const notes = cleanReleaseText(entry["body"], RELEASE_NOTES_MAX_CHARS);
		const publishedAt = cleanPublishedAt(entry["published_at"]);
		releases.push({
			version: tag,
			...name === void 0 ? {} : { name },
			...notes === void 0 ? {} : { notes },
			...publishedAt === void 0 ? {} : { publishedAt }
		});
	}
	releases.sort((left, right) => compareWorkBuddyVersions(right.version, left.version));
	return releases;
}
/** Enrich an available update from GitHub's release list; degrade on failure. */
async function releaseList(currentVersion, latestVersion, fetchImpl, timeoutMs) {
	try {
		const { response, text } = await fetchBounded(fetchImpl, WORKBUDDY_UPDATE_RELEASES_API_URL, WORKBUDDY_UPDATE_MAX_RELEASES_BYTES, timeoutMs, { accept: "application/vnd.github+json" });
		if (!response.ok) return void 0;
		return releasesInRange(currentVersion, latestVersion, JSON.parse(text));
	} catch {
		return;
	}
}
/**
* Whether a version belongs to the `-fork.N` line this repository publishes.
*
* Fork builds carry the upstream feature set adapted to a newer DSH kernel,
* so npm's `latest` dist-tag is a different release line: comparing against it
* would report every fork build as behind forever and nag for an upgrade that
* cannot be installed. The update reminder is disabled for fork builds.
*/
function isForkWorkBuddyVersion(version) {
	return parseWorkBuddyVersion(version)?.prerelease[0] === "fork";
}
/** Check npm's public dist-tags and enrich an available update with release notes. */
async function checkWorkBuddyUpdate(options) {
	const { currentVersion } = options;
	if (parseWorkBuddyVersion(currentVersion) === void 0) return {
		status: "unavailable",
		currentVersion,
		reason: "invalid-current-version"
	};
	if (isForkWorkBuddyVersion(currentVersion)) return {
		status: "up-to-date",
		currentVersion,
		latestVersion: currentVersion
	};
	const fetchImpl = options.fetchImpl ?? fetch;
	const timeoutMs = options.timeoutMs ?? 8e3;
	let metadata;
	try {
		const { response, text } = await fetchBounded(fetchImpl, WORKBUDDY_UPDATE_NPM_METADATA_URL, WORKBUDDY_UPDATE_MAX_METADATA_BYTES, timeoutMs, { accept: "application/json" });
		if (!response.ok) return {
			status: "unavailable",
			currentVersion,
			reason: "registry-unavailable"
		};
		metadata = JSON.parse(text);
	} catch (error) {
		return {
			status: "unavailable",
			currentVersion,
			reason: error instanceof SyntaxError || error instanceof RangeError ? "invalid-registry-response" : "registry-unavailable"
		};
	}
	const latestVersion = latestDistTag(metadata);
	if (latestVersion === void 0) return {
		status: "unavailable",
		currentVersion,
		reason: "invalid-registry-response"
	};
	if (compareWorkBuddyVersions(latestVersion, currentVersion) <= 0) return {
		status: "up-to-date",
		currentVersion,
		latestVersion: currentVersion
	};
	const releases = await releaseList(currentVersion, latestVersion, fetchImpl, timeoutMs);
	return {
		status: "update-available",
		currentVersion,
		latestVersion,
		releaseUrl: releasePageUrl(latestVersion),
		releases: releases ?? [],
		...releases === void 0 ? {} : { versionsBehind: releases.length }
	};
}
//#endregion
//#region src/update-route.ts
function json$2(res, status, value) {
	const payload = JSON.stringify(value);
	res.writeHead(status, {
		"Content-Type": "application/json; charset=utf-8",
		"Content-Length": Buffer.byteLength(payload),
		"Cache-Control": "no-store",
		"X-Content-Type-Options": "nosniff"
	});
	res.end(payload);
}
/** The same browser-origin gate the status route uses: DNS-rebinding pages die here. */
function browserRequestAllowed(req) {
	return hostIsLoopback(req.headers.host) && originIsLoopback(req.headers.origin);
}
/** Build the route handler; the caller owns registration and disposal. */
function workBuddyUpdateHandler(options) {
	return async (req, res) => {
		if (req.method !== "GET") {
			json$2(res, 405, { error: "method not allowed" });
			return;
		}
		if (!browserRequestAllowed(req)) {
			json$2(res, 403, { error: "forbidden" });
			return;
		}
		let result;
		try {
			result = await checkWorkBuddyUpdate({
				currentVersion: options.currentVersion,
				...options.fetchImpl === void 0 ? {} : { fetchImpl: options.fetchImpl },
				timeoutMs: options.timeoutMs ?? 8e3
			});
		} catch {
			result = {
				status: "unavailable",
				currentVersion: options.currentVersion,
				reason: "registry-unavailable"
			};
		}
		json$2(res, 200, result);
	};
}
/** Register the update route on the optional host web server. */
function registerWorkBuddyUpdateRoute(ctx, options) {
	ctx.effect(() => {
		const dispose = ctx.webServer.register({
			kind: "exact",
			path: WORKBUDDY_UPDATE_PATH,
			handler: workBuddyUpdateHandler(options)
		});
		return () => {
			dispose();
		};
	}, "dsh-workbuddy-connect: update route");
}
//#endregion
//#region src/probe-route.ts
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
/** Largest control body accepted; these payloads are a few dozen bytes. */
const MAX_BODY_BYTES = 4096;
/** Mint the per-process control key. */
function createProbeKey() {
	return randomBytes(24).toString("hex");
}
/**
* Constant-time key comparison; a length mismatch is a failure, not a crash.
*/
function keyMatches$1(expected, presented) {
	if (presented === void 0 || presented.length !== expected.length) return false;
	const a = Buffer.from(expected);
	const b = Buffer.from(presented);
	return a.length === b.length && timingSafeEqual(a, b);
}
function json$1(res, status, body) {
	const payload = JSON.stringify(body);
	res.writeHead(status, {
		"Content-Type": "application/json",
		"Content-Length": Buffer.byteLength(payload)
	});
	res.end(payload);
}
/** Read the request body with a hard ceiling. */
async function readBody$1(req) {
	const chunks = [];
	let total = 0;
	for await (const chunk of req) {
		const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
		total += buffer.length;
		if (total > MAX_BODY_BYTES) return void 0;
		chunks.push(buffer);
	}
	return Buffer.concat(chunks).toString("utf8");
}
/** Parse and shape-check an action; unknown fields are ignored, not trusted. */
function parseAction$1(text) {
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		return;
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return void 0;
	const wrapped = parsed;
	const action = wrapped["action"];
	if (action === "clear") return { action: "clear" };
	if (action === "refresh") return { action: "refresh" };
	if (action === "set-maximum-context-window") return typeof wrapped["enabled"] === "boolean" ? {
		action: "set-maximum-context-window",
		enabled: wrapped["enabled"]
	} : void 0;
	if (action === "set-model-visibility") {
		const model = wrapped["model"];
		const account = wrapped["account"];
		if (typeof model !== "string" || model.trim() === "") return void 0;
		if (typeof wrapped["visible"] !== "boolean") return void 0;
		if (typeof account !== "string" || account === "") return void 0;
		return {
			action: "set-model-visibility",
			model: model.trim(),
			visible: wrapped["visible"],
			account
		};
	}
	if (action === "check-quota") {
		const model = wrapped["model"];
		if (model === void 0) return { action: "check-quota" };
		if (typeof model !== "string" || model.trim() === "") return void 0;
		return {
			action: "check-quota",
			model: model.trim()
		};
	}
	if (action === "checkin") return { action: "checkin" };
	if (action === "set-auto-checkin") {
		if (typeof wrapped["enabled"] !== "boolean") return void 0;
		return {
			action: "set-auto-checkin",
			enabled: wrapped["enabled"]
		};
	}
	if (action === "auto-switch-now") return { action: "auto-switch-now" };
	if (action === "set-auto-switch") {
		const enabled = wrapped["enabled"];
		if (typeof enabled !== "boolean") return void 0;
		const threshold = wrapped["threshold"];
		if (threshold === void 0) return {
			action: "set-auto-switch",
			enabled
		};
		if (typeof threshold !== "number" || !Number.isFinite(threshold) || threshold < 0) return void 0;
		return {
			action: "set-auto-switch",
			enabled,
			threshold
		};
	}
	if (action === "probe") {
		const model = wrapped["model"];
		if (typeof model !== "string" || model.trim() === "") return void 0;
		return {
			action: "probe",
			model: model.trim()
		};
	}
}
/**
* The control route's handler, extracted so tests can mount it on a bare
* server with a known key.
*/
function workBuddyProbeHandler(deps, key) {
	return async (req, res) => {
		if (req.method !== "POST") {
			json$1(res, 405, { error: "method not allowed" });
			return;
		}
		if (!hostIsLoopback(req.headers.host) || !originIsLoopback(req.headers.origin)) {
			json$1(res, 403, { error: "request-not-trusted" });
			return;
		}
		if (!keyMatches$1(key, req.headers["x-workbuddy-probe-key"])) {
			json$1(res, 403, { error: "invalid-probe-key" });
			return;
		}
		const body = await readBody$1(req);
		if (body === void 0) {
			json$1(res, 413, { error: "body too large" });
			return;
		}
		const action = parseAction$1(body);
		if (action === void 0) {
			json$1(res, 400, { error: "invalid action" });
			return;
		}
		try {
			if (action.action === "clear") {
				deps.clear();
				json$1(res, 200, { state: "cleared" });
				return;
			}
			if (action.action === "refresh") {
				if (deps.refresh === void 0) {
					json$1(res, 404, { error: "refresh-not-supported" });
					return;
				}
				json$1(res, 200, await deps.refresh());
				return;
			}
			if (action.action === "set-maximum-context-window") {
				if (deps.setMaximumContextWindow === void 0) {
					json$1(res, 404, { error: "context-window-setting-not-supported" });
					return;
				}
				json$1(res, 200, await deps.setMaximumContextWindow(action.enabled === true));
				return;
			}
			if (action.action === "set-model-visibility") {
				if (deps.setModelVisibility === void 0) {
					json$1(res, 404, { error: "visibility-setting-not-supported" });
					return;
				}
				json$1(res, 200, await deps.setModelVisibility(action.model, action.visible === true, action.account));
				return;
			}
			if (action.action === "check-quota") {
				if (deps.checkQuota === void 0) {
					json$1(res, 404, { error: "quota-check-not-supported" });
					return;
				}
				json$1(res, 200, await deps.checkQuota(action.model));
				return;
			}
			if (action.action === "checkin") {
				if (deps.checkin === void 0) {
					json$1(res, 404, { error: "checkin-not-supported" });
					return;
				}
				json$1(res, 200, await deps.checkin());
				return;
			}
			if (action.action === "set-auto-checkin") {
				if (deps.setAutoCheckin === void 0) {
					json$1(res, 404, { error: "auto-checkin-not-supported" });
					return;
				}
				json$1(res, 200, await deps.setAutoCheckin(action.enabled === true));
				return;
			}
			if (action.action === "set-auto-switch") {
				if (deps.setAutoSwitch === void 0) {
					json$1(res, 404, { error: "auto-switch-not-supported" });
					return;
				}
				json$1(res, 200, await deps.setAutoSwitch(action.enabled === true, action.threshold));
				return;
			}
			if (action.action === "auto-switch-now") {
				if (deps.autoSwitchNow === void 0) {
					json$1(res, 404, { error: "auto-switch-not-supported" });
					return;
				}
				json$1(res, 200, await deps.autoSwitchNow());
				return;
			}
			json$1(res, 200, await deps.probe(action.model));
		} catch (error) {
			json$1(res, 500, { error: error instanceof Error ? error.message : String(error) });
		}
	};
}
/** Mount the POST probe-control route on an optional webServer context. */
function registerWorkBuddyProbeRoute(ctx, deps, key) {
	const path = deps.path ?? "/plugins/dsh-workbuddy-connect/probe";
	ctx.effect(() => {
		const dispose = ctx.webServer.register({
			kind: "exact",
			path,
			handler: workBuddyProbeHandler(deps, key)
		});
		return () => {
			dispose();
		};
	}, "dsh-workbuddy-connect: probe control route");
}
//#endregion
//#region src/accounts-route.ts
/** Redact token-like content before it crosses to the browser. */
function safeMessage(error) {
	return (error instanceof Error ? error.message : String(error)).replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/gu, "[redacted token]").replace(/(\b(?:code|token|refresh_token|access_token)=)[^&\s]+/giu, "$1[redacted]").slice(0, 500);
}
function json(res, status, body) {
	const payload = JSON.stringify(body);
	res.writeHead(status, {
		"Content-Type": "application/json",
		"Content-Length": Buffer.byteLength(payload)
	});
	res.end(payload);
}
/** Read a size-capped request body, or undefined when it is too large. */
async function readBody(req) {
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		const buffer = chunk;
		size += buffer.length;
		if (size > 65536) return void 0;
		chunks.push(buffer);
	}
	return Buffer.concat(chunks).toString("utf8");
}
/** Constant-time-ish comparison, matching the probe route's guard. */
function keyMatches(expected, provided) {
	if (provided === void 0) return false;
	if (provided.length !== expected.length) return false;
	let diff = 0;
	for (let index = 0; index < expected.length; index += 1) diff |= expected.charCodeAt(index) ^ provided.charCodeAt(index);
	return diff === 0;
}
/** Parse and shape-check an action; unknown fields are ignored, not trusted. */
function parseAction(text) {
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		return;
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return void 0;
	const wrapped = parsed;
	const action = wrapped["action"];
	const label = wrapped["label"];
	const id = wrapped["id"];
	const parsedLabel = label === void 0 ? void 0 : typeof label === "string" ? label : void 0;
	if (label !== void 0 && parsedLabel === void 0) return void 0;
	if (action === "capture") return {
		action: "capture",
		...parsedLabel === void 0 ? {} : { label: parsedLabel }
	};
	if (typeof id !== "string" || id === "") return void 0;
	if (action === "use" || action === "remove") return {
		action,
		id
	};
	if (action === "rename") return {
		action: "rename",
		id,
		...parsedLabel === void 0 ? {} : { label: parsedLabel }
	};
}
/**
* Summarise a variant's parked accounts for the card.
*
* Exported so the status route and this one render the identical shape; a
* second implementation would be free to drift from it.
*
* @param accounts - the variant's slot store, or undefined when it has none.
* @param canCapture - answers whether the desktop app holds a readable sign-in.
* @param quota - recorded exhaustion verdicts. When present, each row carries
*   whether that account has been refused and when; absent, every row omits the
*   fields and the card renders no quota badge at all rather than claiming
*   every account is fine.
*/
async function workBuddyAccountsSection(accounts, canCapture, quota) {
	if (accounts === void 0) return void 0;
	const rows = (await accounts.summaries()).map((summary) => {
		const status = quota?.status(quotaAccountOf(summary));
		const exhausted = status?.state === "exhausted";
		return {
			id: summary.id,
			...summary.label === void 0 ? {} : { label: summary.label },
			...summary.nickname === void 0 ? {} : { nickname: summary.nickname },
			active: summary.active,
			expired: summary.expired,
			expiresAt: summary.expiresAtMs,
			...exhausted ? { exhausted: true } : {},
			...status?.exhaustedAtMs === void 0 ? {} : { exhaustedAt: status.exhaustedAtMs }
		};
	});
	const capture = await canCapture();
	return {
		accounts: rows,
		directory: accounts.directory(),
		canCapture: capture.ok,
		...capture.hint === void 0 ? {} : { captureHint: capture.hint }
	};
}
/**
* The switching route's handler, extracted so tests can mount it on a bare
* server with a known key.
*/
function workBuddyAccountsHandler(deps, key) {
	return async (req, res) => {
		if (req.method !== "POST") {
			json(res, 405, { error: "method not allowed" });
			return;
		}
		if (!hostIsLoopback(req.headers.host) || !originIsLoopback(req.headers.origin)) {
			json(res, 403, { error: "request-not-trusted" });
			return;
		}
		if (!keyMatches(key, req.headers["x-workbuddy-probe-key"])) {
			json(res, 403, { error: "invalid-probe-key" });
			return;
		}
		const accounts = deps.accounts;
		if (accounts === void 0) {
			json(res, 404, { error: "accounts-unavailable" });
			return;
		}
		const body = await readBody(req);
		if (body === void 0) {
			json(res, 413, { error: "body too large" });
			return;
		}
		const action = parseAction(body);
		if (action === void 0) {
			json(res, 400, { error: "invalid action" });
			return;
		}
		try {
			switch (action.action) {
				case "capture": {
					const credential = await deps.desktopCredential();
					if (credential === void 0) {
						json(res, 409, { error: "no-desktop-sign-in" });
						return;
					}
					const slot = await accounts.save(credential, { ...action.label === void 0 ? {} : { label: action.label } });
					await deps.onChange?.();
					json(res, 200, {
						state: "captured",
						id: slot.id,
						...slot.label === void 0 ? {} : { label: slot.label }
					});
					return;
				}
				case "use":
					await accounts.setActive(action.id);
					await deps.onChange?.();
					json(res, 200, {
						state: "switched",
						id: action.id
					});
					return;
				case "remove":
					await accounts.remove(action.id);
					await deps.onChange?.();
					json(res, 200, {
						state: "removed",
						id: action.id
					});
					return;
				case "rename": {
					const slot = await accounts.relabel(action.id, action.label);
					await deps.onChange?.();
					json(res, 200, {
						state: "renamed",
						id: slot.id,
						...slot.label === void 0 ? {} : { label: slot.label }
					});
					return;
				}
			}
		} catch (error) {
			if (error instanceof WorkBuddyAccountError) {
				json(res, 400, {
					error: error.code,
					message: safeMessage(error)
				});
				return;
			}
			json(res, 500, { error: safeMessage(error) });
		}
	};
}
/** Mount the POST accounts route on an optional webServer context. */
function registerWorkBuddyAccountsRoute(ctx, deps) {
	const path = deps.path ?? accountsPathFor(deps.variantId);
	ctx.effect(() => {
		const dispose = ctx.webServer.register({
			kind: "exact",
			path,
			handler: workBuddyAccountsHandler(deps, deps.key)
		});
		return () => {
			dispose();
		};
	}, "dsh-workbuddy-connect: Web accounts route");
}
//#endregion
//#region src/legacy-settings.ts
/**
* Narrow one host settings service to the legacy section API, or `undefined`
* when this host's generation does not carry it.
*
* Both members are required: a service with only `installSection` would let
* this plugin install a section whose edits it could never persist, and the
* maximum-context preference is written through `update`. A host that ships
* neither is reported as `undefined` so the caller degrades in one place.
*
* @param settings - the host settings service, whose shape is generation-dependent.
* @returns the legacy API when present, otherwise `undefined`.
*/
function legacySettingsOf(settings) {
	if (typeof settings !== "object" || settings === null) return void 0;
	const candidate = settings;
	if (typeof candidate.installSection !== "function") return void 0;
	if (typeof candidate.update !== "function") return void 0;
	return settings;
}
/**
* Narrow one host settings service to the modern DSH 0.2.x SettingsForms API,
* or `undefined` when this host's generation does not carry it.
*
* `installSection` being absent is part of the probe: a legacy service that
* also happens to expose `describe`/`update` must keep driving the section
* path, not be mistaken for the forms facade.
*/
function modernSettingsOf(settings) {
	if (typeof settings !== "object" || settings === null) return void 0;
	const candidate = settings;
	if (typeof candidate.installSection === "function") return void 0;
	if (typeof candidate.describe !== "function") return void 0;
	if (typeof candidate.update !== "function") return void 0;
	return settings;
}
/**
* Resolve this plugin's own profile entry id from SettingsForms descriptors.
*
* The real `describe()` hands out serialized form schemas and carries no
* fiber reference, so identity comes from the entry id the loader attached
* to this plugin's own fiber (`ctx.fiber.entry.options.id`; the tree-qualified
* `entry.id` includes parent prefixes that SettingsForms does not use). The
* package-name literal is the only fallback, for hosts where the plugin was
* loaded programmatically and carries no entry: entry ids are unique per
* composition, so the literal can only name this plugin. Neither route
* matching an entry that is served answers `undefined` — never a guess,
* because a wrong guess silently writes another plugin's configuration.
*/
function resolveModernSettingsEntryId(descriptors, ownEntryId) {
	if (ownEntryId !== void 0) return descriptors.find((row) => row.ns === ownEntryId)?.ns;
	return descriptors.find((row) => row.ns === "dsh-workbuddy-connect")?.ns;
}
//#endregion
//#region src/index.ts
/** Stable Cordis plugin name. */
const name = "llm-workbuddy";
/** The model registry required before the provider can register. */
const inject = ["llm"];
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
const WORKBUDDY_SETTINGS_NS = "workbuddy";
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
const WORKBUDDY_AI_SETTINGS_NS = "workbuddy-ai";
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
const CREDENTIAL_POLL_MS = 3e4;
/** Floor and ceiling for the overridable poll interval. */
const MIN_POLL_MS = 100;
const MAX_POLL_MS = 864e5;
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
const AUTO_SWITCH_POLL_MS = 3e5;
/** Resolve the auto-switch interval, honoring the override when usable. */
function autoSwitchPollMs() {
	const override = Number(process.env["DSH_WORKBUDDY_AUTO_SWITCH_MS"]);
	if (!Number.isFinite(override) || override < MIN_POLL_MS) return AUTO_SWITCH_POLL_MS;
	return Math.min(override, MAX_POLL_MS);
}
/** Resolve the sweep interval, honoring the override when it is usable. */
function credentialPollMs() {
	const override = Number(process.env["DSH_WORKBUDDY_POLL_MS"]);
	if (!Number.isFinite(override) || override < MIN_POLL_MS) return CREDENTIAL_POLL_MS;
	return Math.min(override, MAX_POLL_MS);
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
const CATALOG_RETRY_SWEEPS = 10;
/** Explicit CN desktop auth-file path (shared by the plugin schema and its section). */
const AUTH_FILE_FIELD = z.string().description("WorkBuddy desktop auth file (defaults to the app's own location)");
/** Explicit international desktop auth-file path (shared by the plugin schema and its section). */
const AUTH_FILE_AI_FIELD = z.string().description("WorkBuddy AI desktop auth file (defaults to the app's own location)");
/** Probe authorization (shared by the plugin schema and the CN section). */
const PROBE_CONSENT_FIELD = z.boolean().default(false).description("Authorize reasoning-effort probes (each probe sends real requests that may consume credit)");
const MAXIMUM_CONTEXT_WINDOW_FIELD = z.boolean().default(true).volatile().description("Use the largest context window declared by WorkBuddy AI when alternatives are available (on by default)");
/**
* Automatic account switching, off by default.
*
* Lives in the CN section only, like `probeConsent`: it is this fork's own
* feature rather than an upstream one, and putting it in both sections would
* register a second namespace entry for a setting `merged()` collapses to one
* value anyway — two controls writing one field is how a UI starts lying about
* its own state.
*/
const AUTO_SWITCH_FIELD = z.boolean().default(false).volatile().description("Move to another parked account automatically when the served one runs low on credit");
/** The remaining-credit floor for {@link AUTO_SWITCH_FIELD}, in upstream credit units. */
const AUTO_SWITCH_THRESHOLD_FIELD = z.number().default(49).volatile().description("Switch away when the served account's remaining credit is at or below this value");
/** Daily automatic check-in, off by default because it performs a write without a click. */
const AUTO_CHECKIN_FIELD = z.boolean().default(false).volatile().description("Run daily check-in automatically once per day for the signed-in and parked accounts (off by default)");
/**
* Read a boolean preference off a resolved Config. Fields marked `.volatile()`
* materialize as cosmokit volatile containers (`{ get() }`) so the host can
* live-update them without remounting the plugin; plain hosts and values set
* through this plugin are plain booleans. Both spellings answer here.
*/
function plainConfigBoolean(value) {
	if (value !== null && typeof value === "object" && typeof value.get === "function") return plainConfigBoolean(value.get());
	return value === void 0 ? void 0 : value === true;
}
/** Number counterpart of {@link plainConfigBoolean}, for volatile numeric fields. */
function plainConfigNumber(value) {
	if (value !== null && typeof value === "object" && typeof value.get === "function") return plainConfigNumber(value.get());
	return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
/** Unwrap every volatile container on a resolved Config into plain values. */
function plainConfigOf(config) {
	const next = { ...config };
	const maxWindow = plainConfigBoolean(config.useMaximumContextWindow);
	if (maxWindow !== void 0) next.useMaximumContextWindow = maxWindow;
	const autoSwitch = plainConfigBoolean(config.autoSwitchAccount);
	if (autoSwitch !== void 0) next.autoSwitchAccount = autoSwitch;
	const threshold = plainConfigNumber(config.autoSwitchThreshold);
	if (threshold !== void 0) next.autoSwitchThreshold = threshold;
	const autoCheckin = plainConfigBoolean(config.autoCheckin);
	if (autoCheckin !== void 0) next.autoCheckin = autoCheckin;
	return next;
}
const Config = z.object({
	authFile: AUTH_FILE_FIELD,
	authFileAI: AUTH_FILE_AI_FIELD,
	probeConsent: PROBE_CONSENT_FIELD,
	useMaximumContextWindow: MAXIMUM_CONTEXT_WINDOW_FIELD,
	autoSwitchAccount: AUTO_SWITCH_FIELD,
	autoSwitchThreshold: AUTO_SWITCH_THRESHOLD_FIELD,
	autoCheckin: AUTO_CHECKIN_FIELD
});
/**
* The CN side's settings section: only the fields that side edits.
*
* The section's namespace is what serves these fields to `settings.yaml` and
* the TUI `/settings`, and it keeps them apart from the international side's.
* `probeConsent` lives here because it predates the second variant; it gates no
* current code path (only manual, per-click-confirmed probes run), so it is left
* where existing users set it rather than moved and re-asked.
*/
const CN_SECTION = z.object({
	authFile: AUTH_FILE_FIELD,
	probeConsent: PROBE_CONSENT_FIELD,
	autoSwitchAccount: AUTO_SWITCH_FIELD,
	autoSwitchThreshold: AUTO_SWITCH_THRESHOLD_FIELD
});
/** The international card's settings section and its context-window preference. */
const AI_SECTION = z.object({
	authFileAI: AUTH_FILE_AI_FIELD,
	useMaximumContextWindow: MAXIMUM_CONTEXT_WINDOW_FIELD,
	autoCheckin: AUTO_CHECKIN_FIELD
});
/** Stable identity key used by credentials, probe records, and catalog entries. */
function credentialIdentity(credential) {
	return `${credential.uid}:${credential.enterpriseId ?? ""}`;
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
function visibilityAccountOf(credential) {
	return credential.uid === "" ? void 0 : credentialIdentity(credential);
}
/**
* Default hidden ids for a variant: the CN variant evaluates the catalog alone
* (failing open); the international variant passes the known 0.11 reference so
* a live catalog without a priced DeepSeek row still hides expensive models.
*/
function defaultHiddenFor(runtime) {
	return defaultHiddenModelIds(runtime.catalog.current(), runtime.variant.region === "global" ? FALLBACK_DEEPSEEK_REFERENCE_RATE : void 0);
}
/**
* Model ids hidden from the picker for one account: its own saved list once
* it has one (even an explicit empty list), otherwise the default policy
* evaluated against the catalog currently being served.
*/
function effectiveHiddenModels(runtime, account) {
	return runtime.visibilityStore.has(account) ? runtime.visibilityStore.disabled(account) : defaultHiddenFor(runtime);
}
/** Read the configured explicit auth-file path for one variant. */
function configuredAuthFile(config, variant) {
	return variant.id === CN_VARIANT.id ? config.authFile : config.authFileAI;
}
/**
* The static catalog a variant serves before its first successful fetch.
*
* Each variant has its own roster: the two endpoints share several model ids
* but not their billing, context windows, or reasoning sets, so one shared
* fallback would misdescribe whichever variant it was not captured from.
*/
function fallbackFor(variant) {
	return variant.id === CN_VARIANT.id ? FALLBACK_WORKBUDDY_MODELS : FALLBACK_WORKBUDDY_AI_MODELS;
}
/** Build one variant's stores and probe state. */
function createVariantRuntime(config, variant, current, identityOf, accountOf, keyProvider) {
	const client = new WorkBuddyUpstreamClient();
	const configured = configuredAuthFile(config, variant);
	const store = new WorkBuddyCredentialStore({
		variant,
		...configured === void 0 ? {} : { desktopPath: configured },
		...keyProvider === void 0 ? {} : { keyProvider },
		refresh: (credential) => client.refreshToken(credential)
	});
	const fallback = fallbackFor(variant);
	const catalog = new WorkBuddyCatalog(fallback);
	if (variant.id !== CN_VARIANT.id) catalog.setUseMaximumContextWindow(plainConfigBoolean(config.useMaximumContextWindow) === true);
	catalog.setVisible(false);
	const probeStore = new WorkBuddyProbeStore({
		pluginVersion: WORKBUDDY_CONNECT_VERSION,
		path: workbuddyProbePath(variant.probeFilename)
	});
	const savedCatalogs = new WorkBuddyCatalogStore(workbuddyCatalogPath(variant.catalogFilename));
	const visibilityStore = new WorkBuddyVisibilityStore(workbuddyVisibilityPath(variant.visibilityFilename));
	const quotaStore = new WorkBuddyQuotaStore(workbuddyQuotaPath(variant.quotaFilename));
	const quotaCheckStore = new WorkBuddyQuotaCheckStore(workbuddyQuotaCheckPath(variant.quotaCheckFilename));
	const quotaCheckService = new WorkBuddyQuotaCheckService({
		accounts: store.accountStore(),
		quota: quotaStore,
		checks: quotaCheckStore,
		send: (credential, model, signal) => client.probeEffort(credential, model, void 0, signal)
	});
	const probeService = new WorkBuddyProbeService({
		store: probeStore,
		catalog,
		credentials: store,
		client,
		region: variant.id === CN_VARIANT.id ? "cn" : "global",
		consent: () => current().probeConsent === true,
		account: () => identityOf(variant.id)
	});
	const accountStore = store.accountStore();
	const checkinStore = new WorkBuddyCheckinStore({ path: workbuddyCheckinPath(variant.checkinFilename) });
	const resolveCheckinTargets = async () => {
		const targets = [];
		const seenAccounts = /* @__PURE__ */ new Set();
		const seenSlotIds = /* @__PURE__ */ new Set();
		const pushSlot = (slot) => {
			if (seenSlotIds.has(slot.id)) return;
			const accountKey = credentialIdentity(slot.credential);
			if (accountKey !== ":" && seenAccounts.has(accountKey)) return;
			seenSlotIds.add(slot.id);
			if (accountKey !== ":") seenAccounts.add(accountKey);
			targets.push({
				id: slot.id,
				accountKey,
				...slot.label !== void 0 ? { label: slot.label } : {},
				credential: slot.credential,
				slotId: slot.id
			});
		};
		if (accountStore !== void 0) {
			const activeSlotId = await accountStore.activeId().catch(() => void 0);
			const slots = await accountStore.list().catch(() => []);
			const active = slots.find((slot) => slot.id === activeSlotId);
			if (active !== void 0) pushSlot(active);
			for (const slot of slots) if (slot.id !== activeSlotId) pushSlot(slot);
		}
		try {
			const desktopOrCurrent = await store.desktopCredential() ?? await store.current();
			if (desktopOrCurrent === void 0) return targets;
			const accountKey = credentialIdentity(desktopOrCurrent);
			if (accountKey === ":" || !seenAccounts.has(accountKey)) {
				if (accountKey !== ":") seenAccounts.add(accountKey);
				targets.push({
					id: `desktop-${slotIdForUid(desktopOrCurrent.uid || accountKey)}`,
					accountKey,
					...desktopOrCurrent.nickname !== void 0 ? { label: desktopOrCurrent.nickname } : {},
					credential: desktopOrCurrent,
					desktop: true
				});
			}
		} catch {}
		return targets;
	};
	const checkinService = new WorkBuddyCheckinService({
		resolveTargets: resolveCheckinTargets,
		resolveCredential: (target) => {
			return store.resolveStored(target.credential);
		},
		refreshCredential: (target) => {
			return store.refreshStoredForce(target.credential);
		},
		region: variant.id === CN_VARIANT.id ? "cn" : "global",
		records: checkinStore,
		lockPath: workbuddyCheckinPath(`${variant.checkinFilename ?? ".workbuddy-checkin.json"}.sweep-lock`)
	});
	const autoSwitchService = accountStore === void 0 ? void 0 : new WorkBuddyAutoSwitchService({
		accounts: accountStore,
		readCredits: (credential) => client.fetchCredits(credential),
		resolveCredential: (credential) => store.resolveStored(credential),
		refreshCredential: (credential) => store.refreshStoredForce(credential),
		quota: quotaStore,
		region: variant.id === CN_VARIANT.id ? "cn" : "global",
		enabled: () => plainConfigBoolean(current().autoSwitchAccount) === true,
		threshold: () => plainConfigNumber(current().autoSwitchThreshold) ?? 49,
		logger: { warn: (...args) => {
			console.warn(...args);
		} }
	});
	return {
		variant,
		store,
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
		catalogSource: "fallback",
		catalogFetchedAtMs: void 0,
		catalogError: void 0,
		lastFetchAtMs: 0,
		catalogGeneration: 0,
		inflightFetch: void 0,
		invalidate: () => {},
		registered: false
	};
}
/**
* The automatic-switch section.
*
* Unlike the quota and check-in sections this one is returned even before the
* first sweep: the enable toggle and the threshold are configuration, and a
* user who has just turned the feature on needs to see that acknowledged rather
* than an absent section that reads as "unsupported".
*/
function autoSwitchSection(runtime, config) {
	const service = runtime.autoSwitchService;
	if (service === void 0) return void 0;
	const last = service.lastOutcome();
	const record = service.lastSwitchRecord();
	const decision = last?.decision;
	return {
		enabled: plainConfigBoolean(config.autoSwitchAccount) === true,
		threshold: plainConfigNumber(config.autoSwitchThreshold) ?? 49,
		cooldownMs: AUTO_SWITCH_DEFAULT_COOLDOWN_MS,
		running: service.isRunning(),
		checkedAt: last?.checkedAtMs ?? 0,
		rows: (last?.rows ?? []).map((row) => ({
			id: row.id,
			...row.label === void 0 ? {} : { label: row.label },
			active: row.active,
			...row.remaining === void 0 ? {} : { remaining: row.remaining },
			...row.unlimited === true ? { unlimited: true } : {},
			...row.error === void 0 ? {} : { error: row.error }
		})),
		...decision?.action === "switch" ? { moveReason: decision.reason } : {},
		...decision?.action === "stay" ? { stayReason: decision.reason } : {},
		...last?.switched === true && last.decision.action === "switch" ? { movedTo: last.decision.targetId } : {},
		...record === void 0 ? {} : {
			movedFrom: record.fromId,
			lastSwitchAt: record.atMs
		},
		...last?.switchError === void 0 ? {} : { switchError: last.switchError },
		switchCount: service.totalSwitches()
	};
}
/** The catalog provenance the card displays. */
function catalogSection(runtime) {
	const fetch = runtime.client.lastCatalog;
	return {
		source: runtime.catalogSource,
		...runtime.catalogFetchedAtMs === void 0 ? {} : { fetchedAt: runtime.catalogFetchedAtMs },
		...fetch?.appVersion === void 0 ? {} : { appVersion: fetch.appVersion.version },
		...runtime.catalogError === void 0 ? {} : { error: runtime.catalogError }
	};
}
/**
* The on-demand quota-check section, or undefined before any sweep has run.
*
* `undefined` rather than an empty result list on purpose: the card must be
* able to tell "this capability has never been exercised" from "it ran and
* found nothing", and an empty list would read as the latter — a clean bill
* of health the plugin has not actually earned.
*/
function quotaCheckSection(runtime) {
	const last = runtime.quotaCheckService.lastOutcome();
	if (last === void 0 && !runtime.quotaCheckService.isRunning()) return void 0;
	return {
		model: last?.model ?? "deepseek-v4.1-flash",
		checkedAt: last?.checkedAt ?? 0,
		running: runtime.quotaCheckService.isRunning(),
		results: (last?.results ?? []).map((result) => ({
			id: result.id,
			...result.label === void 0 ? {} : { label: result.label },
			state: result.state,
			status: result.status,
			...result.reason === void 0 ? {} : { reason: result.reason },
			checkedAt: last?.checkedAt ?? 0
		}))
	};
}
/**
* The daily check-in section, or undefined before any sweep has run.
*
* Same rule as the quota section: `undefined` means "never exercised", which is
* a different statement from "ran and found nothing to claim", and the card
* must be able to tell them apart before it offers a control that spends a
* request per parked account.
*/
function checkinSection(runtime, config, settingsAvailable) {
	const service = runtime.checkinService;
	const last = service.lastOutcome();
	const isRunning = service.isRunning();
	return {
		checkedAt: last?.checkedAtMs ?? 0,
		...last?.trigger !== void 0 ? { trigger: last.trigger } : {},
		running: isRunning,
		rows: (last?.rows ?? []).map((row) => ({
			id: row.id,
			accountKey: row.accountKey,
			...row.label === void 0 ? {} : { label: row.label },
			status: row.status,
			outcome: row.outcome,
			...row.credit === void 0 ? {} : { credit: row.credit },
			...row.dailyCredit === void 0 ? {} : { dailyCredit: row.dailyCredit },
			...row.streakDays === void 0 ? {} : { streakDays: row.streakDays },
			...row.reason === void 0 ? {} : { reason: row.reason }
		})),
		...settingsAvailable ? { autoEnabled: plainConfigBoolean(config.autoCheckin) === true } : {}
	};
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
function isProbeCandidate(info) {
	if (info.reasoning?.supports !== true) return false;
	return (info.reasoning.supportedEfforts?.length ?? 0) === 0;
}
/** Compact probe state for one card: consent, candidates, observations. */
function probeSection(runtime, consent) {
	const models = runtime.catalog.current();
	const results = models.flatMap((info) => {
		const record = runtime.probeService.recordFor(info.id);
		if (record === void 0) return [];
		return [{
			id: info.id,
			name: info.name,
			validation: record.validation,
			efforts: record.efforts,
			probedAt: record.probedAtMs
		}];
	});
	return {
		consent,
		running: runtime.probeService.isRunning(),
		candidates: models.filter(isProbeCandidate).map((info) => info.id),
		results: newestFirst(results)
	};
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
async function startVariant(ctx, runtime) {
	const { variant, store, client, catalog, probeService } = runtime;
	const shim = createWorkBuddyShim({
		store,
		client,
		catalog,
		logger: ctx.logger,
		quota: runtime.quotaStore,
		...runtime.accountStore === void 0 ? {} : { accounts: runtime.accountStore },
		...runtime.autoSwitchService === void 0 ? {} : { onCreditRefusal: (account) => {
			runtime.autoSwitchService?.onRefusal(account).catch(() => {});
		} }
	});
	try {
		await shim.ready;
	} catch (error) {
		ctx.logger.error(`dsh-workbuddy-connect: ${variant.displayName} loopback endpoint failed to start`, error);
		return false;
	}
	try {
		const workbuddy = createWorkBuddyAdapter({
			providerId: variant.id,
			displayName: variant.displayName,
			region: variant.region,
			shim,
			store,
			catalog,
			resolveAttachments: () => ctx.get("attachments"),
			resolveImageAccess: (attachments, ref) => resolveImageAttachmentAccess(attachments, (hostPath) => ctx.get("fs")?.processPathFromHostPath(hostPath), ref),
			observe: (modelId) => probeService.recordFor(modelId),
			hidden: () => {
				const account = runtime.account();
				return account === void 0 ? [] : effectiveHiddenModels(runtime, account);
			}
		});
		runtime.invalidate = () => {
			workbuddy.invalidate();
			ctx.emit("llm/adapters-updated");
		};
		const releaseAdapter = ctx.llm.registerAdapter([variant.id], workbuddy.adapter);
		try {
			ctx.effect(() => () => {
				releaseAdapter();
				shim.close();
			});
		} catch {
			releaseAdapter();
			shim.close();
		}
		runtime.registered = true;
		return true;
	} catch (error) {
		ctx.logger.error(`dsh-workbuddy-connect: ${variant.displayName} provider registration failed`, error);
		shim.close();
		return false;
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
function apply(ctx, config) {
	const piAiWarning = piAiVersionWarning();
	if (piAiWarning !== void 0) ctx.logger.warn(`dsh-workbuddy-connect: ${piAiWarning}`);
	let current = () => plainConfigOf(config);
	/** Timers and in-flight work belonging to this plugin instance. */
	let stopped = false;
	const timers = [];
	/**
	* The account identity each variant last published a catalog for. Keeps a
	* same-identity token rotation from re-fetching, and lets a late response
	* from a previous identity be discarded instead of overwriting a newer one.
	*/
	const lastIdentities = /* @__PURE__ */ new Map();
	/**
	* The visibility account key each variant last adopted, parallel to
	* {@link lastIdentities}: same credential, second key — undefined both when
	* signed out and when the credential carried no uid, which is exactly the
	* case that must not fall back to a shared preference bucket.
	*/
	const lastAccounts = /* @__PURE__ */ new Map();
	const atRestKeysFor = (variant) => atRestKeyProviderFor(variant);
	const runtimes = WORKBUDDY_VARIANTS.map((variant) => createVariantRuntime(config, variant, () => current(), (id) => lastIdentities.get(id), (id) => lastAccounts.get(id), atRestKeysFor(variant)));
	const probeKey = createProbeKey();
	/**
	* Whether the desktop app currently holds a sign-in that `capture` could
	* archive, plus why not when it does not.
	*
	* Answered as a doctor-style probe rather than by throwing: the card needs
	* to *disable* the capture control and say which app to sign into, and a
	* sign-out is an ordinary state, not a failure of the status document.
	*/
	const captureAvailability = async () => {
		for (const runtime of runtimes) try {
			if (await runtime.store.desktopCredential() !== void 0) return { ok: true };
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (runtimes.length === 1) return {
				ok: false,
				hint: message.slice(0, 300)
			};
		}
		return {
			ok: false,
			hint: `Sign in once in the ${runtimes[0]?.variant.appName ?? "WorkBuddy"} desktop app, then capture the account.`
		};
	};
	let setMaximumContextWindow;
	/**
	* Persists the automatic-switch preference, installed with the settings
	* sections below. Undefined while no settings service exists, in which case
	* the card's toggle reports "settings are unavailable" rather than silently
	* accepting a click that would not survive a restart.
	*/
	let setAutoSwitchPreference = async () => {
		throw new Error("settings are unavailable");
	};
	let setAutoCheckinPreference = async () => {
		throw new Error("settings are unavailable");
	};
	/**
	* Whether this host's settings service carries the 0.1.2-era section API.
	* Decided once, inside the `settings` inject: DSH 0.1.7 removed
	* `installSection` (and `update`) with no replacement this plugin can drive.
	* The maximum-context getter answers `undefined` while this is false, and a
	* status document without the field is what keeps the card from rendering a
	* checkbox that could not be saved.
	*/
	let legacySettingsAvailable = false;
	/**
	* Whether the modern DSH 0.2.x SettingsForms service carries this plugin's
	* live-editable preference and can persist writes. Set by the `settings`
	* inject below; the maximum-context getter answers `undefined` until either
	* settings generation is available.
	*/
	let settingsAvailable = false;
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
	const adoptIdentity = (runtime, identity, account) => {
		const id = runtime.variant.id;
		const known = lastIdentities.get(id);
		if (known === identity) return;
		const hadCredential = known !== void 0;
		if (identity === void 0) lastIdentities.delete(id);
		else lastIdentities.set(id, identity);
		if (account === void 0) lastAccounts.delete(id);
		else lastAccounts.set(id, account);
		runtime.catalogGeneration += 1;
		runtime.inflightFetch?.controller.abort();
		runtime.inflightFetch = void 0;
		if (hadCredential && known !== identity) runtime.invalidate();
		if (identity === void 0) {
			if (known !== void 0) runtime.savedCatalogs.delete(known);
			runtime.catalog.set(runtime.fallback);
			runtime.catalogSource = "fallback";
			runtime.catalogFetchedAtMs = void 0;
			runtime.catalogError = void 0;
			if (runtime.catalog.setVisible(false)) runtime.invalidate();
			return;
		}
		const saved = runtime.savedCatalogs.get(identity);
		if (saved !== void 0) {
			runtime.catalog.set([...saved.models]);
			runtime.catalogSource = "saved";
			runtime.catalogFetchedAtMs = saved.fetchedAtMs;
		} else {
			runtime.catalog.set(runtime.fallback);
			runtime.catalogSource = "fallback";
			runtime.catalogFetchedAtMs = void 0;
		}
		runtime.catalogError = void 0;
		runtime.catalog.setVisible(true);
		runtime.invalidate();
	};
	ctx.inject(["webServer"], (webCtx) => {
		registerWorkBuddyUpdateRoute(webCtx, { currentVersion: WORKBUDDY_CONNECT_VERSION });
		for (const runtime of runtimes) {
			registerWorkBuddyStatusRoute(webCtx, {
				path: runtime.variant.statusPath,
				store: runtime.store,
				client: runtime.client,
				models: () => runtime.catalog.current(),
				catalog: () => catalogSection(runtime),
				probe: () => probeSection(runtime, current().probeConsent === true),
				probeKey,
				visibility: () => {
					const account = runtime.account();
					return account === void 0 ? void 0 : {
						account,
						disabled: effectiveHiddenModels(runtime, account)
					};
				},
				accounts: () => workBuddyAccountsSection(runtime.accountStore, captureAvailability, runtime.quotaStore),
				...runtime.accountStore === void 0 ? {} : { quotaCheckModel: QUOTA_CHECK_MODEL },
				quotaCheck: () => quotaCheckSection(runtime),
				checkin: () => checkinSection(runtime, current(), legacySettingsAvailable || settingsAvailable),
				...runtime.autoSwitchService === void 0 ? {} : { autoSwitch: () => autoSwitchSection(runtime, current()) },
				...runtime.variant.id === CN_VARIANT.id ? {} : { useMaximumContextWindow: () => legacySettingsAvailable || settingsAvailable ? plainConfigBoolean(current().useMaximumContextWindow) === true : void 0 }
			});
			registerWorkBuddyProbeRoute(webCtx, {
				path: runtime.variant.probePath,
				probe: async (modelId) => {
					const result = await runtime.probeService.probe(modelId, true);
					if (result.state === "ok") runtime.invalidate();
					return result;
				},
				clear: () => {
					runtime.probeStore.clear();
					runtime.invalidate();
				},
				refresh: async () => {
					if (stopped) return {
						state: "failed",
						reason: "plugin is stopping"
					};
					let credential;
					try {
						credential = await runtime.store.current();
					} catch (error) {
						return {
							state: "failed",
							reason: error instanceof Error ? error.message.slice(0, 300) : String(error)
						};
					}
					if (credential === void 0) {
						adoptIdentity(runtime, void 0, void 0);
						return { state: "signed-out" };
					}
					const identity = credentialIdentity(credential);
					adoptIdentity(runtime, identity, visibilityAccountOf(credential));
					await fetchCatalog(runtime, identity);
					return runtime.catalogError === void 0 ? {
						state: "refreshed",
						reason: `${runtime.catalog.current().length} models`
					} : {
						state: "failed",
						reason: runtime.catalogError
					};
				},
				...runtime.variant.id === CN_VARIANT.id ? {} : { setMaximumContextWindow: async (enabled) => {
					if (setMaximumContextWindow === void 0) return {
						state: "failed",
						reason: "settings are unavailable"
					};
					return setMaximumContextWindow(enabled);
				} },
				setModelVisibility: async (modelId, visible, expectedAccount) => {
					const account = runtime.account();
					if (account === void 0) return {
						state: "failed",
						reason: "model visibility needs a signed-in account with a stable user id"
					};
					if (expectedAccount !== account) return {
						state: "stale-account",
						reason: "the signed-in account changed"
					};
					try {
						const defaults = runtime.visibilityStore.has(account) ? [] : defaultHiddenFor(runtime);
						runtime.visibilityStore.setVisible(account, modelId, visible, defaults);
					} catch (error) {
						return {
							state: "failed",
							reason: error instanceof Error ? error.message.slice(0, 300) : String(error)
						};
					}
					runtime.invalidate();
					return { state: "updated" };
				},
				checkQuota: async (model) => {
					if (model !== void 0 && runtime.catalog.current().find((info) => info.id === model) === void 0) return {
						state: "failed",
						reason: `unknown model: ${model}`
					};
					return {
						state: "checked",
						model: (await runtime.quotaCheckService.checkAll(model ?? "deepseek-v4.1-flash")).model
					};
				},
				checkin: async () => {
					if (stopped) return {
						state: "failed",
						reason: "plugin is stopping"
					};
					const sweep = await runtime.checkinService.sweepAll("manual");
					return {
						state: "checked",
						reason: `${sweep.rows.filter((row) => row.outcome === "claimed").length} claimed, ${sweep.rows.filter((row) => row.outcome === "failed").length} failed of ${sweep.rows.length}`
					};
				},
				setAutoCheckin: async (enabled) => {
					if (stopped) return {
						state: "failed",
						reason: "plugin is stopping"
					};
					try {
						await setAutoCheckinPreference(enabled);
					} catch (error) {
						return {
							state: "failed",
							reason: error instanceof Error ? error.message.slice(0, 300) : String(error)
						};
					}
					return { state: "updated" };
				},
				...runtime.autoSwitchService === void 0 ? {} : {
					setAutoSwitch: async (enabled, threshold) => {
						if (stopped) return {
							state: "failed",
							reason: "plugin is stopping"
						};
						try {
							await setAutoSwitchPreference(enabled, threshold);
						} catch (error) {
							return {
								state: "failed",
								reason: error instanceof Error ? error.message.slice(0, 300) : String(error)
							};
						}
						return { state: "updated" };
					},
					autoSwitchNow: async () => {
						if (stopped) return {
							state: "failed",
							reason: "plugin is stopping"
						};
						const sweep = await runtime.autoSwitchService.sweep();
						return {
							state: "checked",
							reason: sweep.switched ? `switched (${sweep.decision.action === "switch" ? sweep.decision.reason : "unknown"})` : `stayed (${sweep.decision.action === "stay" ? sweep.decision.reason : "unknown"})`
						};
					}
				}
			}, probeKey);
			const afterAccountChange = async () => {
				try {
					const credential = await runtime.store.current();
					if (credential === void 0) {
						adoptIdentity(runtime, void 0, void 0);
						return;
					}
					adoptIdentity(runtime, credentialIdentity(credential), visibilityAccountOf(credential));
				} catch (error) {
					ctx.logger.warn(`dsh-workbuddy-connect: account change could not be applied: ${String(error)}`);
				}
			};
			runtime.autoSwitchService?.setOnChange(afterAccountChange);
			registerWorkBuddyAccountsRoute(webCtx, {
				variantId: runtime.variant.id,
				accounts: runtime.accountStore,
				desktopCredential: () => runtime.store.desktopCredential(),
				onChange: afterAccountChange,
				key: probeKey
			});
		}
	});
	ctx.inject(["settings"], (settingsCtx) => {
		const legacy = legacySettingsOf(settingsCtx.settings);
		if (legacy !== void 0) {
			legacySettingsAvailable = true;
			/** Section sources; each falls back to its own slice when its side unloads. */
			const sources = {
				cn: () => config,
				ai: () => config
			};
			/** Merge both sections into the whole config the rest of the plugin reads. */
			const merged = () => {
				const cn = plainConfigOf(sources.cn());
				const ai = plainConfigOf(sources.ai());
				return {
					...cn.authFile === void 0 ? {} : { authFile: cn.authFile },
					...cn.probeConsent === void 0 ? {} : { probeConsent: cn.probeConsent },
					...ai.authFileAI === void 0 ? {} : { authFileAI: ai.authFileAI },
					...ai.useMaximumContextWindow === void 0 ? {} : { useMaximumContextWindow: ai.useMaximumContextWindow },
					...cn.autoSwitchAccount === void 0 ? {} : { autoSwitchAccount: cn.autoSwitchAccount },
					...cn.autoSwitchThreshold === void 0 ? {} : { autoSwitchThreshold: cn.autoSwitchThreshold },
					...ai.autoCheckin === void 0 ? {} : { autoCheckin: ai.autoCheckin }
				};
			};
			const applyMaximumContextWindow = (next) => {
				const runtime = runtimes.find((candidate) => candidate.variant.id !== CN_VARIANT.id);
				if (runtime?.catalog.setUseMaximumContextWindow(plainConfigBoolean(next.useMaximumContextWindow) === true)) runtime.invalidate();
			};
			const repointStores = () => {
				const next = merged();
				applyMaximumContextWindow(next);
				for (const runtime of runtimes) runtime.store.setDesktopPath(configuredAuthFile(next, runtime.variant));
			};
			const initialConfig = plainConfigOf(config);
			legacy.installSection(ctx, WORKBUDDY_SETTINGS_NS, CN_SECTION, initialConfig, {
				setSource(source) {
					sources.cn = source;
					current = merged;
				},
				onChange: repointStores
			});
			legacy.installSection(ctx, WORKBUDDY_AI_SETTINGS_NS, AI_SECTION, initialConfig, {
				setSource(source) {
					sources.ai = source;
					current = merged;
				},
				onChange: repointStores
			});
			setMaximumContextWindow = async (enabled) => {
				await legacy.update(WORKBUDDY_AI_SETTINGS_NS, { useMaximumContextWindow: enabled });
				return { state: "updated" };
			};
			setAutoSwitchPreference = async (enabled, threshold) => {
				await legacy.update(WORKBUDDY_SETTINGS_NS, {
					autoSwitchAccount: enabled,
					...threshold === void 0 ? {} : { autoSwitchThreshold: threshold }
				});
			};
			setAutoCheckinPreference = async (enabled) => {
				await legacy.update(WORKBUDDY_AI_SETTINGS_NS, { autoCheckin: enabled });
			};
			return;
		}
		const modern = modernSettingsOf(settingsCtx.settings);
		if (modern !== void 0) {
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
			let liveConfig = {
				...plainConfigOf(config),
				useMaximumContextWindow: plainConfigBoolean(config.useMaximumContextWindow) ?? true,
				autoSwitchAccount: plainConfigBoolean(config.autoSwitchAccount) ?? false,
				autoSwitchThreshold: plainConfigNumber(config.autoSwitchThreshold) ?? 49,
				autoCheckin: plainConfigBoolean(config.autoCheckin) ?? false
			};
			/** Whether {@link liveConfig} came from a settings descriptor. */
			let liveConfigBound = false;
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
			const settingsEntryId = () => {
				try {
					const entry = ctx.fiber?.entry;
					const ownEntryId = entry?.options?.id ?? entry?.id;
					return resolveModernSettingsEntryId(modern.describe(), typeof ownEntryId === "string" ? ownEntryId : void 0);
				} catch (error) {
					ctx.logger.warn(`dsh-workbuddy-connect: reading this plugin's settings entry failed: ${String(error)}`);
					return;
				}
			};
			/** Apply whatever the settings document now says. */
			const applyModernConfig = () => {
				if (!liveConfigBound) return;
				const runtime = runtimes.find((candidate) => candidate.variant.id !== CN_VARIANT.id);
				if (runtime?.catalog.setUseMaximumContextWindow(plainConfigBoolean(liveConfig.useMaximumContextWindow) === true)) runtime.invalidate();
			};
			setMaximumContextWindow = async (enabled) => {
				const ns = settingsEntryId();
				if (ns === void 0) return {
					state: "failed",
					reason: "no configurable settings entry for this plugin"
				};
				try {
					await modern.update(ns, { useMaximumContextWindow: enabled });
					const value = modern.describe().find((entry) => entry.ns === ns)?.value;
					if (plainConfigBoolean(value?.["useMaximumContextWindow"]) !== enabled) return {
						state: "failed",
						reason: "the settings document did not accept the context-window preference"
					};
				} catch (error) {
					return {
						state: "failed",
						reason: error instanceof Error ? error.message.slice(0, 300) : String(error)
					};
				}
				liveConfig = {
					...liveConfig,
					useMaximumContextWindow: enabled
				};
				current = () => liveConfig;
				applyModernConfig();
				return { state: "updated" };
			};
			setAutoSwitchPreference = async (enabled, threshold) => {
				const ns = settingsEntryId();
				if (ns === void 0) throw new Error("no configurable settings entry for this plugin");
				await modern.update(ns, {
					autoSwitchAccount: enabled,
					...threshold === void 0 ? {} : { autoSwitchThreshold: threshold }
				});
				const value = modern.describe().find((entry) => entry.ns === ns)?.value;
				if (plainConfigBoolean(value?.["autoSwitchAccount"]) !== enabled || threshold !== void 0 && plainConfigNumber(value?.["autoSwitchThreshold"]) !== threshold) throw new Error("the settings document did not accept the automatic-switch preference");
				liveConfig = {
					...liveConfig,
					autoSwitchAccount: enabled,
					...threshold === void 0 ? {} : { autoSwitchThreshold: threshold }
				};
				current = () => liveConfig;
			};
			setAutoCheckinPreference = async (enabled) => {
				const ns = settingsEntryId();
				if (ns === void 0) throw new Error("no configurable settings entry for this plugin");
				await modern.update(ns, { autoCheckin: enabled });
				const value = modern.describe().find((entry) => entry.ns === ns)?.value;
				if (plainConfigBoolean(value?.["autoCheckin"]) !== enabled) throw new Error("the settings document did not accept the automatic check-in preference");
				liveConfig = {
					...liveConfig,
					autoCheckin: enabled
				};
				current = () => liveConfig;
			};
			let retry;
			let retryIndex = 0;
			let bindingStopped = false;
			const retryDelays = [
				250,
				500,
				1e3,
				2e3,
				4e3,
				8e3
			];
			const clearRetry = () => {
				if (retry !== void 0) clearTimeout(retry);
				retry = void 0;
			};
			/**
			* Bind the live preferences once the loader has attached this plugin's
			* profile entry. The entry can appear after the settings service starts,
			* so a failed read backs off and retries, and document updates rebind.
			*/
			const bindModernConfig = () => {
				if (bindingStopped) return;
				try {
					const ns = settingsEntryId();
					const entry = ns === void 0 ? void 0 : modern.describe().find((desc) => desc.ns === ns);
					settingsAvailable = ((entry?.schema === void 0 ? void 0 : new z(entry.schema))?.dict)?.["useMaximumContextWindow"]?.type === "boolean";
					if (settingsAvailable) {
						const value = entry?.value ?? {};
						liveConfig = {
							...liveConfig,
							useMaximumContextWindow: plainConfigBoolean(value["useMaximumContextWindow"]) ?? plainConfigBoolean(liveConfig.useMaximumContextWindow) ?? true,
							autoSwitchAccount: plainConfigBoolean(value["autoSwitchAccount"]) ?? plainConfigBoolean(liveConfig.autoSwitchAccount) ?? false,
							autoSwitchThreshold: plainConfigNumber(value["autoSwitchThreshold"]) ?? plainConfigNumber(liveConfig.autoSwitchThreshold) ?? 49,
							autoCheckin: plainConfigBoolean(value["autoCheckin"]) ?? plainConfigBoolean(liveConfig.autoCheckin) ?? false
						};
						liveConfigBound = true;
						current = () => liveConfig;
						applyModernConfig();
						clearRetry();
						return;
					}
				} catch (error) {
					settingsAvailable = false;
					ctx.logger.warn(`dsh-workbuddy-connect: reading the stored context-window preference failed: ${String(error)}`);
				}
				if (retry === void 0 && retryIndex < retryDelays.length) retry = setTimeout(() => {
					retry = void 0;
					bindModernConfig();
				}, retryDelays[retryIndex++]);
			};
			settingsCtx.effect(() => () => {
				bindingStopped = true;
				clearRetry();
				settingsAvailable = false;
			});
			settingsCtx.effect(() => ctx.on("settings/document-updated", () => {
				bindModernConfig();
			}));
			bindModernConfig();
			return;
		}
		ctx.logger.warn("dsh-workbuddy-connect: host settings service has no installSection or SettingsForms API; per-variant settings and the maximum-context preference are unavailable");
	});
	ctx.effect(() => () => {
		stopped = true;
		for (const timer of timers) clearInterval(timer);
		timers.length = 0;
		for (const runtime of runtimes) runtime.checkinService.dispose();
		clearHostHeartbeat();
	});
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
	const fetchCatalog = async (runtime, identity) => {
		const inflight = runtime.inflightFetch;
		const generation = runtime.catalogGeneration;
		if (inflight !== void 0 && inflight.identity === identity && inflight.generation === generation) return inflight.promise;
		inflight?.controller.abort();
		const controller = new AbortController();
		let run;
		run = (async () => {
			let models;
			try {
				const credential = await runtime.store.resolve();
				const resolvedIdentity = credentialIdentity(credential);
				if (resolvedIdentity !== identity) {
					adoptIdentity(runtime, resolvedIdentity, visibilityAccountOf(credential));
					await fetchCatalog(runtime, resolvedIdentity);
					return;
				}
				models = await runtime.client.fetchModels(credential, controller.signal);
				const latest = await runtime.store.current();
				const latestIdentity = latest === void 0 ? void 0 : credentialIdentity(latest);
				if (latestIdentity !== identity) {
					adoptIdentity(runtime, latestIdentity, latest === void 0 ? void 0 : visibilityAccountOf(latest));
					if (latestIdentity !== void 0) await fetchCatalog(runtime, latestIdentity);
					return;
				}
			} catch (error) {
				if (stopped || runtime.catalogGeneration !== generation) return;
				runtime.lastFetchAtMs = Date.now();
				runtime.catalogError = error instanceof Error ? error.message.slice(0, 300) : String(error);
				ctx.logger.warn(`dsh-workbuddy-connect: ${runtime.variant.displayName} catalog unavailable; serving the fallback list`, error);
				runtime.invalidate();
				return;
			}
			if (stopped || runtime.catalogGeneration !== generation) return;
			runtime.lastFetchAtMs = Date.now();
			runtime.catalog.set([...models]);
			runtime.catalogSource = "live";
			runtime.catalogFetchedAtMs = runtime.client.lastCatalog?.fetchedAtMs ?? Date.now();
			runtime.catalogError = void 0;
			if (lastIdentities.get(runtime.variant.id) === identity) runtime.savedCatalogs.set(identity, {
				source: runtime.client.lastCatalog?.source ?? "unknown",
				fetchedAtMs: runtime.client.lastCatalog?.fetchedAtMs ?? Date.now(),
				models: [...models],
				...runtime.client.lastCatalog?.appVersion === void 0 ? {} : { appVersion: runtime.client.lastCatalog.appVersion.version }
			});
			runtime.invalidate();
		})().finally(() => {
			if (runtime.inflightFetch?.promise === run) runtime.inflightFetch = void 0;
		});
		runtime.inflightFetch = {
			identity,
			generation,
			controller,
			promise: run
		};
		return run;
	};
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
	const syncVariant = async (runtime) => {
		if (stopped || !runtime.registered) return;
		const credential = await runtime.store.current().catch((error) => {
			ctx.logger.warn(`dsh-workbuddy-connect: ${runtime.variant.displayName} credential read failed`, error);
		});
		if (stopped) return;
		if (credential === void 0) {
			adoptIdentity(runtime, void 0, void 0);
			return;
		}
		const identity = credentialIdentity(credential);
		if (lastIdentities.get(runtime.variant.id) === identity && runtime.catalog.isVisible()) {
			const stale = runtime.catalogSource !== "live";
			const due = Date.now() - runtime.lastFetchAtMs >= credentialPollMs() * CATALOG_RETRY_SWEEPS;
			if (stale && due) await fetchCatalog(runtime, identity);
			return;
		}
		adoptIdentity(runtime, identity, visibilityAccountOf(credential));
		await fetchCatalog(runtime, identity);
	};
	/** Run one reconcile sweep across both variants. */
	const syncAll = async () => {
		for (const runtime of runtimes) await syncVariant(runtime);
	};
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
	const autoSwitchAll = async () => {
		if (stopped) return;
		for (const runtime of runtimes) {
			const service = runtime.autoSwitchService;
			if (service === void 0) continue;
			try {
				const sweep = await service.sweep();
				if (!sweep.switched) continue;
				ctx.logger.info(`dsh-workbuddy-connect: ${runtime.variant.displayName} auto-switch moved accounts (${sweep.decision.action === "switch" ? sweep.decision.reason : "unknown"})`);
				await syncVariant(runtime);
			} catch (error) {
				ctx.logger.warn(`dsh-workbuddy-connect: ${runtime.variant.displayName} auto-switch sweep failed`, error);
			}
		}
	};
	/**
	* Daily automatic check-in. Off by default; runs once per local calendar day
	* after a 10-minute startup grace window, and skips accounts already confirmed
	* on disk today (so restarting DSH never claims twice). At most three sweeps
	* per day per variant, spaced by 30 minutes, so transient network failures
	* can recover without hammering the upstream.
	*/
	const AUTO_CHECKIN_GRACE_MS = 6e5;
	const startedAtMs = Date.now();
	let autoCheckinBusy = false;
	const autoCheckinAll = async () => {
		if (stopped || autoCheckinBusy || Date.now() - startedAtMs < AUTO_CHECKIN_GRACE_MS) return;
		if (plainConfigBoolean(current().autoCheckin) !== true) return;
		autoCheckinBusy = true;
		try {
			for (const runtime of runtimes) {
				if (stopped || plainConfigBoolean(current().autoCheckin) !== true) break;
				const nowMs = Date.now();
				const day = runtime.checkinStore.day(nowMs);
				if (day.autoRuns >= 3 || day.lastAutoAtMs > 0 && nowMs - day.lastAutoAtMs < 18e5) continue;
				const targets = await runtime.checkinService.targets().catch(() => []);
				if (targets.length === 0) continue;
				if (targets.filter((target) => !runtime.checkinService.confirmedToday(target.accountKey, nowMs)).length === 0) continue;
				runtime.checkinService.recordAutoStart(nowMs);
				try {
					const sweep = await runtime.checkinService.sweepAll("auto");
					const claimed = sweep.rows.filter((row) => row.outcome === "claimed").length;
					ctx.logger.info(`dsh-workbuddy-connect: ${runtime.variant.displayName} automatic check-in finished (${claimed} claimed of ${sweep.rows.length})`);
				} catch (error) {
					ctx.logger.warn(`dsh-workbuddy-connect: ${runtime.variant.displayName} automatic check-in failed`, error);
				}
			}
		} finally {
			autoCheckinBusy = false;
		}
	};
	Promise.all(runtimes.map(async (runtime) => startVariant(ctx, runtime))).then(() => {
		if (stopped) return;
		if (runtimes.some((runtime) => runtime.registered)) writeHostHeartbeat();
		syncAll();
		const timer = setInterval(() => {
			syncAll();
		}, credentialPollMs());
		timer.unref?.();
		timers.push(timer);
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
		const autoSwitchTimer = setInterval(() => {
			autoSwitchAll();
		}, autoSwitchPollMs());
		autoSwitchTimer.unref?.();
		timers.push(autoSwitchTimer);
		const autoCheckinTimer = setInterval(() => {
			autoCheckinAll();
		}, 6e5);
		autoCheckinTimer.unref?.();
		timers.push(autoCheckinTimer);
	});
}
//#endregion
export { AI_VARIANT, CN_APP_VERSION_FILENAME, CN_VARIANT, Config, FALLBACK_CN_APP_VERSION, FALLBACK_WORKBUDDY_AI_MODELS, FALLBACK_WORKBUDDY_MODELS, PROBE_EFFORT_CANDIDATES, WORKBUDDY_AI_SETTINGS_NS, WORKBUDDY_APP_VERSION_FILENAME, WORKBUDDY_AUTH_FILENAME, WORKBUDDY_AUTH_FILE_ENV, WORKBUDDY_CATALOG_FILENAME, WORKBUDDY_HOST_HEARTBEAT_FILENAME, WORKBUDDY_PROBE_FILENAME, WORKBUDDY_PROVIDER, WORKBUDDY_SETTINGS_NS, WORKBUDDY_STREAM_IDLE_TIMEOUT_MS, WORKBUDDY_VARIANTS, WORKBUDDY_VISIBILITY_FILENAME, WorkBuddyCatalog, WorkBuddyCatalogStore, WorkBuddyCredentialStore, WorkBuddyProbeService, WorkBuddyProbeStore, WorkBuddyUpstreamClient, WorkBuddyVisibilityStore, appUserAgent, apply, chatUserAgent, classifyUpstreamError, clearHostHeartbeat, createWorkBuddyAdapter, createWorkBuddyShim, deepSeekReferenceRate, defaultDesktopAuthCandidates, defaultDesktopAuthPath, defaultHiddenModelIds, desktopAuthCandidatesFor, fallbackChatIdentity, fingerprintModel, inject, installedAppVersion, isDeepSeekModel, isFreeModel, isHeartbeatProcessAlive, modelCreditsRate, modelWithCurrentPromotion, name, normalizeCredits, parseModelCatalog, parseWorkBuddyAuth, prepareChatBody, prepareCnChatBody, prepareInternationalChatBody, probeModel, processStartTimeMs, randomSentinel, readBundleVersion, readCliVersion, readHostHeartbeat, regionOf, resolveAppVersion, resolveChatIdentity, validAppVersion, validCliVersion, variantFor, visibilityAccountOf, workbuddyCatalogPath, workbuddyHostHeartbeatPath, workbuddyOwnAuthPath, workbuddyProbePath, workbuddyVisibilityPath };
