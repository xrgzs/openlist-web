import { createSignal, createUniqueId, For, Show } from 'solid-js'
import { cronJobCreate, cronJobUpdate, type CronJob, type CronJobField, type CronJobSave, type CronJobType } from '~/api/cronjob'
import { t } from '~/i18n'
import { Button } from '~/ui/Button'
import { Dialog, openModal } from '~/ui/Dialog'
import { InfoBar } from '~/ui/Feedback'
import { Select, Switch, TextInput } from '~/ui/Field'
import { toast } from '~/ui/Toast'
import { tm, tmAny, type ManageKey } from '~/pages/manage/i18n'
import { pickServerFolder } from '~/pages/manage/path'
import { cronToRow, defaultSpecRow, formatRunTime, nextRunTimes, normalizeSpec, rowToCron, specsProblem, type CronProblem, type SpecRow, type SpecRowKind } from './cron'

const PROBLEM_KEY: Record<CronProblem, ManageKey> = {
  empty: 'sync.cron_empty',
  fields: 'sync.cron_fields',
  chars: 'sync.cron_chars',
  range: 'sync.cron_range',
}

const KIND_KEY: Record<SpecRowKind, ManageKey> = {
  monthly: 'sync.kind_monthly',
  weekly: 'sync.kind_weekly',
  daily: 'sync.kind_daily',
  everyNHours: 'sync.kind_hours',
  everyN: 'sync.kind_minutes',
  custom: 'sync.kind_custom',
}

const KINDS: SpecRowKind[] = ['monthly', 'weekly', 'daily', 'everyNHours', 'everyN', 'custom']

/** Weekday names, 0 = Sunday … 6 = Saturday, as the old frontend labelled them. */
const DOW_KEY: ManageKey[] = ['sync.dow_sun', 'sync.dow_mon', 'sync.dow_tue', 'sync.dow_wed', 'sync.dow_thu', 'sync.dow_fri', 'sync.dow_sat']

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(n) ? Math.floor(n) : min))

/** The stored args as form strings: a switch keeps 'true'/'false', numbers their digits, everything else its text. */
function initialValues(fields: readonly CronJobField[], args: string): Record<string, string> {
  let stored: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(args || '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) stored = parsed as Record<string, unknown>
  } catch {
    // A job saved by hand with bad JSON still opens: its fields start at their defaults.
  }
  const out: Record<string, string> = {}
  for (const f of fields) {
    const v = stored[f.name]
    out[f.name] = v === undefined || v === null ? f.default || '' : String(v)
  }
  return out
}

function toArgs(fields: readonly CronJobField[], values: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of fields) {
    const v = values[f.name] ?? ''
    if (f.type === 'bool') out[f.name] = v === 'true'
    else if (f.type === 'number') out[f.name] = Number(v || 0)
    else out[f.name] = v
  }
  return out
}

const labelOf = (f: CronJobField) => tmAny(f.label_key) || f.name
const helpOf = (f: CronJobField) => tmAny(f.help_key)

/** Create or edit a scheduled task in `/@transfer/sync`; resolves true when something was saved. */
export function cronJobDialog(o: { job?: CronJob; types: readonly CronJobType[] }): Promise<boolean> {
  return openModal<boolean>((done) => {
    const job = o.job
    const first = o.types[0]
    const type = job?.type ?? first?.type ?? 'sync'
    const fields = () => o.types.find((x) => x.type === type)?.fields ?? []

    const [name, setName] = createSignal(job?.name ?? '')
    // The old frontend's editor: preset rows, one execution period each; the cron strings are what gets saved.
    const [rows, setRows] = createSignal<SpecRow[]>(job?.cron_specs?.length ? job.cron_specs.map(cronToRow) : [defaultSpecRow()])
    const specs = () => rows().map(rowToCron)
    const [preview, setPreview] = createSignal<number | null>(null)
    const [showRuns, setShowRuns] = createSignal(false)
    const [enabled, setEnabled] = createSignal(job?.enabled ?? true)
    const [values, setValues] = createSignal<Record<string, string>>(initialValues(fields(), job?.args ?? '{}'))
    const [error, setError] = createSignal('')
    const [busy, setBusy] = createSignal(false)
    const uid = createUniqueId()
    const fid = (k: string) => `${uid}-${k}`

    const setValue = (k: string, v: string) => setValues((prev) => ({ ...prev, [k]: v }))
    const patch = (i: number, part: Partial<SpecRow>) => {
      setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...part } : r)))
      setError('')
    }
    const addRow = () => setRows((prev) => [...prev, defaultSpecRow()])
    const removeRow = (i: number) => {
      setRows((prev) => prev.filter((_, j) => j !== i))
      setPreview((p) => (p === i ? null : p))
    }
    const runsOf = (spec: string) => nextRunTimes([spec], new Date(), 5)

    const submit = async () => {
      if (busy()) return
      setError('')
      const trimmed = specs().map(normalizeSpec).filter(Boolean)
      const problem = specsProblem(trimmed)
      if (problem) return setError(tm(PROBLEM_KEY[problem]))
      if (!name().trim()) return setError(tm('sync.field_required', { name: tm('sync.name') }))
      for (const f of fields()) {
        if (f.required && !String(values()[f.name] ?? '').trim()) {
          return setError(tm('sync.field_required', { name: labelOf(f) }))
        }
      }
      const save: CronJobSave = {
        name: name().trim(),
        type,
        cron_specs: trimmed,
        enabled: enabled(),
        args: toArgs(fields(), values()),
      }
      setBusy(true)
      const r = job ? await cronJobUpdate(job.id, save) : await cronJobCreate(save)
      setBusy(false)
      if (r.code !== 200) {
        setError(r.message || t('ops.failed'))
        return
      }
      toast.success(job ? tm('sync.saved_ok') : tm('sync.created_ok'))
      done(true)
    }

    return (
      <Dialog
        open
        width={620}
        title={job ? tm('sync.edit_title') : tm('sync.new')}
        onClose={() => done(false)}
        footer={
          <>
            <Button disabled={busy()} onClick={() => done(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" disabled={busy()} onClick={() => void submit()}>
              {t('common.ok')}
            </Button>
          </>
        }
      >
        <Show when={error()}>
          <div class="mg-alert-box mg-alert-danger">
            <InfoBar role="alert">{error()}</InfoBar>
          </div>
        </Show>

        <div class="dlg-row">
          <div class="dlg-label">
            <label for={fid('name')}>{tm('sync.name')}</label>
            <TextInput id={fid('name')} value={name()} onInput={(v) => { setName(v); setError('') }} />
          </div>
          <div class="dlg-label">
            <label for={fid('type')}>{tm('sync.type')}</label>
            <Select
              id={fid('type')}
              value={type}
              options={o.types.map((x) => ({ value: x.type, label: tmAny(x.label_key) || x.type }))}
              onChange={() => {}}
              disabled
            />
          </div>
        </div>

        <div class="dlg-label">
          <Switch checked={enabled()} onChange={setEnabled} label={tm('sync.enabled')} />
        </div>

        <div class="dlg-label">
          <label>{tm('sync.cron_specs')}</label>
          <div class="mg-cron-table">
            <For each={rows()}>
              {(row, i) => (
                <div class="mg-cron-row">
                  <Select
                    value={row.kind}
                    aria-label={tm('sync.cron_kind')}
                    options={KINDS.map((k) => ({ value: k, label: tm(KIND_KEY[k]) }))}
                    onChange={(v) => patch(i(), { kind: v as SpecRowKind })}
                  />
                  <div class="mg-cron-fields">
                    <Show when={row.kind === 'monthly'}>
                      <TextInput
                        value={String(row.day)}
                        inputmode="numeric"
                        aria-label={tm('sync.unit_day')}
                        onInput={(v) => patch(i(), { day: clamp(Number(v), 1, 31) })}
                      />
                      <span class="mg-cron-unit">{tm('sync.unit_day')}</span>
                    </Show>
                    <Show when={row.kind === 'weekly'}>
                      <Select
                        value={String(row.weekday)}
                        aria-label={tm('sync.unit_weekday')}
                        options={DOW_KEY.map((k, d) => ({ value: String(d), label: tm(k) }))}
                        onChange={(v) => patch(i(), { weekday: Number(v) })}
                      />
                    </Show>
                    <Show when={row.kind === 'everyNHours' || row.kind === 'everyN'}>
                      <TextInput
                        value={String(row.n)}
                        inputmode="numeric"
                        aria-label={row.kind === 'everyN' ? tm('sync.unit_minute') : tm('sync.unit_hour')}
                        onInput={(v) => patch(i(), { n: clamp(Number(v), 1, row.kind === 'everyN' ? 1440 : 24) })}
                      />
                      <span class="mg-cron-unit">{row.kind === 'everyN' ? tm('sync.unit_minute') : tm('sync.unit_hour')}</span>
                    </Show>
                    <Show when={row.kind === 'monthly' || row.kind === 'weekly' || row.kind === 'daily' || row.kind === 'everyNHours'}>
                      <TextInput
                        value={String(row.hour)}
                        inputmode="numeric"
                        aria-label={tm('sync.unit_hour')}
                        onInput={(v) => patch(i(), { hour: clamp(Number(v), 0, 23) })}
                      />
                      <span class="mg-cron-unit">{tm('sync.unit_hour')}</span>
                      <TextInput
                        value={String(row.minute)}
                        inputmode="numeric"
                        aria-label={tm('sync.unit_minute')}
                        onInput={(v) => patch(i(), { minute: clamp(Number(v), 0, 59) })}
                      />
                      <span class="mg-cron-unit">{tm('sync.unit_minute')}</span>
                    </Show>
                    <Show when={row.kind === 'custom'}>
                      <TextInput
                        value={row.expr}
                        mono
                        class="mg-cron-expr"
                        aria-label={tm('sync.cron_custom')}
                        placeholder="*/10 * * * *"
                        onInput={(v) => patch(i(), { expr: v })}
                      />
                    </Show>
                  </div>
                  <Button
                    aria-expanded={preview() === i()}
                    onClick={() => setPreview((p) => (p === i() ? null : i()))}
                  >
                    {tm('sync.cron_preview')}
                  </Button>
                  <Button disabled={rows().length === 1} onClick={() => removeRow(i())}>
                    {tm('mg.delete')}
                  </Button>
                  <Show when={preview() === i()}>
                    <div class="mg-cron-preview">
                      <div class="mg-cron-spec">{rowToCron(row) || '—'}</div>
                      <Show
                        when={runsOf(rowToCron(row)).length}
                        fallback={<div class="mg-muted">{tm('sync.cron_no_runs')}</div>}
                      >
                        <For each={runsOf(rowToCron(row))}>
                          {(time) => <div class="mg-cron-run">{formatRunTime(time)}</div>}
                        </For>
                      </Show>
                    </div>
                  </Show>
                </div>
              )}
            </For>
          </div>
          <div class="mg-row mg-sync-spec-acts">
            <Button icon="plus" onClick={addRow}>
              {tm('sync.cron_add')}
            </Button>
            <Button
              aria-expanded={showRuns()}
              onClick={() => setShowRuns((v) => !v)}
            >
              {tm('sync.cron_next_runs')}
            </Button>
          </div>
          <Show when={showRuns()}>
            <div class="mg-cron-preview">
              <Show
                when={nextRunTimes(specs(), new Date(), 5).length}
                fallback={<div class="mg-muted">{tm('sync.cron_no_runs')}</div>}
              >
                <For each={nextRunTimes(specs(), new Date(), 5)}>
                  {(time) => <div class="mg-cron-run">{formatRunTime(time)}</div>}
                </For>
              </Show>
            </div>
          </Show>
          <div class="dlg-note">{tm('sync.cron_hint')}</div>
        </div>

        <div class="mg-sync-args">
          <div class="mg-sync-args-head">{tm('sync.args')}</div>
          <For each={fields()}>
            {(f) => (
              <div class="dlg-label">
                <label for={fid(f.name)}>{f.required ? `${labelOf(f)} *` : labelOf(f)}</label>
                <Show
                  when={f.type === 'bool'}
                  fallback={
                    <Show
                      when={f.type === 'path'}
                      fallback={
                        <Show
                          when={f.type === 'text'}
                          fallback={
                            <TextInput
                              id={fid(f.name)}
                              value={values()[f.name] ?? ''}
                              inputmode={f.type === 'number' ? 'numeric' : undefined}
                              onInput={(v) => { setValue(f.name, v); setError('') }}
                            />
                          }
                        >
                          <textarea
                            id={fid(f.name)}
                            class="input"
                            rows={3}
                            value={values()[f.name] ?? ''}
                            onInput={(e) => { setValue(f.name, e.currentTarget.value); setError('') }}
                          />
                        </Show>
                      }
                    >
                      <div class="mg-row">
                        <TextInput
                          id={fid(f.name)}
                          value={values()[f.name] ?? ''}
                          mono
                          placeholder="/"
                          onInput={(v) => { setValue(f.name, v); setError('') }}
                        />
                        <Button
                          onClick={async () => {
                            const picked = await pickServerFolder({
                              title: labelOf(f),
                              initial: values()[f.name] || '/',
                              base: '/',
                            })
                            if (picked) setValue(f.name, picked)
                          }}
                        >
                          {tm('sync.pick_folder')}
                        </Button>
                      </div>
                    </Show>
                  }
                >
                  <Switch
                    checked={values()[f.name] === 'true'}
                    onChange={(on) => setValue(f.name, on ? 'true' : 'false')}
                    label={labelOf(f)}
                  />
                </Show>
                <Show when={helpOf(f)}>
                  <div class="dlg-note">{helpOf(f)}</div>
                </Show>
              </div>
            )}
          </For>
        </div>
      </Dialog>
    )
  })
}
