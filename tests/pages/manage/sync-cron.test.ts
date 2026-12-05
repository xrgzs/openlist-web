import { describe, expect, it } from 'vitest'
import { CRON_PRESETS, normalizeSpec, specProblem, specsProblem } from '~/pages/transfer/sync/cron'

describe('cron specs', () => {
  it('normalizes the way the server parses', () => {
    expect(normalizeSpec('  0   3 *  * * ')).toBe('0 3 * * *')
    expect(normalizeSpec('')).toBe('')
  })

  it('accepts the usual five-field expressions', () => {
    for (const s of ['0 * * * *', '0 3 * * *', '*/15 * * * *', '0 0 1,15 * *', '30 1-5 * * 1-5', '0 0 * * 7']) {
      expect(specProblem(s)).toBeNull()
    }
    for (const p of CRON_PRESETS) expect(specProblem(p.spec)).toBeNull()
  })

  it('says what is wrong', () => {
    expect(specProblem('')).toBe('empty')
    expect(specProblem('   ')).toBe('empty')
    expect(specProblem('0 3 * *')).toBe('fields')
    expect(specProblem('0 3 * * * *')).toBe('fields')
    expect(specProblem('0 3 * * MON')).toBe('chars')
    expect(specProblem('0 3 * * ?')).toBe('chars')
    expect(specProblem('60 * * * *')).toBe('range')
    expect(specProblem('0 24 * * *')).toBe('range')
    expect(specProblem('0 0 0 * *')).toBe('range')
    expect(specProblem('0 0 * 13 *')).toBe('range')
    expect(specProblem('0 0 * * 8')).toBe('range')
  })

  it('needs at least one expression and every one valid', () => {
    expect(specsProblem([])).toBe('empty')
    expect(specsProblem(['0 3 * * *'])).toBeNull()
    expect(specsProblem(['0 3 * * *', '0 4 * * *'])).toBeNull()
    expect(specsProblem(['0 3 * * *', 'nope'])).toBe('fields')
    expect(specsProblem(['0 3 * * *', ''])).toBe('empty')
  })
})
