/**
 * The little cron knowledge the sync page needs: the server validates every expression (and returns its own message),
 * so this only catches obvious typos early and offers the usual schedules.
 */
export const CRON_PRESETS = [
  { id: 'hourly', spec: '0 * * * *' },
  { id: 'daily', spec: '0 3 * * *' },
  { id: 'weekly', spec: '0 3 * * 1' },
  { id: 'monthly', spec: '0 3 1 * *' },
] as const

export type CronProblem = 'empty' | 'fields' | 'chars' | 'range'

/** `spec` trimmed with runs of spaces collapsed, the way the server parses it. */
export function normalizeSpec(spec: string): string {
  return spec.trim().split(/\s+/).filter(Boolean).join(' ')
}

const FIELD_RE = /^(\*|[0-9*/,\-]+)$/

/**
 * Why `spec` is not a five-field cron expression, or null. `min`/`max` are given per field: minute 0-59, hour 0-23,
 * day 1-31, month 1-12, weekday 0-6 (7 also means Sunday on the server).
 */
export function specProblem(spec: string): CronProblem | null {
  const s = normalizeSpec(spec)
  if (!s) return 'empty'
  const parts = s.split(' ')
  if (parts.length !== 5) return 'fields'
  if (!parts.every((p) => FIELD_RE.test(p))) return 'chars'
  const bounds = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 7],
  ] as const
  for (let i = 0; i < 5; i++) {
    const [min, max] = bounds[i]!
    for (const num of parts[i]!.match(/\d+/g) ?? []) {
      const n = Number(num)
      if (n < min || n > max) return 'range'
    }
  }
  return null
}

/** Whether every expression is usable; an empty list is not (the server requires at least one). */
export function specsProblem(specs: readonly string[]): CronProblem | null {
  if (specs.length === 0) return 'empty'
  for (const s of specs) {
    const p = specProblem(s)
    if (p) return p
  }
  return null
}

/* ---- the preset rows the old frontend offered, and the run-time preview built on them ---- */

export type SpecRowKind = 'monthly' | 'weekly' | 'daily' | 'everyNHours' | 'everyN' | 'custom'

export interface SpecRow {
  kind: SpecRowKind
  /** monthly: day of the month, 1-31. */
  day: number
  /** weekly: 0 = Sunday … 6 = Saturday. */
  weekday: number
  hour: number
  minute: number
  /** everyN: minutes between runs; everyNHours: hours between runs. */
  n: number
  /** custom: the expression as typed. */
  expr: string
}

export const defaultSpecRow = (): SpecRow => ({ kind: 'everyN', day: 1, weekday: 1, hour: 0, minute: 0, n: 30, expr: '' })

/** A preset row as a cron expression (minutes first, as the server reads them). */
export function rowToCron(row: SpecRow): string {
  switch (row.kind) {
    case 'monthly': return `${row.minute} ${row.hour} ${row.day} * *`
    case 'weekly': return `${row.minute} ${row.hour} * * ${row.weekday}`
    case 'daily': return `${row.minute} ${row.hour} * * *`
    case 'everyNHours': return `${row.minute} */${row.n} * * *`
    case 'everyN': return `*/${row.n} * * * *`
    default: return row.expr.trim()
  }
}

/** The row an expression came from: a preset when it matches one exactly, otherwise a custom row holding it. */
export function cronToRow(spec: string): SpecRow {
  const fields = spec.trim().split(/\s+/)
  const single = (f: string | undefined) => (f !== undefined && /^\d+$/.test(f) ? Number(f) : null)
  const stepOf = (f: string) => (f.startsWith('*/') ? Number(f.slice(2)) : null)
  if (fields.length === 5) {
    const [minuteField, hourField, dom, month, dow] = fields as [string, string, string, string, string]
    const m = single(minuteField)
    const h = single(hourField)
    const d = single(dom)
    const w = single(dow)
    const minuteStep = stepOf(minuteField)
    const hourStep = stepOf(hourField)
    if (minuteStep !== null && minuteStep > 0 && hourField === '*' && dom === '*' && month === '*' && dow === '*') {
      return { ...defaultSpecRow(), kind: 'everyN', n: minuteStep }
    }
    if (m !== null && hourStep !== null && hourStep > 0 && dom === '*' && month === '*' && dow === '*') {
      return { ...defaultSpecRow(), kind: 'everyNHours', n: hourStep, minute: m }
    }
    if (m !== null && h !== null && dom === '*' && month === '*' && dow === '*') {
      return { ...defaultSpecRow(), kind: 'daily', hour: h, minute: m }
    }
    if (m !== null && h !== null && d !== null && month === '*' && dow === '*') {
      return { ...defaultSpecRow(), kind: 'monthly', day: d, hour: h, minute: m }
    }
    if (m !== null && h !== null && dom === '*' && month === '*' && w !== null) {
      return { ...defaultSpecRow(), kind: 'weekly', weekday: w === 7 ? 0 : w, hour: h, minute: m }
    }
  }
  return { ...defaultSpecRow(), kind: 'custom', expr: spec.trim() }
}

interface CronField {
  values: Set<number>
  /** Set when the field starts with `*`: that is how the server tells a wildcard from a list that covers everything. */
  wildcard: boolean
}

interface ParsedSpec {
  minute: CronField
  hour: CronField
  dom: CronField
  month: CronField
  dow: CronField
}

const MAX_SEARCH_MINUTES = (8 * 366 + 1) * 24 * 60 // the rarest legal rule is 29 February: up to 8 years apart

function parseField(field: string, min: number, max: number): CronField | null {
  const values = new Set<number>()
  for (const part of field.split(',')) {
    if (!part) return null
    const slash = part.indexOf('/')
    const expr = slash >= 0 ? part.slice(0, slash) : part
    const stepText = slash >= 0 ? part.slice(slash + 1) : ''
    let low: number
    let high: number
    if (expr === '*' || expr === '?') {
      low = min
      high = max
    } else if (expr.includes('-')) {
      const [a, b] = expr.split('-').map(Number) as [number, number]
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < min || b > max || a > b) return null
      low = a
      high = b
    } else {
      const v = Number(expr)
      if (!Number.isInteger(v) || v < min || v > max) return null
      low = v
      high = v
    }
    let step = 1
    if (stepText) {
      step = Number(stepText)
      if (!Number.isInteger(step) || step <= 0) return null
    }
    for (let v = low; v <= high; v += step) values.add(v)
  }
  if (!values.size) return null
  return { values, wildcard: field.startsWith('*') }
}

export function parseSpec(spec: string): ParsedSpec | null {
  const fields = spec.trim().split(/\s+/)
  if (fields.length !== 5) return null
  const minute = parseField(fields[0]!, 0, 59)
  const hour = parseField(fields[1]!, 0, 23)
  const dom = parseField(fields[2]!, 1, 31)
  const month = parseField(fields[3]!, 1, 12)
  const dow = parseField(fields[4]!, 0, 7)
  if (!minute || !hour || !dom || !month || !dow) return null
  if (dow.values.has(7)) {
    dow.values.add(0)
    dow.values.delete(7)
  }
  return { minute, hour, dom, month, dow }
}

function matchesSpec(p: ParsedSpec, t: Date): boolean {
  // As on the server: a restricted day-of-month and weekday are OR-ed, but a wildcard side leaves only the other one.
  const day = p.dom.wildcard || p.dow.wildcard
    ? p.dom.values.has(t.getDate()) && p.dow.values.has(t.getDay())
    : p.dom.values.has(t.getDate()) || p.dow.values.has(t.getDay())
  return p.minute.values.has(t.getMinutes()) && p.hour.values.has(t.getHours()) && p.month.values.has(t.getMonth() + 1) && day
}

function nextAfter(p: ParsedSpec, after: Date): Date | null {
  const next = new Date(after)
  next.setSeconds(0, 0)
  next.setMinutes(next.getMinutes() + 1)
  for (let i = 0; i < MAX_SEARCH_MINUTES; i++) {
    if (matchesSpec(p, next)) return next
    next.setMinutes(next.getMinutes() + 1)
  }
  return null
}

/** The next `count` runs of any of `specs` after `after`, soonest first and without duplicates. */
export function nextRunTimes(specs: readonly string[], after: Date, count: number): Date[] {
  const parsed: ParsedSpec[] = []
  for (const s of specs) {
    const p = parseSpec(s)
    if (p) parsed.push(p)
  }
  const out: Date[] = []
  const seen = new Set<number>()
  let cursor = after
  while (out.length < count) {
    let best: Date | null = null
    for (const p of parsed) {
      const next = nextAfter(p, cursor)
      if (next && (!best || next.getTime() < best.getTime())) best = next
    }
    if (!best) break
    if (!seen.has(best.getTime())) {
      seen.add(best.getTime())
      out.push(best)
    }
    cursor = best
  }
  return out
}

/** `2026-09-15 15:49`, the way the old frontend showed a run time. */
export function formatRunTime(date: Date): string {
  const two = (v: number) => (v < 10 ? `0${v}` : `${v}`)
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`
}
