import { createEffect, createSignal, on, onCleanup, onMount, Match, Show, Switch } from 'solid-js'
import { locale, t } from '~/i18n'
import { formatSize } from '~/lib/format'
import { resolvedTheme } from '~/state/theme'
import { Button } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import { HttpError, type ViewCtx } from './context'
import { bytesOrDirect, DirectBlocked } from './direct'
import { mountPdf, type PdfController } from './embedpdf'
import { webPage } from './kind'
import { Failed, Notice } from './parts'

type Failure = 'read' | 'unsupported'
/** Inner-archive PDFs larger than this ask before buffering into a Blob URL (prevents mobile OOM). */
export const BIG_ARCHIVE_PDF = 24 * 1024 * 1024

/**
 * A PDF, as in the old frontend: EmbedPDF paints the pages with pdfium, both fetched from a CDN at runtime (see
 * `embedpdf`). The bytes come through `/p` and are handed over as a PDF blob, so the storage's own link cannot serve
 * the file as an attachment. When the proxy refuses (403: storages that only hand out direct links), the bytes are read
 * from the storage's own link instead when it lets pages read it; otherwise the storage's link is given to the viewer
 * itself. Any other failure (a 5xx, the network) is said as such, with a retry: the storage link would only download
 * the file.
 */
export function PdfView(props: { ctx: ViewCtx }) {
  const ctx = props.ctx
  const [agreed, setAgreed] = createSignal(!ctx.inArchive || ctx.data.size <= BIG_ARCHIVE_PDF)
  const [src, setSrc] = createSignal<string | null>(null)
  const [failure, setFailure] = createSignal<Failure | null>(null)
  const [attempt, setAttempt] = createSignal(0)

  createEffect(
    on([attempt, agreed], ([, ok]) => {
      if (!ok) return
      const ctrl = new AbortController()
      let made = ''
      onCleanup(() => {
        ctrl.abort()
        if (made) URL.revokeObjectURL(made)
      })
      setFailure(null)
      setSrc(null)
      bytesOrDirect(ctx, ctrl.signal).then(
        (b) => {
          if (ctrl.signal.aborted) return // closed meanwhile: an object URL made now would never be given back
          // The type is ours, never the server's, so the viewer can only ever open a PDF.
          made = URL.createObjectURL(new Blob([b], { type: 'application/pdf' }))
          setSrc(made)
        },
        (e: unknown) => {
          if (ctrl.signal.aborted) return
          if (e instanceof DirectBlocked || (e instanceof HttpError && e.status === 403)) {
            if (ctx.data.raw_url && webPage(ctx.data.raw_url)) setSrc(ctx.data.raw_url) // the viewer fetches it itself
            else setFailure('unsupported')
          } else setFailure('read')
        },
      )
    }),
  )

  return (
    <Show
      when={agreed()}
      fallback={
        <Notice title={t('viewer.big', { size: formatSize(ctx.data.size) })}>
          <Button icon="download" onClick={() => ctx.download()}>{t('act.download')}</Button>
          <Button variant="primary" onClick={() => setAgreed(true)}>{t('viewer.open_anyway')}</Button>
        </Notice>
      }
    >
      <Switch fallback={<div class="vw-wait"><Spinner /></div>}>
        <Match when={failure() === 'unsupported'}>
          <Failed title={t('viewer.pdf_unsupported')} download={ctx.download} />
        </Match>
        <Match when={failure() === 'read'}>
          <Failed title={t('viewer.read_failed')} download={ctx.download} retry={() => setAttempt((n) => n + 1)} />
        </Match>
        <Match when={src()}>{(s) => <PdfFrame src={s()} ctx={ctx} />}</Match>
      </Switch>
    </Show>
  )
}

/** The CDN side of the view: mounted once the source is known, destroyed with the frame. */
function PdfFrame(props: { src: string; ctx: ViewCtx }) {
  const [error, setError] = createSignal('')
  let host!: HTMLDivElement

  onMount(() => {
    let alive = true
    let pdf: PdfController | null = null
    mountPdf(host, props.src, resolvedTheme(), locale()).then(
      (made) => {
        if (!alive) return void made?.destroy?.() // closed while the CDN was still loading
        pdf = made
      },
      (e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : String(e))
      },
    )
    onCleanup(() => {
      alive = false
      try {
        pdf?.destroy?.()
      } catch {
        /* already gone */
      }
    })
  })

  return (
    <Show
      when={!error()}
      fallback={
        <Notice title={t('viewer.pdf_failed')} hint={error()}>
          <Button variant="primary" icon="download" onClick={() => props.ctx.download()}>
            {t('act.download')}
          </Button>
        </Notice>
      }
    >
      <div class="vw-panel vw-pdf">
        <div ref={host} class="vw-pdf-host" />
      </div>
    </Show>
  )
}
