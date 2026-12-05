import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  types: vi.fn(),
  tasks: vi.fn(),
  run: vi.fn(),
}))

vi.mock('~/api/cronjob', () => ({
  cronJobList: () => mocks.list(),
  cronJobTypes: () => mocks.types(),
  cronSyncTasks: (which: string) => mocks.tasks(which),
  cronJobRun: (...a: unknown[]) => mocks.run(...a),
  cronJobDelete: vi.fn(),
  cronJobCreate: vi.fn(),
  cronJobUpdate: vi.fn(),
  cronSyncTaskCancel: vi.fn(),
}))

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  account: () => 1,
}))

import { setLocale } from '~/i18n'
import SyncPage from '~/pages/transfer/sync/SyncPage'
import { ensureManageDict } from '~/pages/manage/i18n'

const ok = (data: unknown) => Promise.resolve({ code: 200, message: 'success', data })

const JOB = {
  id: 1,
  name: '照片备份',
  type: 'sync',
  cron_specs: ['0 3 * * *'],
  args: '{"src":"/照片","dst":"/备份"}',
  enabled: true,
  running: false,
  last_run_at: '2026-12-05T03:00:00+08:00',
  next_run_at: '2026-12-06T03:00:00+08:00',
  last_error: '',
}

const TYPES = [{
  type: 'sync',
  label_key: 'cronjobs.types.sync',
  description_key: 'cronjobs.descriptions.sync',
  fields: [
    { name: 'src', type: 'path', label_key: 'cronjobs.args.sync.src', help_key: 'cronjobs.args.sync.src_help', required: true, default: '' },
    { name: 'dst', type: 'path', label_key: 'cronjobs.args.sync.dst', help_key: '', required: true, default: '' },
    { name: 'ignore_existing', type: 'bool', label_key: 'cronjobs.args.sync.ignore_existing', help_key: '', required: false, default: 'false' },
  ],
}]

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  mocks.list.mockResolvedValue(ok([JOB]))
  mocks.types.mockResolvedValue(ok(TYPES))
  mocks.tasks.mockImplementation((which: string) => ok(which === 'undone' ? [] : []))
  mocks.run.mockResolvedValue(ok(null))
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.restoreAllMocks()
  void setLocale('zh-CN')
})

describe('SyncPage', () => {
  it('lists the jobs with their schedule, state and next run', async () => {
    render(() => <SyncPage />)
    await waitFor(() => expect(screen.getByText('照片备份')).toBeTruthy())
    expect(screen.getByText('0 3 * * *')).toBeTruthy()
    expect(screen.getByText('定时同步')).toBeTruthy()
    expect(screen.getAllByText('已启用').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /立即运行/ })).toBeTruthy()
    expect(mocks.tasks).toHaveBeenCalledWith('undone')
    expect(mocks.tasks).toHaveBeenCalledWith('done')
  })

  it('runs a job from the table', async () => {
    render(() => <SyncPage />)
    const btn = await screen.findByRole('button', { name: /立即运行/ })
    mocks.list.mockResolvedValue(ok([JOB]))
    fireEvent.click(btn)
    await waitFor(() => expect(mocks.run).toHaveBeenCalledWith(1))
  })

  it('opens the editor with the fields the server describes', async () => {
    render(() => <SyncPage />)
    const open = await screen.findByRole('button', { name: /新建定时任务/ })
    await waitFor(() => expect(open.hasAttribute('disabled')).toBe(false))
    fireEvent.click(open)
    expect(await screen.findByRole('dialog', { name: '新建定时任务' })).toBeTruthy()
    expect(screen.getAllByText(/源路径/).length).toBeGreaterThan(1)
    expect(screen.getAllByText(/目标路径/).length).toBeGreaterThan(1)
    expect(screen.getAllByText('跳过已存在的文件').length).toBeGreaterThan(0)
  })
})
