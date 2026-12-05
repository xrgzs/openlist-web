import { createLazyDict, type Locale } from '~/i18n'
import type { zhManage } from './zh-CN'

export type ManageKey = keyof typeof zhManage

const dict = createLazyDict<ManageKey>({
  'zh-CN': () => import('./zh-CN').then((m) => m.zhManage),
  en: () => import('./en').then((m) => m.enManage),
})

export function tm(key: ManageKey, params?: Record<string, string | number>): string {
  return dict.t(key, params)
}

export function ensureManageDict(l?: Locale): Promise<void> {
  return dict.ensure(l)
}

/** Whether this build has text for a key the server sent (job type and field descriptions). */
export function tmHas(key: string): boolean {
  return dict.has(key)
}

/** The text for a server-sent key, or '' when there is none, so a missing translation shows nothing rather than a key. */
export function tmAny(key: string, params?: Record<string, string | number>): string {
  return key && dict.has(key) ? dict.t(key, params) : ''
}
