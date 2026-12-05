import { createSignal, onCleanup, onMount, Show } from 'solid-js'
import { t } from '~/i18n'
import { resolvedTheme } from '~/state/theme'
import { Button } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import type { ViewCtx } from './context'
import { Notice } from './parts'

/**
 * The "universal" previewer the fork's old frontend offered for anything the built-in views cannot show:
 * flyfish-file-viewer (`@file-viewer/web-full`), which renders office files, ebooks, archives, CAD, 3D and more in
 * the browser. It is the IIFE build from the npm mirror, loaded at runtime rather than bundled: the library ships
 * its renderers and workers as separate chunks next to that script, so only files that ask for it pay for it.
 *
 * The viewer is handed the file's own signed link and fetches it itself (as in the old frontend), so the bytes
 * never pass through this component.
 */
const CDN = 'https://registry.npmmirror.com/@file-viewer/web-full/latest/files/dist/flyfish-file-viewer-web-full.iife.js'
const SCRIPT_ID = 'flyfish-file-viewer-web-full'

interface FlyfishController {
  destroy?: () => void
}

declare global {
  interface Window {
    FlyfishFileViewerWebFull?: {
      mountViewer: (container: HTMLElement, options: Record<string, unknown>) => FlyfishController
    }
  }
}

let scriptLoad: Promise<void> | null = null

/** The script once per page: two files previewed in a row must not wait for it twice. */
function loadScript(): Promise<void> {
  if (scriptLoad) return scriptLoad
  scriptLoad = new Promise((resolve, reject) => {
    const old = document.getElementById(SCRIPT_ID)
    if (old) return void resolve()
    const script = document.createElement('script')
    script.id = SCRIPT_ID
    script.src = CDN
    script.onload = () => resolve()
    script.onerror = () => {
      script.remove()
      scriptLoad = null // a flaky CDN may answer the next time
      reject(new Error('script'))
    }
    document.head.append(script)
  })
  return scriptLoad
}

export function FlyfishViewer(props: { ctx: ViewCtx }) {
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal('')
  let host: HTMLDivElement | undefined
  let viewer: FlyfishController | null = null
  let alive = true

  onMount(() => {
    void (async () => {
      try {
        const url = props.ctx.link
        if (!url) throw new Error('link')
        await loadScript()
        if (!alive || !host) return
        const lib = window.FlyfishFileViewerWebFull
        if (!lib) throw new Error('FlyfishFileViewerWebFull')
        viewer = lib.mountViewer(host, { url, options: { theme: resolvedTheme() } })
        if (!alive) {
          viewer.destroy?.()
          viewer = null
          return
        }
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
