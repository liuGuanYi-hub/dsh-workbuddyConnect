window.__ModuleLoader__.load({
	id: "dsh-workbuddy-connect",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region src/status-paths.ts
		/** Node-free constants and types shared by the Host and browser halves. */
		/** Plugin-owned status endpoint consumed by its browser half. */
		const WORKBUDDY_STATUS_PATH = "/plugins/dsh-workbuddy-connect/status";
		/**
		* Plugin-owned probe control endpoint.
		*
		* Separate from the status route because it accepts writes: the status route's
		* loopback Host/Origin guard protects against a DNS-rebinding *page*, which is
		* not the same as authorizing a state-changing action. This route therefore
		* also requires the in-process key the browser half receives with the status
		* document.
		*/
		const WORKBUDDY_PROBE_PATH = "/plugins/dsh-workbuddy-connect/probe";
		/**
		* The international (WorkBuddy AI) variant's own pair of routes.
		*
		* Kept as separate constants rather than a computed suffix so both halves
		* reference literal strings: the browser bundle and the host bundle are built
		* independently, and a shared expression is one build-config drift away from
		* the desk asking a route the host never mounted.
		*/
		const WORKBUDDY_AI_STATUS_PATH = "/plugins/dsh-workbuddy-connect/ai/status";
		const WORKBUDDY_AI_PROBE_PATH = "/plugins/dsh-workbuddy-connect/ai/probe";
		/**
		* Same-origin route backing the browser's update reminder.
		*
		* Read-only like the status route, so the same loopback Host/Origin gate
		* applies; it answers public npm/GitHub metadata only and never token
		* material.
		*/
		const WORKBUDDY_UPDATE_PATH = "/plugins/dsh-workbuddy-connect/update";
		/**
		* Plugin-owned account-switching endpoint.
		*
		* A write route like the probe route, and gated the same way: loopback
		* Host/Origin plus the in-process key from the status document. Switching
		* accounts changes which credential every later request is sent as, so it is
		* guarded exactly as strictly as probe control — never by the read-only status
		* route alone.
		*/
		const WORKBUDDY_ACCOUNTS_PATH = "/plugins/dsh-workbuddy-connect/accounts";
		const WORKBUDDY_AI_ACCOUNTS_PATH = "/plugins/dsh-workbuddy-connect/ai/accounts";
		/** Every reason code, for validation without trusting a wire value. */
		const SIGNED_OUT_REASON_CODES = [
			"no-credential",
			"credential-region-mismatch",
			"encrypted-credential-unreadable",
			"electron-binary-not-found",
			"electron-binary-ambiguous",
			"electron-binary-unavailable",
			"electron-path-invalid",
			"electron-discovery-incomplete"
		];
		/** Whether a value is one of the closed set of signed-out reason codes. */
		function isWorkBuddySignedOutReasonCode(value) {
			return typeof value === "string" && SIGNED_OUT_REASON_CODES.includes(value);
		}
		//#endregion
		//#region src/client/status-document.ts
		/**
		* Whether a parsed status response really is a status document.
		*
		* A 200 is not a promise about the body: it may be empty, literal `null`, a
		* non-JSON page from a proxy, or an array. Both halves of the browser plugin
		* read the same route, so both must agree on what is valid — storing an
		* unreadable value puts something in state that the next render dereferences.
		*
		* The check is deliberately limited to the discriminator (plus `error`'s
		* `message`, which the error paragraph renders): validating optional fields
		* here would reject documents the host legitimately omits fields from.
		*
		* `reasonCode` is therefore *not* rejected here — a card renders `reason`
		* either way — but every reader must narrow it with
		* `isWorkBuddySignedOutReasonCode` before branching on it, since the wire
		* value is not guaranteed to be inside the enum.
		*/
		function isWorkBuddyWebStatus(value) {
			if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
			const wrapped = value;
			const status = wrapped["status"];
			if (status === "signed-out" || status === "signed-in") return true;
			return status === "error" && typeof wrapped["message"] === "string";
		}
		//#endregion
		//#region src/client/WorkBuddyPluginCard.tsx
		/**
		* WorkBuddy status card, rendered on whichever settings surface the host
		* provides: dispatched directly by DSH 0.1.5's settings Plugins tab (one card
		* per variant), or mounted by the bundle configuration page DSH 0.1.6+'s
		* Plugins page renders. The component itself is surface-agnostic — its props
		* are only the injected copy and variant.
		*/
		/** CN WorkBuddy; the plugin's long-standing card and default. */
		const CN_CARD_VARIANT = {
			id: "workbuddy",
			titleKey: "title",
			introKey: "intro",
			signedOutKey: "signedOutHint",
			statusPath: WORKBUDDY_STATUS_PATH,
			probePath: WORKBUDDY_PROBE_PATH,
			accountsPath: WORKBUDDY_ACCOUNTS_PATH,
			appName: "WorkBuddy",
			unavailableKey: "assistUnavailableCN",
			creditPrefix: "WB."
		};
		/** International WorkBuddy AI. */
		const AI_CARD_VARIANT = {
			id: "workbuddy-ai",
			titleKey: "titleAI",
			introKey: "introAI",
			signedOutKey: "signedOutHintAI",
			statusPath: WORKBUDDY_AI_STATUS_PATH,
			probePath: WORKBUDDY_AI_PROBE_PATH,
			accountsPath: WORKBUDDY_AI_ACCOUNTS_PATH,
			appName: "WorkBuddy AI",
			unavailableKey: "assistUnavailableAI",
			creditPrefix: "WB AI."
		};
		/** Both cards, in display order. */
		const CARD_VARIANTS = [CN_CARD_VARIANT, AI_CARD_VARIANT];
		const POLL_INTERVAL_MS = 6e4;
		/**
		* The reason codes whose failures the Agent assist block covers: the plugin
		* cannot reach a decryption program, for any of the five reasons in §5.5.
		*
		* This is the *only* place the card decides whether the block applies. It
		* branches on the code, never on `reason` text: the prose is written for a
		* human and is expected to change, so matching it would silently stop
		* matching after any wording edit.
		*
		* `encrypted-credential-unreadable` is deliberately absent — the app was found
		* and ran, so "look for the app" is not the fix for it.
		*/
		const ASSIST_REASON_CODES = [
			"electron-binary-not-found",
			"electron-binary-ambiguous",
			"electron-binary-unavailable",
			"electron-path-invalid",
			"electron-discovery-incomplete"
		];
		/** Locale key for one failure's summary inside the Agent prompt. */
		function assistSummaryKey(code, variant) {
			switch (code) {
				case "electron-binary-not-found": return "assistNotFound";
				case "electron-binary-ambiguous": return "assistAmbiguous";
				case "electron-discovery-incomplete": return "assistIncomplete";
				case "electron-path-invalid": return "assistPathInvalid";
				default: return variant.unavailableKey;
			}
		}
		/** Copy text to the clipboard, reporting whether it worked. */
		async function copyPrompt(text) {
			try {
				if (navigator.clipboard?.writeText === void 0) return false;
				await navigator.clipboard.writeText(text);
				return true;
			} catch {
				return false;
			}
		}
		/**
		* The Agent assist block for a path failure: what is wrong, one copyable
		* request, and a re-check. Rendered only for the codes above.
		*/
		function AssistBlock({ t, variant, failureSummary, busy, onRecheck }) {
			const [copied, setCopied] = (0, react.useState)(false);
			const [copyFailed, setCopyFailed] = (0, react.useState)(false);
			const prompt = t("assistantPrompt", {
				appName: variant.appName,
				failureSummary
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: assistStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", {
						style: assistHeadingStyle,
						children: t("assistantHeading")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("assistantIntro")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: assistPromptRowStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: assistPromptStyle,
							children: prompt
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							style: buttonStyle$2,
							onClick: () => {
								(async () => {
									const ok = await copyPrompt(prompt);
									setCopied(ok);
									setCopyFailed(!ok);
								})();
							},
							children: t("assistantCopy")
						})]
					}),
					copied ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: assistFeedbackStyle,
						role: "status",
						children: t("assistantCopied")
					}) : null,
					copyFailed ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: assistFeedbackStyle,
						role: "status",
						children: t("assistantCopyFailed")
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("assistantAfter")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: rowStyle$1,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							style: buttonStyle$2,
							disabled: busy,
							onClick: onRecheck,
							children: busy ? t("assistantRechecking") : t("assistantRecheck")
						})
					})
				]
			});
		}
		const cardStyle = {
			overflow: "hidden",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 10,
			background: "var(--dsw-alias-bg-module-platform)",
			listStyle: "none"
		};
		const headerStyle = {
			boxSizing: "border-box",
			width: "100%",
			display: "flex",
			alignItems: "center",
			justifyContent: "space-between",
			gap: 16,
			border: 0,
			padding: "13px 14px",
			background: "transparent",
			color: "var(--dsw-alias-label-primary)",
			font: "inherit",
			textAlign: "left",
			cursor: "pointer"
		};
		const headTextStyle = {
			display: "flex",
			minWidth: 0,
			flexDirection: "column",
			gap: 3
		};
		const nameStyle = {
			fontSize: 14,
			lineHeight: "20px",
			fontWeight: 600
		};
		const descriptionStyle = {
			fontSize: 13,
			lineHeight: "18px",
			color: "var(--dsw-alias-label-tertiary)"
		};
		const chevronStyle = {
			flex: "0 0 auto",
			fontSize: 18,
			lineHeight: 1,
			transition: "transform 120ms ease"
		};
		const cardBodyStyle = {
			borderTop: "1px solid var(--dsw-alias-border-l2)",
			padding: "16px 14px 18px"
		};
		const bodyStyle$1 = {
			margin: 0,
			fontSize: 14,
			lineHeight: "22px",
			color: "var(--dsw-alias-label-secondary)"
		};
		const rowStyle$1 = {
			display: "flex",
			alignItems: "center",
			justifyContent: "space-between",
			flexWrap: "wrap",
			gap: 12
		};
		const statusStyle = {
			display: "flex",
			alignItems: "center",
			gap: 9,
			fontSize: 15,
			fontWeight: 500,
			color: "var(--dsw-alias-label-primary)"
		};
		const buttonStyle$2 = {
			boxSizing: "border-box",
			minHeight: 34,
			padding: "6px 14px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 18,
			background: "var(--dsw-alias-bg-layer-1)",
			color: "var(--dsw-alias-label-primary)",
			font: "inherit",
			fontSize: 14,
			cursor: "pointer"
		};
		const errorStyle = {
			...bodyStyle$1,
			color: "var(--dsw-alias-state-error-primary)"
		};
		const noticeStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 2,
			padding: "10px 12px",
			borderRadius: 8,
			border: "1px solid",
			fontSize: 13,
			lineHeight: "18px"
		};
		const noticeDetailStyle = {
			fontSize: 12,
			lineHeight: "16px",
			opacity: .8
		};
		const urgentNoticeStyle = {
			background: "var(--dsw-alias-state-warn-tertiary, #fff4e5)",
			borderColor: "var(--dsw-alias-state-warn-primary, #d97706)",
			color: "var(--dsw-alias-label-primary)"
		};
		const warnNoticeStyle = {
			background: "var(--dsw-alias-bg-l2, #f6f7f9)",
			borderColor: "var(--dsw-alias-border-l2)",
			color: "var(--dsw-alias-label-primary)"
		};
		const quotaListStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 18,
			paddingTop: 2
		};
		const quotaGroupStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 10
		};
		const quotaTitleStyle = {
			margin: 0,
			fontSize: 14,
			lineHeight: "20px",
			fontWeight: 600,
			color: "var(--dsw-alias-label-primary)"
		};
		const quotaLabelStyle = {
			display: "flex",
			justifyContent: "space-between",
			gap: 12,
			fontSize: 13,
			lineHeight: "20px",
			color: "var(--dsw-alias-label-secondary)"
		};
		const modelBadgeStyle = {
			display: "flex",
			alignItems: "center",
			gap: 6,
			flexWrap: "wrap"
		};
		const modelOfferStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 2
		};
		const modelRateStyle = {
			fontSize: 12,
			lineHeight: "18px",
			color: "var(--dsw-alias-label-tertiary)"
		};
		const contextPreferenceStyle = {
			display: "flex",
			alignItems: "flex-start",
			gap: 9,
			padding: "10px 12px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 8,
			color: "var(--dsw-alias-label-primary)",
			fontSize: 13,
			lineHeight: "20px"
		};
		const contextPreferenceCopyStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 2
		};
		/**
		* The Agent assist block. Sits beside the existing error line rather than
		* replacing it: the short diagnosis stays the headline, this adds the way out.
		*/
		const assistStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 10,
			padding: "12px 14px",
			marginTop: 12,
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 10,
			background: "var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.04))"
		};
		const assistHeadingStyle = {
			margin: 0,
			fontSize: 14,
			lineHeight: "20px",
			fontWeight: 600,
			color: "var(--dsw-alias-label-primary)"
		};
		const assistPromptRowStyle = {
			display: "flex",
			flexWrap: "wrap",
			alignItems: "flex-start",
			gap: 8,
			padding: "8px 9px 8px 11px",
			borderRadius: 7,
			background: "var(--dsw-alias-bg-layer-1)"
		};
		const assistPromptStyle = {
			flex: "1 1 220px",
			minWidth: 0,
			margin: 0,
			color: "var(--dsw-alias-label-primary)",
			fontSize: 12,
			lineHeight: "19px",
			whiteSpace: "pre-wrap",
			overflowWrap: "anywhere",
			userSelect: "text"
		};
		const assistFeedbackStyle = {
			margin: 0,
			fontSize: 12,
			lineHeight: "19px",
			color: "var(--dsw-alias-label-secondary)"
		};
		/**
		* Left half of one merged context/visibility row: the visibility checkbox (when
		* the account has one) beside the model's name and rate. Kept as a flex span so
		* the capacity column stays flush right no matter how long the name runs.
		*/
		const contextRowMainStyle = {
			display: "flex",
			alignItems: "center",
			gap: 9,
			minWidth: 0
		};
		const modelBadgeChipStyle = {
			padding: "1px 8px",
			borderRadius: 999,
			fontSize: 11,
			lineHeight: "18px",
			background: "var(--dsw-alias-state-success-subtle, rgba(34, 160, 107, 0.12))",
			color: "var(--dsw-alias-state-success-primary, #22a06b)"
		};
		/**
		* Chip for a probe that came back `non-validating`.
		*
		* Amber rather than the success green: the upstream accepted a sentinel effort,
		* which tells us it does not check the parameter — not that any level works.
		* The state is an observation, and it used to share the green chip with the
		* verified levels, which read as "these are the supported levels".
		*/
		const probeChipNotValidatingStyle = {
			padding: "1px 8px",
			borderRadius: 999,
			fontSize: 11,
			lineHeight: "18px",
			background: "var(--dsw-alias-state-warning-subtle, rgba(214, 142, 23, 0.14))",
			color: "var(--dsw-alias-state-warning-primary, #b26a00)"
		};
		/** Chip for a probe that never produced an answer (cancelled or failed). */
		const probeChipUnknownStyle = {
			padding: "1px 8px",
			borderRadius: 999,
			fontSize: 11,
			lineHeight: "18px",
			background: "var(--dsw-alias-fill-tertiary, rgba(127, 127, 127, 0.12))",
			color: "var(--dsw-alias-label-tertiary, #8a8a8a)"
		};
		/** Pick the chip style that matches what the observation actually says. */
		function probeChipStyleFor(result) {
			if (result.validation === "validating" && result.efforts.length > 0) return modelBadgeChipStyle;
			if (result.validation === "non-validating") return probeChipNotValidatingStyle;
			return probeChipUnknownStyle;
		}
		/**
		* Localize an upstream promotional badge label, with an unknown-badge fallback.
		*
		* The CN catalog spells badges in Chinese (`限时免费`, `夜间折扣`); the
		* international document's `modelPromotions` carries English (`Free now`). Both
		* are mapped so the same promotion reads consistently in either UI language,
		* and anything else passes through verbatim — an unrecognized badge is still
		* information the upstream chose to show.
		*/
		function modelBadgeLabel(badge, t) {
			if (badge === "限时免费") return t("badgeLimitedFree");
			if (badge === "夜间折扣") return t("badgeNightDiscount");
			if (badge === "Free now") return t("badgeFreeNow");
			if (badge === "夜间免费") return t("badgeNightFree");
			if (badge === "独家限免") return t("badgeExclusiveFree");
			return badge;
		}
		/**
		* Upstream badge labels that already say "you pay nothing", in either language.
		*
		* The catalog reports both `free: true` and a promotional badge for the same
		* row (`hy3` carries `限时免费`, `step-5-preview` carries `独家限免`). Rendering
		* the generic free chip on top of those printed the same fact twice and, worse,
		* pushed the second chip past the row's horizontal budget — it collapsed into a
		* sliver instead of wrapping. One chip per row is enough: a badge that already
		* states the offer is preferred over the bare "Free".
		*/
		const FREE_STATEMENT_BADGES = /* @__PURE__ */ new Set([
			"限时免费",
			"夜间免费",
			"独家限免",
			"Free now"
		]);
		/** Whether a row still needs the generic free chip next to its badges. */
		function needsFreeChip(free, badges) {
			if (free !== true) return false;
			return !(badges ?? []).some((badge) => FREE_STATEMENT_BADGES.has(badge));
		}
		const progressTrackStyle = {
			height: 8,
			overflow: "hidden",
			borderRadius: 999,
			background: "var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.08))"
		};
		/**
		* Inline confirmation box for a paid detection. Replaces the previous
		* `window.confirm`: the decision is one line plus two buttons, and a modal
		* alert for that is heavier than the action it guards.
		*/
		const confirmBoxStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 10,
			padding: "10px 12px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 8,
			background: "var(--dsw-alias-bg-layer-1)"
		};
		const confirmRowStyle$1 = {
			display: "flex",
			justifyContent: "flex-end",
			gap: 8
		};
		/** One probeable model's row: name on the left, state and action on the right. */
		const probeRowStyle = {
			display: "flex",
			alignItems: "center",
			justifyContent: "space-between",
			gap: 12
		};
		const probeRowEndStyle = {
			display: "inline-flex",
			alignItems: "center",
			gap: 8,
			flex: "0 0 auto"
		};
		/**
		* Tab strip for the card body. Kept visually light — a full pill would compete
		* with the section headings, and the card is already the densest surface the
		* plugin owns.
		*/
		const tabBarStyle = {
			display: "flex",
			gap: 4,
			marginTop: 4,
			borderBottom: "1px solid var(--dsw-alias-border-l2)"
		};
		const tabStyle = {
			padding: "6px 12px",
			border: 0,
			borderBottom: "2px solid transparent",
			background: "transparent",
			color: "var(--dsw-alias-label-tertiary)",
			font: "inherit",
			fontSize: 13,
			lineHeight: "20px",
			cursor: "pointer"
		};
		const tabActiveStyle = {
			borderBottom: "2px solid var(--dsw-alias-brand-primary)",
			color: "var(--dsw-alias-label-primary)",
			fontWeight: 600
		};
		const tabPanelStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 18,
			paddingTop: 16
		};
		/** The parked-account list: one row per account, no bullets. */
		const accountListStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 8,
			margin: 0,
			padding: 0,
			listStyle: "none"
		};
		const accountRowStyle = {
			display: "flex",
			alignItems: "center",
			gap: 8,
			fontSize: 13,
			lineHeight: "20px"
		};
		const accountNameStyle = {
			display: "flex",
			alignItems: "center",
			gap: 8,
			flex: "1 1 auto",
			minWidth: 0,
			color: "var(--dsw-alias-label-primary)"
		};
		const accountTagStyle = {
			fontSize: 11,
			lineHeight: "16px",
			padding: "0 6px",
			borderRadius: 4,
			color: "var(--dsw-alias-label-secondary)",
			background: "var(--dsw-alias-fill-secondary, rgba(127, 127, 127, 0.12))"
		};
		/**
		* The "quota used up" badge.
		*
		* Deliberately not {@link accountTagStyle}: an expired session and an exhausted
		* quota both leave an account unusable, but only one of them is fixed by
		* switching, and this is the badge a user scans the list for. It borrows the
		* theme's danger token rather than a hard-coded red so it stays legible in both
		* light and dark cards, and falls back to a colour that still reads as a
		* warning if the token is absent.
		*/
		const accountExhaustedTagStyle = {
			fontSize: 11,
			lineHeight: "16px",
			padding: "0 6px",
			borderRadius: 4,
			whiteSpace: "nowrap",
			color: "var(--dsw-alias-label-danger, #b42318)",
			background: "var(--dsw-alias-fill-danger, rgba(180, 35, 24, 0.12))"
		};
		const accountActionsStyle = {
			display: "flex",
			alignItems: "center",
			gap: 8,
			flex: "0 0 auto"
		};
		/**
		* The inline rename editor, occupying the row's name slot.
		*
		* Matches the slot width of {@link accountNameStyle} so opening the editor does
		* not shift the action buttons sideways, and stays a plain inline form rather
		* than a modal: the row being edited must remain visible beside it.
		*/
		const accountRenameFormStyle = {
			display: "flex",
			alignItems: "center",
			gap: 8,
			flex: "1 1 auto",
			minWidth: 0
		};
		const accountRenameInputStyle = {
			flex: "1 1 auto",
			minWidth: 0,
			maxWidth: 260,
			height: 28,
			boxSizing: "border-box",
			padding: "0 8px",
			font: "inherit",
			fontSize: 13,
			color: "var(--dsw-alias-label-primary)",
			background: "var(--dsw-alias-bg-primary, transparent)",
			border: "1px solid var(--dsw-alias-border-secondary, rgba(127, 127, 127, 0.35))",
			borderRadius: 6
		};
		/** The rename editor's own validation line, shown under the row. */
		const accountRenameErrorStyle = {
			flex: "1 1 auto",
			fontSize: 12,
			lineHeight: "18px",
			color: "var(--dsw-alias-state-error-primary, #d92d20)"
		};
		/**
		* Longest label the account store accepts, mirrored from
		* `MAX_LABEL_LENGTH` in `accounts-store.ts`.
		*
		* Duplicated as a literal rather than imported: this file is bundled for the
		* browser and the store module reaches for `node:fs`, so importing the
		* constant would drag a Node-only graph into the client build. The host
		* re-validates every write, so a drift here degrades to a server-side error
		* rather than a corrupt slot.
		*/
		const ACCOUNT_LABEL_MAX_LENGTH = 40;
		/**
		* Primary action of the inline confirmation. Fill and text colour come from the
		* theme as a pair: `brand-primary` is a light accent here, so pairing it with a
		* hardcoded white would render white-on-white.
		*/
		const primaryButtonStyle$2 = {
			...buttonStyle$2,
			border: "1px solid var(--dsw-alias-button-primary-fill)",
			background: "var(--dsw-alias-button-primary-fill)",
			color: "var(--dsw-alias-label-primary-foreground)"
		};
		function progressFillStyle(percent) {
			return {
				width: `${Math.max(0, Math.min(100, percent))}%`,
				height: "100%",
				borderRadius: "inherit",
				background: "var(--dsw-alias-brand-primary, #1677ff)"
			};
		}
		/**
		* Render the moment an account was last refused, for the badge's tooltip.
		*
		* Uses the browser's own locale and formatters rather than the card's
		* translation table: a timestamp is data, not copy, and every locale already
		* knows how to spell its own dates. Falls back to an ISO-ish rendering when
		* `Intl` or the locale is unavailable, so the tooltip degrades to something
		* still readable instead of throwing inside render.
		*/
		function formatExhaustedAt(epochMs) {
			const date = new Date(epochMs);
			if (!Number.isFinite(date.getTime())) return "";
			try {
				return new Intl.DateTimeFormat(void 0, {
					month: "numeric",
					day: "numeric",
					hour: "2-digit",
					minute: "2-digit"
				}).format(date);
			} catch {
				return date.toISOString().slice(0, 16).replace("T", " ");
			}
		}
		/**
		* Status dot colour. Takes `'loading'` as well as the document's own states:
		* before the first response the card knows nothing about the account, so it must
		* not borrow the signed-out grey — that would read as "nothing is wrong, nobody
		* is signed in" when the truth is "not read yet".
		*/
		function dotStyle(status) {
			return {
				width: 9,
				height: 9,
				borderRadius: "50%",
				flex: "0 0 auto",
				background: status === "signed-in" ? "var(--dsw-alias-state-success-primary, #22a06b)" : status === "error" ? "var(--dsw-alias-state-error-primary, #d92d20)" : "var(--dsw-alias-label-dimmed, #9aa0a6)"
			};
		}
		function formatNumber(value) {
			return new Intl.NumberFormat(void 0).format(value);
		}
		function formatTime(ms) {
			return new Intl.DateTimeFormat(void 0, {
				dateStyle: "medium",
				timeStyle: "short"
			}).format(new Date(ms));
		}
		function formatCycleReset(time) {
			const parsed = Date.parse(time);
			if (!Number.isNaN(parsed)) return formatTime(parsed);
			return time;
		}
		/**
		* A warning that credit is about to lapse.
		*
		* The total alone cannot express this: a package expiring in an hour and one
		* expiring next month both render as "500 credit", so a user watching only the
		* total loses the first one silently. The banner names the amount, the package
		* count and the soonest expiry, and escalates 7d → 24h.
		*
		* Only future horizons are covered: the billing query behind this returns
		* `valid` + `usedUp` packages from the current time forward, so an
		* already-lapsed package never reaches here.
		*
		* Renders nothing when the upstream reported no end times at all — absence of
		* expiry data is not evidence that nothing expires, so the component stays
		* silent rather than reassuring.
		*/
		function ExpiryNotice({ expiry, t }) {
			const { within24h, within7d } = expiry;
			let message;
			let soonest;
			let tone;
			if (within24h.packages > 0) {
				message = t("expiryWarningSoon", {
					total: formatNumber(Math.round(within24h.total * 100) / 100),
					packages: String(within24h.packages)
				});
				soonest = within24h.earliestEndTimeMs;
				tone = urgentNoticeStyle;
			} else if (within7d.packages > 0) {
				message = t("expiryWarningWeek", {
					total: formatNumber(Math.round(within7d.total * 100) / 100),
					packages: String(within7d.packages)
				});
				soonest = within7d.earliestEndTimeMs;
				tone = warnNoticeStyle;
			} else return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					...noticeStyle,
					...tone
				},
				role: "status",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: message }), soonest === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: noticeDetailStyle,
					children: t("expiryExpiresAt", { time: formatTime(soonest) })
				})]
			});
		}
		/**
		* Combine same-name credit packages for display, so a user with several
		* grants under one package sees one row instead of repeated entries. Remaining
		* credit always sums; size stays unknown (0) when any contributing package's
		* size is unknown, and a single uncapped package makes the group uncapped.
		* Expiry data stays per package upstream and is not merged here.
		*/
		function groupCreditPackages(accounts) {
			const groups = /* @__PURE__ */ new Map();
			for (const account of accounts) {
				const group = groups.get(account.packageName);
				if (group === void 0) groups.set(account.packageName, {
					packageName: account.packageName,
					remain: account.remain,
					size: account.size,
					...account.unlimited === true ? { unlimited: true } : {}
				});
				else {
					group.remain += account.remain;
					group.size = group.size > 0 && account.size > 0 ? group.size + account.size : 0;
					if (account.unlimited === true) group.unlimited = true;
				}
			}
			return [...groups.values()];
		}
		/**
		* One billing package as a labeled progress bar.
		*
		* A package whose allowance the upstream never reported (`size` not positive)
		* has no percentage to state. It must not fall back to 100%: the plugin would be
		* claiming a full quota it knows nothing about, which is the opposite of the
		* honest "remaining N" line printed below it. Unknown size therefore renders the
		* percent slot as unknown copy and an unfilled, indeterminate track.
		*/
		function CreditBar({ label, remain, size, unlimited, t }) {
			if (unlimited === true) {
				const quotaText = t("unlimitedQuota");
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: quotaGroupStyle,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: quotaLabelStyle,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: quotaText })]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							style: progressTrackStyle,
							role: "progressbar",
							"aria-label": label,
							"aria-valuetext": quotaText
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: bodyStyle$1,
							children: quotaText
						})
					]
				});
			}
			const sizeKnown = size > 0;
			const detail = sizeKnown ? t("exactRemaining", {
				remain: formatNumber(remain),
				size: formatNumber(size)
			}) : t("creditPackageUnknownSize", { remain: formatNumber(remain) });
			const percent = sizeKnown ? remain / size * 100 : void 0;
			const display = percent === void 0 ? t("percentUnknown") : t("percentRemaining", { percent: new Intl.NumberFormat(void 0, { maximumFractionDigits: 1 }).format(percent) });
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: quotaGroupStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: quotaLabelStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: display })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: progressTrackStyle,
						role: "progressbar",
						"aria-label": label,
						...percent === void 0 ? { "aria-valuetext": detail } : {
							"aria-valuemin": 0,
							"aria-valuemax": 100,
							"aria-valuenow": percent
						},
						children: percent === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { style: progressFillStyle(percent) })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: detail
					})
				]
			});
		}
		/**
		* One model offer row: name, promotional badges, and the billing rate.
		*
		* The rate sits under the name rather than beside it because the row already
		* spends its horizontal budget on badges; stacking keeps long model names and
		* several badges from squeezing the rate into an ellipsis.
		*/
		function ModelOfferRow({ model, t }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: modelOfferStyle,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: quotaLabelStyle,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: model.name }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: modelBadgeStyle,
						children: [model.badges?.map((badge) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: modelBadgeChipStyle,
							children: modelBadgeLabel(badge, t)
						}, badge)), needsFreeChip(model.free, model.badges) ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: modelBadgeChipStyle,
							children: t("freeModel")
						}) : null]
					})]
				}), model.credits === void 0 ? model.rateUnknown === true ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: modelRateStyle,
					children: t("rateUnknown")
				}) : null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: modelRateStyle,
					children: t("rate", { rate: model.credits })
				})]
			});
		}
		/**
		* Context window and model visibility, one row per catalog model.
		*
		* The list is driven by the full current catalog, not by context metadata:
		* hiding a model is a statement about the picker, and a model without a
		* declared window is still hideable — its row just shows an em dash where the
		* capacity would be. Rows with a window keep the original ordering (largest
		* first); rows without one trail at the end in catalog order.
		*
		* Each row is one <label>, so the checkbox is named by its row without a
		* duplicated aria string. The checkbox state comes from the status document
		* only — no optimistic flip — so a save that fails leaves the box where the
		* host's truth says it is, next to the failure notice `control` records.
		* Checkboxes render only when the document carries a visibility section (a
		* signed-in account with a stable user id); a uid-less credential shows the
		* plain capacity list rather than editing a bucket every such account would
		* share.
		*
		* Purely a report of the upstream's own numbers otherwise. The plugin offers
		* no tier picker: the CN catalog declares one capacity per model and publishes
		* no alternatives, so a menu there would mean inventing client-side policy.
		* The international document does declare alternatives (`supportedLengths`),
		* and they are shown as a secondary figure rather than merged into one number —
		* the default is the budget actually requested, while the larger value is a
		* ceiling the upstream would accept.
		*/
		function ContextTable({ models, t, useMaximumContextWindow, contextPreferenceDisabled, onUseMaximumContextWindow, visibility, visibilityControlsDisabled, visibilityToggling, onVisibilityToggle }) {
			const rows = [...models ?? []].sort((a, b) => {
				if (a.contextWindow === void 0) return b.contextWindow === void 0 ? 0 : 1;
				if (b.contextWindow === void 0) return -1;
				return b.contextWindow - a.contextWindow;
			});
			const canSelectMaximum = rows.some((model) => model.maxContextWindow !== void 0 && model.maxContextWindow > (model.defaultContextWindow ?? model.contextWindow ?? 0));
			const showPreference = onUseMaximumContextWindow !== void 0 && (canSelectMaximum || useMaximumContextWindow === true);
			if (rows.length === 0 && !showPreference) return null;
			const hidden = new Set(visibility?.disabled ?? []);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: quotaListStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						style: quotaTitleStyle,
						children: t("contextHeading")
					}),
					showPreference && onUseMaximumContextWindow !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: contextPreferenceStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: useMaximumContextWindow === true,
							disabled: contextPreferenceDisabled,
							onChange: (event) => {
								onUseMaximumContextWindow(event.currentTarget.checked);
							}
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: contextPreferenceCopyStyle,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("useMaximumContextWindow") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: modelRateStyle,
								children: t("useMaximumContextWindowHint")
							})]
						})]
					}) : null,
					visibility === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("visibilityIntro")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: quotaGroupStyle,
						children: rows.map((model) => {
							const capacity = model.contextWindow;
							const alternative = capacity !== void 0 && model.maxContextWindow !== void 0 && model.maxContextWindow > capacity ? model.maxContextWindow : void 0;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								style: quotaLabelStyle,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: contextRowMainStyle,
									children: [visibility === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										type: "checkbox",
										checked: !hidden.has(model.id),
										disabled: visibilityControlsDisabled || visibilityToggling.has(model.id),
										onChange: (event) => {
											onVisibilityToggle?.(model.id, event.currentTarget.checked);
										}
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										style: modelOfferStyle,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											style: modelBadgeStyle,
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: model.name }),
												model.badges?.map((badge) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													style: modelBadgeChipStyle,
													children: modelBadgeLabel(badge, t)
												}, badge)),
												needsFreeChip(model.free, model.badges) ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													style: modelBadgeChipStyle,
													children: t("freeModel")
												}) : null
											]
										}), model.credits === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											style: modelRateStyle,
											children: model.credits
										})]
									})]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: modelOfferStyle,
									children: [capacity === void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: modelRateStyle,
										"aria-label": t("contextUnknown"),
										children: "—"
									}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: { textAlign: "right" },
										children: formatTokens(capacity)
									}), alternative !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: modelRateStyle,
										children: t("contextUpTo", { size: formatTokens(alternative) })
									}) : capacity !== void 0 && model.defaultContextWindow !== void 0 && model.defaultContextWindow < capacity ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: modelRateStyle,
										children: t("contextDefault", { size: formatTokens(model.defaultContextWindow) })
									}) : null]
								})]
							}, model.id);
						})
					})
				]
			});
		}
		/**
		* Compact token count for display: the catalog's own round numbers (`200000`,
		* `1000000`) read better as `200K` / `1M`, and no precision is lost because
		* these values are always whole thousands.
		*/
		function formatTokens(tokens) {
			if (tokens >= 1e6 && tokens % 1e6 === 0) return `${tokens / 1e6}M`;
			if (tokens >= 1e3 && tokens % 1e3 === 0) return `${tokens / 1e3}K`;
			return String(tokens);
		}
		/**
		* Reasoning-effort detection section: consent switches, per-model detection,
		* and the recorded observations.
		*
		* Two deliberate UX rules from the plan (§3.1, §3.2):
		* - the confirmation is shown *before* any request, and its copy states the
		*   credit caveat;
		* - a `non-validating` result is presented as an observation about the
		*   parameter ("this model does not check it"), never as a statement that a
		*   level is unsupported.
		*/
		function ProbeSection({ probe, models, t, onDetect, onClear, busy }) {
			const [pending, setPending] = (0, react.useState)();
			const [runningModel, setRunningModel] = (0, react.useState)();
			(0, react.useEffect)(() => {
				if (pending !== void 0 && !probe.candidates.includes(pending)) setPending(void 0);
			}, [pending, probe.candidates]);
			const runningArmed = (0, react.useRef)(false);
			(0, react.useEffect)(() => {
				if (runningModel === void 0) return;
				if (busy || probe.running) {
					runningArmed.current = true;
					return;
				}
				if (!runningArmed.current) return;
				runningArmed.current = false;
				setRunningModel(void 0);
			}, [
				runningModel,
				busy,
				probe.running
			]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: quotaListStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						style: quotaTitleStyle,
						children: t("probeHeading")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("probeIntro")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("probeConsentHint")
					}),
					probe.running ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("probeRunningGeneric")
					}) : null,
					probe.candidates.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("probeResultEmpty")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: quotaGroupStyle,
						children: probe.candidates.map((id) => {
							const result = probe.results.find((entry) => entry.id === id);
							const row = models?.find((model) => model.id === id);
							const name = row?.name ?? result?.name ?? id;
							const declared = (row?.declaredEfforts?.length ?? 0) > 0 ? row.declaredEfforts.join(" / ") : row?.defaultEffort;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: modelOfferStyle,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										style: probeRowStyle,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: name }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											style: probeRowEndStyle,
											children: [result === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												style: probeChipStyleFor(result),
												children: result.validation === "validating" && result.efforts.length > 0 ? result.efforts.join(" / ") : result.validation === "non-validating" ? t("probeResultNotValidating") + (declared === void 0 ? "" : t("probeDeclaredSuffix", { levels: declared })) : t("probeResultUnknown")
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												style: buttonStyle$2,
												disabled: probe.running || busy,
												onClick: () => {
													setPending(id);
												},
												children: runningModel === id ? t("probeRunning", { model: name }) : t(result === void 0 ? "probeStart" : "probeRedetect")
											})]
										})]
									}),
									result === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: modelRateStyle,
										children: t("probeResultAt", { time: formatTime(result.probedAt) })
									}),
									pending === id ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										style: confirmBoxStyle,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											style: bodyStyle$1,
											children: t("probeConfirmBody", { model: name })
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											style: confirmRowStyle$1,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												style: buttonStyle$2,
												onClick: () => {
													setPending(void 0);
												},
												children: t("cancel")
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												style: primaryButtonStyle$2,
												disabled: probe.running || busy,
												onClick: () => {
													setRunningModel(id);
													setPending(void 0);
													onDetect(id);
												},
												children: t("probeConfirmAction")
											})]
										})]
									}) : null
								]
							}, id);
						})
					}),
					probe.results.length === 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						style: buttonStyle$2,
						disabled: busy,
						onClick: () => {
							onClear();
						},
						children: t("probeClear")
					})
				]
			});
		}
		/** Render WorkBuddy sign-in state and credit as one expandable card. */
		/**
		* Parked accounts and the controls that switch between them.
		*
		* The desktop app holds one session at a time, so this is where several are
		* kept. Capture archives whatever the app is signed into right now; switch
		* moves which parked account the plugin serves; rename relabels one in place;
		* remove unparks. Nothing here signs the desktop app out or writes its auth
		* file, and the remove control says so, because "remove account" could
		* otherwise be read as "sign out".
		*
		* Renaming is deliberately inline rather than a prompt dialog: the row must
		* stay visible while its name is edited, and `window.prompt` is unavailable in
		* some embedded seats. The editor holds its own draft and is closed by the
		* write itself on success — never by optimistic local editing, because the
		* label the card shows always comes back from the host.
		*
		* Rendered only when the status document carries an account section, so a host
		* without an account store shows no controls rather than dead ones.
		*/
		function AccountSection({ section, busyId, onCapture, onUse, onRename, onRemove, checkin, busy, onCheckin, onToggleAuto, currentNickname, t }) {
			const anyBusy = busyId !== void 0;
			/** The row whose rename editor is open, if any. At most one at a time. */
			const [editingId, setEditingId] = (0, react.useState)();
			/** The in-progress text; the rendered label always comes from the host. */
			const [draft, setDraft] = (0, react.useState)("");
			/** Why the draft was refused, shown until the next edit clears it. */
			const [renameError, setRenameError] = (0, react.useState)();
			const nameOf = (account) => account.label ?? account.nickname ?? t("accountsUnknownName");
			/** Open the editor for one row, seeded with the name it currently shows. */
			const beginRename = (account) => {
				setEditingId(account.id);
				setDraft(account.label ?? account.nickname ?? "");
				setRenameError(void 0);
			};
			/** Close the editor without writing. */
			const cancelRename = () => {
				setEditingId(void 0);
				setDraft("");
				setRenameError(void 0);
			};
			/**
			* Commit the draft.
			*
			* The length check mirrors the host's on purpose: a typo gets immediate
			* feedback instead of a round trip whose only outcome is a refusal. The host
			* still enforces it, so this is UX rather than a guard.
			*
			* A blank draft is refused too — the store reads an empty label as "clear
			* it", which would silently drop the user's name and fall back to the
			* nickname. Clearing is what the store's own `remove` path is for.
			*/
			const commitRename = async (id) => {
				const trimmed = draft.trim();
				if (trimmed.length === 0 || trimmed.length > ACCOUNT_LABEL_MAX_LENGTH) {
					setRenameError(t("accountsRenameInvalid", { max: ACCOUNT_LABEL_MAX_LENGTH }));
					return;
				}
				if (await onRename(id, trimmed)) cancelRename();
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: quotaGroupStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: quotaLabelStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("accountsHeading") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: section.accounts.length > 0 ? String(section.accounts.length) : "" })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("accountsIntro")
					}),
					section.accounts.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("accountsEmpty")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						style: accountListStyle,
						children: section.accounts.map((account) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
							style: accountRowStyle,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: dotStyle(account.active ? "signed-in" : "signed-out"),
								"aria-hidden": true
							}), editingId === account.id ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
								style: accountRenameFormStyle,
								onSubmit: (event) => {
									event.preventDefault();
									commitRename(account.id);
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										autoFocus: true,
										style: accountRenameInputStyle,
										value: draft,
										maxLength: ACCOUNT_LABEL_MAX_LENGTH,
										placeholder: t("accountsRenamePlaceholder"),
										"aria-label": t("accountsRenamePlaceholder"),
										disabled: anyBusy,
										onChange: (event) => {
											setDraft(event.target.value);
											setRenameError(void 0);
										},
										onKeyDown: (event) => {
											if (event.key === "Escape") cancelRename();
										}
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "submit",
										style: primaryButtonStyle$2,
										disabled: anyBusy,
										children: busyId === `rename:${account.id}` ? t("accountsRenaming") : t("accountsRenameSave")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										style: buttonStyle$2,
										disabled: anyBusy,
										onClick: cancelRename,
										children: t("accountsRenameCancel")
									}),
									renameError === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: accountRenameErrorStyle,
										role: "alert",
										children: renameError
									})
								]
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: accountNameStyle,
								children: [
									nameOf(account),
									account.active ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: accountTagStyle,
										children: t("accountsActive")
									}) : null,
									account.expired ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: accountTagStyle,
										children: t("accountsExpired")
									}) : null,
									account.exhausted ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: accountExhaustedTagStyle,
										title: account.exhaustedAt === void 0 ? void 0 : t("accountsExhaustedAt", { time: formatExhaustedAt(account.exhaustedAt) }),
										children: t("accountsExhausted")
									}) : null
								]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								style: accountActionsStyle,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										style: buttonStyle$2,
										disabled: anyBusy,
										onClick: () => {
											beginRename(account);
										},
										children: t("accountsRename")
									}),
									account.active ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										style: buttonStyle$2,
										disabled: anyBusy,
										onClick: () => {
											onUse(account.id);
										},
										children: busyId === account.id ? t("accountsUsing") : t("accountsUse")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										style: buttonStyle$2,
										disabled: anyBusy,
										onClick: () => {
											const confirmFn = typeof globalThis.window === "undefined" ? void 0 : globalThis.window.confirm;
											if (confirmFn === void 0 || confirmFn(t("accountsRemoveConfirm", { name: nameOf(account) }))) onRemove(account.id);
										},
										children: busyId === `remove:${account.id}` ? t("accountsRemoving") : t("accountsRemove")
									})
								]
							})] })]
						}, account.id))
					}),
					checkin === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CheckinSection, {
						section: checkin.section,
						accounts: section.accounts,
						...currentNickname === void 0 ? {} : { currentNickname },
						busy: busy || anyBusy,
						onCheckin,
						onToggleAuto,
						t
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: accountActionsStyle,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							style: primaryButtonStyle$2,
							disabled: anyBusy || !section.canCapture,
							title: section.canCapture ? void 0 : section.captureHint ?? t("accountsCaptureHint"),
							onClick: onCapture,
							children: busyId === "capture" ? t("accountsCapturing") : t("accountsCapture")
						})
					}),
					section.canCapture ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: section.captureHint ?? t("accountsCaptureHint")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("accountsDirectory", { path: section.directory })
					})
				]
			});
		}
		/**
		* The on-demand quota check: one button that asks every parked account whether
		* it can still serve the model the user actually spends credit on.
		*
		* Never automatic. The question is only answerable by spending one real (if
		* minimal) request per parked account, so a card that fired it on open would
		* bill the user for a question they did not ask; the button therefore carries
		* its own confirmation, in the same register the reasoning-effort probe uses.
		*
		* Its own block rather than more badges in the account rows, because the two
		* answer different questions: a row's "quota used up" badge is a refusal the
		* chat path happened to observe, while these rows are one sweep's verdict about
		* one model at one instant. Merged into one badge they would contradict each
		* other, and a sweep's `unknown` — the honest answer whenever a session has
		* lapsed — has no place on a badge that only knows two states.
		*/
		function QuotaCheckSection({ section, defaultModel, accounts, models, t, onCheck, busy }) {
			const [confirming, setConfirming] = (0, react.useState)(false);
			const [running, setRunning] = (0, react.useState)(false);
			const armed = (0, react.useRef)(false);
			const isRunning = busy || section?.running === true || running;
			(0, react.useEffect)(() => {
				if (!running) return;
				if (busy || section?.running === true) {
					armed.current = true;
					return;
				}
				if (!armed.current) return;
				armed.current = false;
				setRunning(false);
			}, [
				running,
				busy,
				section?.running
			]);
			const target = section?.model ?? defaultModel;
			const modelName = models?.find((model) => model.id === target)?.name ?? target;
			const nameOf = (result) => {
				const account = accounts.find((candidate) => candidate.id === result.id);
				return account?.label ?? account?.nickname ?? result.label ?? result.id;
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: quotaListStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						style: quotaTitleStyle,
						children: t("quotaCheckHeading")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("quotaCheckIntro", { model: modelName })
					}),
					section === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: quotaGroupStyle,
						children: [section.results.map((result) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: modelOfferStyle,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: probeRowStyle,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: nameOf(result) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									style: probeRowEndStyle,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: modelBadgeChipStyle,
										children: t(result.state === "available" ? "quotaCheckAvailable" : result.state === "exhausted" ? "quotaCheckExhausted" : "quotaCheckUnknown")
									})
								})]
							}), result.state === "unknown" && result.reason !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								style: modelRateStyle,
								children: result.reason
							}) : null]
						}, result.id)), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: modelRateStyle,
							children: t("quotaCheckAt", { time: formatTime(section.checkedAt) })
						})]
					}),
					accounts.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("quotaCheckEmpty")
					}) : null,
					confirming ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: confirmBoxStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: bodyStyle$1,
							children: t("quotaCheckConfirm", { count: accounts.length })
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: confirmRowStyle$1,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								style: buttonStyle$2,
								onClick: () => {
									setConfirming(false);
								},
								children: t("cancel")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								style: primaryButtonStyle$2,
								disabled: isRunning,
								onClick: () => {
									setConfirming(false);
									setRunning(true);
									onCheck();
								},
								children: t("quotaCheckConfirmAction")
							})]
						})]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: accountActionsStyle,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							style: primaryButtonStyle$2,
							disabled: isRunning || accounts.length === 0,
							onClick: () => {
								setConfirming(true);
							},
							children: isRunning ? t("quotaCheckChecking") : t("quotaCheckStart")
						})
					})
				]
			});
		}
		/**
		* Daily check-in over every parked account.
		*
		* The parked accounts are exactly the ones the desktop app is *not* signed into,
		* so their daily reward would lapse silently. This section is the one control
		* that keeps them current: one press reads every account's state and claims
		* whatever is still unclaimed.
		*
		* Deliberately *no* separate heading: it sits inside the account section, where
		* the rows it describes already live. Its result line goes directly above the
		* button so the user reads "what happened" and "press again" in one glance.
		*
		* Confirmed before it runs, like the quota sweep: a press spends one request per
		* parked account and changes upstream state, and the wording has to say that it
		* claims automatically rather than merely reporting.
		*/
		/**
		* Automatic account switching: the enable toggle, the threshold, and what the
		* last balance sweep concluded.
		*
		* Shown even before any sweep has run, unlike the quota and check-in blocks.
		* Those exist only once a sweep has produced rows, because until then there is
		* nothing to read. Here there is: the feature's own configuration. A user who
		* has just switched it on needs the checkbox to acknowledge that, and a section
		* appearing only after the first sweep would read as "this host cannot do it".
		*
		* The rows are balances, not verdicts. `unlimited` and "could not read" are
		* separate renderings rather than a number, because both would otherwise become
		* a plausible-looking figure — and the whole promise of this feature is that it
		* acts on what it actually observed.
		*/
		function AutoSwitchSection({ section, accounts, busy, onToggle, onCheckNow, t }) {
			const [confirming, setConfirming] = (0, react.useState)(false);
			const [running, setRunning] = (0, react.useState)(false);
			const armed = (0, react.useRef)(false);
			const isRunning = section?.running === true || running;
			(0, react.useEffect)(() => {
				if (!running) return;
				if (section?.running === true) {
					armed.current = true;
					return;
				}
				if (!armed.current) return;
				armed.current = false;
				setRunning(false);
			}, [running, section?.running]);
			const [draftThreshold, setDraftThreshold] = (0, react.useState)("");
			const savedThreshold = section?.threshold;
			(0, react.useEffect)(() => {
				if (savedThreshold !== void 0) setDraftThreshold(String(savedThreshold));
			}, [savedThreshold]);
			const nameOf = (row) => {
				const account = accounts.find((candidate) => candidate.id === row.id);
				return account?.label ?? account?.nickname ?? row.label ?? row.id;
			};
			/**
			* One short sentence explaining why the last sweep did not move.
			*
			* A closed mapping rather than a host-supplied string: the host sends a reason
			* code, so the sentence is translated here and the browser never has to trust
			* prose from the wire.
			*/
			const stayText = (reason) => {
				switch (reason) {
					case "disabled": return t("autoSwitchStayDisabled");
					case "no-accounts": return t("autoSwitchStayNoAccounts");
					case "no-active-account": return t("autoSwitchStayNoActive");
					case "active-balance-unknown": return t("autoSwitchStayBalanceUnknown");
					case "active-above-threshold": return t("autoSwitchStayAboveThreshold");
					case "active-unlimited": return t("autoSwitchStayUnlimited");
					case "cooldown": return t("autoSwitchStayCooldown");
					case "no-better-account": return t("autoSwitchStayNoBetter");
					case "nothing-to-gain": return t("autoSwitchStayNothingToGain");
					default: return;
				}
			};
			const moveText = (reason) => {
				switch (reason) {
					case "active-below-threshold": return t("autoSwitchMoveBelowThreshold");
					case "active-exhausted": return t("autoSwitchMoveExhausted");
					default: return;
				}
			};
			const lastRow = section?.lastSwitchAt === void 0 ? void 0 : section.lastSwitchAt;
			const parsedThreshold = Number(draftThreshold);
			const thresholdUsable = draftThreshold.trim() !== "" && Number.isFinite(parsedThreshold) && parsedThreshold >= 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: quotaGroupStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: quotaLabelStyle,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("autoSwitchHeading") })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("autoSwitchIntro", { threshold: section?.threshold ?? 0 })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							...bodyStyle$1,
							display: "flex",
							alignItems: "center",
							gap: 8
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: section?.enabled === true,
							disabled: busy,
							onChange: (event) => onToggle(event.target.checked)
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("autoSwitchEnable") })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							...bodyStyle$1,
							display: "flex",
							alignItems: "center",
							gap: 8
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("autoSwitchThresholdLabel") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "number",
								min: 0,
								step: 1,
								value: draftThreshold,
								disabled: busy,
								style: { width: 90 },
								onChange: (event) => setDraftThreshold(event.target.value)
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busy || !thresholdUsable || parsedThreshold === savedThreshold,
								onClick: () => onToggle(section?.enabled === true, parsedThreshold),
								children: t("autoSwitchSave")
							})
						]
					}),
					section === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: quotaGroupStyle,
						children: [
							section.rows.map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: bodyStyle$1,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: nameOf(row) }),
									row.active ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										style: accountTagStyle,
										children: [" ", t("autoSwitchActive")]
									}) : null,
									" — ",
									row.unlimited === true ? t("autoSwitchUnlimited") : row.remaining !== void 0 ? t("autoSwitchRemaining", { credit: row.remaining }) : t("autoSwitchUnknownBalance")
								]
							}, row.id)),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: bodyStyle$1,
								children: section.checkedAt === 0 ? t("autoSwitchNever") : t("autoSwitchAt", { time: formatExhaustedAt(section.checkedAt) })
							}),
							section.stayReason === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: bodyStyle$1,
								children: stayText(section.stayReason) ?? ""
							}),
							section.moveReason === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: bodyStyle$1,
								children: moveText(section.moveReason) ?? ""
							}),
							section.movedTo === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: bodyStyle$1,
								children: t("autoSwitchMoved", { to: nameOf({ id: section.movedTo }) })
							}),
							lastRow === void 0 || section.movedFrom === void 0 || section.movedTo === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: bodyStyle$1,
								children: t("autoSwitchLastMove", {
									from: nameOf({ id: section.movedFrom }),
									to: nameOf({ id: section.movedTo }),
									time: formatExhaustedAt(lastRow)
								})
							}),
							section.switchError === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: bodyStyle$1,
								children: t("autoSwitchError", { message: section.switchError })
							})
						]
					}),
					confirming ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: quotaGroupStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: bodyStyle$1,
							children: t("autoSwitchConfirm", { count: accounts.length })
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: {
								display: "flex",
								gap: 8
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busy,
								onClick: () => {
									setConfirming(false);
									setRunning(true);
									armed.current = false;
									onCheckNow();
								},
								children: t("autoSwitchConfirmAction")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busy,
								onClick: () => setConfirming(false),
								children: t("cancel")
							})]
						})]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						disabled: busy || isRunning,
						onClick: () => setConfirming(true),
						children: isRunning ? t("autoSwitchChecking") : t("autoSwitchNow")
					})
				]
			});
		}
		function CheckinSection({ section, accounts, currentNickname, busy, onCheckin, onToggleAuto, t }) {
			const [confirming, setConfirming] = (0, react.useState)(false);
			const [running, setRunning] = (0, react.useState)(false);
			const isRunning = section?.running === true || running || busy;
			(0, react.useEffect)(() => {
				if (!busy && section?.running !== true && running) setRunning(false);
			}, [
				busy,
				running,
				section?.running
			]);
			const nameOf = (row) => {
				const account = accounts.find((candidate) => candidate.id === row.id);
				return account?.label ?? account?.nickname ?? row.label ?? (row.id.startsWith("desktop-") ? currentNickname : void 0) ?? row.id;
			};
			/** What one row says: a short chip for the state the sweep reached. */
			const chipOf = (row) => {
				if (row.outcome === "claimed") return row.credit === void 0 ? { key: "checkinClaimedUnknown" } : {
					key: "checkinClaimed",
					credit: row.credit
				};
				if (row.outcome === "failed") return { key: "checkinFailed" };
				if (row.status === "checked-in") return { key: "checkinToday" };
				if (row.status === "unavailable") return { key: "checkinNoActivity" };
				return { key: "checkinUnknown" };
			};
			const claimedRows = (section?.rows ?? []).filter((row) => row.outcome === "claimed");
			const credited = claimedRows.reduce((sum, row) => sum + (row.credit ?? 0), 0);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: quotaGroupStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: quotaLabelStyle,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("checkinHeading") })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("checkinIntro")
					}),
					section === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: quotaGroupStyle,
						children: [section.rows.map((row) => {
							const chip = chipOf(row);
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: modelOfferStyle,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									style: probeRowStyle,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: nameOf(row) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										style: probeRowEndStyle,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											style: modelBadgeChipStyle,
											children: chip.credit === void 0 ? t(chip.key) : t(chip.key, { credit: formatNumber(chip.credit) })
										})
									})]
								}), row.outcome === "failed" && row.reason !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									style: modelRateStyle,
									children: row.reason
								}) : null]
							}, row.id);
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: modelRateStyle,
							children: [
								section.checkedAt === 0 ? null : t("checkinAt", { time: formatTime(section.checkedAt) }),
								section.checkedAt === 0 ? null : " · ",
								t("checkinResult", {
									claimed: String(claimedRows.length),
									credits: formatNumber(credited),
									skipped: String(section.rows.filter((row) => row.outcome === "skipped").length),
									failed: String(section.rows.filter((row) => row.outcome === "failed").length)
								})
							]
						})]
					}),
					section === void 0 || section.rows.length > 0 || accounts.length > 0 || currentNickname !== void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle$1,
						children: t("quotaCheckEmpty")
					}),
					section?.autoEnabled !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							...bodyStyle$1,
							display: "flex",
							alignItems: "center",
							gap: 8
						},
						title: t("checkinAutoHint"),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: section.autoEnabled,
							disabled: busy || isRunning,
							onChange: (event) => onToggleAuto(event.target.checked)
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("checkinAutoEnable") })]
					}) : null,
					section?.autoEnabled !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: modelRateStyle,
						children: t("checkinAutoHint")
					}) : null,
					confirming ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: confirmBoxStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: bodyStyle$1,
							children: t("checkinConfirm", { count: Math.max(1, accounts.length + (currentNickname !== void 0 ? 1 : 0)) })
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: confirmRowStyle$1,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								style: buttonStyle$2,
								onClick: () => {
									setConfirming(false);
								},
								children: t("cancel")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								style: primaryButtonStyle$2,
								disabled: isRunning,
								onClick: () => {
									setConfirming(false);
									setRunning(true);
									try {
										Promise.resolve(onCheckin()).finally(() => {
											setRunning(false);
										});
									} catch {
										setRunning(false);
									}
								},
								children: t("checkinConfirmAction")
							})]
						})]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						style: accountActionsStyle,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							style: buttonStyle$2,
							disabled: isRunning || busy,
							onClick: () => {
								setConfirming(true);
							},
							children: isRunning ? t("checkinChecking") : t("checkinStart")
						})
					})
				]
			});
		}
		function WorkBuddyPluginCard({ t, variant = CN_CARD_VARIANT }) {
			if (t === void 0) throw new Error("WorkBuddy plugin card requires its translation function");
			const [open, setOpen] = (0, react.useState)(false);
			/**
			* The document to render. `undefined` means *not read yet*, which is a
			* distinct state from "signed out": seeding this with a signed-out document
			* told an already-signed-in user they were signed out for the whole first
			* round trip (and forever, if the read never settled).
			*/
			const [status, setStatus] = (0, react.useState)();
			/**
			* Whether the last **successful** read found a usable credential.
			*
			* Kept apart from `status` because the poll's liveness must depend on what the
			* account actually is, not on what the card last displayed: a failed read
			* leaves this untouched, so a transient failure cannot disarm the interval,
			* while a genuine signed-out answer still stops it.
			*
			* `undefined` therefore means "no successful read yet", which is also the
			* condition that decides whether a failed read has anything to preserve.
			*/
			const [signedIn, setSignedIn] = (0, react.useState)();
			/**
			* Why the most recent read failed, when it did. Rendered as a notice beside
			* whatever document is still on screen, rather than replacing it.
			*/
			const [readFailure, setReadFailure] = (0, react.useState)();
			const [busy, setBusy] = (0, react.useState)(false);
			/**
			* The model ids whose visibility writes are in flight, empty when none are.
			* Deliberately NOT the card-wide `busy` (that flag drives the Refresh
			* buttons' labels, which must not claim a refresh the user never pressed)
			* and deliberately per-row rather than whole-list: a visibility write only
			* adds or removes one model's id, so the rows are independent — locking
			* every checkbox for one row's write made the whole list visibly blink for
			* no correctness gain. A set, because two writes can be open at once when
			* the user moves down the list; only the rows being written lock.
			*/
			const [togglingModels, setTogglingModels] = (0, react.useState)(() => /* @__PURE__ */ new Set());
			const [tab, setTab] = (0, react.useState)("status");
			/**
			* The account write in flight, if any. One at a time: capture, switch and
			* remove all mutate the same pointer, and letting two race would leave the
			* list showing whichever response landed last rather than what is on disk.
			*/
			const [accountBusy, setAccountBusy] = (0, react.useState)();
			const mounted = (0, react.useRef)(true);
			/**
			* Identity of the newest read that may write. Assigned when a read *starts*,
			* so a response is superseded by anything begun after it — "the response whose
			* request started last wins". Without this, a slow poll begun before a manual
			* action could settle after the action's own refresh and restore the older
			* document.
			*/
			const readSeq = (0, react.useRef)(0);
			/** Manual requests in flight, so unmount can abort them like the poll's. */
			const manualControllers = (0, react.useRef)(/* @__PURE__ */ new Set());
			(0, react.useEffect)(() => {
				mounted.current = true;
				return () => {
					mounted.current = false;
					for (const controller of manualControllers.current) controller.abort();
					manualControllers.current.clear();
				};
			}, []);
			/** Register a manual request's controller so unmount aborts it. */
			const trackController = (0, react.useCallback)(() => {
				const controller = new AbortController();
				manualControllers.current.add(controller);
				return controller;
			}, []);
			/**
			* Read the status document and apply it under the two policies the card's
			* correctness rests on:
			*
			* - a non-document body (empty, `null`, a non-JSON page) is a failed read, not
			*   something to store and then dereference in the render;
			* - a failed read never discards a document already on screen. It is recorded
			*   and shown as a notice beside that document; only when nothing has been
			*   read yet does the failure itself become the rendered state.
			*
			* Returns whether this read produced the current document.
			*/
			const refresh = (0, react.useCallback)(async (signal) => {
				const seq = ++readSeq.current;
				const current = () => mounted.current && signal?.aborted !== true && seq === readSeq.current;
				try {
					const response = await fetch(variant.statusPath, {
						headers: { accept: "application/json" },
						credentials: "same-origin",
						...signal === void 0 ? {} : { signal }
					});
					const value = await response.json().catch(() => void 0);
					if (!response.ok) throw new Error(`HTTP ${response.status}`);
					if (!isWorkBuddyWebStatus(value)) throw new Error(t("statusResponseInvalid"));
					if (!current()) return false;
					setStatus(value);
					if (value.status === "signed-in") setSignedIn(true);
					else if (value.status === "signed-out") setSignedIn(false);
					setReadFailure(void 0);
					return true;
				} catch (error) {
					const message = error instanceof Error ? error.message : t("requestFailed");
					if (current()) {
						setReadFailure(message);
						setStatus((previous) => previous === void 0 ? {
							status: "error",
							message
						} : previous);
					}
					return false;
				}
			}, [t, variant.statusPath]);
			(0, react.useEffect)(() => {
				if (!open) return;
				const controller = new AbortController();
				refresh(controller.signal);
				return () => {
					controller.abort();
				};
			}, [open, refresh]);
			(0, react.useEffect)(() => {
				if (!open || signedIn === false) return;
				const controller = new AbortController();
				const timer = window.setInterval(() => {
					refresh(controller.signal);
				}, POLL_INTERVAL_MS);
				return () => {
					window.clearInterval(timer);
					controller.abort();
				};
			}, [
				open,
				refresh,
				signedIn
			]);
			const manualRefresh = async () => {
				setBusy(true);
				const controller = trackController();
				try {
					await refresh(controller.signal);
				} finally {
					manualControllers.current.delete(controller);
					if (mounted.current) setBusy(false);
				}
			};
			/**
			* Ask the host to re-read the credential and re-fetch this variant's catalog.
			*
			* Shares the probe route's key and guards: it is a write that spends an
			* upstream request, so it does not belong on the read-only status GET. A
			* failure is surfaced through the refreshed document's `catalog.error` rather
			* than thrown away, so the reason survives the round trip.
			*/
			const refreshModels = (0, react.useCallback)(async () => {
				const key = status?.status === "signed-in" ? status.probeKey : void 0;
				if (key === void 0) return;
				setBusy(true);
				const controller = trackController();
				try {
					const response = await fetch(variant.probePath, {
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							"X-WorkBuddy-Probe-Key": key
						},
						credentials: "same-origin",
						signal: controller.signal,
						body: JSON.stringify({ action: "refresh" })
					});
					if (!response.ok) throw new Error(`HTTP ${response.status}`);
				} catch (error) {
					if (mounted.current && controller.signal.aborted !== true) setReadFailure(error instanceof Error ? error.message : t("requestFailed"));
					manualControllers.current.delete(controller);
					return;
				} finally {
					if (mounted.current) setBusy(false);
				}
				try {
					await refresh(controller.signal);
				} finally {
					manualControllers.current.delete(controller);
				}
			}, [
				refresh,
				status,
				t,
				trackController,
				variant.probePath
			]);
			/**
			* Run one control action and refresh the card's state afterwards.
			*
			* The key travels in a header, not the body: it authorizes the write, and
			* the host never accepts a prompt, a sentinel, or a model outside its own
			* catalog from here.
			*/
			const control = (0, react.useCallback)(async (action) => {
				const key = status?.status === "signed-in" ? status.probeKey : void 0;
				if (key === void 0) return;
				const visibility = action.action === "set-model-visibility";
				if (visibility) setTogglingModels((previous) => new Set(previous).add(action.model));
				else setBusy(true);
				const controller = trackController();
				try {
					const response = await fetch(variant.probePath, {
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							"X-Workbuddy-Probe-Key": key
						},
						credentials: "same-origin",
						signal: controller.signal,
						body: JSON.stringify(action)
					});
					const value = await response.json().catch(() => void 0);
					if (!response.ok) {
						const message = typeof value === "object" && value !== null && "error" in value ? String(value["error"]) : `HTTP ${response.status}`;
						throw new Error(message);
					}
					if ((action.action === "set-maximum-context-window" || action.action === "set-model-visibility") && (typeof value !== "object" || value === null || value["state"] !== "updated")) {
						const state = typeof value === "object" && value !== null ? value["state"] : void 0;
						if (action.action === "set-model-visibility" && state === "stale-account") {
							await refresh(controller.signal);
							throw new Error(t("visibilityStaleAccount"));
						}
						const reason = typeof value === "object" && value !== null && "reason" in value ? String(value["reason"]) : t("requestFailed");
						throw new Error(reason);
					}
					if (action.action === "check-quota" && (typeof value !== "object" || value === null || value["state"] !== "checked")) {
						const message = typeof value === "object" && value !== null && "reason" in value ? String(value["reason"]) : t("requestFailed");
						throw new Error(message);
					}
					if (action.action === "checkin" && (typeof value !== "object" || value === null || value["state"] !== "checked")) {
						const reason = typeof value === "object" && value !== null && "reason" in value ? String(value["reason"]) : t("requestFailed");
						throw new Error(t("checkinError", { message: reason }));
					}
					if (action.action === "set-auto-switch" && (typeof value !== "object" || value === null || value["state"] !== "updated")) {
						const reason = typeof value === "object" && value !== null && "reason" in value ? String(value["reason"]) : t("requestFailed");
						throw new Error(reason);
					}
					if (action.action === "auto-switch-now" && (typeof value !== "object" || value === null || value["state"] !== "checked")) {
						const reason = typeof value === "object" && value !== null && "reason" in value ? String(value["reason"]) : t("requestFailed");
						throw new Error(t("autoSwitchError", { message: reason }));
					}
					if (action.action === "set-auto-checkin" && (typeof value !== "object" || value === null || value["state"] !== "updated")) {
						const reason = typeof value === "object" && value !== null && "reason" in value ? String(value["reason"]) : t("requestFailed");
						throw new Error(reason);
					}
					await refresh(controller.signal);
				} catch (error) {
					if (mounted.current && controller.signal.aborted !== true) setReadFailure(error instanceof Error ? error.message : t("requestFailed"));
				} finally {
					manualControllers.current.delete(controller);
					if (!mounted.current) return;
					if (visibility) setTogglingModels((previous) => {
						const next = new Set(previous);
						next.delete(action.model);
						return next;
					});
					else setBusy(false);
				}
			}, [
				refresh,
				status,
				t,
				trackController,
				variant.probePath
			]);
			/**
			* Start a detection. Confirmation happens inline in the section, so this is
			* only ever called after the user has already agreed.
			*/
			const confirmDetect = (0, react.useCallback)((modelId) => {
				control({
					action: "probe",
					model: modelId
				});
			}, [control]);
			/**
			* Perform one account write (capture, switch, rename, remove).
			*
			* Kept separate from {@link control} because the two differ in their guards:
			* account writes need no probe key semantics beyond the header, and they must
			* re-read on *failure* as well as success — a switch that the host refused
			* leaves the card's list disagreeing with disk, and the honest state is the
			* host's, not the one the card was showing.
			*
			* Resolves whether the host accepted the write. The rename editor is the only
			* caller that consumes it, because it must stay open on a refusal rather than
			* discard the draft; mark and remove ignore it.
			*/
			const accountAction = (0, react.useCallback)(async (action, busyKey) => {
				const key = status?.status === "signed-in" ? status.probeKey : void 0;
				if (key === void 0) return false;
				setAccountBusy(busyKey);
				const controller = trackController();
				try {
					const response = await fetch(variant.accountsPath, {
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							"X-Workbuddy-Probe-Key": key
						},
						credentials: "same-origin",
						signal: controller.signal,
						body: JSON.stringify(action)
					});
					const value = await response.json().catch(() => void 0);
					if (!response.ok) {
						const code = typeof value === "object" && value !== null ? value["error"] : void 0;
						if (code === "no-desktop-sign-in") throw new Error(t("accountsCaptureFailed"));
						const message = typeof value === "object" && value !== null && "message" in value ? String(value["message"]) : typeof code === "string" ? code : `HTTP ${response.status}`;
						throw new Error(message);
					}
					await refresh(controller.signal);
					return true;
				} catch (error) {
					if (mounted.current && controller.signal.aborted !== true) {
						await refresh(controller.signal);
						if (mounted.current) setReadFailure(t("accountsError", { message: error instanceof Error ? error.message : t("requestFailed") }));
					}
					return false;
				} finally {
					manualControllers.current.delete(controller);
					if (mounted.current) setAccountBusy(void 0);
				}
			}, [
				refresh,
				status,
				t,
				trackController,
				variant.accountsPath
			]);
			const captureAccount = (0, react.useCallback)(() => {
				accountAction({ action: "capture" }, "capture");
			}, [accountAction]);
			const useAccount = (0, react.useCallback)((id) => {
				accountAction({
					action: "use",
					id
				}, id);
			}, [accountAction]);
			/**
			* Rename one parked account.
			*
			* Returns the host's verdict to the editor rather than only firing and
			* forgetting: `accountAction` already routes a refusal into the card's error
			* notice, and the editor needs the boolean to decide whether to close.
			*/
			const renameAccount = (0, react.useCallback)((id, label) => accountAction({
				action: "rename",
				id,
				label
			}, `rename:${id}`), [accountAction]);
			const removeAccount = (0, react.useCallback)((id) => {
				accountAction({
					action: "remove",
					id
				}, `remove:${id}`);
			}, [accountAction]);
			const title = t(variant.titleKey);
			/**
			* The failure the assist block covers, when this document has one. Computed
			* once so the block and the header's refresh button agree on whether the
			* block owns the re-check action — showing both would put two buttons with
			* the same effect side by side.
			*/
			const assistCode = status?.status === "signed-out" && isWorkBuddySignedOutReasonCode(status.reasonCode) && ASSIST_REASON_CODES.includes(status.reasonCode) ? status.reasonCode : void 0;
			const label = status === void 0 ? t("loading") : status.status === "signed-in" ? status.nickname === void 0 ? t("signedInAs", { nickname: "" }).trimEnd().replace(/[:：]$/, "") : t("signedInAs", { nickname: status.nickname }) : status.status === "error" ? t("requestFailed") : t("signedOut");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
				style: cardStyle,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					style: headerStyle,
					"aria-expanded": open,
					"aria-label": `${t(open ? "collapse" : "expand")}: ${title}`,
					onClick: () => {
						setOpen(!open);
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: headTextStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: nameStyle,
							children: title
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: descriptionStyle,
							children: t(variant.introKey)
						})]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						"aria-hidden": "true",
						style: {
							...chevronStyle,
							transform: open ? "rotate(180deg)" : "none"
						},
						children: "⌄"
					})]
				}), open ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: cardBodyStyle,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
							style: quotaTitleStyle,
							children: t("accountHeading")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: rowStyle$1,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: statusStyle,
								role: "status",
								"aria-busy": status === void 0,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									"aria-hidden": "true",
									style: dotStyle(status === void 0 ? "loading" : status.status)
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label })]
							}), assistCode === void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								style: buttonStyle$2,
								disabled: busy,
								onClick: () => {
									manualRefresh();
								},
								children: busy ? t("refreshing") : t("refresh")
							}) : null]
						}),
						readFailure === void 0 || signedIn === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: errorStyle,
							children: t("statusRefreshFailed", { message: readFailure })
						}),
						status?.status === "signed-in" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							status.expiresAt === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: bodyStyle$1,
								children: t("accessTokenExpires", { time: formatTime(status.expiresAt) })
							}),
							status.catalog === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: rowStyle$1,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									style: bodyStyle$1,
									children: [status.catalog.source === "live" && status.catalog.fetchedAt !== void 0 ? t("catalogLive", { time: formatTime(status.catalog.fetchedAt) }) : status.catalog.source === "saved" && status.catalog.fetchedAt !== void 0 ? t("catalogSaved", { time: formatTime(status.catalog.fetchedAt) }) : t("catalogFallback"), status.catalog.appVersion === void 0 ? "" : ` · ${t("catalogAppVersion", { version: status.catalog.appVersion })}`]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									style: buttonStyle$2,
									disabled: busy,
									onClick: () => {
										refreshModels();
									},
									children: busy ? t("refreshingModels") : t("refreshModels")
								})]
							}),
							status.catalog?.error === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: errorStyle,
								children: t("catalogError", { message: status.catalog.error })
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								role: "tablist",
								style: tabBarStyle,
								children: [
									"status",
									"context",
									"details"
								].map((id) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									role: "tab",
									"aria-selected": tab === id,
									onClick: () => {
										setTab(id);
									},
									style: {
										...tabStyle,
										...tab === id ? tabActiveStyle : {}
									},
									children: t(id === "status" ? "tabStatus" : id === "context" ? "tabContext" : "tabDetails")
								}, id))
							}),
							tab === "status" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: tabPanelStyle,
								children: [
									status.credits === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										style: quotaListStyle,
										children: [
											status.credits.expiry === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ExpiryNotice, {
												expiry: status.credits.expiry,
												t
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												style: rowStyle$1,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
													style: quotaTitleStyle,
													children: t("creditsHeading")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													style: bodyStyle$1,
													children: status.credits.unlimited === true ? t("creditsTotalUnlimited") : t("creditsTotal", { total: formatNumber(status.credits.total) })
												})]
											}),
											status.credits.cycleResetTime === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												style: descriptionStyle,
												children: t("cycleResetAt", { time: formatCycleReset(status.credits.cycleResetTime) })
											})
										]
									}),
									status.creditsError === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
										style: errorStyle,
										children: t("creditsError", { message: status.creditsError })
									}),
									status.accounts === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(AccountSection, {
											section: status.accounts,
											busyId: accountBusy,
											onCapture: captureAccount,
											onUse: useAccount,
											onRename: renameAccount,
											onRemove: removeAccount,
											checkin: status.checkin === void 0 ? void 0 : { section: status.checkin },
											busy,
											onCheckin: () => control({ action: "checkin" }),
											onToggleAuto: (enabled) => {
												control({
													action: "set-auto-checkin",
													enabled
												});
											},
											...status.nickname === void 0 ? {} : { currentNickname: status.nickname },
											t
										}),
										status.quotaCheckModel === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuotaCheckSection, {
											section: status.quotaCheck,
											defaultModel: status.quotaCheckModel,
											accounts: status.accounts.accounts,
											models: status.models,
											t,
											busy,
											onCheck: () => {
												control({ action: "check-quota" });
											}
										}),
										status.autoSwitch === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AutoSwitchSection, {
											section: status.autoSwitch,
											accounts: status.accounts.accounts,
											busy,
											onToggle: (enabled, threshold) => {
												control({
													action: "set-auto-switch",
													enabled,
													...threshold === void 0 ? {} : { threshold }
												});
											},
											onCheckNow: () => {
												control({ action: "auto-switch-now" });
											},
											t
										})
									] }),
									status.probe === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProbeSection, {
										probe: status.probe,
										models: status.models,
										t,
										busy,
										onDetect: confirmDetect,
										onClear: () => {
											control({ action: "clear" });
										}
									})
								]
							}) : tab === "context" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								style: tabPanelStyle,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ContextTable, {
									models: status.models,
									t,
									contextPreferenceDisabled: busy,
									...variant.id === AI_CARD_VARIANT.id && status.useMaximumContextWindow !== void 0 ? {
										useMaximumContextWindow: status.useMaximumContextWindow,
										onUseMaximumContextWindow: (enabled) => {
											control({
												action: "set-maximum-context-window",
												enabled
											});
										}
									} : {},
									visibility: status.visibility,
									visibilityControlsDisabled: busy,
									visibilityToggling: togglingModels,
									onVisibilityToggle: (modelId, visible) => {
										control({
											action: "set-model-visibility",
											model: modelId,
											visible,
											account: status.visibility?.account ?? ""
										});
									}
								})
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: tabPanelStyle,
								children: [status.credits === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									style: quotaListStyle,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
										style: quotaTitleStyle,
										children: t("creditsDetailHeading")
									}), groupCreditPackages(status.credits.accounts).filter((account) => account.packageName === "enterprise" || account.remain > 0 || account.unlimited === true).map((account) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CreditBar, {
										label: account.packageName === "enterprise" ? t("packageEnterprise") : account.packageName,
										remain: account.remain,
										size: account.size,
										unlimited: account.unlimited,
										t
									}, account.packageName))]
								}), status.models === void 0 || status.models.length === 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									style: quotaListStyle,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
										style: quotaTitleStyle,
										children: t("modelsHeading")
									}), status.models.filter((model) => model.free === true || (model.badges?.length ?? 0) > 0).map((model) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ModelOfferRow, {
										model,
										t
									}, model.id))]
								})]
							})
						] }) : null,
						status?.status === "signed-out" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: status.reason === void 0 ? bodyStyle$1 : errorStyle,
							children: status.reason ?? t(variant.signedOutKey)
						}), assistCode === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AssistBlock, {
							t,
							variant,
							failureSummary: status.reason ?? t(assistSummaryKey(assistCode, variant)),
							busy,
							onRecheck: () => {
								manualRefresh();
							}
						})] }) : null,
						status?.status === "error" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: errorStyle,
							children: status.message
						}) : null
					]
				}) : null]
			});
		}
		//#endregion
		//#region src/client/WorkBuddyProbeControl.tsx
		/**
		* Per-model reasoning-effort entry beside the Composer's model selector.
		*
		* Interaction follows the Fast Mode control `dsh-codex-connect` ships in this
		* same seat, which is the established shape for composer chrome here:
		*
		* - a **static inline label** next to the icon names the feature ("Reasoning
		*   levels"), set smaller and dimmer than the surrounding chrome so it reads as
		*   an annotation on the icon. It never carries state: the verified levels
		*   already appear in the model dropdown (the adapter exposes them as
		*   selectable efforts), so repeating them here would duplicate the real answer
		*   and make the label's width jump as results change.
		* - a **hover/focus tooltip** carries the state and the click's purpose, the way
		*   Fast Mode's tooltip explains its current speed.
		* - the **confirmation** is a small bubble anchored to the control, not a
		*   `window.confirm`. Probing spends real credit, so a confirmation stays — but
		*   it belongs next to the thing it acts on, sized to one line plus two small
		*   buttons.
		* - a **credit badge** (#99): the account's remaining balance as one tiny
		*   annotation on the same seat, read from the same status document as the
		*   probe entry. Hidden whenever the document has no answer (signed-out,
		*   error, missing `credits`); zero is a real balance and is shown, `unlimited`
		*   renders as ∞ rather than as 0. The badge is why the control stays mounted
		*   for non-candidate models: the probe entry alone is what disappears for
		*   them.
		* - a **↻ beside the badge** is the only re-read after the mount fetch: there
		*   is no interval and no focus polling, because every status GET also queries
		*   billing upstream and the balance should not refresh behind the user's
		*   back. A failed manual read hides the balance rather than passing the old
		*   one off as current; a click also picks up probes started elsewhere, which
		*   is the reconcile the removed poll used to provide.
		*
		* @module dsh-workbuddy-connect/client/probe-control
		*/
		/**
		* The card (and therefore the routes) a selected provider belongs to.
		*
		* The control serves both WorkBuddy providers from one seat, so the provider id
		* is what selects the status and probe endpoints. Returning `undefined` for any
		* other provider is what keeps the icon off every non-WorkBuddy model.
		*/
		function cardVariantFor(provider) {
			return CARD_VARIANTS.find((card) => card.id === provider);
		}
		const wrapperStyle = {
			display: "inline-flex",
			position: "relative",
			alignItems: "center",
			transform: "translateY(2px)",
			marginRight: -8
		};
		const buttonStyle$1 = {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			gap: 2,
			height: 30,
			padding: "0 6px",
			border: 0,
			borderRadius: 8,
			background: "transparent",
			color: "var(--dsw-alias-label-secondary)",
			font: "inherit",
			whiteSpace: "nowrap",
			cursor: "pointer"
		};
		/**
		* The inline label. Smaller and dimmer than the surrounding chrome on purpose:
		* it names the feature, so it should read as an annotation attached to the icon
		* rather than compete with the adjacent model selector.
		*/
		const labelStyle = {
			fontSize: 11,
			lineHeight: "16px",
			color: "var(--dsw-alias-label-tertiary)"
		};
		/**
		* The credit badge (#99). The same annotation register as {@link labelStyle} —
		* small and dim, on the model name's side of the seat — so a changing balance
		* reads as a note on the selection, not composer chrome of its own.
		*/
		const creditStyle = {
			fontSize: 11,
			lineHeight: "16px",
			color: "var(--dsw-alias-label-tertiary)",
			whiteSpace: "nowrap",
			padding: "0 4px 0 0"
		};
		/**
		* The badge's ↻ (#99): the only re-read after the mount fetch. An icon-only
		* button in the same dim register, so it reads as part of the annotation
		* rather than a fourth composer control.
		*/
		const refreshStyle = {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			width: 20,
			height: 20,
			padding: 0,
			border: 0,
			borderRadius: 6,
			background: "transparent",
			color: "var(--dsw-alias-label-tertiary)"
		};
		/** Tooltip bubble: the Fast Mode shape (nowrap, one line, above the control). */
		const tooltipStyle = {
			position: "absolute",
			left: "50%",
			bottom: "calc(100% + 8px)",
			zIndex: 1e3,
			transform: "translateX(-50%)",
			padding: "4px 8px",
			borderRadius: 6,
			background: "var(--dsw-specific-tip, #1f2329)",
			boxShadow: "var(--dsw-shadow-lv2)",
			color: "var(--dsw-alias-label-primary, #fff)",
			fontSize: 12,
			lineHeight: "18px",
			whiteSpace: "nowrap",
			pointerEvents: "none"
		};
		/** Confirmation bubble: same anchor, but interactive and allowed to wrap. */
		const confirmStyle = {
			position: "absolute",
			right: 0,
			bottom: "calc(100% + 8px)",
			zIndex: 1001,
			display: "flex",
			flexDirection: "column",
			gap: 8,
			width: 260,
			padding: "10px 12px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 8,
			background: "var(--dsw-alias-bg-layer-1, #fff)",
			boxShadow: "var(--dsw-shadow-lv2)",
			color: "var(--dsw-alias-label-primary)",
			fontSize: 12,
			lineHeight: "18px"
		};
		const confirmRowStyle = {
			display: "flex",
			justifyContent: "flex-end",
			gap: 8
		};
		const confirmButtonStyle = {
			padding: "3px 10px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 6,
			background: "transparent",
			color: "inherit",
			font: "inherit",
			fontSize: 12,
			cursor: "pointer"
		};
		/**
		* Primary action inside the confirmation bubble.
		*
		* The fill and its text colour must come as a pair: `brand-primary` resolves to
		* a light accent in this theme, so hardcoding `color: #fff` on top of it renders
		* white-on-white. `button-primary-fill` + `label-primary-foreground` is the
		* theme's own pair for exactly this, and is what `dsh-codex-connect` uses for
		* the same job.
		*/
		const primaryButtonStyle$1 = {
			...confirmButtonStyle,
			border: "1px solid var(--dsw-alias-button-primary-fill)",
			background: "var(--dsw-alias-button-primary-fill)",
			color: "var(--dsw-alias-label-primary-foreground)"
		};
		/**
		* Result note: a single line + a dismiss button, anchored to the control's
		* right side. Smaller than the confirmation bubble because it carries an
		* *outcome*, not a *decision* — the work is done, the user only has to read
		* and dismiss.
		*/
		const noteStyle = {
			position: "absolute",
			right: 0,
			bottom: "calc(100% + 8px)",
			zIndex: 1001,
			display: "flex",
			alignItems: "center",
			gap: 12,
			padding: "6px 10px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 8,
			background: "var(--dsw-alias-bg-layer-1)",
			boxShadow: "var(--dsw-shadow-lv2)",
			color: "var(--dsw-alias-label-primary)",
			fontSize: 12,
			lineHeight: "18px",
			whiteSpace: "nowrap"
		};
		/**
		* The note's dismiss action. Outlined rather than bare text: inside an already
		* bordered bubble, an unbordered word does not read as something you can click.
		* Matches the outlined pill convention the plugin's other secondary actions use.
		*/
		const noteDismissStyle = {
			padding: "2px 8px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 6,
			background: "transparent",
			color: "var(--dsw-alias-label-secondary)",
			font: "inherit",
			fontSize: 12,
			lineHeight: "18px",
			cursor: "pointer"
		};
		/**
		* The feature's static inline label. Deliberately not a state readout — see the
		* module comment.
		*/
		function useLabel(t) {
			return t("probeLabel");
		}
		/** Pick the model's recorded observation out of the probe section. */
		function resultFor(status, model) {
			if (status.status !== "signed-in") return void 0;
			return status.probe?.results.find((result) => result.id === model);
		}
		/**
		* The credit badge's one line, or `undefined` whenever there is no honest
		* answer to show (#99).
		*
		* Every non-answer collapses to hidden: a signed-out or errored document, a
		* missing `credits` section (which is also all a `creditsError` leaves behind),
		* or a total that is not a finite number — the status guard deliberately does
		* not validate optional fields, so this narrows before reading. Zero is a real
		* balance and is shown; `unlimited` renders as ∞, never as 0.
		*/
		function creditBadge(status, card, t) {
			if (status === void 0 || status.status !== "signed-in") return void 0;
			if (status.creditsError !== void 0) return void 0;
			const credits = status.credits;
			if (credits === void 0) return void 0;
			const total = credits.unlimited === true ? "∞" : typeof credits.total === "number" && Number.isFinite(credits.total) ? new Intl.NumberFormat(void 0, { maximumFractionDigits: 2 }).format(credits.total) : void 0;
			if (total === void 0) return void 0;
			return t("composerCredit", {
				prefix: card.creditPrefix,
				total
			});
		}
		/**
		* The one-line tooltip: current state first, then what a click does — the same
		* two-part shape Fast Mode uses.
		*
		* A recorded result outranks a remembered failure. `failed` only means "the last
		* run from this control did not complete"; the host can record a result for the
		* same model at any time (a detection started from the settings card, another
		* conversation, or a finished sweep), and the levels the user paid for are the
		* more useful answer than the stale failure. Failure copy is what remains when
		* there is no result to report.
		*/
		function tooltipText(t, model, state) {
			if (state.busy) return t("probeRunning", { model });
			const result = state.result;
			if (result !== void 0) {
				if (result.validation === "validating" && result.efforts.length > 0) return t("probeTooltipVerified", { levels: result.efforts.join(" / ") });
				if (result.validation === "non-validating") return t("probeTooltipNotValidating");
				return t("probeTooltipRetry");
			}
			if (state.failed) return t("probeTooltipRetry");
			return t("probeTooltipIdle", { model });
		}
		/** Model-independent shell: resolves the selection, then delegates per model. */
		function WorkBuddyProbeControl({ directory, t }) {
			const subscribe = (0, react.useCallback)((listener) => directory.subscribe(listener), [directory]);
			const snapshot = (0, react.useCallback)(() => directory.getSnapshot(), [directory]);
			const selection = (0, react.useSyncExternalStore)(subscribe, snapshot, snapshot).current;
			if (selection == null) return null;
			const card = cardVariantFor(selection.provider);
			return card === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ModelProbe, {
				model: selection.model,
				card,
				label: useLabel(t),
				t
			}, `${card.id}:${selection.model}`);
		}
		function ModelProbe({ model, card, label, t }) {
			const [status, setStatus] = (0, react.useState)();
			const [busy, setBusy] = (0, react.useState)(false);
			const [confirming, setConfirming] = (0, react.useState)(false);
			const [tooltipVisible, setTooltipVisible] = (0, react.useState)(false);
			const [failed, setFailed] = (0, react.useState)(false);
			const [note, setNote] = (0, react.useState)();
			/**
			* A manual credit read failed (#99). The balance hides until a later read
			* succeeds, so the old number can never pose as current; the probe state is
			* untouched — the two features merely share one document.
			*/
			const [creditFailed, setCreditFailed] = (0, react.useState)(false);
			/** Whether a manual credit refresh is in flight, for the ↻'s busy state. */
			const [refreshing, setRefreshing] = (0, react.useState)(false);
			const inFlight = (0, react.useRef)(false);
			const refreshingRef = (0, react.useRef)(false);
			const mounted = (0, react.useRef)(false);
			const readSeq = (0, react.useRef)(0);
			const tooltipId = (0, react.useId)();
			const refresh = (0, react.useCallback)(async (signal) => {
				const seq = ++readSeq.current;
				const response = await fetch(card.statusPath, {
					credentials: "same-origin",
					cache: "no-store",
					headers: { accept: "application/json" },
					...signal === void 0 ? {} : { signal }
				});
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				const value = await response.json().catch(() => void 0);
				if (!isWorkBuddyWebStatus(value)) throw new Error(t("statusResponseInvalid"));
				if (mounted.current && !signal?.aborted && seq === readSeq.current) {
					setStatus(value);
					setCreditFailed(false);
				}
			}, [card.statusPath, t]);
			(0, react.useEffect)(() => {
				mounted.current = true;
				const controller = new AbortController();
				refresh(controller.signal).catch(() => {});
				return () => {
					mounted.current = false;
					controller.abort();
				};
			}, [refresh]);
			/**
			* The ↻'s action (#99): one manual re-read through the same status route.
			*
			* The guard is a ref, not the state: two clicks inside one act batch both
			* see the same stale `refreshing` closure, and only a synchronous check can
			* keep the second click from sending a second billing read.
			*
			* A failure hides the balance (see `creditFailed`) instead of leaving the old
			* number on screen as though it were fresh — but only when the failed read is
			* still the newest one (`refresh` bumped `readSeq` for it, and nothing newer
			* has started since). An out-of-date manual failure racing a successful
			* probe's trailing read must not hide the fresh balance that just arrived:
			* `readSeq` is what decides, and `refresh` itself already clears the flag on
			* any newer successful write.
			*/
			const checkNow = async () => {
				if (refreshingRef.current) return;
				refreshingRef.current = true;
				setRefreshing(true);
				const seqAtStart = readSeq.current + 1;
				try {
					await refresh();
				} catch {
					if (mounted.current && readSeq.current === seqAtStart) setCreditFailed(true);
				} finally {
					refreshingRef.current = false;
					if (mounted.current) setRefreshing(false);
				}
			};
			const probe = status?.status === "signed-in" ? status.probe : void 0;
			const key = status?.status === "signed-in" ? status.probeKey : void 0;
			const result = status === void 0 ? void 0 : resultFor(status, model);
			const visible = probe?.candidates.includes(model) === true || result !== void 0;
			(0, react.useEffect)(() => {
				if (result !== void 0) setFailed(false);
			}, [result]);
			(0, react.useEffect)(() => {
				setConfirming(false);
				setNote(void 0);
			}, [model]);
			const detect = async () => {
				if (key === void 0 || inFlight.current || probe?.running === true) return;
				inFlight.current = true;
				setNote(void 0);
				setConfirming(false);
				setBusy(true);
				setFailed(false);
				try {
					const response = await fetch(card.probePath, {
						method: "POST",
						credentials: "same-origin",
						headers: {
							"Content-Type": "application/json",
							"X-WorkBuddy-Probe-Key": key
						},
						body: JSON.stringify({
							action: "probe",
							model
						})
					});
					const body = await response.json();
					if (!response.ok || body.state !== "ok" || body.validation !== "validating" && body.validation !== "non-validating" || !Array.isArray(body.efforts) || !body.efforts.every((effort) => typeof effort === "string")) throw new Error("probe failed");
					if (mounted.current) {
						const completed = {
							id: model,
							name: model,
							validation: body.validation,
							efforts: body.efforts,
							probedAt: Date.now()
						};
						setNote(completed);
					}
					refresh().catch(() => {});
				} catch {
					if (mounted.current) setFailed(true);
				} finally {
					inFlight.current = false;
					if (mounted.current) setBusy(false);
				}
			};
			const credit = creditFailed ? void 0 : creditBadge(status, card, t);
			const text = tooltipText(t, model, {
				busy,
				result,
				failed
			});
			const disabled = busy || probe?.running === true || key === void 0;
			const showTooltip = tooltipVisible && !confirming && note === void 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				style: wrapperStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						style: {
							...refreshStyle,
							opacity: refreshing ? .6 : 1,
							cursor: refreshing ? "default" : "pointer"
						},
						title: t("composerCreditRefresh"),
						"aria-label": t("composerCreditRefresh"),
						"aria-busy": refreshing,
						disabled: refreshing,
						onClick: () => {
							checkNow();
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
							width: "12",
							height: "12",
							viewBox: "0 0 24 24",
							fill: "none",
							stroke: "currentColor",
							strokeWidth: "2",
							strokeLinecap: "round",
							strokeLinejoin: "round",
							"aria-hidden": "true",
							focusable: "false",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M20 12a8 8 0 1 1-2.34-5.66" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M20 4v4h-4" })]
						})
					}),
					credit === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: creditStyle,
						children: credit
					}),
					visible && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						"aria-label": text,
						"aria-describedby": showTooltip ? tooltipId : void 0,
						"aria-busy": busy,
						"aria-expanded": confirming,
						disabled,
						onClick: () => {
							setConfirming(true);
						},
						onMouseEnter: () => {
							setTooltipVisible(true);
						},
						onMouseLeave: () => {
							setTooltipVisible(false);
						},
						onFocus: () => {
							setTooltipVisible(true);
						},
						onBlur: () => {
							setTooltipVisible(false);
						},
						style: {
							...buttonStyle$1,
							opacity: disabled && !confirming ? .6 : 1,
							cursor: disabled ? "default" : "pointer"
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
							width: "16",
							height: "16",
							viewBox: "0 0 24 24",
							fill: "none",
							stroke: "currentColor",
							strokeWidth: "1.6",
							"aria-hidden": "true",
							focusable: "false",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
									cx: "12",
									cy: "12",
									r: "9"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
									cx: "12",
									cy: "12",
									r: "4"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 12 20 4" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
									cx: "12",
									cy: "12",
									r: "1"
								})
							]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: labelStyle,
							children: label
						})]
					}),
					visible && showTooltip && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						id: tooltipId,
						role: "tooltip",
						style: tooltipStyle,
						children: text
					}),
					visible && confirming && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						style: confirmStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("probeBubbleBody") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: confirmRowStyle,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								style: confirmButtonStyle,
								onClick: () => {
									setConfirming(false);
								},
								children: t("cancel")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								style: primaryButtonStyle$1,
								onClick: () => {
									detect();
								},
								children: t("probeConfirmAction")
							})]
						})]
					}),
					visible && note !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						role: "status",
						"aria-live": "polite",
						style: noteStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: noteText(t, note) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							style: noteDismissStyle,
							onClick: () => {
								setNote(void 0);
							},
							children: t("probeNoteDismiss")
						})]
					})
				]
			});
		}
		/** Compose the one-line outcome string the note bubble shows. */
		function noteText(t, result) {
			if (result.validation === "validating" && result.efforts.length > 0) return t("probeNoteVerified", { levels: result.efforts.join(" / ") });
			if (result.validation === "non-validating") return t("probeNoteNotValidating");
			return t("probeNoteUnknown");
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
		`${WORKBUDDY_REPOSITORY_URL.replace("https://github.com", "https://api.github.com/repos")}`;
		const WORKBUDDY_RELEASE_PAGE_BASE = `${WORKBUDDY_REPOSITORY_URL}/releases/tag/`;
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
		/** Strip control characters, normalize newlines, and cap the length. */
		function cleanReleaseText(value, maxLength) {
			if (typeof value !== "string" || value.length === 0) return void 0;
			const clean = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, "").replace(/\r\n?/gu, "\n").trim().slice(0, maxLength);
			return clean.length === 0 ? void 0 : clean;
		}
		function cleanPublishedAt(value) {
			return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/iu.test(value) ? value.slice(0, 64) : void 0;
		}
		function releasePageUrl(version) {
			return `${WORKBUDDY_RELEASE_PAGE_BASE}v${version}`;
		}
		/**
		* Validate a route response before the browser renders it. Same distrust as
		* the host side: the versions must parse, `update-available` must still hold
		* under a fresh comparison, the release URL must equal the one derived from
		* the version, and every listed release must fall in (current, latest] — a
		* host that invents content fails closed here.
		*/
		function parseWorkBuddyUpdateResult(value) {
			if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
			const record = value;
			const currentVersion = record["currentVersion"];
			if (typeof currentVersion !== "string" || parseWorkBuddyVersion(currentVersion) === void 0) return void 0;
			if (record["status"] === "unavailable") {
				const reason = record["reason"];
				return reason === "invalid-current-version" || reason === "registry-unavailable" || reason === "invalid-registry-response" ? {
					status: "unavailable",
					currentVersion,
					reason
				} : void 0;
			}
			const latestVersion = record["latestVersion"];
			if (typeof latestVersion !== "string" || parseWorkBuddyVersion(latestVersion) === void 0) return void 0;
			if (record["status"] === "up-to-date") return {
				status: "up-to-date",
				currentVersion,
				latestVersion
			};
			if (record["status"] !== "update-available" || compareWorkBuddyVersions(latestVersion, currentVersion) <= 0) return void 0;
			const expectedUrl = releasePageUrl(latestVersion);
			if (record["releaseUrl"] !== expectedUrl) return void 0;
			if (!Array.isArray(record["releases"]) || record["releases"].length > RELEASES_LIST_MAX) return void 0;
			const seen = /* @__PURE__ */ new Set();
			const releases = [];
			for (const raw of record["releases"]) {
				if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return void 0;
				const entry = raw;
				const version = entry["version"];
				if (typeof version !== "string" || parseWorkBuddyVersion(version) === void 0) return void 0;
				if (compareWorkBuddyVersions(version, currentVersion) <= 0 || compareWorkBuddyVersions(version, latestVersion) > 0) return void 0;
				const canonical = canonicalWorkBuddyVersion(version);
				if (canonical === void 0 || seen.has(canonical)) return void 0;
				seen.add(canonical);
				const name = cleanReleaseText(entry["name"], RELEASE_NAME_MAX_CHARS);
				const notes = cleanReleaseText(entry["notes"], RELEASE_NOTES_MAX_CHARS);
				const publishedAt = cleanPublishedAt(entry["publishedAt"]);
				releases.push({
					version,
					...name === void 0 ? {} : { name },
					...notes === void 0 ? {} : { notes },
					...publishedAt === void 0 ? {} : { publishedAt }
				});
			}
			const rawVersionsBehind = record["versionsBehind"];
			if (rawVersionsBehind !== void 0 && (typeof rawVersionsBehind !== "number" || !Number.isSafeInteger(rawVersionsBehind) || rawVersionsBehind !== releases.length)) return void 0;
			return {
				status: "update-available",
				currentVersion,
				latestVersion,
				releaseUrl: expectedUrl,
				releases,
				...rawVersionsBehind === void 0 ? {} : { versionsBehind: rawVersionsBehind }
			};
		}
		//#endregion
		//#region src/client/WorkBuddyUpdateNotice.tsx
		/**
		* The bottom-right update reminder: one floating panel, rendered only while a
		* newer release exists and has not been dismissed. Each in-range release
		* shows as a collapsed title row (our release titles are written as bilingual
		* user-facing summaries, so the row doubles as the highlight line); opening
		* one reveals its notes under the markdown whitelist below.
		*/
		const DEFAULT_T = (key, _params) => String(key);
		const panelStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 10,
			padding: "13px 15px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 12,
			background: "var(--dsw-alias-bg-module-platform)",
			color: "var(--dsw-alias-label-primary)"
		};
		const overlayStyle = {
			position: "fixed",
			bottom: 16,
			right: 20,
			zIndex: 30,
			width: "min(440px, calc(100vw - 40px))",
			pointerEvents: "auto",
			maxHeight: "calc(100vh - 32px)",
			overflowY: "auto",
			boxSizing: "border-box",
			boxShadow: "0 8px 28px rgba(0, 0, 0, 0.16)"
		};
		const rowStyle = {
			display: "flex",
			alignItems: "center",
			justifyContent: "space-between",
			gap: 12,
			flexWrap: "wrap"
		};
		const titleStyle = {
			margin: 0,
			fontSize: 14,
			lineHeight: "20px",
			fontWeight: 600
		};
		const bodyStyle = {
			margin: 0,
			color: "var(--dsw-alias-label-secondary)",
			fontSize: 13,
			lineHeight: "20px"
		};
		const sectionStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 6
		};
		const releaseRowStyle = {
			display: "flex",
			alignItems: "flex-start",
			gap: 8,
			padding: "7px 9px",
			borderRadius: 7,
			background: "var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.04))",
			border: 0,
			width: "100%",
			boxSizing: "border-box",
			color: "inherit",
			font: "inherit",
			fontSize: 13,
			lineHeight: "19px",
			textAlign: "left",
			cursor: "pointer",
			overflowWrap: "anywhere"
		};
		const buttonStyle = {
			display: "inline-flex",
			alignItems: "center",
			justifyContent: "center",
			boxSizing: "border-box",
			minHeight: 32,
			padding: "4px 11px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 7,
			background: "var(--dsw-alias-bg-layer-1)",
			color: "var(--dsw-alias-label-primary)",
			font: "inherit",
			fontSize: 12,
			lineHeight: "20px",
			whiteSpace: "nowrap",
			cursor: "pointer"
		};
		const primaryButtonStyle = {
			...buttonStyle,
			borderColor: "var(--dsw-alias-button-primary-fill)",
			background: "var(--dsw-alias-button-primary-fill)",
			color: "var(--dsw-alias-label-primary-foreground)"
		};
		const textButtonStyle = {
			border: 0,
			padding: 0,
			background: "transparent",
			color: "var(--dsw-alias-brand-primary)",
			font: "inherit",
			fontSize: 12,
			lineHeight: "20px",
			cursor: "pointer",
			textDecoration: "underline",
			textUnderlineOffset: 2
		};
		const promptRowStyle = {
			display: "flex",
			alignItems: "center",
			gap: 8,
			padding: "7px 8px 7px 10px",
			borderRadius: 7,
			background: "var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.06))"
		};
		const promptTextStyle = {
			flex: "1 1 auto",
			minWidth: 0,
			margin: 0,
			padding: 0,
			background: "transparent",
			color: "var(--dsw-alias-label-primary)",
			fontSize: 12,
			lineHeight: "19px",
			whiteSpace: "pre-wrap",
			overflowWrap: "anywhere"
		};
		const notesStyle = {
			maxHeight: 220,
			overflowY: "auto",
			margin: "4px 0 0",
			padding: "9px 10px",
			borderRadius: 7,
			background: "var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.06))",
			color: "var(--dsw-alias-label-secondary)",
			fontSize: 12,
			lineHeight: "19px",
			overflowWrap: "anywhere"
		};
		const notesListStyle = {
			margin: "4px 0",
			paddingLeft: 18
		};
		const notesHeadingStyle = {
			margin: "0 0 4px",
			fontSize: 12,
			lineHeight: "19px",
			fontWeight: 600,
			color: "var(--dsw-alias-label-primary)"
		};
		async function copyAgentPrompt(prompt) {
			try {
				if (navigator.clipboard?.writeText === void 0) return false;
				await navigator.clipboard.writeText(prompt);
				return true;
			} catch {
				return false;
			}
		}
		/** Only same-origin GitHub links may render as anchors; everything else is text. */
		function safeReleaseUrl(value) {
			try {
				const url = new URL(value);
				return url.protocol === "https:" && url.hostname === "github.com" ? url.href : void 0;
			} catch {
				return;
			}
		}
		function renderInlineMarkdown(text, keyPrefix) {
			const tokens = /(?:\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^)\s]+\)|https:\/\/[^\s<]+)/gu;
			const children = [];
			let lastIndex = 0;
			let match;
			let tokenIndex = 0;
			while ((match = tokens.exec(text)) !== null) {
				if (match.index > lastIndex) children.push(text.slice(lastIndex, match.index));
				const token = match[0];
				const bold = /^\*\*([^*]+)\*\*$/u.exec(token);
				const markdownLink = /^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/u.exec(token);
				const bareUrl = /^https:\/\/[^\s<]+$/u.test(token) ? token.replace(/[.,]$/u, "") : void 0;
				if (bold !== null) children.push(/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: bold[1] ?? "" }, `${keyPrefix}-bold-${tokenIndex}`));
				else if (markdownLink !== null) {
					const label = markdownLink[1] ?? token;
					const href = markdownLink[2] === void 0 ? void 0 : safeReleaseUrl(markdownLink[2]);
					children.push(href === void 0 ? label : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
						href,
						target: "_blank",
						rel: "noopener noreferrer",
						children: label
					}, `${keyPrefix}-link-${tokenIndex}`));
				} else if (bareUrl !== void 0) {
					const href = safeReleaseUrl(bareUrl);
					children.push(href === void 0 ? token : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
						href,
						target: "_blank",
						rel: "noopener noreferrer",
						children: token
					}, `${keyPrefix}-url-${tokenIndex}`));
				} else children.push(token);
				lastIndex = match.index + token.length;
				tokenIndex += 1;
			}
			if (lastIndex < text.length) children.push(text.slice(lastIndex));
			return children;
		}
		function renderReleaseNotes(markdown) {
			const content = [];
			let bullets = [];
			const flushBullets = () => {
				if (bullets.length === 0) return;
				content.push(/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
					style: notesListStyle,
					children: bullets
				}, `list-${content.length}`));
				bullets = [];
			};
			markdown.split("\n").forEach((line, index) => {
				const trimmed = line.trim();
				const bullet = /^[-*]\s+(.+)$/u.exec(trimmed);
				const heading = /^#{1,6}\s+(.+)$/u.exec(trimmed);
				if (bullet !== null) bullets.push(/* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: renderInlineMarkdown(bullet[1] ?? "", `item-${index}`) }, `item-${index}`));
				else if (heading !== null) {
					flushBullets();
					content.push(/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", {
						style: notesHeadingStyle,
						children: renderInlineMarkdown(heading[1] ?? "", `heading-${index}`)
					}, `heading-${index}`));
				} else if (trimmed !== "") {
					flushBullets();
					content.push(/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: {
							...bodyStyle,
							fontSize: 12,
							lineHeight: "19px"
						},
						children: renderInlineMarkdown(trimmed, `paragraph-${index}`)
					}, `paragraph-${index}`));
				} else flushBullets();
			});
			flushBullets();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: notesStyle,
				children: content
			});
		}
		/** One in-range release: a collapsed title row that opens its notes. */
		function ReleaseRow({ release, t }) {
			const [open, setOpen] = (0, react.useState)(false);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				type: "button",
				style: releaseRowStyle,
				"aria-expanded": open,
				onClick: () => {
					setOpen(!open);
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					"aria-hidden": true,
					children: open ? "▾" : "▸"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: {
						flex: "1 1 auto",
						minWidth: 0
					},
					children: release.name ?? `v${release.version}`
				})]
			}), open ? release.notes === void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				style: {
					...bodyStyle,
					fontSize: 12,
					padding: "4px 9px 0",
					margin: 0
				},
				children: t("releaseNotesUnavailable")
			}) : renderReleaseNotes(release.notes) : null] });
		}
		/** Bottom-right reminder registered in the shell.overlay list seat. */
		function WorkBuddyUpdateOverlay({ t = DEFAULT_T, updater }) {
			if (updater === void 0) return null;
			const snapshot = (0, react.useSyncExternalStore)(updater.subscribe, updater.getSnapshot, updater.getSnapshot);
			const latestVersion = snapshot.latestVersion;
			const [copied, setCopied] = (0, react.useState)(false);
			const [copyFailed, setCopyFailed] = (0, react.useState)(false);
			const [recheckRequested, setRecheckRequested] = (0, react.useState)(false);
			const noticeKey = latestVersion === void 0 ? void 0 : `${snapshot.currentVersion}:${latestVersion}`;
			if (!(recheckRequested && (snapshot.status === "checking" || snapshot.status === "unavailable")) && (snapshot.status !== "update-available" || noticeKey === void 0 || snapshot.dismissedNotice === noticeKey)) return null;
			const available = snapshot.status === "update-available";
			const releases = snapshot.releases ?? [];
			const agentPrompt = t("agentUpgradePrompt", { repository: WORKBUDDY_REPOSITORY_URL });
			const copy = async () => {
				setCopyFailed(false);
				const ok = await copyAgentPrompt(agentPrompt);
				setCopied(ok);
				setCopyFailed(!ok);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: {
					...panelStyle,
					...overlayStyle
				},
				role: "status",
				"aria-label": t("updateNoticeLabel"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: rowStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
							style: titleStyle,
							children: available ? t("newVersionAvailable", { version: latestVersion }) : t("updateNoticeLabel")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							style: buttonStyle,
							"aria-label": t("dismissUpdate"),
							onClick: () => {
								setRecheckRequested(false);
								if (noticeKey !== void 0) updater.dismiss(noticeKey);
							},
							children: t("dismissUpdate")
						})]
					}),
					available ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
						style: bodyStyle,
						children: [t("versionSummary", {
							current: snapshot.currentVersion,
							latest: latestVersion
						}), snapshot.versionsBehind === void 0 ? ` · ${t("versionsBehindUnknown")}` : ` · ${t("versionsBehind", { count: snapshot.versionsBehind })}`]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: sectionStyle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
							style: titleStyle,
							children: t("releasesHeading")
						}), releases.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							style: bodyStyle,
							children: t("releaseListUnavailable")
						}) : releases.map((release) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ReleaseRow, {
							release,
							t
						}, release.version))]
					})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						style: bodyStyle,
						children: t("updateCheckUnavailable")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: sectionStyle,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: promptRowStyle,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
									style: promptTextStyle,
									children: agentPrompt
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									style: buttonStyle,
									onClick: () => {
										copy();
									},
									children: copied ? t("agentPromptCopied") : t("copyForAgent")
								})]
							}),
							copyFailed ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: {
									...bodyStyle,
									fontSize: 12,
									margin: 0
								},
								children: t("agentPromptCopyFailed")
							}) : null,
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: rowStyle,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									style: primaryButtonStyle,
									disabled: !available,
									onClick: () => {
										setRecheckRequested(true);
										updater.refresh(true);
									},
									children: snapshot.status === "checking" ? t("checkingForUpdates") : t("recheckAfterUpgrade")
								}), snapshot.releaseUrl === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
									href: snapshot.releaseUrl,
									target: "_blank",
									rel: "noopener noreferrer",
									style: textButtonStyle,
									children: t("openReleasePage")
								})]
							}),
							recheckRequested && snapshot.status === "update-available" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								style: {
									...bodyStyle,
									fontSize: 12,
									margin: 0
								},
								children: t("upgradeStillAvailable", { version: snapshot.currentVersion })
							}) : null
						]
					})
				]
			});
		}
		//#endregion
		//#region src/client/update-store.ts
		/**
		* Browser-owned cache and observable state for the update reminder.
		*
		* One reminder for the whole bundle — the check compares this npm package's
		* own version, so both provider cards share it. The cache is localStorage
		* with a 7-day TTL and the current version embedded, so an upgrade
		* invalidates it by itself. `unavailable` answers are never cached: the next
		* mount retries, and one in-page retry is scheduled after five minutes while
		* the page stays open.
		*/
		const WORKBUDDY_UPDATE_CACHE_KEY = "dsh-workbuddy-connect:update-check";
		const WORKBUDDY_UPDATE_DISMISSED_KEY = "dsh-workbuddy-connect:update-dismissed";
		/** Retry transient update-check failures while the page remains open. */
		const WORKBUDDY_UPDATE_RECHECK_MS = 3e5;
		/** The reminder's own fetch deadline, independent of the host's upstream one. */
		const ROUTE_TIMEOUT_MS = 3e4;
		function storage() {
			try {
				return typeof localStorage === "undefined" ? void 0 : localStorage;
			} catch {
				return;
			}
		}
		function resultSnapshot(result, dismissedNotice) {
			return {
				status: result.status,
				currentVersion: result.currentVersion,
				...result.status === "up-to-date" || result.status === "update-available" ? { latestVersion: result.latestVersion } : {},
				...result.status === "update-available" ? {
					releaseUrl: result.releaseUrl,
					releases: result.releases,
					...result.versionsBehind === void 0 ? {} : { versionsBehind: result.versionsBehind }
				} : {},
				...dismissedNotice === void 0 ? {} : { dismissedNotice }
			};
		}
		/** Observable browser state behind the bottom-right reminder. */
		var WorkBuddyUpdateStore = class {
			currentVersion;
			snapshot;
			listeners = /* @__PURE__ */ new Set();
			request;
			disposed = false;
			recheckTimer;
			constructor(currentVersion) {
				this.currentVersion = currentVersion;
				this.snapshot = {
					status: "idle",
					currentVersion
				};
			}
			getSnapshot = () => this.snapshot;
			subscribe = (listener) => {
				this.listeners.add(listener);
				return () => {
					this.listeners.delete(listener);
				};
			};
			setSnapshot(next) {
				if (this.disposed) return;
				this.snapshot = next;
				for (const listener of this.listeners) listener();
			}
			dismissedNotice() {
				try {
					const value = storage()?.getItem(WORKBUDDY_UPDATE_DISMISSED_KEY);
					return value === null || value === "" ? void 0 : value;
				} catch {
					return;
				}
			}
			readCached() {
				try {
					const raw = storage()?.getItem(WORKBUDDY_UPDATE_CACHE_KEY);
					if (raw === null || raw === void 0) return void 0;
					const cached = JSON.parse(raw);
					if (!Number.isSafeInteger(cached.checkedAt) || cached.checkedAt > Date.now() || Date.now() - cached.checkedAt > 6048e5) return void 0;
					const result = parseWorkBuddyUpdateResult(cached.result);
					if (result === void 0 || result.status === "unavailable") return void 0;
					return {
						result,
						checkedAt: cached.checkedAt
					};
				} catch {
					return;
				}
			}
			writeCached(result, checkedAt) {
				try {
					if (result.status === "unavailable") storage()?.removeItem(WORKBUDDY_UPDATE_CACHE_KEY);
					else storage()?.setItem(WORKBUDDY_UPDATE_CACHE_KEY, JSON.stringify({
						checkedAt,
						result
					}));
				} catch {}
			}
			acceptResult(result) {
				if (this.disposed) return;
				const checkedAt = Date.now();
				this.writeCached(result, checkedAt);
				const next = resultSnapshot(result, this.dismissedNotice());
				if (result.status === "unavailable" && this.snapshot.latestVersion !== void 0) next.latestVersion = this.snapshot.latestVersion;
				this.setSnapshot({
					...next,
					checkedAt
				});
				if (result.status === "unavailable") this.recheckTimer = setTimeout(() => {
					this.refresh(true);
				}, WORKBUDDY_UPDATE_RECHECK_MS);
			}
			/** Reuse a result for a week; force bypasses the cache. */
			async refresh(force = false) {
				if (this.disposed || this.request !== void 0) return;
				clearTimeout(this.recheckTimer);
				this.recheckTimer = void 0;
				const controller = new AbortController();
				this.request = controller;
				const timer = setTimeout(() => {
					controller.abort(/* @__PURE__ */ new Error("update route timed out"));
				}, ROUTE_TIMEOUT_MS);
				this.setSnapshot({
					status: "checking",
					currentVersion: this.currentVersion,
					...this.snapshot.latestVersion === void 0 ? {} : { latestVersion: this.snapshot.latestVersion },
					...this.snapshot.dismissedNotice === void 0 ? {} : { dismissedNotice: this.snapshot.dismissedNotice }
				});
				try {
					if (!force) {
						const cached = this.readCached();
						if (cached !== void 0 && cached.result.currentVersion === this.currentVersion) {
							this.setSnapshot({
								...resultSnapshot(cached.result, this.dismissedNotice()),
								checkedAt: cached.checkedAt
							});
							return;
						}
					}
					const response = await fetch(WORKBUDDY_UPDATE_PATH, {
						method: "GET",
						headers: { accept: "application/json" },
						credentials: "same-origin",
						signal: controller.signal
					});
					const value = await response.json().catch(() => void 0);
					const result = response.ok ? parseWorkBuddyUpdateResult(value) : void 0;
					this.acceptResult(result ?? {
						status: "unavailable",
						currentVersion: this.currentVersion,
						reason: "registry-unavailable"
					});
				} catch {
					if (!this.disposed) this.acceptResult({
						status: "unavailable",
						currentVersion: this.currentVersion,
						reason: "registry-unavailable"
					});
				} finally {
					clearTimeout(timer);
					if (this.request === controller) this.request = void 0;
				}
			}
			dismiss(notice) {
				try {
					storage()?.setItem(WORKBUDDY_UPDATE_DISMISSED_KEY, notice);
				} catch {}
				this.setSnapshot({
					...this.snapshot,
					dismissedNotice: notice
				});
			}
			dispose() {
				this.disposed = true;
				clearTimeout(this.recheckTimer);
				this.request?.abort();
				this.request = void 0;
				this.listeners.clear();
			}
		};
		//#endregion
		//#region src/version.ts
		const WORKBUDDY_CONNECT_VERSION = "0.7.9-fork.12";
		//#endregion
		//#region src/client/WorkBuddyConfigPage.tsx
		/**
		* The cards' list; the page supplies no other chrome. A semantic `<ul>` —
		* each card below is an `<li>` — with the user-agent list defaults cleared so
		* only the column/gap rhythm remains, keeping the layout identical to the
		* flex column it replaced while giving the page real list semantics.
		*/
		const pageStyle = {
			display: "flex",
			flexDirection: "column",
			gap: 12,
			listStyle: "none",
			margin: 0,
			padding: 0
		};
		/**
		* Render the bundle's configuration: one status card per WorkBuddy variant.
		*
		* Both variants share one page. DSH 0.1.6 replaced the settings section's
		* keyed `settings.plugin.item` slot — dispatched once per served settings
		* namespace, which is why the two variants used to be two cards — with the
		* Plugins page's `plugins.bundle.config`, keyed by the bundle's package name.
		* A bundle therefore carries exactly one configuration entry, so the cards are
		* stacked here instead of being dispatched separately. (The 0.1.5 settings tab
		* and its two dispatched cards still exist on 0.1.5 hosts; this page only
		* mounts where the Plugins page declares its slot.)
		*/
		function WorkBuddyConfigPage({ view, t }) {
			if (view === "summary") return t("intro");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
				style: pageStyle,
				children: CARD_VARIANTS.map((variant) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(WorkBuddyPluginCard, {
					t,
					variant
				}, variant.id))
			});
		}
		//#endregion
		//#region src/client/locales.ts
		/** Plugin-card copy registered under the settings.workbuddy locale namespace. */
		const en = {
			title: "DSH WorkBuddy Connect (China)",
			intro: "Use the models in the WorkBuddy desktop app (China edition) directly in DSH — zero configuration, ready out of the box.",
			titleAI: "DSH WorkBuddy AI Connect (International)",
			introAI: "Use the models in the WorkBuddy AI international desktop app directly in DSH — zero configuration, ready out of the box.",
			expand: "Expand",
			collapse: "Collapse",
			loading: "Loading account…",
			signedOut: "Not signed in",
			signedOutHint: "Sign in once in the WorkBuddy desktop app (China edition); this plugin follows that sign-in automatically.",
			signedOutHintAI: "Sign in once in the WorkBuddy AI desktop app; this plugin follows that sign-in automatically.",
			signedInAs: "Signed in as {nickname}",
			accessTokenExpires: "Access token expires {time} (refresh is automatic)",
			accountsHeading: "Accounts",
			accountsIntro: "Store several sign-ins and switch between them without signing out of the desktop app.",
			accountsEmpty: "No stored accounts yet. Sign in to an account in the desktop app, then capture it here.",
			accountsActive: "In use",
			accountsExpired: "Token expired",
			accountsExhausted: "Quota used up",
			accountsExhaustedAt: "Last refused for insufficient credit at {time}",
			accountsUnknownName: "Unnamed account",
			accountsCapture: "Capture current sign-in",
			accountsCapturing: "Capturing…",
			accountsUse: "Switch to this account",
			accountsUsing: "Switching…",
			accountsRemove: "Remove",
			accountsRemoving: "Removing…",
			accountsRemoveConfirm: "Remove the stored account “{name}”? The desktop app stays signed in.",
			accountsRename: "Rename",
			accountsRenaming: "Saving…",
			accountsRenamePlaceholder: "Account name",
			accountsRenameSave: "Save",
			accountsRenameCancel: "Cancel",
			accountsRenameInvalid: "Enter a name of at most {max} characters.",
			accountsCaptureHint: "Sign in once in the desktop app, then capture the account.",
			accountsDirectory: "Stored under {path}",
			accountsError: "Account action failed: {message}",
			accountsCaptureFailed: "Could not capture: the desktop app has no readable sign-in right now.",
			checkinHeading: "Daily check-in",
			checkinIntro: "Reads the check-in state of your current account and every saved account, and claims today's reward where it is still available.",
			checkinStart: "Check in now",
			checkinChecking: "Checking in…",
			checkinAt: "Checked in at {time}",
			checkinClaimed: "Checked in +{credit}",
			checkinClaimedUnknown: "Checked in",
			checkinToday: "Already checked in",
			checkinNoActivity: "No check-in activity",
			checkinUnknown: "Could not decide",
			checkinFailed: "Check-in failed",
			checkinConfirm: "Reads the check-in state of your current account and every saved account (deduplicated), and claims today's reward for each one that has not taken it. Run it now?",
			checkinConfirmAction: "Check in",
			checkinResult: "Checked in: {claimed} account(s) claimed {credits} credit, {skipped} had nothing to claim, {failed} failed.",
			checkinError: "Check-in did not finish: {message}",
			checkinAutoEnable: "Check in automatically once per day",
			checkinAutoHint: "Runs 10 minutes after DSH starts and checks every 10 minutes while DSH is running. Accounts already confirmed today are skipped. Off by default.",
			autoSwitchHeading: "Automatic switching",
			autoSwitchIntro: "Reads each stored account's remaining credit and, when the account in use falls to {threshold} or below, switches to the account with the most credit left. Reading a balance costs no quota.",
			autoSwitchEnable: "Switch automatically",
			autoSwitchThresholdLabel: "Switch at or below",
			autoSwitchSave: "Save",
			autoSwitchSaved: "Saved",
			autoSwitchChecking: "Reading balances…",
			autoSwitchNow: "Check balances now",
			autoSwitchConfirm: "Reads the remaining credit of {count} stored account(s) and may switch the account in use. Reading a balance does not spend quota. Run it now?",
			autoSwitchConfirmAction: "Read balances",
			autoSwitchAt: "Checked at {time}",
			autoSwitchRemaining: "{credit} left",
			autoSwitchUnlimited: "Unlimited",
			autoSwitchUnknownBalance: "Balance unreadable",
			autoSwitchActive: "In use",
			autoSwitchLastMove: "Last switched {from} → {to} at {time}",
			autoSwitchMoved: "Switched to {to}.",
			autoSwitchStayed: "Stayed on the current account.",
			autoSwitchNever: "Not checked yet",
			autoSwitchError: "Automatic switching failed: {message}",
			/** Why a sweep did not move, one short sentence per closed reason code. */
			autoSwitchStayDisabled: "Automatic switching is off.",
			autoSwitchStayNoAccounts: "No stored accounts to switch between.",
			autoSwitchStayNoActive: "Could not tell which account is in use.",
			autoSwitchStayBalanceUnknown: "The current account's balance could not be read, so it was left alone.",
			autoSwitchStayAboveThreshold: "The current account is above the threshold.",
			autoSwitchStayUnlimited: "The current account has no quota cap.",
			autoSwitchStayCooldown: "A switch happened moments ago; waiting before switching again.",
			autoSwitchStayNoBetter: "Every other account is also at or below the threshold.",
			autoSwitchStayNothingToGain: "No other account's balance could be read.",
			autoSwitchMoveBelowThreshold: "The account in use fell to the threshold.",
			autoSwitchMoveExhausted: "The account in use was refused for insufficient credit.",
			quotaCheckHeading: "Quota check",
			quotaCheckIntro: "Sends one minimal request to each stored account to ask whether it can still use {model}.",
			quotaCheckStart: "Check quota",
			quotaCheckChecking: "Checking…",
			quotaCheckRunning: "A check is already running.",
			quotaCheckConfirm: "Each stored account gets one tiny request, which spends a little credit. Check {count} account(s) now?",
			quotaCheckConfirmAction: "Send the requests",
			quotaCheckAt: "Checked at {time}",
			quotaCheckAvailable: "Quota available",
			quotaCheckExhausted: "Quota used up",
			quotaCheckUnknown: "Could not decide",
			quotaCheckEmpty: "No stored account to check. Capture one first.",
			creditsHeading: "Remaining credit",
			tabStatus: "Status",
			tabContext: "Context window",
			tabDetails: "Credit details",
			creditsDetailHeading: "By package",
			creditsTotal: "Total: {total}",
			creditsTotalUnlimited: "Total: Unlimited",
			unlimitedQuota: "Unlimited",
			composerCredit: "{prefix}{total} credits",
			composerCreditRefresh: "Refresh credit balance",
			packageEnterprise: "Enterprise quota",
			cycleResetAt: "Resets {time}",
			expiryWarningSoon: "{total} credit expires within 24 hours ({packages} packages)",
			expiryWarningWeek: "{total} credit expires within 7 days ({packages} packages)",
			expiryExpiresAt: "Earliest: {time}",
			percentRemaining: "{percent}% remaining",
			percentUnknown: "Remaining share unknown",
			exactRemaining: "{remain} / {size} remaining",
			creditPackageUnknownSize: "{remain} remaining",
			creditsError: "Credit unavailable: {message}",
			refresh: "Refresh",
			refreshing: "Refreshing…",
			refreshModels: "Refresh model list",
			refreshingModels: "Refreshing models…",
			catalogLive: "Model list updated {time}",
			catalogSaved: "Showing the saved model list from {time}",
			catalogFallback: "Showing the built-in model list (not yet updated from WorkBuddy)",
			catalogError: "Last update failed: {message}",
			catalogAppVersion: "App version {version}",
			requestFailed: "Request failed",
			statusRefreshFailed: "Refresh failed: {message} — showing the last known state",
			statusResponseInvalid: "WorkBuddy returned an unreadable status reply",
			accountHeading: "Account",
			modelsHeading: "Model offers",
			contextHeading: "Context window",
			contextUpTo: "up to {size}",
			contextDefault: "default {size}",
			contextUnknown: "no declared context window",
			useMaximumContextWindow: "Use the largest declared context window",
			useMaximumContextWindowHint: "Applies to WorkBuddy AI models that offer a larger window.",
			visibilityIntro: "By default only free models, DeepSeek models, and models cheaper than DeepSeek are checked. Uncheck a model to hide it from the model picker. Saved per signed-in account; chats already using a hidden model keep working.",
			visibilityStaleAccount: "The signed-in account changed — this change was not saved.",
			freeModel: "Free",
			badgeExclusiveFree: "Exclusive free",
			badgeNightFree: "Free at night",
			badgeLimitedFree: "Limited-time free",
			badgeNightDiscount: "Night discount",
			badgeFreeNow: "Free now",
			rate: "{rate} credits per message",
			rateUnknown: "Price unavailable — refresh to update",
			probeLabel: "Reasoning levels",
			probeTooltipIdle: "Detect the reasoning levels {model} accepts",
			probeTooltipVerified: "Accepted levels: {levels} · click to detect again",
			probeTooltipNotValidating: "This model accepts any effort value, so the probe cannot tell the levels apart · click to re-probe",
			probeTooltipRetry: "Detection did not complete · click to retry",
			probeBubbleBody: "Send test requests to confirm the available reasoning levels. May consume a small amount of credit.",
			probeConfirmAction: "Confirm",
			probeNoteVerified: "Detected: {levels}",
			probeNoteNotValidating: "Could not probe the levels: the upstream does not validate the effort parameter — that is not the same as no level being supported",
			probeNoteUnknown: "Detection did not complete",
			probeNoteDismiss: "Got it",
			probeHeading: "Reasoning effort detection",
			probeResultNoLevels: "No tested levels were accepted.",
			probeIntro: "Some models reason but declare no selectable effort levels. Detecting which levels a model accepts sends a few real requests that may consume credit.",
			probeConsentHint: "Each detection sends test requests to one model to confirm its available reasoning levels, and may consume a small amount of credit.",
			probeStart: "Detect",
			probeRedetect: "Detect again",
			probeRunning: "Detecting {model}…",
			probeRunningGeneric: "Detecting…",
			probeClear: "Clear detected results",
			probeCandidates: "Detectable models: {count}",
			probeConfirmBody: "Send test requests to {model} to confirm its available reasoning levels. May consume a small amount of credit.",
			cancel: "Cancel",
			probeResultVerified: "Verified levels: {levels}",
			probeResultNotValidating: "Upstream ignores the effort parameter",
			probeResultUnknown: "Detection did not complete",
			probeDeclaredSuffix: " (catalogue declares {levels})",
			probeResultAt: "Detected {time}",
			probeResultEmpty: "No detectable models right now.",
			probeFailed: "Detection failed: {message}",
			assistantHeading: "Let an Agent sort this out",
			assistantIntro: "Send the request below to your Agent; it will check the app location and the launch configuration for you.",
			assistantCopy: "Copy for Agent",
			assistantCopied: "Copied",
			assistantCopyFailed: "Copy failed — select the text above and copy it manually",
			assistantAfter: "When your Agent is done, come back and check again. If the DSH launch environment was changed, restart DSH first as instructed.",
			assistantRecheck: "Done — check again",
			assistantRechecking: "Checking…",
			assistantPrompt: "DSH's dsh-workbuddy-connect cannot use my {appName}: {failureSummary}. Please check the actual installation location and any existing path configuration, help the plugin use it correctly, and verify recovery. If the DSH launch environment must be changed or DSH restarted, give me clear steps; do not only set an environment variable temporarily in the current shell.",
			assistNotFound: "no usable decryption program was found",
			assistAmbiguous: "more than one WorkBuddy copy was found and none could be chosen safely",
			assistIncomplete: "the automatic search could not be completed",
			assistPathInvalid: "the configured program path is not usable",
			assistUnavailableCN: "no decryption program is configured for this platform",
			assistUnavailableAI: "no decryption program is configured for WorkBuddy AI",
			updateNoticeLabel: "WorkBuddy Connect update",
			newVersionAvailable: "New version available: {version}",
			versionSummary: "Current {current} · Latest {latest}",
			versionsBehind: "{count} release(s) behind",
			versionsBehindUnknown: "release gap unavailable",
			releasesHeading: "What changed",
			releaseListUnavailable: "The per-release summary is unavailable right now; see the release page for details.",
			releaseNotesUnavailable: "Release notes for this version are unavailable.",
			copyForAgent: "Copy for agent",
			agentPromptCopied: "Copied",
			agentPromptCopyFailed: "Copy failed — select and copy the prompt manually.",
			recheckAfterUpgrade: "Re-check after upgrading",
			upgradeStillAvailable: "Upgrade not detected yet (still {version}). After upgrading, fully quit and restart DSH, then check again.",
			dismissUpdate: "Don't remind me again",
			openReleasePage: "Open release page",
			checkingForUpdates: "Checking…",
			updateCheckUnavailable: "Update information is unavailable right now. Check again later.",
			agentUpgradePrompt: "Please open {repository}, check its latest version, and install or update the plugin \"dsh-workbuddy-connect\" in my current DSH profile following the project README (the install command differs by profile). After upgrading, fully quit and restart DSH."
		};
		const zh = {
			title: "DSH WorkBuddy Connect（国内版）",
			intro: "在 DSH 中直接使用 WorkBuddy 桌面 App 包含的模型，开箱即用，无需额外配置。",
			titleAI: "DSH WorkBuddy AI Connect（国际版）",
			introAI: "在 DSH 中直接使用 WorkBuddy AI 国际版桌面 App 包含的模型，开箱即用，无需额外配置。",
			expand: "展开",
			collapse: "收起",
			loading: "正在读取账号…",
			signedOut: "未登录",
			signedOutHint: "在 WorkBuddy 国内版桌面 App 里登录一次即可，插件会自动跟随当前登录的账号。",
			signedOutHintAI: "在 WorkBuddy AI 国际版桌面 App 里登录一次即可，插件会自动跟随当前登录的账号。",
			signedInAs: "已登录：{nickname}",
			accessTokenExpires: "访问令牌 {time} 过期（自动续期）",
			accountsHeading: "多账号",
			accountsIntro: "可保存多个登录态并随时切换，无需退出桌面 App 的登录。",
			accountsEmpty: "还没有保存的账号。先在桌面 App 里登录一个账号，再回到这里捕获。",
			accountsActive: "使用中",
			accountsExpired: "令牌已过期",
			accountsExhausted: "额度已用尽",
			accountsExhaustedAt: "最近一次因积分不足被拒：{time}",
			accountsUnknownName: "未命名账号",
			accountsCapture: "捕获当前登录",
			accountsCapturing: "正在捕获…",
			accountsUse: "切换到该账号",
			accountsUsing: "正在切换…",
			accountsRemove: "移除",
			accountsRemoving: "正在移除…",
			accountsRemoveConfirm: "移除已保存的账号「{name}」？桌面 App 的登录不受影响。",
			accountsRename: "重命名",
			accountsRenaming: "正在保存…",
			accountsRenamePlaceholder: "账号名称",
			accountsRenameSave: "保存",
			accountsRenameCancel: "取消",
			accountsRenameInvalid: "请输入不超过 {max} 个字符的名称。",
			accountsCaptureHint: "先在桌面 App 里登录一次，再捕获该账号。",
			accountsDirectory: "存放于 {path}",
			accountsError: "账号操作失败：{message}",
			accountsCaptureFailed: "捕获失败：当前读不到桌面 App 的登录状态。",
			checkinHeading: "每日签到",
			checkinIntro: "读取当前登录账号及每个已保存账号的签到状态（自动去重），并为今日仍未签到的账号领取奖励。",
			checkinStart: "立即签到",
			checkinChecking: "正在签到…",
			checkinAt: "签到时间：{time}",
			checkinClaimed: "已签到 +{credit}",
			checkinClaimedUnknown: "已签到",
			checkinToday: "今日已签到",
			checkinNoActivity: "本账号暂无签到活动",
			checkinUnknown: "未能确认",
			checkinFailed: "签到失败",
			checkinConfirm: "将读取当前登录账号及每个已保存账号的签到状态（自动去重），并为其中今日未签到的账号领取奖励。现在执行？",
			checkinConfirmAction: "开始签到",
			checkinResult: "本次签到：{claimed} 个账号领取 {credits} 积分，{skipped} 个无需签到，{failed} 个失败。",
			checkinError: "签到未完成：{message}",
			checkinAutoEnable: "每天自动签到一次",
			checkinAutoHint: "DSH 启动 10 分钟后开始检查，运行期间每 10 分钟检查一次；今天已确认签到的账号会自动跳过。默认关闭。",
			autoSwitchHeading: "自动切换账号",
			autoSwitchIntro: "读取每个已保存账号的剩余积分；当正在使用的账号剩余积分降到 {threshold} 或以下时，自动切换到剩余最多的账号。读取余额不消耗额度。",
			autoSwitchEnable: "自动切换",
			autoSwitchThresholdLabel: "触发阈值（剩余积分）",
			autoSwitchSave: "保存",
			autoSwitchSaved: "已保存",
			autoSwitchChecking: "正在读取余额…",
			autoSwitchNow: "立即检测余额",
			autoSwitchConfirm: "将读取 {count} 个已保存账号的剩余积分，并可能切换正在使用的账号。读取余额不消耗额度。现在执行？",
			autoSwitchConfirmAction: "读取余额",
			autoSwitchAt: "检测时间：{time}",
			autoSwitchRemaining: "剩余 {credit}",
			autoSwitchUnlimited: "不限额",
			autoSwitchUnknownBalance: "余额读取失败",
			autoSwitchActive: "使用中",
			autoSwitchLastMove: "最近一次切换：{from} → {to}（{time}）",
			autoSwitchMoved: "已切换到 {to}。",
			autoSwitchStayed: "保持当前账号。",
			autoSwitchNever: "尚未检测",
			autoSwitchError: "自动切换失败：{message}",
			autoSwitchStayDisabled: "自动切换未开启。",
			autoSwitchStayNoAccounts: "没有可用于切换的其他账号。",
			autoSwitchStayNoActive: "无法判断当前使用的是哪个账号。",
			autoSwitchStayBalanceUnknown: "读不到当前账号的余额，因此保持不动。",
			autoSwitchStayAboveThreshold: "当前账号的剩余额度高于阈值。",
			autoSwitchStayUnlimited: "当前账号额度不设上限。",
			autoSwitchStayCooldown: "刚刚切换过，先等待冷却结束。",
			autoSwitchStayNoBetter: "其他账号也都已降到阈值以下。",
			autoSwitchStayNothingToGain: "读不到其他账号的余额。",
			autoSwitchMoveBelowThreshold: "正在使用的账号已降到阈值。",
			autoSwitchMoveExhausted: "正在使用的账号因积分不足被拒绝。",
			quotaCheckHeading: "额度检测",
			quotaCheckIntro: "向每个已保存的账号发送一次极小请求，确认它是否还能使用 {model}。",
			quotaCheckStart: "检测额度",
			quotaCheckChecking: "正在检测…",
			quotaCheckRunning: "已有一次检测正在进行。",
			quotaCheckConfirm: "每个已保存账号都会收到一次极小请求，会消耗少量积分。现在检测 {count} 个账号？",
			quotaCheckConfirmAction: "发送检测请求",
			quotaCheckAt: "检测时间：{time}",
			quotaCheckAvailable: "额度可用",
			quotaCheckExhausted: "额度已用尽",
			quotaCheckUnknown: "未能确认",
			quotaCheckEmpty: "没有可检测的账号，请先捕获一个。",
			creditsHeading: "剩余积分",
			tabStatus: "状态",
			tabContext: "上下文窗口",
			tabDetails: "积分详情",
			creditsDetailHeading: "按套餐",
			creditsTotal: "合计：{total}",
			creditsTotalUnlimited: "合计：不限额",
			unlimitedQuota: "不限额",
			composerCredit: "{prefix}{total}（积分）",
			composerCreditRefresh: "刷新积分",
			packageEnterprise: "企业额度",
			cycleResetAt: "重置时间：{time}",
			expiryWarningSoon: "有 {total} 积分将在 24 小时内过期（{packages} 个套餐）",
			expiryWarningWeek: "有 {total} 积分将在 7 天内过期（{packages} 个套餐）",
			expiryExpiresAt: "最早到期：{time}",
			percentRemaining: "剩余 {percent}%",
			percentUnknown: "剩余占比未知",
			exactRemaining: "剩余 {remain} / {size}",
			creditPackageUnknownSize: "剩余 {remain}",
			creditsError: "积分查询失败：{message}",
			refresh: "刷新",
			refreshing: "正在刷新…",
			refreshModels: "刷新模型列表",
			refreshingModels: "正在刷新模型…",
			catalogLive: "模型列表更新于 {time}",
			catalogSaved: "当前显示已保存的模型列表，更新于 {time}",
			catalogFallback: "当前显示内置模型列表（尚未从 WorkBuddy 更新）",
			catalogError: "上次更新失败：{message}",
			catalogAppVersion: "App 版本 {version}",
			requestFailed: "请求失败",
			statusRefreshFailed: "刷新失败：{message} — 当前显示的是上次成功获取的状态",
			statusResponseInvalid: "WorkBuddy 返回的状态数据无法识别",
			accountHeading: "账号",
			modelsHeading: "模型优惠",
			contextHeading: "上下文窗口",
			contextUpTo: "最高 {size}",
			contextDefault: "默认 {size}",
			contextUnknown: "未声明上下文窗口",
			useMaximumContextWindow: "使用上游声明的最大上下文窗口",
			useMaximumContextWindowHint: "仅作用于 WorkBuddy AI 中声明了更大窗口的模型。",
			visibilityIntro: "默认只勾选免费模型、DeepSeek 系列以及价格低于 DeepSeek 的模型；取消勾选即可在模型选择器中隐藏该模型。按当前登录账号分别保存，已在用该模型的会话不受影响。",
			visibilityStaleAccount: "登录账号已切换——本次修改未保存。",
			freeModel: "免费",
			badgeExclusiveFree: "独家限免",
			badgeNightFree: "夜间免费",
			badgeLimitedFree: "限时免费",
			badgeNightDiscount: "夜间折扣",
			badgeFreeNow: "限时免费",
			rate: "{rate} 积分/次",
			rateUnknown: "价格未知 — 刷新后更新",
			probeLabel: "推理等级",
			probeTooltipIdle: "检测 {model} 可用的推理档位",
			probeTooltipVerified: "已接受：{levels} · 点击可重新检测",
			probeTooltipNotValidating: "该模型接受任意档位参数，探测无法区分可用档位 · 点击可重新检测",
			probeTooltipRetry: "检测未完成 · 点击重试",
			probeBubbleBody: "发送探测请求以确认可用推理档位。可能消耗少量积分。",
			probeConfirmAction: "确认检测",
			probeNoteVerified: "已检测：{levels}",
			probeNoteNotValidating: "无法探测档位：上游不校验该参数 —— 这不等于该档位不被支持",
			probeNoteUnknown: "检测未完成",
			probeNoteDismiss: "知道了",
			probeHeading: "推理档位检测",
			probeResultNoLevels: "本次测试的档位均未被接受。",
			probeIntro: "部分模型具备思考能力，但没有声明可选档位。检测会发送少量真实请求，可能消耗积分。",
			probeConsentHint: "每次检测会向该模型发送探测请求，以确认可用推理档位，可能消耗少量积分。",
			probeStart: "开始检测",
			probeRedetect: "重新检测",
			probeRunning: "正在检测 {model}…",
			probeRunningGeneric: "正在检测…",
			probeClear: "清除已探测结果",
			probeCandidates: "可检测模型：{count} 个",
			probeConfirmBody: "向 {model} 发送探测请求，以确认可用推理档位。可能消耗少量积分。",
			cancel: "取消",
			probeResultVerified: "已验证接受的档位：{levels}",
			probeResultNotValidating: "上游不校验档位参数",
			probeResultUnknown: "检测未完成",
			probeDeclaredSuffix: "（目录声明 {levels}）",
			probeResultAt: "检测于 {time}",
			probeResultEmpty: "当前没有可检测的模型。",
			probeFailed: "检测失败：{message}",
			assistantHeading: "让 Agent 帮你处理",
			assistantIntro: "把下面这段请求发给你的 Agent，它会协助检查应用位置和启动配置。",
			assistantCopy: "复制给 Agent",
			assistantCopied: "已复制",
			assistantCopyFailed: "复制失败，请手动选择上方文字复制",
			assistantAfter: "Agent 处理完成后，回到这里重新检查；如果修改了 DSH 的启动环境，请先按指引重启 DSH。",
			assistantRecheck: "已处理，重新检查",
			assistantRechecking: "正在检查…",
			assistantPrompt: "DSH 的 dsh-workbuddy-connect 无法使用我的 {appName}：{failureSummary}。请帮我检查实际安装位置和已有路径配置，让插件能正确使用它，并验证恢复结果；如果需要修改 DSH 的启动环境或重启，请给我明确的操作步骤，不要只在当前 shell 临时设置环境变量。",
			assistNotFound: "没有找到可用的解密程序",
			assistAmbiguous: "找到了多个 WorkBuddy 副本，无法安全自动选择",
			assistIncomplete: "自动定位未能完成",
			assistPathInvalid: "指定的程序路径不可用",
			assistUnavailableCN: "当前平台尚未配置解密程序",
			assistUnavailableAI: "尚未配置 WorkBuddy AI 的解密程序",
			updateNoticeLabel: "WorkBuddy Connect 更新",
			newVersionAvailable: "发现新版本：{version}",
			versionSummary: "当前 {current} · 最新 {latest}",
			versionsBehind: "落后 {count} 个版本",
			versionsBehindUnknown: "版本差距暂时不可知",
			releasesHeading: "更新内容",
			releaseListUnavailable: "各版本的更新说明暂时不可用，请到 Release 页面查看。",
			releaseNotesUnavailable: "该版本的发布说明不可用。",
			copyForAgent: "复制给 Agent",
			agentPromptCopied: "已复制",
			agentPromptCopyFailed: "复制失败，请手动选中复制。",
			recheckAfterUpgrade: "升级完成后，重新检查",
			upgradeStillAvailable: "暂未检测到升级（仍是 {version}）。升级后请完全退出并重启 DSH 再检查。",
			dismissUpdate: "不再提醒",
			openReleasePage: "打开 Release 页面",
			checkingForUpdates: "检查中…",
			updateCheckUnavailable: "暂时无法获取更新信息，请稍后再试。",
			agentUpgradePrompt: "请打开 {repository}，查看最新版本，并按项目 README 把插件 dsh-workbuddy-connect 安装或更新到我当前使用的 DSH profile（不同 profile 的安装命令不同）。升级完成后请完全退出并重启 DSH。"
		};
		//#endregion
		//#region src/client/index.tsx
		/** Stable browser-plugin name. */
		const name = "dsh-workbuddy-connect-client";
		/**
		* The bundle's package name, which is also this half's configuration key.
		*
		* The Plugins page dispatches `plugins.bundle.config` by the bundle's package
		* name, so the key has to spell exactly what the profile installs.
		*/
		const BUNDLE_NAME = "dsh-workbuddy-connect";
		/**
		* Client services required by this browser half.
		*
		* DSH 0.1.2 removed `@deepseek-ai/dsh-client-runtime` (the package that used to
		* hold the browser `ClientContext` alias and the `slots` service), so the
		* services come from narrower packages: the `slots` registry lives in
		* `@deepseek-ai/dsh-client-ui-renderer` and `locale` in
		* `@deepseek-ai/dsh-client-locale`. Neither slot owner is named here on
		* purpose: `settings.plugin.item`'s declarer (`…-ui-settings-plugins`) is
		* absent from 0.1.6+ hosts and `plugins.bundle.config`'s declarer
		* (`…-ui-plugin-manager`) is absent from 0.1.5 hosts, and the seam choice is
		* made by slot-declaration lifetime, not by activation order — `ctx.slots.inject`
		* fires whenever the declaring package commits the slot, before or after this
		* fiber starts.
		*/
		const inject = [
			"slots",
			"locale",
			"remote",
			"remote.session"
		];
		/** Prefix every guarded client contribution's degradation logs with this. */
		const CLIENT_CONTRIBUTION_FAILED = "[dsh-workbuddy-connect] client contribution failed to load (host provider unaffected):";
		/** Disposer handed back when a deferred registration degraded: nothing to undo. */
		const NOOP_DISPOSER = () => {};
		/**
		* Run ONE browser-side contribution, degrading its failure to a `console.error`
		* instead of throwing into the DSH loader. Returns the contribution's own
		* value on success, or `undefined` when it degraded — the deferred slot
		* callbacks below substitute `NOOP_DISPOSER` for that, because the slot
		* runtime always expects a disposer back.
		*
		* Every contribution is guarded at BOTH boundaries where it can throw:
		*
		* 1. the eager `ctx.slots.inject(...)` / `ctx.inject(...)` call itself, which
		*    runs synchronously inside `apply()` — e.g. a slot-API shape break such as
		*    the rc.6→rc.7 `id`→`key` rename;
		* 2. the deferred callback, which the slot runtime invokes later — when the
		*    owner commits the slot's declaration, or when the injected services
		*    arrive — long after `apply()` has returned, where no enclosing try/catch
		*    could still catch it.
		*
		* The pair is what makes the contributions independent: a failure in one
		* settings seam, or in the probe control, leaves every other registration
		* intact. Guards are for THIS browser half only; the host half reports its own
		* errors through `ctx.logger`.
		*/
		function guardClientContribution(label, fn) {
			try {
				return fn();
			} catch (error) {
				console.error(`${CLIENT_CONTRIBUTION_FAILED} ${label}`, error);
				return;
			}
		}
		/**
		* Register the card copy and both settings-surface seams, one guarded
		* contribution at a time.
		*
		* A DSH slot-API breaking change degrades to a `console.error` per
		* contribution instead of throwing into the DSH loader and raising the red
		* "Failed to load plugins" banner; because each contribution carries its own
		* guard, one failing registration never takes the others with it (the old
		* settings cards survive a broken Plugins-page seam, and the probe control
		* survives either). The host provider keeps working throughout: the
		* `workbuddy` model channel is unaffected, and `dsh-workbuddy-connect status`
		* reports host health via the heartbeat file.
		*
		* The tests import this function directly (`tests/client-fallback.spec.ts`),
		* so its isolation semantics are pinned against the real entry — keep any
		* change to the guarded structure in sync with that spec.
		*/
		function apply(ctx) {
			const namespace = "settings.workbuddy";
			guardClientContribution("settings copy", () => {
				ctx.effect(() => ctx.locale.register(namespace, {
					zh,
					en
				}), "dsh-workbuddy-connect: settings copy");
			});
			const t = ctx.locale.bind(namespace);
			const updater = new WorkBuddyUpdateStore(WORKBUDDY_CONNECT_VERSION);
			guardClientContribution("update reminder lifecycle", () => {
				ctx.effect(() => {
					updater.refresh();
					return () => {
						updater.dispose();
					};
				}, "dsh-workbuddy-connect: update checker");
			});
			guardClientContribution("update reminder overlay", () => {
				ctx.slots.inject("shell.overlay", () => guardClientContribution("update reminder overlay", () => ctx.slots.register({
					name: "shell.overlay",
					id: "workbuddy-update",
					order: 40,
					locale: namespace,
					inject: () => ({
						t,
						updater
					})
				}, WorkBuddyUpdateOverlay)) ?? NOOP_DISPOSER);
			});
			for (const [index, variant] of CARD_VARIANTS.entries()) {
				const label = `settings.plugin.item card "${variant.id}"`;
				guardClientContribution(label, () => {
					ctx.slots.inject("settings.plugin.item", () => guardClientContribution(label, () => ctx.slots.register({
						name: "settings.plugin.item",
						key: variant.id,
						priority: 30 - index,
						inject: () => ({
							t,
							variant
						})
					}, WorkBuddyPluginCard)) ?? NOOP_DISPOSER);
				});
			}
			guardClientContribution("plugins.bundle.config page", () => {
				ctx.slots.inject("plugins.bundle.config", () => guardClientContribution("plugins.bundle.config page", () => ctx.slots.register({
					name: "plugins.bundle.config",
					key: "dsh-workbuddy-connect",
					locale: namespace
				}, WorkBuddyConfigPage)) ?? NOOP_DISPOSER);
			});
			guardClientContribution("conversation probe control", () => {
				ctx.inject(["modelDirectories"], (scope) => {
					guardClientContribution("conversation probe control", () => {
						scope.slots.inject("conversation.input.right", () => guardClientContribution("conversation probe control", () => scope.slots.register({
							name: "conversation.input.right",
							id: "workbuddy-probe",
							order: 10,
							inject: (sessionId) => ({
								directory: scope.modelDirectories.directoryFor(sessionId).store,
								t
							})
						}, WorkBuddyProbeControl)) ?? NOOP_DISPOSER);
					});
				});
			});
		}
		//#endregion
		exports.BUNDLE_NAME = BUNDLE_NAME;
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});
