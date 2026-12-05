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
