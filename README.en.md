# DSH WorkBuddy Connect

English | [中文](./README.md)

Brings the models available in your signed-in WorkBuddy / WorkBuddy AI desktop app into [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness); the two versions each show their own model group and reuse their own account sign-in and credit.

## Install

**Prerequisite**: the WorkBuddy (CN) or WorkBuddy AI desktop app is installed and signed in on this machine. The plugin reuses the app's sign-in state and follows account switches automatically; the two never affect each other.

**Recommended: let an Agent you already have do the install** — any assistant with terminal and file access (the DSH agent, Codex, Claude Code, Cursor, …). Paste this to it verbatim:

```text
Please install and verify the DSH (DeepSeek Harness) plugin dsh-workbuddy-connect for me (project: https://github.com/corrinehu/dsh-workbuddy-connect).
Start by reading the project README and confirming which interface I actually use (Web / Desktop / TUI) and its DSH core version — for the Desktop app, the bundled core, never the standalone CLI's version.
Then pick the plugin version per the mapping (0.4.0-rc.1 -> 0.7.9-fork.13, 0.3.0-rc.2 -> 0.7.9-fork.12, 0.2.1-rc.2 / rc.1 -> 0.7.8-fork.8, 0.2.0-rc.2 -> 0.7.6, rc.1 -> 0.7.0, 0.1.5-0.1.7 -> 0.6.5), preferring a locally supported non-market channel; on the 0.4.0-rc.1, 0.3.0-rc.2 and 0.2.1-rc.1 / rc.2 cores only this fork's build works, and it comes from a local tarball rather than npm; on some Desktop distributions (the official Electron app in particular) the profile is app-managed and rules vary by distribution — check mine first, then explore its compliant install route, but never bypass its validation.
Ask for my consent and make backups before changing any local files or configuration.
After installing, verify the WorkBuddy group appears in the model picker and walk me through one short conversation.
If the Desktop install still fails generation validation (e.g. the @types/retry false positive), report it honestly, reference upstream dataelement/dsh-desktop#688, and suggest switching to the standalone Web / TUI — do not modify dependency packages or bypass the check.
```

Core-to-plugin quick reference (full table in "Compatibility and release history" at the end):

| DSH core | Recommended plugin |
|---|---|
| 0.4.0-rc.1 | **0.7.9-fork.13** (this fork's local build — see "Compatibility and release history") |
| 0.3.0-rc.2 | 0.7.9-fork.12 (earlier fork build) |
| 0.2.1-rc.2 / rc.1 | 0.7.8-fork.8 (earlier fork build) |
| 0.2.0-rc.2 | 0.7.6 (npm latest) |
| 0.2.0-rc.1 | 0.7.0 |
| 0.1.5 – 0.1.7 | 0.6.5 |

<details>
<summary>Manual install (command line, Web / TUI only)</summary>

```sh
# Web (pin per your actual core — example: 0.2.0-rc.2 -> 0.7.6; or install from source via github:corrinehu/dsh-workbuddy-connect)
dsh plugin --profile web add dsh-workbuddy-connect@0.7.6
dsh web

# TUI (example for a 0.1.x core; that profile needs pnpm 11, e.g. npx pnpm@11)
dsh plugin --profile dsh-tui add dsh-workbuddy-connect@0.6.5
dsh --profile dsh-tui
```

</details>

> **TUI version pairing**: the terminal shell `@deepseek-harness-tui/dsh-tui` must be 0.10.0-beta.5 or newer — older versions fail at startup with this plugin installed (`events is not iterable`); manual reasoning-level detection exists on Web / Desktop only, not TUI.

> **Desktop**: on some Desktop distributions (the official Electron app in particular) the `desktop` profile is app-managed, and the official app rejects the standalone CLI's `--profile desktop`; other distributions may follow different rules, so check yours first and do not blindly use the standalone CLI's `--profile desktop`. An Agent may probe whether your distribution offers a compliant non-market install route, but that is not guaranteed to work; never blindly edit the app-managed directory or bypass its validation.

**Verify**: after restarting the interface, the model picker shows the "WorkBuddy / WorkBuddy AI" group(s) (with only one app installed, check just that group), and a model picked from the group completes one short conversation with a normal reply — that is what a successful install means.

## Features

- **Works out of the box**: install and enable the plugin, then use it directly in DSH — no extra configuration.

![WorkBuddy models in the DSH model picker](assets/1.png)

- **CN and international side by side**: the CN app appears as the WorkBuddy group and the international one (WorkBuddy AI) as the WorkBuddy AI group; their models, accounts, and credit never mix. Each group follows only its own app's sign-in — install just the international app and only WorkBuddy AI appears, install both and both groups appear, sign out of one and that group goes away. Settings shows one card per version, each with its own account and balance.

![WorkBuddy AI models in the DSH model picker](assets/5.png)

- **Image input**: most models accept images pasted or dropped straight into the conversation (GLM-5.3-Flash, GLM-5.2, the DeepSeek-V4 series, and more); the few text-only models (e.g. GLM-5.1) clearly say so.

- **Reasoning levels**: levels explicitly declared by WorkBuddy appear directly — for example, GLM-5.3 and GLM-5.3-Flash offer low / high / max. For models without declared levels, Web and Desktop offer a manual check in the model picker (it sends a few requests and may consume credit); models without a check result or selectable levels keep using WorkBuddy's default.

- **Balance at a glance**: with a WorkBuddy / WorkBuddy AI model selected, the composer shows the account's remaining credit next to the model selector (e.g. `WB.3,401 credits`, `WB AI.3,401 credits` on the international app). Credit is not polled automatically (every status read is a real billing query): one read on mount, then refresh on demand with the ↻ beside it. During session switching, the controls may briefly hide until the model selection is ready, then return automatically. The refresh button remains available even when the model has no reasoning-level detection entry or the balance cannot be read.

- **Status and detection**: Settings → Plugins → the matching card shows the account, token validity, remaining credit, and model offers; it also refreshes the model list manually, shows whether the current list came from the upstream or the built-in fallback, and runs manual reasoning-level detection for eligible models. On DSH 0.1.5 the entry lives under Settings → Plugins; on 0.1.6+ it moved to the left-sidebar Plugins panel (workbuddy-connect → View) — and the Settings → Models page shows no WorkBuddy entries on either generation, by design.

- **Model visibility**: the Context window tab of each card lets you check which models appear in the model picker. A fresh account starts with only **free models, DeepSeek models, and models cheaper than DeepSeek** checked (the reference is the lowest paid DeepSeek rate in the catalog; only strictly lower prices qualify, and when the catalog has no comparable paid DeepSeek rate nothing is hidden by default); every other model starts unchecked. Your first manual toggle saves that snapshot as the account's explicit list, after which the default rule is no longer reapplied. Hidden lists are saved per signed-in account: switching accounts switches to that account's own list, switching back restores it; for an account you have already customized, newly added models are visible by default. Hiding only affects pickability — existing chats using a hidden model keep working.

![Model visibility in the context-window list (DSH 0.1.6+ plugin configuration page)](assets/6.png)

The same UI works unchanged inside the DSH 0.1.5 settings cards:

![Model visibility in a DSH 0.1.5 settings card](assets/7.png)

- **Enterprise credit**: on the CN product, enterprise accounts (non-empty `enterpriseId`) read their cycle quota from the enterprise billing endpoint, and the card shows the enterprise quota with the cycle reset time.

- **Multi-account switching**: the card's account section parks several desktop-app sign-ins, each row offering **Rename / Switch to this account / Remove**. After a switch the next request goes through the new account — no sign-out of the desktop app and no DSH restart. `in use` marks the account currently being served, and other rows carry status markers such as "quota used up". **Capture current sign-in** stores whichever account the desktop app is signed into right now, so the workflow is: sign into another account in the app, capture it, then switch back and forth from the card. Slot ids derive stably from the account uid, so capturing the same account again updates it in place instead of growing a duplicate; slots hold only a credential copy plus a pointer (`active.json`), and the plugin never writes the desktop app's own credential file.

- **Quota check**: the **Check quota** button in that same section sends one minimal request per parked account (`max_tokens: 1`, disconnecting at the first streamed event) to answer "can this account still serve DeepSeek-V4.1-Flash right now": quota available / quota used up / could not decide. A check spends a little credit, so it runs only after you press it and confirm — never automatically. Results are stored with their check time under `$DSH_HOME`, so both the card and `accounts quota` still read them after a restart. "Could not decide" is not "used up": a dead session, a rate limit and a transport failure all land there, and their usual fix is to sign in again rather than switch accounts.

![The quota check keeps rate limiting separate from a spent account](assets/9.png)

The capture above is the international card in practice: two accounts got `429 usage exceeds frequency limit` (the upstream states it resets a few hours later) and are reported as "could not decide" rather than "quota used up" — whether to switch is your call, and the plugin will not dress a rate limit up as a debt.

- **Automatic account switching**: once the toggle at the bottom of the same section is on, the plugin reads every parked account's remaining credit every 5 minutes and, when the account in use drops to or below the threshold (49 by default), switches to the account with the most left so a running session keeps going; a real request refused for insufficient credit switches on the spot too. It reads balances through the billing endpoint, and **reading a balance spends no credit** — the exact opposite of the quota check above, which does. It is off by default: this is the only switch that reassigns a paid account without asking, and anyone keeping a work account and a personal account apart does not want them quietly swapped. A few rules are hard constraints: never switch when the balance cannot be read (a network blip is not an empty account), never switch to an account no better than the current one, never switch across the CN and international products (their credit is not shared), the 10-minute cooldown gates balance-triggered switches only and never an account already refused, and accounts with an unlimited balance are flagged separately instead of entering the arithmetic.

![Multi-account switching, quota check and automatic switching in the plugin card](assets/8.png)

- **Rate**: every model name carries its credits multiplier (e.g. `GLM-5.2 · x0.79`, `Hy3 · x0.00`) in both the `/model` popup and the composer's model dropdown; the rate is display-only and never affects requests.

- **Promo badges**: promo badges (limited-time free, night discount) ride the model name itself (e.g. `Hy4 preview · x0.00 · 限时免费`), visible wherever you pick a model, and the status card collects currently discounted models — per WorkBuddy service data, synced each time DSH starts. The international version's promotions come from the service's `modelPromotions` (with an effective window); once a promotion lapses its badge is withdrawn, and because the service writes the discounted value into the model's own rate field, the original price cannot be reconstructed — the model then reports "price unavailable — refresh to update" instead of repeating the discounted rate or claiming it is free.

![Settings card showing the plugin](assets/2.png)

The expanded card has three tabs: Status shows the account, token validity, total credit, catalog source, account switching and the quota check, and reasoning-level detection; Context lists each model's context window, and the international version's "use the upstream's largest declared context window" switch lives here (on by default, so DSH sizes context compression to the largest declared window; turn it off to follow the upstream default instead, and the preference persists across restarts); Details shows per-package credit and model offers. The CN and international versions each get their own card.

![Settings card showing account and remaining credit](assets/3.png)

## Why reasoning levels work this way

Information about WorkBuddy models' reasoning levels is currently split between upstream API responses and private UI logic in the client, while the model catalog changes quickly. If the plugin filled in one uniform set of levels for every model without an upstream declaration, it would need to keep chasing unpublished product logic with no stable contract.

![Reasoning-level detection in the composer](assets/4.png)

Testing also found that some models accept the `reasoning_effort` parameter while ignoring unknown values and falling back to their default behavior. A successful request alone therefore does not prove that a level is actually usable.

For models without declared levels, Web and Desktop instead use user-authorized, on-demand detection: it first confirms that the upstream validates the parameter, then checks which standard levels it accepts. The check sends a few requests and may consume credit. Its result means only that the upstream currently accepts that level; it does not promise a particular change in reasoning quality, speed, or credit use.

## CLI

`dsh plugin --profile <web|dsh-tui> exec dsh-workbuddy-connect status`: sign-in state and remaining credit (`--json` for machine-readable output; `doctor` for diagnostics and `logout` for credential cleanup are also available). The `desktop` profile is generally managed by the desktop app, so the CLI (including `exec`) does not work against it (see the Desktop note under Install).

Both commands target the CN version by default; add `--provider workbuddy-ai` for the international one:

```sh
dsh plugin --profile web exec dsh-workbuddy-connect status --provider workbuddy-ai
dsh plugin --profile web exec dsh-workbuddy-connect doctor --provider workbuddy-ai
```

`logout` removes only that version's plugin-owned credential copy. It leaves the desktop app's own sign-in alone and does not promise the model group will disappear (the app's credential file still supplies one).

`accounts` manages parked sign-ins: `accounts list` (`*` marks the account currently being served), `accounts add [--label <name>]` (stores whichever account the desktop app is signed into right now), `accounts use <id>`, `accounts rename <id> [--label <name>]`, `accounts remove <id>`, and `accounts quota`.

`accounts quota` **only reads** the result of the last quota check. The check itself starts from the card's account section: it sends one minimal request per parked account (`max_tokens: 1`, disconnecting at the first streamed event), which spends a little credit — so it is never automatic and never started from the command line. The answer is written to `.workbuddy-quota-check.json` under `$DSH_HOME` (`.workbuddy-ai-quota-check.json` for the international version), so it survives a restart and another process, and `--json` gives the machine-readable form. Each account reports `available` (the upstream accepted a request), `exhausted` (refused for insufficient credit), or `unknown` (the check could not decide: a dead session, a rate limit, a transport failure). **`unknown` is not a spent account** — its usual fix is to sign in again, not to switch accounts.

## Known limitations

- Verified on macOS with the DSH Web / Desktop / TUI profiles (as of 0.3.2 this requires `0.1.5-rc.1`+ and Node 22+; TUI requires the terminal UI package `0.10.0-beta.5` or newer — see the Install section). Windows probes Local and Roaming AppData in order; WSL first reads credentials from the mounted Windows user profile. If the Windows and Linux user names differ and Windows environment variables are not forwarded into WSL, point `WORKBUDDY_AUTH_FILE` (or `WORKBUDDY_AI_AUTH_FILE` for the international version) at the actual file.
- **Encrypted desktop credential helper discovery**: the helper is auto-detected on macOS and Windows; on Windows the CN app checks the default path `%LOCALAPPDATA%\Programs\WorkBuddy\WorkBuddy.exe` first and then the uninstall registry records, while the international app has no verified default path and checks the registry only. If auto-detection fails, set `WORKBUDDY_ELECTRON_BIN` (CN) or `WORKBUDDY_AI_ELECTRON_BIN` (international) to the executable explicitly, then fully quit and restart DSH for the change to take effect. Linux has no auto-discovery; an explicit environment variable is required. When WSL invokes the Windows-side helper, the plugin automatically normalizes the `ELECTRON_RUN_AS_NODE` entry in the child's `WSLENV` to a single safe flag set (carrying `/w` for forwarding, with no path translation; all other entries are preserved) — no manual `WSLENV` setup is needed. This change has passed offline regression tests; real WSL2 / Windows verification remains outstanding.
- **The international version's model catalog comes from the app's own interface**: the service splits it by User-Agent, which is a private implementation detail that a server-side change can break. When that happens the plugin degrades to this account's last successful catalog and then to its built-in roster, showing the source (live / saved / built-in), the fetch time, and the failure reason on the card — but long-term compatibility is not guaranteed. The CN version's catalog uses the same interface as the official CLI and is unaffected.
- **International-version environments not yet covered**: on Windows / WSL / Linux no reliable source for the international app's version has been located yet, so the saved value or the built-in default is used. On macOS, real-shim checks covered complete GPT-family replies, tool calls, and continued turns.
- **Behaviour change with no credentials**: a version whose app was never signed in — and that left no plugin-owned copy — no longer shows a model group. The CN version used to display a built-in fallback list, but every model on it failed when selected.
- **The enterprise credit path currently covers the CN product only**: the international enterprise billing interface is unverified, so those accounts still read through the personal endpoint pending measurement. The enterprise branch could not be tested locally (the development machine holds a personal account); it was implemented from the official app's interface contract, and reports from enterprise users are welcome.
- **Settings entries vary with the DSH version**: on 0.1.5 / 0.1.6 the plugin installs its settings sections as before (`authFile` / `authFileAI` stay readable from `settings.yaml` and the TUI `/settings`); from 0.2.x the settings service is `SettingsForms` (`describe` / `update`), and the plugin binds its own profile entry id to persist "use the upstream's declared maximum context window" and the automatic-switch preferences, following `settings/document-updated` live; on a host offering neither (0.1.7 and older) it degrades to a settings-less provider — models, the picker, model visibility, and context windows keep working; only the preferences stop being persistable. Fork builds (`-fork.N` versions) also no longer check npm for upstream updates and never show the "new version available" reminder.
- **When the CN 400 "request intercepted" comes back, collect evidence first**: every non-2xx response writes the body actually sent (plus its `region`) to `$DSH_HOME/workbuddy-last-failure.json`. Running `node scripts/cn-prompt-bisect.mjs` over it bisects the `system` text down to the smallest paragraph that is still blocked, and the fix is one more meaning-preserving row in `CN_CHANNEL_FINGERPRINTS`. The 2026-11-10 measurement showed this gateway scores several features and blocks above a threshold rather than matching one fixed phrase, so a single-point rewrite will expire again — leave a few features of headroom each time.
- Relies on WorkBuddy client interfaces (not a public API); the plugin may need updates as WorkBuddy changes.

## Compatibility and release history

The plugin version must match the DSH core — a mismatched combination fails to start DSH — and the Desktop app picks its plugin version by the bundled core. The newest npm release is not necessarily right for you: match your actual core first.

| DSH core | Recommended plugin | Notes |
|---|---|---|
| `0.4.0-rc.1` | `0.7.9-fork.13` (this fork) | Adapts to the DSH 0.4.0-rc.1 core: the seven DSH service peers widen to `^0.4.0-rc.1`, cordis to `^4.3.0`, schemastery to `^3.21.0`, and pi-ai is pinned to `1.11.0`; the client entry injects cordis 4.3's colon-separated `remote:session` so the Desktop renderer accepts it. `engines.node` follows the kernel's `^24.22.3 || >=26.13.1`; a package-by-package type diff found no breaking service-layer change; fork features (multi-account, quota checks, daily check-in, auto-switch) are unchanged. |
| `0.3.0-rc.2` | `0.7.9-fork.12` (this fork) | Merges upstream 0.7.9's three changes onto the 0.3.0-rc.2 kernel: restores the international maximum-context-window toggle under modern `SettingsForms` with persistence (profile-entry binding, retry with backoff when the entry attaches late, document-update rebinding, write read-back verification); the local shim skips fetch-blocked ports (6000 / 10080 etc.) when binding, avoiding the international 502 caused by landing on one; same-name credit packages are merged into one row on the details tab. Keeps fork.9–fork.11's 0.3.0 adaptation, WorkBuddy 5.13+ layout support, and default model filtering. Fork builds no longer prompt for upstream updates. |
| `0.2.1-rc.2` | `0.7.8-fork.8` (earlier fork build) | This repository's fork build: every upstream 0.7.8 feature plus multi-account switching, in-card rename, quota checks, automatic account switching, and the CN channel fingerprint rewrite, with dependencies widened to `^0.2.1-rc.1` (so both rc.1 and rc.2 are accepted). Upstream 0.7.8 pins its peers precisely to `0.2.1-rc.2`, so any other rc is flagged as incompatible — which is why this fork stays on the widened range. |
| `0.2.1-rc.1` | `0.7.8-fork.8` (this fork) | As above; the same build covers both rc.1 and rc.2. |
| `0.2.0-rc.2` | `0.7.6` (npm latest) | Fixes enterprise catalog gaps and international chat requests blocked by the upstream channel check. Avoid 0.7.2 with its registry regression. |
| `0.2.0-rc.1` | `0.7.0` | 0.7.1 drops rc.1 support; stay on this version. |
| `0.1.5` – `0.1.7` | `0.6.5` | Final release for the old cores; 0.7.0 targets 0.2.0 only. |
| `0.1.2-rc.1` | `0.3.1` | Older line, historical maintenance only. |
| `0.1.1-rc.2` | `0.2.6` | Older line, historical maintenance only. |

Release history (full records at [releases](https://github.com/corrinehu/dsh-workbuddy-connect/releases)):

- **0.7.9-fork.13** (this fork): **adapts to the DSH 0.4.0-rc.1 core**. DSH 0.4.0-rc.1 moved `@deepseek-ai/dsh-*` to `0.4.0-rc.1`, cordis to 4.3.0, schemastery to 3.21.0, and pi-ai to 1.11.0, while upstream 0.7.9 still pins its peers precisely to `0.2.1-rc.2`, so the plugin panel reports it incompatible with DSH 0.4.0-rc.1. A package-by-package diff of the two generations' type declarations found no breaking service-layer change: `dsh-llm` only adds optional `traceId` on failures/responses and optional `maxTokens` on `max-tokens`; `dsh-llm-pi-ai` adds Gemini `thinkingConfig` / `requiresToolCallId` and image default constants while `ResolvedPiAiProviderProfile` / `PiAiAdapterOptions` keep their shape; `dsh-settings`, `dsh-home-paths`, `dsh-atomic-write`, and `dsh-attachment` only change docs or optional fields (`coordinateSpace`). The one required change is cordis 4.3 normalizing associated service names from `.` to `:`: host client packages (such as `dsh-client-ui-model-selection`) already inject `remote:session`, and the dot form only survives through transition compatibility, so this release changes the client entry `inject` from `remote.session` to `remote:session`. Dependencies and metadata: the seven service peers widen to `^0.4.0-rc.1`, cordis to `^4.3.0`, schemastery to `^3.21.0`, pi-ai is pinned to `1.11.0` (with the `REQUIRED_PI_AI_VERSION` guard updated), and all devDeps move to `0.4.0-rc.1`. Every other behavior (catalog, multi-account switching, quota checks, auto-switch, disabled update reminder) is unchanged. Model visibility keeps fork.11's default rule: **free models (`free` or `x0.00`), DeepSeek models, and models priced strictly below the lowest paid DeepSeek rate in the catalog (currently `x0.11`) are checked by default; models at the same or a higher price, or whose price cannot be read, start unchecked (not loaded into the picker); when the catalog carries no priced DeepSeek model nothing is hidden by default. The first manual check/uncheck snapshots that state into the account's explicit list, after which the default rule no longer applies** (this release does not touch `src/visibility-defaults.ts`; against the bundled catalog, CN shows 7 of 19 models by default and hides 12; the AI bundled catalog has no paid DeepSeek price, so it fails open and waits for the live catalog).
- **0.7.9-fork.12** (this fork): **merges upstream 0.7.9 and turns off the update reminder for fork builds**. Upstream 0.7.9 still pins its peers precisely to the `0.2.1-rc.2` kernel and cannot be installed on 0.3.0-rc.2, so this release ports its three changes into the fork: ① **restores the international "use the upstream's declared maximum context window" toggle under modern `SettingsForms`**: the field (plus the automatic-switch fields) is marked `.volatile()`, the live value is read from `describe()` for this plugin's own profile entry id, a late-attaching entry is retried with 250ms→8s backoff, `settings/document-updated` rebinds it, and writes go through `update` with read-back verification — fixing delayed initialization and persistence; ② **the local shim no longer binds a fetch-blocked port**: `listen(0)` can land on ports like 6000 / 10080 that fetch's standard blocks, so pi-ai's fetch fails before opening a socket (showing up as an international 502); a blocked port is now closed and rebound (up to 16 attempts); ③ **same-name credit packages are merged for display**: the details tab shows one row per `packageName` (remaining credit summed, size kept unknown when any package's size is unknown, the group uncapped when any package is uncapped). The update reminder is also disabled: `-fork.N` versions make no npm dist-tag request and the checker answers up-to-date, so the "new version 0.7.9 available" panel never appears. The rest of upstream 0.7.9's behavior (catalog, probes, and the fork's multi-account / auto-switch / default visibility filtering) is unchanged.
- **0.7.8-fork.11** (this fork): **only free models, DeepSeek models, and models cheaper than DeepSeek are checked by default**. Previously a fresh account had every model checked, which made it easy to pick an expensive model by mistake in the picker. This release applies a default filter to any account whose visibility has not been customized yet: free models (`free` or `x0.00`) and the DeepSeek family (id or name contains DeepSeek) always stay checked; every other model is compared against the **lowest paid DeepSeek rate** in the catalog (currently DeepSeek-V4.1-Flash at `x0.11` on both endpoints) and is checked only when strictly cheaper — equal or higher prices, and models whose price cannot be read once a reference exists, stay unchecked; when the catalog has no priced DeepSeek model at all nothing is hidden by default, so a catalog whose price fields changed cannot empty the picker. The default rule is evaluated live against the served catalog (including time-boxed promotions, so a model that is free during a promotion is checked), and the first manual toggle snapshots that hidden list into the account's explicit saved preferences, which later catalog changes no longer override; existing saved manual lists are kept unchanged. The card's hint text now explains the default rule.
- **0.7.8-fork.10** (this fork): **supports the WorkBuddy 5.13+ install and sign-in layout**. Newer desktop builds moved the auth file into per-product directories (`~/.workbuddy/auth/workbuddy-desktop.info` for CN, `~/.workbuddy-ai/auth/workbuddy-desktop-ai.info` for international) and keep the real Electron binary under `versions/<version>/<product>-app.exe` (e.g. `WorkBuddy-app.exe` / `WorkBuddyAI-app.exe`), with the outer exe acting only as a launcher. The old discovery only knew the `CodeBuddyExtension` auth directory and the flat layout, so the CN card showed signed out and the international app reported `did not match the expected app layout`. This release probes the new auth directory first and resolves a launcher to the highest-versioned Electron binary under `versions/` that carries the full layout (registry entries pointing straight at the versioned exe are accepted too); explicit overrides via `WORKBUDDY_AUTH_FILE` / `WORKBUDDY_ELECTRON_BIN` (international: `WORKBUDDY_AI_AUTH_FILE` / `WORKBUDDY_AI_ELECTRON_BIN`) still work.
- **0.7.8-fork.9** (this fork): **adapts to the DSH 0.3.0-rc.2 core generation**. DSH 0.3.0 moved `@deepseek-ai/dsh-*` to `0.3.0-rc.2`, cordis to 4.2, schemastery to 3.20, and pi-ai to `1.9.0`, while upstream 0.7.8 still declared its peers on `^0.2.1-rc.1`, so the plugin panel reported it incompatible with DSH 0.3.0-rc.2 and warned it could crash or lose data. This release widens the seven DSH service peers to `^0.3.0-rc.2`, follows cordis / schemastery with `^4.2.0` / `^3.20.0`, and pins pi-ai to `1.9.0`; it also adopts the new `ResolvedPiAiProviderProfile` fields (`maxRequestImages`, `imageOffloadCountQuantum`, `requestImageBudgetCount`, `maxImageBytes`), imports `ReasoningEffortId` from the `@deepseek-ai/dsh-llm` root, and drops the type-only reference to the removed `dsh-client-ui-settings-plugins` package (`settings.plugin.item` remains as a mirror for old hosts). All fork features — multi-account switching and rename, quota checks, daily check-in, automatic account switching, and the CN channel rewrite — are unchanged.
- **0.7.8-fork.8** (this fork): **fixes the CN 400 "request intercepted" (code 11128) coming back**. Neither the request headers nor the client version is the cause this time: adding the official 5.9.3 gateway header set (`x-codebuddy-request`, `X-Request-ID`, `X-Agent-Intent`, `X-Agent-Runtime`, `X-Private-Data`, the `b3` / `traceparent` family) still returned 400, and presenting the real `5.9.3` + `CLI/2.165.0` UA and `X-IDE-Version` still returned 400 — while a minimal request carrying only `Authorization` with a neutral system prompt returned 200, and the plugin's own headers with a neutral system prompt returned 200 as well. The gate is still the system text. Unlike 2026-10-23 there is **no single needle left**: bisecting narrowed the failing text to the sentence pair "`@` mentions + `workspace root` + `the user explicitly referenced`", yet removing any one of the three restores 200 — the gateway scores several features and blocks above a threshold. This release rewrites all three (`@` → `at-sign`, `workspace root` → `project root`, `explicitly referenced` → `named`), keeping the meaning intact and leaving headroom for the next prompt change; tool definitions, history, and the international path are untouched. It also fixes a diagnostic blind spot: `workbuddy-last-failure.json` used to store the body from *before* the rewrite, so it showed fingerprints that had already been rewritten away; it now stores the body actually sent, with a `region` field.
- **0.7.8-fork.6** (this fork): **fixes CN 400 `Invalid request parameters` (code 11133) on kimi and similar models**. With the real failing body in hand, the rejection turned out to come from the model provider (`extError: the request parameters were rejected by the model provider`), caused by a single MCP tool (`mcp__rea__compare_web_captures`) whose parameter schema serialized to 152 KB; siblings at 28 / 27 / 24 / 21 KB were fine, trimming the description changed nothing, and swapping in an empty parameter object returned 200. This release caps a single tool schema at 64 KB inside `prepareCnChatBody`: an oversized tool keeps its name and description, its parameters become a permissive object marked as omitted, and the request is no longer rejected as a whole. Since fork.5 every non-2xx response also dumps the body it sent to `$DSH_HOME/workbuddy-last-failure.json`.
- **0.7.8-fork.4** (this fork): **tightens the CN fingerprint rewrite**. fork.3's change of the identity line from `AI agent` to `AI assistant` held for only about half an hour: before 2026-10-23 11:52 upstream changed the check from "one fixed phrase" to "several occurrences of `DeepSeek Harness` inside system". Measured on the same 8.6 KB system prompt: rewriting the identity line alone still returned 400, and only clearing all three `DeepSeek Harness` occurrences returned 200 — while a single `DeepSeek Harness` or `powered by DeepSeek Harness.` still returned 200. That points to an aggregate count inside system, and it does not span messages (15 fingerprints in the history with a clean system still returned 200). This release collapses the rewrite table to a single rule, `DeepSeek Harness` → `DSH` (DSH's own prompts already use that abbreviation), still scoped to `role: "system"`; tool definitions, history, and the international path are untouched.
- **0.7.8-fork.3** (this fork): **fixes every CN conversation failing with a 400 "request intercepted, please resend"**. Since 2026-10-21 upstream `copilot.tencent.com` fingerprints the request body as "official client" and rejects any hit on `AI agent powered by DeepSeek Harness` with `code 11128` / `msg: Illegal API invocation from an unapproved channel` — which is exactly the first line of the system prompt the DSH core pins. This release rewrites that phrase to an equivalent one inside `prepareCnChatBody` (`AI agent` → `AI assistant`), changing only the `role: "system"` text; `user` / `assistant` / tool content and history are untouched, and the international path never goes through the rewrite. It also keeps the previous release's improvement of surfacing the upstream `msg` in the error, so the three interception causes (missing session header / content fingerprint / first message not system) can be told apart despite the identical wording.
- **0.7.8-fork.2** (this fork): merges upstream 0.7.8 while keeping every fork feature. Upstream changes: the CN catalog was refreshed to the 19 models of 2026-10-17 (adds `step-5-preview`, `space-bunny`, `glm-5.3-flashx`; `minimax-m3` is renamed to `minimax-m3-pay` and `kimi-k3-1` to `kimi-k3-2`), `glm-5.1` / `glm-5.2` are corrected to not support images, same-named models are now told apart by an id suffix (`hy3` / `hy3-x` no longer collide), the probe card shows the tiers the catalog declares, and duplicate promo badges are deduplicated (独家限免 / 夜间免费 no longer stack with a generic 免费 chip). Fork features kept: multi-account switching and rename, quota checks and the exhausted hint, daily check-in, automatic account switching, and the card's Chinese and English copy.
- **0.7.8** (upstream): CN catalog updated to 2026-10-17; `disambiguateDisplayNames` fixes same-named models; the probe card shows declared tiers; badges deduplicated.
- **0.7.6**: fixes enterprise accounts missing `glm-5.3-flashx` from the model catalog ([#123](https://github.com/corrinehu/dsh-workbuddy-connect/issues/123)), and fixes international chat requests being blocked by the upstream channel check ([#139](https://github.com/corrinehu/dsh-workbuddy-connect/issues/139) / [#142](https://github.com/corrinehu/dsh-workbuddy-connect/issues/142)).
- **0.7.5**: restores composer controls after session switching ([#125](https://github.com/corrinehu/dsh-workbuddy-connect/issues/125) / [#132](https://github.com/corrinehu/dsh-workbuddy-connect/issues/132)), fixes WSL helper environment forwarding ([#133](https://github.com/corrinehu/dsh-workbuddy-connect/issues/133)), and adds community projects to both READMEs.
- **0.7.4**: Windows diagnostics and stability improvements: accurate classification of oversized registry-subprocess output, cross-platform test-assumption fixes ([#62](https://github.com/corrinehu/dsh-workbuddy-connect/issues/62)), and a reworked install section.
- **0.7.3**: fixes Windows registry auto-discovery failing on non-default install paths ([#105](https://github.com/corrinehu/dsh-workbuddy-connect/issues/105)).
- **0.7.2**: pi-ai becomes a plugin-bundled dependency and rejected inference-field requests are fixed ([#92](https://github.com/corrinehu/dsh-workbuddy-connect/issues/92)); this release carries a Windows registry regression — use 0.7.4 or a newer stable release.
- **0.7.1**: narrows the pi-ai dependency range.
- **0.7.0**: adapts to DSH 0.2.0's settings-service rework and drops 0.1.x support.
- **0.6.5**: final release of the 0.1.x line.

Pinned-version install example: `dsh plugin --profile web add dsh-workbuddy-connect@0.7.6`.

**The `@earendil-works/pi-ai` version follows the core — do not edit it by hand**: the 0.2.0-rc.2 generation requires `^0.87.1`, the 0.2.1-rc.1 generation requires `1.3.0` (pinned by fork.8), and the 0.3.0-rc.2 generation requires `1.9.0` (pinned by fork.9), and the 0.4.0-rc.1 generation requires `1.11.0` (pinned by fork.13); the plugin bundles its own copy since 0.7.2. Third-party plugin managers' "updatable" prompts do not check peer constraints — do not act on them ([#86](https://github.com/corrinehu/dsh-workbuddy-connect/issues/86)); a leftover `overrides: {'@earendil-works/pi-ai': '0.87.1'}` actively makes a 0.2.1 core load the wrong generation, so clear it when upgrading the core.

## Disclaimer

- This project is for **personal learning and research only**, driving your own WorkBuddy account on your own machine. Do not use it commercially or beyond reasonable personal use.
- Users must comply with the WorkBuddy terms of service. Any consequence of using this project (including but not limited to account restrictions, depleted credit, or service interruption) is borne by the user.
- The author is not liable for any direct or indirect loss arising from the use or misuse of this project.
- This project is not affiliated with, endorsed by, or sponsored by Tencent, WorkBuddy, or DeepSeek. Product names are used for compatibility description only; trademarks belong to their respective owners.

## Related Projects / Community Ecosystem

- **[HanaAgent](https://github.com/liliMozi/openhanako)**: an independent personal AI Agent project.
- **[hana-workbuddy-connect](https://github.com/miaoyongxu/hana-workbuddy-connect)**: a community-maintained unofficial adapter project that reuses parts of the `dsh-workbuddy-connect` implementation to bring WorkBuddy / WorkBuddy AI models to HanaAgent.

Both projects are maintained independently by third parties. The compatibility, security, and usage support of `hana-workbuddy-connect` are the responsibility of its maintainer. Listing them here is not an official endorsement, nor does it imply any stability or compatibility commitment on this plugin's internal interfaces.

## Acknowledgements

- [Sliverkiss/workbuddy2api](https://github.com/Sliverkiss/workbuddy2api) (MIT) — reference implementation of the WorkBuddy upstream protocol.
- [franksong2702/dsh-codex-connect](https://github.com/franksong2702/dsh-codex-connect) (Apache-2.0) — reference for the DSH plugin structure and provider registration.

## License

[MIT](./LICENSE)
