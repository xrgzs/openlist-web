import { describe, expect, it } from 'vitest'
import type { DictKey } from '~/i18n'
import { externalPreviews } from '~/pages/viewer/external'
import { viewKindOf, type IframePreview } from '~/pages/viewer/kind'
import { zh } from '~/i18n/zh-CN'

const RAW = 'http://h/d/a.docx?token=abc&x=1'
const NAME = '报表 2024.docx'

/** A file's pages as Viewer builds them when the admin configured none (the services are the fallback). */
const previewsFor = (name: string, raw = RAW): IframePreview[] =>
  externalPreviews(name).map((s) => ({ name: s.label, template: s.url(raw, name), bridge: s.bridge }))

describe('externalPreviews', () => {
  it('offers OnlyOffice for the office formats, in either case', () => {
    for (const name of ['a.docx', 'a.DOC', 'a.odt', 'a.rtf', 'a.xlsx', 'a.XLS', 'a.ods', 'a.pptx', 'a.ppt', 'a.ppsx']) {
      const s = externalPreviews(name)
      expect(s.map((x) => x.id)).toContain('onlyoffice')
    }
  })

  it('offers the drawing and image services for their own formats only', () => {
    expect(externalPreviews('a.drawio').map((x) => x.id)).toEqual(['drawio'])
    expect(externalPreviews('a.dio').map((x) => x.id)).toEqual(['drawio'])
    expect(externalPreviews('a.excalidraw').map((x) => x.id)).toEqual(['excalidraw'])
    expect(externalPreviews('a.psd').map((x) => x.id)).toEqual(['photopea'])
    expect(externalPreviews('a.docm').map((x) => x.id)).toEqual(['onlyoffice'])
  })

  it('offers nothing for files without an extension or with an unhandled one', () => {
    expect(externalPreviews('README')).toEqual([])
    expect(externalPreviews('a.txt')).toEqual([])
    expect(externalPreviews('a.zip')).toEqual([])
    expect(externalPreviews('a.pdf')).toEqual([])
  })

  it('hands the service the signed link, encoded', () => {
    const [office] = externalPreviews('a.docx')
    expect(office!.url(RAW, NAME)).toBe('https://xrgzs-onlyoffice-build.pages.dev/')
    expect(office!.bridge).toBe('onlyoffice')

    const [drawio] = externalPreviews('a.dio')
    expect(drawio!.url(RAW, NAME)).toBe(
      `https://viewer.diagrams.net/?url=${encodeURIComponent(RAW)}&nav=1&title=${encodeURIComponent(NAME)}`,
    )

    const [excalidraw] = externalPreviews('a.excalidraw')
    expect(excalidraw!.url(RAW, NAME)).toBe(`https://excalidraw.com/#url=${encodeURIComponent(RAW)}`)

    const [photopea] = externalPreviews('a.psd')
    expect(photopea!.url(RAW, NAME)).toBe(
      `https://www.photopea.com/#${encodeURIComponent(JSON.stringify({ files: [RAW] }))}`,
    )
  })

  it('only frames https pages', () => {
    for (const s of externalPreviews('a.docx').concat(externalPreviews('a.drawio'))) {
      expect(s.url(RAW, NAME).startsWith('https://')).toBe(true)
    }
  })

  it('turns a document no built-in view can show into an iframe view, while newer Office files keep their own view', () => {
    const odt = { name: 'a.odt', type: 0 }
    expect(viewKindOf(odt, [])).toBe('none')
    expect(viewKindOf(odt, previewsFor('a.odt'))).toBe('iframe')
    // A document the browser renders itself keeps its built-in view: the services are only offered in the picker.
    expect(viewKindOf({ name: 'a.docx', type: 0 }, previewsFor('a.docx'))).toBe('office')
    expect(viewKindOf({ name: 'a.pdf', type: 0 }, previewsFor('a.pdf'))).toBe('pdf')
  })

  it('has a label in both languages', () => {
    const keys: DictKey[] = ['viewer.ext.onlyoffice', 'viewer.ext.drawio', 'viewer.ext.excalidraw', 'viewer.ext.photopea']
    for (const k of keys) expect(zh[k]).toBeTruthy()
  })
})
