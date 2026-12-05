import { describe, expect, it } from 'vitest'
import { cronToRow, defaultSpecRow, formatRunTime, nextRunTimes, normalizeSpec, rowToCron, specProblem, specsProblem } from '~/pages/transfer/sync/cron'

describe('cron specs', () => {
  it('normalizes the way the server parses', () => {
    expect(normalizeSpec('  0   3 *  * * ')).toBe('0 3 * * *')
    expect(normalizeSpec('')).toBe('')
  })

  it('accepts the usual five-field expressions', () => {
    for (const s of ['0 * * * *', '0 3 * * *', '*/15 * * * *', '0 0 1,15 * *', '30 1-5 * * 1-5', '0 0 * * 7']) {
      expect(specProblem(s)).toBeNull()
    }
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

describe('cron preset rows (the editor the old frontend had)', () => {
  it('turns each preset into the expression the server reads', () => {
    expect(rowToCron({ ...defaultSpecRow(), kind: 'monthly', day: 5, hour: 3, minute: 0 })).toBe('0 3 5 * *')
    expect(rowToCron({ ...defaultSpecRow(), kind: 'weekly', weekday: 1, hour: 3, minute: 15 })).toBe('15 3 * * 1')
    expect(rowToCron({ ...defaultSpecRow(), kind: 'daily', hour: 3, minute: 30 })).toBe('30 3 * * *')
    expect(rowToCron({ ...defaultSpecRow(), kind: 'everyNHours', n: 6, minute: 10 })).toBe('10 */6 * * *')
    expect(rowToCron({ ...defaultSpecRow(), kind: 'everyN', n: 30 })).toBe('*/30 * * * *')
    expect(rowToCron({ ...defaultSpecRow(), kind: 'custom', expr: ' 5 4 * * 1-5 ' })).toBe('5 4 * * 1-5')
  })

  it('reads an expression back into the row it came from, and keeps anything else as custom', () => {
    expect(cronToRow('0 3 5 * *')).toMatchObject({ kind: 'monthly', day: 5, hour: 3, minute: 0 })
    expect(cronToRow('15 3 * * 1')).toMatchObject({ kind: 'weekly', weekday: 1, hour: 3, minute: 15 })
    expect(cronToRow('30 3 * * *')).toMatchObject({ kind: 'daily', hour: 3, minute: 30 })
    expect(cronToRow('10 */6 * * *')).toMatchObject({ kind: 'everyNHours', n: 6, minute: 10 })
    expect(cronToRow('*/30 * * * *')).toMatchObject({ kind: 'everyN', n: 30 })
    expect(cronToRow('0 0 * * 7')).toMatchObject({ kind: 'weekly', weekday: 0 }) // Sunday written as 7
    expect(cronToRow('5 4 * * 1-5')).toMatchObject({ kind: 'custom', expr: '5 4 * * 1-5' })
    expect(cronToRow('0 3 * *')).toMatchObject({ kind: 'custom' })
  })

  it('round-trips every preset it writes', () => {
    const rows = [
      { ...defaultSpecRow(), kind: 'monthly' as const, day: 31, hour: 23, minute: 59 },
      { ...defaultSpecRow(), kind: 'weekly' as const, weekday: 6, hour: 0, minute: 0 },
      { ...defaultSpecRow(), kind: 'daily' as const, hour: 12, minute: 5 },
      { ...defaultSpecRow(), kind: 'everyNHours' as const, n: 1, minute: 0 },
      { ...defaultSpecRow(), kind: 'everyN' as const, n: 1440 },
    ]
    for (const row of rows) expect(cronToRow(rowToCron(row))).toEqual(row)
  })

  it('previews the next five runs, soonest first and without duplicates', () => {
    const after = new Date(2026, 11, 6, 10, 0, 0) // 2026-12-06 10:00
    expect(nextRunTimes(['0 3 * * *'], after, 3).map(formatRunTime)).toEqual([
      '2026-12-07 03:00',
      '2026-12-08 03:00',
      '2026-12-09 03:00',
    ])
    expect(nextRunTimes(['*/30 * * * *', '0 3 * * *'], after, 3).map(formatRunTime)).toEqual([
      '2026-12-06 10:30',
      '2026-12-06 11:00',
      '2026-12-06 11:30',
    ])
    const monday = new Date(2026, 11, 7, 12, 0, 0) // a Monday
    expect(nextRunTimes(['0 3 * * 1'], monday, 2).map(formatRunTime)).toEqual(['2026-12-14 03:00', '2026-12-21 03:00'])
    expect(nextRunTimes(['0 0 29 2 *'], new Date(2026, 2, 1), 1).map(formatRunTime)).toEqual(['2028-02-29 00:00'])
    expect(nextRunTimes(['nope'], after, 5)).toEqual([])
  })
})
