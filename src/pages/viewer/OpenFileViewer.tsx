import { createSignal, onCleanup, onMount, Show } from 'solid-js'
import { t } from '~/i18n'
import { Button } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import type { ViewCtx } from './context'
import { Notice } from './parts'

/**
 * The "universal" previewer the fork's old frontend offered for anything the built-in views cannot show: a
 * browser-side viewer (@open-file-viewer/core) covering office files, ebooks, archives, CAD, 3D and more.
 *
 * It is loaded from a CDN at runtime rather than bundled: the library ships its own workers and optional
 * renderers, and only files that need it pay for it. Nothing about the file leaves this site — the bytes are
 * fetched through the viewer's own signed link and handed to the viewer as a File.
 */
const CDN = 'https://esm.sh/@open-file-viewer/core@latest'
const CSS = `${CDN}/dist/style.css`
const PDF_WORKER = 'https://esm.sh/pdfjs-dist@latest/build/pdf.worker.mjs?url'
const CSS_ID = 'open-file-viewer-style'

function loadCss(): Promise<void> {
  const old = document.getElementById(CSS_ID)
  if (old) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const link = document.createElement('link')
    link.id = CSS_ID
    link.rel = 'stylesheet'
    link.href = CSS
    link.onload = () => resolve()
    link.onerror = () => {
      link.remove()
      reject(new Error('stylesheet'))
    }
    document.head.append(link)
  })
}

/** Every renderer the library ships; a plugin that is missing from the build is skipped instead of failing the view. */
function pluginsOf(core: Record<string, unknown>): unknown[] {
  const names = [
    'imagePlugin', 'videoPlugin', 'audioPlugin', 'textPlugin', 'pdfPlugin', 'epubPlugin', 'xpsPlugin',
    'officePlugin', 'ofdPlugin', 'archivePlugin', 'assetPlugin', 'emailPlugin', 'drawingPlugin', 'cadPlugin',
    'model3dPlugin', 'gisPlugin',
  ]
  const out: unknown[] = []
  for (const name of names) {
    const make = core[name]
    if (typeof make !== 'function') continue
    try {
      out.push(name === 'pdfPlugin' ? make({ workerSrc: PDF_WORKER }) : make())
    } catch {
      /* an optional renderer that cannot start on its own */
    }
  }
  return out
}

export function OpenFileViewer(props: { ctx: ViewCtx }) {
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal('')
  let host: HTMLDivElement | undefined
  let viewer: { destroy?: () => void } | null = null
  let alive = true

  onMount(() => {
    const abort = new AbortController()
    onCleanup(() => abort.abort())
    void (async () => {
      try {
        const { data, bytes } = props.ctx
        const buf = await bytes(abort.signal)
        if (!alive) return
        const file = new File([buf], data.name)
        await loadCss()
        const core = (await import(/* @vite-ignore */ CDN)) as Record<string, unknown> & {
          createViewer?: (o: Record<string, unknown>) => { destroy?: () => void }
        }
        if (!alive) return
        if (typeof core.createViewer !== 'function') throw new Error('createViewer')
        viewer = core.createViewer({
          container: host,
          file,
          fileName: data.name,
          width: '100%',
          height: '100%',
          fit: 'contain',
          toolbar: true,
          theme: 'auto',
          plugins: pluginsOf(core),
        })
        setLoading(false)
      } catch (e) {
        if (!alive) return
        setError(e instanceof Error ? e.message : String(e))
        setLoading(false)
      }
    })()
  })

  onCleanup(() => {
    alive = false
    try {
      viewer?.destroy?.()
    } catch {
      /* already gone */
    }
  })

  return (
    <div class="vw-ofv">
      <div ref={host} class="vw-ofv-host" style={{ display: loading() || error() ? 'none' : 'block' }} />
      <Show when={loading()}>
        <div class="vw-wait">
          <Spinner />
        </div>
      </Show>
      <Show when={error()}>
        {(msg) => (
          <Notice title={t('viewer.ofv_failed')} hint={msg()}>
            <Button variant="primary" icon="download" onClick={() => props.ctx.download()}>
              {t('act.download')}
            </Button>
          </Notice>
        )}
      </Show>
    </div>
  )
}
