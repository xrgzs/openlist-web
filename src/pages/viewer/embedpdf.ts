/**
 * The old frontend's PDF viewer: EmbedPDF (`@embedpdf/snippet`), which paints pages on a canvas with pdfium.
 *
 * Both the module and the pdfium wasm are fetched from a CDN at runtime and never bundled: together they are a few
 * megabytes, and only a PDF that is actually opened pays for them. The wasm path follows the module's own version, so
 * the two cannot drift apart.
 */
const CDN = 'https://esm.sh/@embedpdf/snippet@latest'
const WASM = `${CDN}/dist/pdfium.wasm`

export interface PdfController {
  destroy?: () => void
}

interface EmbedPdf {
  init?: (options: Record<string, unknown>) => unknown
}

/** Mount the viewer on `target` for the PDF at `src` (a blob URL or the file's own link). */
export async function mountPdf(
  target: HTMLElement,
  src: string,
  theme: 'light' | 'dark',
  locale: string,
): Promise<PdfController | null> {
  const mod = (await import(/* @vite-ignore */ CDN)) as Record<string, unknown>
  // esm.sh wraps the CommonJS build: the library is on `default`.
  const lib = (mod.default ?? mod) as EmbedPdf
  if (typeof lib.init !== 'function') throw new Error('embedpdf')
  const made = await lib.init({
    type: 'container',
    target,
    src,
    theme: { preference: theme },
    i18n: { defaultLocale: locale, fallbackLocale: 'en' },
    wasmUrl: WASM,
  })
  return (made ?? null) as PdfController | null
}
