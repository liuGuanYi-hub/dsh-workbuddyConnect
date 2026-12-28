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

import { normalizeCredits } from './upstream.ts'
import type { WorkBuddyModelInfo } from './catalog.ts'

/** The subset of a catalog row this policy reads. */
export type WorkBuddyRatedModel = Pick<WorkBuddyModelInfo, 'id' | 'name' | 'billing'>

/**
 * Parse a model's credits multiplier into a number.
 *
 * Accepts the display spellings the catalog uses (`x0.11`, `x0.11 credits`,
 * `0.11`) and returns `undefined` when no finite number can be read, so an
 * absent or malformed rate is never mistaken for free.
 */
export function modelCreditsRate(model: Pick<WorkBuddyModelInfo, 'billing'>): number | undefined {
  const normalized = normalizeCredits(model.billing?.credits)
  if (normalized === undefined) return undefined
  const match = /^x?\s*(\d+(?:\.\d+)?)$/iu.exec(normalized)
  if (match === null) return undefined
  const value = Number(match[1])
  return Number.isFinite(value) ? value : undefined
}

/**
 * Known paid DeepSeek rate used when the international catalog carries no
 * priced DeepSeek row of its own: both endpoints price DeepSeek-V4.1-Flash at
 * `x0.11` (fork.11 note). The CN variant keeps failing open in that case.
 */
export const FALLBACK_DEEPSEEK_REFERENCE_RATE = 0.11

/** Whether a model belongs to the DeepSeek family (by id or display name). */
export function isDeepSeekModel(model: Pick<WorkBuddyModelInfo, 'id' | 'name'>): boolean {
  return /deepseek/iu.test(model.id) || /deepseek/iu.test(model.name)
}

/** Whether a model costs nothing right now (flagged free or rated `x0.00`). */
export function isFreeModel(model: Pick<WorkBuddyModelInfo, 'billing'>): boolean {
  if (model.billing?.free === true) return true
  const rate = modelCreditsRate(model)
  return rate !== undefined && rate <= 0
}

/**
 * The price a model must beat to count as "cheaper than DeepSeek": the lowest
 * positive rate among the catalog's DeepSeek models, or `undefined` when the
 * catalog has no priced DeepSeek row to anchor the comparison.
 */
export function deepSeekReferenceRate(models: readonly WorkBuddyRatedModel[]): number | undefined {
  const rates = models
    .filter(isDeepSeekModel)
    .map(modelCreditsRate)
    .filter((rate): rate is number => rate !== undefined && rate > 0)
  return rates.length === 0 ? undefined : Math.min(...rates)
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
export function defaultHiddenModelIds(
  models: readonly WorkBuddyRatedModel[],
  fallbackReferenceRate?: number,
): string[] {
  const reference = deepSeekReferenceRate(models) ?? fallbackReferenceRate
  if (reference === undefined) return []
  return models
    .filter(model => {
      if (isFreeModel(model) || isDeepSeekModel(model)) return false
      const rate = modelCreditsRate(model)
      if (rate === undefined) return true
      return rate >= reference
    })
    .map(model => model.id)
}
