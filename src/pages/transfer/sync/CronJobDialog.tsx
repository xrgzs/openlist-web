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
import { CRON_PRESETS, normalizeSpec, specsProblem, type CronProblem } from './cron'

const PROBLEM_KEY: Record<CronProblem, ManageKey> = {
  empty: 'sync.cron_empty',
  fields: 'sync.cron_fields',
  chars: 'sync.cron_chars',
  range: 'sync.cron_range',
}

const PRESET_KEY: Record<(typeof CRON_PRESETS)[number]['id'], ManageKey> = {
  hourly: 'sync.cron_preset_hourly',
  daily: 'sync.cron_preset_daily',
  weekly: 'sync.cron_preset_weekly',
  monthly: 'sync.cron_preset_monthly',
}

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

/** Create or edit a scheduled job in `/@manage/sync`; resolves true when something was saved. */
export function cronJobDialog(o: { job?: CronJob; types: readonly CronJobType[] }): Promise<boolean> {
  return openModal<boolean>((done) => {
    const job = o.job
    const first = o.types[0]
    const type = job?.type ?? first?.type ?? 'sync'
    const fields = () => o.types.find((x) => x.type === type)?.fields ?? []

    const [name, setName] = createSignal(job?.name ?? '')
    const [specs, setSpecs] = createSignal<string[]>(job?.cron_specs?.length ? [...job.cron_specs] : ['0 3 * * *'])
    const [enabled, setEnabled] = createSignal(job?.enabled ?? true)
    const [values, setValues] = createSignal<Record<string, string>>(initialValues(fields(), job?.args ?? '{}'))
    const [error, setError] = createSignal('')
    const [busy, setBusy] = createSignal(false)
    const uid = createUniqueId()
    const fid = (k: string) => `${uid}-${k}`

    const setValue = (k: string, v: string) => setValues((prev) => ({ ...prev, [k]: v }))
    const setSpec = (i: number, v: string) => setSpecs((prev) => prev.map((s, j) => (j === i ? v : s)))
    const addSpec = () => setSpecs((prev) => [...prev, ''])
    const removeSpec = (i: number) => setSpecs((prev) => prev.filter((_, j) => j !== i))
    const addPreset = (spec: string) => setSpecs((prev) => (prev.includes(spec) ? prev : [...prev.filter((s) => s.trim()), spec]))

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
          <Show when={o.types.length > 1}>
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
          </Show>
        </div>

        <div class="dlg-label">
          <Switch checked={enabled()} onChange={setEnabled} label={tm('sync.enabled')} />
        </div>

        <div class="dlg-label">
          <label>{tm('sync.cron_specs')}</label>
          <div class="mg-sync-specs">
            <For each={specs()}>
              {(s, i) => (
                <div class="mg-row">
                  <TextInput
                    value={s}
                    mono
                    aria-label={tm('sync.cron_specs')}
                    placeholder="0 3 * * *"
                    onInput={(v) => { setSpec(i(), v); setError('') }}
                  />
                  <Button disabled={specs().length === 1} onClick={() => removeSpec(i())}>
                    {tm('mg.delete')}
                  </Button>
                </div>
              )}
            </For>
          </div>
          <div class="mg-row mg-sync-spec-acts">
            <Button icon="plus" onClick={addSpec}>
              {tm('sync.cron_add')}
            </Button>
            <For each={CRON_PRESETS}>
              {(p) => (
                <Button onClick={() => addPreset(p.spec)} title={p.spec}>
                  {tm(PRESET_KEY[p.id])}
                </Button>
              )}
            </For>
          </div>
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
