import { createEffect, createSignal, on, onCleanup, Match, Switch } from 'solid-js'
import { t } from '~/i18n'
import { copyText } from '~/lib/copytext'
import { Button } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import type { ViewCtx } from './context'
import { Notice } from './parts'

/**
 * The `.url` shortcut files Windows writes for a web page (`[InternetShortcut]` + `URL=…`). As in the old frontend,
 * the target is shown with "open in a new tab" and "copy link" instead of the raw INI text. Only http(s) targets are
 * offered, so a shortcut cannot smuggle a `javascript:` or `data:` page into this site.
 */
const URL_LINE = /^[ \t]*URL[ \t]*=[ \t]*(.*?)[ \t]*$/im

export function shortcutUrl(text: string): string {
  const raw = URL_LINE.exec(text)?.[1]?.replace(/^"|"$/g, '').trim() ?? ''
  return /^https?:\/\/[^/\s]/i.test(raw) ? raw : ''
}

type State = { kind: 'loading' } | { kind: 'ok'; url: string } | { kind: 'bad' } | { kind: 'read' }

export function UrlView(props: { ctx: ViewCtx }) {
  const ctx = props.ctx
  const [state, setState] = createSignal<State>({ kind: 'loading' })
  const [attempt, setAttempt] = createSignal(0)
  const url = () => (state().kind === 'ok' ? (state() as { url: string }).url : '')

  createEffect(
    on(attempt, () => {
      const ctrl = new AbortController()
      onCleanup(() => ctrl.abort())
      setState({ kind: 'loading' })
      ctx.bytes(ctrl.signal).then(
        (b) => {
          if (ctrl.signal.aborted) return
          const target = shortcutUrl(new TextDecoder().decode(b))
          setState(target ? { kind: 'ok', url: target } : { kind: 'bad' })
        },
        () => {
          if (!ctrl.signal.aborted) setState({ kind: 'read' })
        },
      )
    }),
  )

  const open = (href: string) => window.open(href, '_blank', 'noopener')
  const copy = async (href: string) => {
    if (await copyText(href)) toast.success(t('ops.link_copied'))
    else toast.error(t('ops.copy_failed'))
  }

  return (
    <Switch fallback={<div class="vw-wait"><Spinner /></div>}>
      <Match when={url()}>
        {(href) => (
          <Notice title={t('viewer.url_title')} hint={href()}>
            <Button variant="primary" icon="external" onClick={() => open(href())}>
              {t('viewer.url_open')}
            </Button>
            <Button icon="link" onClick={() => void copy(href())}>
              {t('viewer.url_copy')}
            </Button>
          </Notice>
        )}
      </Match>
      <Match when={state().kind === 'bad'}>
        <Notice title={t('viewer.url_bad')} hint={ctx.data.name}>
          <Button icon="download" onClick={() => ctx.download()}>{t('act.download')}</Button>
        </Notice>
      </Match>
      <Match when={state().kind === 'read'}>
        <Notice title={t('viewer.read_failed')} hint={ctx.data.name}>
          <Button icon="retry" onClick={() => setAttempt((n) => n + 1)}>{t('common.retry')}</Button>
          <Button variant="primary" icon="download" onClick={() => ctx.download()}>{t('act.download')}</Button>
        </Notice>
      </Match>
    </Switch>
  )
}
