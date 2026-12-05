import type { DictKey } from '~/i18n'
import { extname } from '~/lib/path'

/**
 * A preview service the file is handed to: the third-party page loads the signed link itself, so nothing but the file
 * name and that link leaves this site. These are the extra previewers the fork's old frontend added by hand.
 */
export interface ExternalService {
  id: 'onlyoffice' | 'drawio' | 'excalidraw' | 'photopea'
  label: DictKey
  exts: readonly string[]
  /** The page showing `raw` (the signed file link) under `name`. */
  url: (raw: string, name: string) => string
  /** The page shows nothing until it is told what to open (see IframeView). */
  bridge?: 'onlyoffice'
}

const OFFICE = [
  'docx', 'doc', 'docm', 'dotx', 'dotm', 'dot', 'odt', 'rtf',
  'xlsx', 'xltx', 'xlsm', 'xlsb', 'xls', 'xlt', 'xltm', 'csv', 'ods',
  'pptx', 'ppt', 'pptm', 'potx', 'potm', 'ppsx', 'ppsm', 'odp',
] as const

export const EXTERNAL_SERVICES: readonly ExternalService[] = [
  // The fork's own OnlyOffice build (https://github.com/electroluxcode/onlyoffice-web-comp): it opens the document on
  // its iframe-ready message, read-only unless the view asks otherwise.
  {
    id: 'onlyoffice',
    label: 'viewer.ext.onlyoffice',
    exts: OFFICE,
    url: () => 'https://xrgzs-onlyoffice-build.pages.dev/',
    bridge: 'onlyoffice',
  },
  {
    id: 'drawio',
    label: 'viewer.ext.drawio',
    exts: ['drawio', 'dio'],
    url: (raw, name) => `https://viewer.diagrams.net/?url=${encodeURIComponent(raw)}&nav=1&title=${encodeURIComponent(name)}`,
  },
  {
    id: 'excalidraw',
    label: 'viewer.ext.excalidraw',
    exts: ['excalidraw'],
    // `#url=` makes excalidraw.com fetch and show the scene read-only-ish: it never writes back.
    url: (raw) => `https://excalidraw.com/#url=${encodeURIComponent(raw)}`,
  },
  {
    id: 'photopea',
    label: 'viewer.ext.photopea',
    exts: ['psd'],
    // The hash is photopea's config: a list of files to open.
    url: (raw) => `https://www.photopea.com/#${encodeURIComponent(JSON.stringify({ files: [raw] }))}`,
  },
]

/** The services that can show `filename`, in the order they are offered. */
export function externalPreviews(filename: string): ExternalService[] {
  const ext = extname(filename)
  return EXTERNAL_SERVICES.filter((s) => !!ext && s.exts.includes(ext))
}
