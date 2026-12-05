import { createSignal, For, onCleanup, onMount, Show } from 'solid-js'
import {
  cronJobDelete, cronJobList, cronJobRun, cronJobTypes, cronSyncTaskCancel, cronSyncTasks,
  type CronJob, type CronJobType,
} from '~/api/cronjob'
import type { TaskInfo } from '~/api/task'
import { t } from '~/i18n'
import { account } from '~/state/session'
import { Button } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar, Spinner, StatusDot } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import { tm, tmAny } from '~/pages/manage/i18n'
import { cronJobDialog } from './CronJobDialog'

const POLL_MS = 5000

const when = (iso: string | null): string => (iso ? new Date(iso).toLocaleString() : '—')

/** `/@transfer/sync`: the scheduled sync jobs and the tasks they have started (a transfer of its own, as in the old frontend). */
export default function SyncPage() {
  const [jobs, setJobs] = createSignal<CronJob[]>([])
  const [types, setTypes] = createSignal<CronJobType[]>([])
  const [undone, setUndone] = createSignal<TaskInfo[]>([])
  const [done, setDone] = createSignal<TaskInfo[]>([])
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal('')
  const [busyId, setBusyId] = createSignal<number | null>(null)
  let seq = 0
  let alive = true
  let timer: ReturnType<typeof setTimeout> | undefined

  onCleanup(() => {
    alive = false
    if (timer) clearTimeout(timer)
  })

  const load = async (quiet = false) => {
    const mine = ++seq
    if (!quiet) setLoading(true)
    const who = account()
    const [jl, tl, u, d] = await Promise.all([
      cronJobList(), cronJobTypes(), cronSyncTasks('undone'), cronSyncTasks('done'),
    ])
    if (!alive || mine !== seq || account() !== who) return
    setLoading(false)
    if (jl.code !== 200) {
      setError(jl.message || tm('mg.load_failed'))
      return
    }
    setError('')
    setJobs(jl.data ?? [])
    if (tl.code === 200 && tl.data) setTypes(tl.data)
    setUndone(u.code === 200 ? (u.data ?? []) : [])
    setDone(d.code === 200 ? (d.data ?? []).slice(0, 10) : [])
    // Anything running means the list will change on its own: keep following it.
    if (timer) clearTimeout(timer)
    const busy = (jl.data ?? []).some((j) => j.running) || (u.code === 200 && (u.data ?? []).length > 0)
    if (busy && alive) timer = setTimeout(() => void load(true), POLL_MS)
  }

  onMount(() => {
    void load()
  })

  const typeLabel = (type: string) => {
    const hit = types().find((x) => x.type === type)
    return (hit && tmAny(hit.label_key)) || type
  }

  const onNew = async () => {
    const who = account()
    if ((await cronJobDialog({ types: types() })) && alive && account() === who) void load(true)
  }

  const onEdit = async (j: CronJob) => {
    const who = account()
    if ((await cronJobDialog({ job: j, types: types() })) && alive && account() === who) void load(true)
  }

  const onRun = async (j: CronJob) => {
    if (busyId() !== null) return
    const who = account()
    setBusyId(j.id)
    const r = await cronJobRun(j.id)
    if (!alive || account() !== who) return
    setBusyId(null)
    if (r.code === 200) {
      toast.success(tm('sync.run_started'))
      void load(true)
    } else {
      toast.error(r.message || t('ops.failed'))
    }
  }

  const onDelete = async (j: CronJob) => {
    if (busyId() !== null) return
    const ok = await confirmDialog({
      title: tm('mg.confirm_delete'),
      message: tm('sync.delete_msg', { name: j.name }),
      okText: tm('mg.delete'),
      danger: true,
    })
    if (!ok || !alive) return
    const who = account()
    setBusyId(j.id)
    const r = await cronJobDelete(j.id)
    if (!alive || account() !== who) return
    setBusyId(null)
    if (r.code === 200) {
      toast.success(tm('sync.deleted_ok'))
      void load(true)
    } else {
      toast.error(r.message || t('ops.failed'))
    }
  }

  const onCancel = async (task: TaskInfo) => {
    const r = await cronSyncTaskCancel(task.id)
    if (!alive) return
    if (r.code === 200) void load(true)
    else toast.error(r.message || t('ops.failed'))
  }

  return (
    <>
      <div class="bar2 mg-bar" role="toolbar" aria-label={tm('manage.sync')}>
        <Button variant="primary" icon="plus" disabled={loading() || types().length === 0} onClick={() => void onNew()}>
          {tm('sync.new')}
        </Button>
        <span class="sp" />
        <Button icon="refresh" disabled={loading()} onClick={() => void load()}>
          {tm('mg.refresh')}
        </Button>
      </div>

      <p class="mg-muted mg-sync-desc">{tm('sync.desc')}</p>

      <Show when={error()}>
        <InfoBar role="alert">{error()}</InfoBar>
      </Show>

      <Show
        when={!loading()}
        fallback={
          <div class="fp-center">
            <Spinner />
          </div>
        }
      >
        <Show when={jobs().length > 0} fallback={<div class="mg-st-empty">{tm('sync.empty')}</div>}>
          <div class="mg-table-wrap">
            <table class="mg-table">
              <thead>
                <tr>
                  <th>{tm('sync.col_name')}</th>
                  <th>{tm('sync.col_cron')}</th>
                  <th>{tm('sync.col_next')}</th>
                  <th>{tm('sync.col_last')}</th>
                  <th>{tm('sync.col_state')}</th>
                  <th>{tm('mg.actions')}</th>
                </tr>
              </thead>
              <tbody>
                <For each={jobs()}>
                  {(j) => {
                    const busy = () => busyId() === j.id
                    return (
                      <tr>
                        <td data-label={tm('sync.col_name')} title={j.name}>
                          {j.name}
                          <div class="mg-muted mg-sync-type">{typeLabel(j.type)}</div>
                        </td>
                        <td data-label={tm('sync.col_cron')} class="mg-mono">
                          {(j.cron_specs ?? []).join(' · ')}
                        </td>
                        <td data-label={tm('sync.col_next')}>{when(j.next_run_at)}</td>
                        <td data-label={tm('sync.col_last')}>
                          <Show when={j.last_run_at} fallback={<span class="mg-muted">{tm('sync.never')}</span>}>
                            {when(j.last_run_at)}
                          </Show>
                          <Show when={j.last_error}>
                            <div class="mg-muted mg-sync-err" title={j.last_error}>
                              {j.last_error}
                            </div>
                          </Show>
                        </td>
                        <td data-label={tm('sync.col_state')}>
                          <span class={`mg-st ${j.enabled ? 'ok' : 'off'}`}>
                            <StatusDot on={j.enabled} hollow={!j.enabled} />
                            <span>
                              {j.running ? tm('sync.running') : j.enabled ? tm('mg.enabled') : tm('mg.disabled')}
                            </span>
                          </span>
                        </td>
                        <td class="mg-act-cell">
                          <div class="mg-sh-acts">
                            <Button disabled={busy() || j.running} onClick={() => void onRun(j)}>
                              {tm('sync.run')}
                            </Button>
                            <Button disabled={busy()} onClick={() => void onEdit(j)}>
                              {tm('mg.edit')}
                            </Button>
                            <Button disabled={busy() || j.running} onClick={() => void onDelete(j)}>
                              {tm('mg.delete')}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  }}
                </For>
              </tbody>
            </table>
          </div>
        </Show>

        <h2 class="mg-sync-h2">{tm('sync.recent')}</h2>
        <Show
          when={undone().length + done().length > 0}
          fallback={<div class="mg-st-empty">{tm('sync.no_recent')}</div>}
        >
          <div class="mg-table-wrap">
            <table class="mg-table">
              <thead>
                <tr>
                  <th>{tm('sync.col_name')}</th>
                  <th>{tm('sync.col_state')}</th>
                  <th>{tm('mg.status')}</th>
                  <th>{tm('sync.col_last')}</th>
                  <th>{tm('mg.actions')}</th>
                </tr>
              </thead>
              <tbody>
                <For each={[...undone(), ...done()]}>
                  {(task) => (
                    <tr>
                      <td data-label={tm('sync.col_name')} title={task.name}>{task.name}</td>
                      <td data-label={tm('sync.col_state')}>
                        <Show
                          when={undone().some((x) => x.id === task.id)}
                          fallback={<span class="mg-st"><StatusDot on={!task.error} />{tm('sync.ok')}</span>}
                        >
                          <span class="mg-st ok">
                            <StatusDot on />
                            {tm('sync.running')}
                          </span>
                        </Show>
                      </td>
                      <td data-label={tm('mg.status')} class="mg-muted" title={task.error || task.status}>
                        {task.error || task.status}
                      </td>
                      <td data-label={tm('sync.col_last')}>{when(task.start_time)}</td>
                      <td class="mg-act-cell">
                        <div class="mg-sh-acts">
                          <Show when={undone().some((x) => x.id === task.id)}>
                            <Button onClick={() => void onCancel(task)}>{t('task.cancel')}</Button>
                          </Show>
                        </div>
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </Show>
    </>
  )
}
