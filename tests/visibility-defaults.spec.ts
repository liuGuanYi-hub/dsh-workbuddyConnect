import { describe, expect, it } from 'vitest'
import type { WorkBuddyModelInfo } from '../src/catalog.ts'
import { FALLBACK_WORKBUDDY_AI_MODELS, FALLBACK_WORKBUDDY_MODELS } from '../src/catalog.ts'
import {
  FALLBACK_DEEPSEEK_REFERENCE_RATE,
  deepSeekReferenceRate,
  defaultHiddenModelIds,
  isDeepSeekModel,
  isFreeModel,
  modelCreditsRate,
} from '../src/visibility-defaults.ts'

/**
 * Default visibility policy: a fresh account should only see free models,
 * DeepSeek models, and models priced below DeepSeek — not the whole catalog.
 */

function model(id: string, name: string, billing?: WorkBuddyModelInfo['billing']): WorkBuddyModelInfo {
  return { id, name, contextWindow: 1_000, maxTokens: 1_000, supportsImages: true, ...billing === undefined ? {} : { billing } }
}

const CATALOG: readonly WorkBuddyModelInfo[] = [
  model('free-promo', 'Free Promo', { credits: 'x0.00 credits', badges: ['限时免费'], free: true }),
  model('deepseek-v4.1-flash', 'DeepSeek-V4.1-Flash', { credits: 'x0.11 credits', free: false }),
  model('deepseek-v4-pro', 'DeepSeek-V4-Pro', { credits: 'x0.51 credits', free: false }),
  model('cheap-paid', 'Cheap Paid', { credits: 'x0.03 credits', free: false }),
  model('cheaper-flash', 'Cheaper Flash', { credits: 'x0.10', free: false }),
  model('same-price', 'Same Price', { credits: 'x0.11 credits', free: false }),
  model('expensive', 'Expensive', { credits: 'x0.79 credits', free: false }),
  model('unknown-rate', 'Unknown Rate', { free: false, rateUnknown: true }),
]

describe('credits-rate parsing', () => {
  it('reads both catalog spellings and ignores missing or malformed values', () => {
    expect(modelCreditsRate(model('a', 'A', { credits: 'x0.11 credits', free: false }))).toBe(0.11)
    expect(modelCreditsRate(model('b', 'B', { credits: 'x0.10', free: false }))).toBe(0.1)
    expect(modelCreditsRate(model('c', 'C', { credits: '0.07', free: false }))).toBe(0.07)
    expect(modelCreditsRate(model('d', 'D', { free: false }))).toBeUndefined()
    expect(modelCreditsRate(model('e', 'E', { credits: 'credits', free: false }))).toBeUndefined()
    expect(modelCreditsRate(model('f', 'F', { credits: 'xN/A', free: false }))).toBeUndefined()
    expect(modelCreditsRate(model('g', 'G'))).toBeUndefined()
  })

  it('treats a free flag or a zero rate as free, never an unreadable rate', () => {
    expect(isFreeModel(model('a', 'A', { free: true }))).toBe(true)
    expect(isFreeModel(model('b', 'B', { credits: 'x0.00 credits', free: false }))).toBe(true)
    expect(isFreeModel(model('c', 'C', { free: false, rateUnknown: true }))).toBe(false)
    expect(isFreeModel(model('d', 'D', { credits: 'x0.01', free: false }))).toBe(false)
  })

  it('recognises DeepSeek by id or display name, case-insensitively', () => {
    expect(isDeepSeekModel(model('deepseek-v4.1-flash', 'DeepSeek-V4.1-Flash'))).toBe(true)
    expect(isDeepSeekModel(model('deepseek-v4.1-flash-sg', 'DeepSeek-V4.1-Flash'))).toBe(true)
    expect(isDeepSeekModel(model('some-id', 'Deepseek V4'))).toBe(true)
    expect(isDeepSeekModel(model('glm-5.3', 'GLM-5.3'))).toBe(false)
  })
})

describe('default hidden models', () => {
  it('keeps free, DeepSeek, and strictly cheaper models; hides the rest', () => {
    const hidden = defaultHiddenModelIds(CATALOG)
    expect(hidden).toEqual(['same-price', 'expensive', 'unknown-rate'])
    expect(hidden).not.toContain('free-promo')
    expect(hidden).not.toContain('deepseek-v4.1-flash')
    expect(hidden).not.toContain('deepseek-v4-pro')
    expect(hidden).not.toContain('cheap-paid')
    expect(hidden).not.toContain('cheaper-flash')
  })

  it('uses the lowest paid DeepSeek rate as the reference', () => {
    expect(deepSeekReferenceRate(CATALOG)).toBe(0.11)
    expect(deepSeekReferenceRate([
      model('deepseek-a', 'DeepSeek A', { credits: 'x0.30', free: false }),
      model('deepseek-b', 'DeepSeek B', { credits: 'x0.20', free: false }),
      model('deepseek-free', 'DeepSeek Free', { credits: 'x0.00', free: true }),
    ])).toBe(0.2)
  })

  it('fails open when the catalog has no priced DeepSeek model', () => {
    expect(deepSeekReferenceRate([model('glm-5.3', 'GLM-5.3', { credits: 'x0.79', free: false })])).toBeUndefined()
    expect(defaultHiddenModelIds([
      model('glm-5.3', 'GLM-5.3', { credits: 'x0.79', free: false }),
      model('mystery', 'Mystery', { free: false }),
    ])).toEqual([])
    // An unpriced catalog (such as a price-less test fixture) hides nothing.
    expect(defaultHiddenModelIds([
      model('live-model', 'Live Model', { free: false }),
      model('other-model', 'Other Model'),
    ])).toEqual([])
  })

  it('keeps a free DeepSeek model visible even when no paid reference exists', () => {
    // No paid reference means the policy fails open anyway; this pins the
    // free/DeepSeek exemption independently of the reference check.
    expect(defaultHiddenModelIds([
      model('deepseek-free', 'DeepSeek Free', { credits: 'x0.00', free: true }),
      model('free-other', 'Free Other', { credits: 'x0.00', free: true }),
    ])).toEqual([])
  })

  it('works on the built-in CN fallback roster', () => {
    const hidden = defaultHiddenModelIds(FALLBACK_WORKBUDDY_MODELS)
    // Free: hy3, step-5-preview. DeepSeek: both. Cheaper than x0.11: hy3-x
    // (x0.05), glm-5.3-flash (x0.06), space-bunny (x0.08).
    const visible = FALLBACK_WORKBUDDY_MODELS.map(entry => entry.id).filter(id => !hidden.includes(id))
    expect(visible).toEqual([
      'hy3',
      'hy3-x',
      'step-5-preview',
      'space-bunny',
      'deepseek-v4.1-flash',
      'glm-5.3-flash',
      'deepseek-v4-pro',
    ])
    expect(hidden).toContain('glm-5.3')
    expect(hidden).toContain('kimi-k3-2')
  })

  it('uses the international fallback reference when a live catalog has no priced DeepSeek row', () => {
    // During an international promotion the server writes the discounted price
    // into the rate field; the original becomes unknown, so the live catalog
    // can lack a DeepSeek reference. The international variant passes 0.11 and
    // keeps the default rule instead of showing everything.
    const unpricedLive = [
      model('deepseek-v4.1-flash', 'DeepSeek-V4.1-Flash', { free: false, rateUnknown: true }),
      model('gpt-5.6-luna', 'GPT-5.6-Luna', { credits: 'x0.14', free: false }),
      model('glm-5.3', 'GLM-5.3', { credits: 'x0.79', free: false }),
      model('promo-free', 'Promo Free', { credits: 'x0.00', free: true }),
    ]
    expect(FALLBACK_DEEPSEEK_REFERENCE_RATE).toBe(0.11)
    expect(defaultHiddenModelIds(unpricedLive)).toEqual([])
    const hidden = defaultHiddenModelIds(unpricedLive, FALLBACK_DEEPSEEK_REFERENCE_RATE)
    // DeepSeek rows stay exempt even when unpriced; other unpriced rows hide.
    expect(hidden).toEqual(['gpt-5.6-luna', 'glm-5.3'])
  })

  it('applies the same default policy to the built-in international fallback roster', () => {
    // The international DeepSeek row is priced x0.11 (matching the CN roster).
    // No international row is free or cheaper than x0.11, so only DeepSeek
    // starts checked; every other model (including rows whose price is
    // unknown) starts unchecked.
    expect(deepSeekReferenceRate(FALLBACK_WORKBUDDY_AI_MODELS)).toBe(0.11)
    const hidden = defaultHiddenModelIds(FALLBACK_WORKBUDDY_AI_MODELS)
    const visible = FALLBACK_WORKBUDDY_AI_MODELS.map(entry => entry.id).filter(id => !hidden.includes(id))
    expect(visible).toEqual(['deepseek-v4.1-flash'])
    expect(hidden).toContain('hy4-preview-f')
    expect(hidden).toContain('hy3')
    expect(hidden).toContain('default-model')
    expect(hidden).toContain('gpt-6-astra')
    expect(hidden).toContain('gpt-5.6-luna')
  })
})
