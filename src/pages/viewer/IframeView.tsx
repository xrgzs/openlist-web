import { createSignal, onCleanup, onMount, Show } from 'solid-js'
import { locale, t } from '~/i18n'
import { resolvedTheme } from '~/state/theme'
import { Spinner } from '~/ui/Feedback'
import { Notice } from './parts'

/** What OnlyOffice calls the format; anything else it is given is opened as a document. */
function officeType(name: string): 'DOCX' | 'XLSX' | 'PPTX' {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  if (['xlsx', 'xls', 'csv', 'ods'].includes(ext)) return 'XLSX'
  if (['pptx', 'ppt', 'odp', 'ppsx'].includes(ext)) return 'PPTX'
  return 'DOCX'
}

/**
 * A page that shows the file, optionally after a postMessage handshake: OnlyOffice shows nothing until it is told which
 * document to open, so on its `iframe-ready` it gets the link, name, format and theme — always read-only, since the
 * fork's previewers only look, they do not save back.
 */
export function IframeView(props: {
  src: string | null
  title: string
  bridge?: 'onlyoffice'
  file?: { url: string; name: string }
  /** The page is https while the file link is not: the browser would block its fetch as mixed content. */
  insecure?: boolean
}) {
  let frame: HTMLIFrameElement | undefined
  const [ready, setReady] = createSignal(!props.bridge)
  const [failed, setFailed] = createSignal(false)

  onMount(() => {
    if (props.bridge !== 'onlyoffice' || !props.file) return
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame?.contentWindow) return
      const type = (e.data as { type?: string } | null)?.type
      if (type === 'iframe-ready') {
        frame?.contentWindow?.postMessage(
          {
            type: 'open',
            payload: {
              url: props.file!.url,
              fileName: props.file!.name,
              fileType: officeType(props.file!.name),
              readOnly: true,
              theme: resolvedTheme() === 'dark' ? 'theme-dark' : 'theme-white',
              lang: locale() === 'zh-CN' ? 'zh' : 'en',
            },
          },
          '*',
        )
      } else if (type === 'ready') setReady(true)
      else if (type === 'error') {
        setFailed(true)
        setReady(true)
      }
    }
    window.addEventListener('message', onMessage)
    onCleanup(() => {
      window.removeEventListener('message', onMessage)
      frame?.contentWindow?.postMessage({ type: 'destroy' }, '*')
    })
  })

  return (
    // An https page cannot fetch an http file link: say so instead of showing the service's own failure.
    <Show when={!props.insecure} fallback={<Notice title={t('viewer.ext_https')} />}>
      <Show when={props.src} fallback={<Notice title={t('viewer.bad_frame')} />}>
        {(s) => (
          <div class="vw-panel">
            <Show when={!failed()} fallback={<Notice title={t('viewer.preview_failed')} />}>
              <iframe ref={frame} class="vw-frame" src={s()} title={props.title} allow="fullscreen" />
            </Show>
            <Show when={!ready()}>
              <div class="vw-wait"><Spinner /></div>
            </Show>
          </div>
        )}
      </Show>
    </Show>
  )
}
