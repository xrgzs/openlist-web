import { request, type Resp } from './http'
import type { TaskInfo } from './task'

/** One persisted scheduled job (`/api/admin/cronjobs`). `args` is a JSON string typed by the job's `type`. */
export interface CronJob {
  id: number
  name: string
  type: string
  cron_specs: string[]
  args: string
  enabled: boolean
  running: boolean
  last_run_at: string | null
  next_run_at: string | null
  last_error: string
}

/** A form field of a job type: the server says which control to draw and which i18n keys to use. */
export interface CronJobField {
  name: string
  type: 'string' | 'text' | 'number' | 'bool' | 'path'
  label_key: string
  help_key: string
  required: boolean
  default: string
}

/** A job type the server can run, with the fields an admin may set. */
export interface CronJobType {
  type: string
  label_key: string
  description_key: string
  fields: CronJobField[]
}

export interface CronJobSave {
  name: string
  type: string
  cron_specs: string[]
  enabled: boolean
  args: Record<string, unknown>
}

export const cronJobList = (): Promise<Resp<CronJob[] | null>> => request('GET', '/admin/cronjobs/list')

export const cronJobTypes = (): Promise<Resp<CronJobType[] | null>> => request('GET', '/admin/cronjobs/types')

export const cronJobCreate = (j: CronJobSave): Promise<Resp<CronJob | null>> =>
  request('POST', '/admin/cronjobs/create', { body: j })

export const cronJobUpdate = (id: number, j: CronJobSave): Promise<Resp<CronJob | null>> =>
  request('POST', '/admin/cronjobs/update', { body: j, query: { id } })

export const cronJobDelete = (id: number): Promise<Resp<null>> =>
  request('POST', '/admin/cronjobs/delete', { query: { id } })

export const cronJobRun = (id: number): Promise<Resp<null>> =>
  request('POST', '/admin/cronjobs/run', { query: { id } })

/** The sync orchestration tasks (`cron_sync`); admins see every one of them. */
export const cronSyncTasks = (which: 'undone' | 'done'): Promise<Resp<TaskInfo[] | null>> =>
  request('GET', `/admin/task/cron_sync/${which}`)

export const cronSyncTaskCancel = (tid: string): Promise<Resp<null>> =>
  request('POST', '/admin/task/cron_sync/cancel', { query: { tid } })
