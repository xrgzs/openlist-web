import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsGet: vi.fn(), fsList: vi.fn(), fsPutText: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
const settings = vi.hoisted(() => ({ map: {} as Record<string, string> }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  setting: (k: string) => settings.map[k] ?? '',
  me: () => ({ base_path: '/' }),
  token: () => 'tok',
}))

import { dir } from '~/state/files'
import { parseExternalPreviews } from '~/pages/viewer/kind'
import { Viewer } from '~/pages/viewer/Viewer'

const obj = (name: string, type = 0): Obj => ({ name, size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type })
const got = (name: string, type: number): FsGetData => ({
  ...obj(name, type), raw_url: `http://h/p/a/${encodeURIComponent(name)}?sign=sg`, readme: '', header: '', provider: 'Local', related: null,
})

const V = { url: 'http://h/raw/a.docx?sign=sg', durl: 'http://h/d/a.docx?sign=sg', name: 'a.docx' }

describe('parseExternalPreviews', () => {
  it('lists the entries matching the extension, filling $durl and $url', () => {
    const json = JSON.stringify({
      'doc,docx': { 'Microsoft 网页版': 'https://view.officeapps.live.com/op/view.aspx?src=$durl' },
      '/^psd$/i': { Photopea: 'https://www.photopea.com/#' + '$url' },
    })
    expect(parseExternalPreviews(json, '报表.DOCX', V)).toEqual([
      { name: 'Microsoft 网页版', href: 'https://view.officeapps.live.com/op/view.aspx?src=http://h/d/a.docx?sign=sg' },
    ])
    expect(parseExternalPreviews(json, 'a.PSD', V)).toEqual([
      { name: 'Photopea', href: 'http://h/raw/a.docx?sign=sg'.replace(/^/, 'https://www.photopea.com/#') },
    ])
    expect(parseExternalPreviews(json, 'a.txt', V)).toEqual([])
  })

  it('drops entries that would run as this site, and settings that are not JSON', () => {
    const evil = JSON.stringify({ txt: { Evil: 'javascript:alert(1)', Data: 'data:text/html,<b>x</b>', Ok: 'https://ok.example/?u=$url' } })
    expect(parseExternalPreviews(evil, 'a.txt', V).map((o) => o.name)).toEqual(['Ok'])
    expect(parseExternalPreviews('not json', 'a.txt', V)).toEqual([])
    expect(parseExternalPreviews('[]', 'a.txt', V)).toEqual([])
  })
})

describe('viewer open-with', () => {
  async function listing(objs: Obj[]) {
    api.fsList.mockResolvedValue({ code: 200, message: '', data: { content: objs, total: objs.length, readme: '', header: '', write: true, provider: 'Local' } })
    await dir.open('/a', { refresh: true })
  }

  function show(path: string) {
    const [p] = createSignal(path)
    render(() => <Viewer path={p()} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
  }

  beforeEach(async () => {
    settings.map = {}
    api.fsGet.mockImplementation(async (p: string) => {
      const name = p.slice(p.lastIndexOf('/') + 1)
      return { code: 200, message: '', data: got(name, /\.txt$/.test(name) ? 4 : 0) }
    })
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode('hello').buffer })))
    await listing([obj('a.txt', 4), obj('a.bin')])
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('offers the universal previewer in the previewer list', async () => {
    show('/a/a.bin')
    const select = (await screen.findByRole('combobox', { name: '预览方式' })) as HTMLSelectElement
    expect([...select.options].map((o) => o.textContent)).toEqual(['内置预览', '万能预览'])
    // Choosing it swaps the "cannot be previewed" panel for the universal viewer.
    const open = vi.fn()
    vi.stubGlobal('open', open)
    fireEvent.change(select, { target: { value: '-3' } })
    await waitFor(() => expect((screen.getByRole('combobox', { name: '预览方式' }) as HTMLSelectElement).value).toBe('-3'))
    expect(screen.queryByText('无法预览此文件')).toBeNull()
  })

  it('lists the admin’s external previews under 打开方式 and opens one in a new tab', async () => {
    settings.map.external_previews = JSON.stringify({ txt: { 'Microsoft 网页版': 'https://view.example/?src=' + '$durl' } })
    const [p] = createSignal('/a/a.txt')
    render(() => <Viewer path={p()} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    const btn = await screen.findByRole('button', { name: '打开方式' })
    const open = vi.fn()
    vi.stubGlobal('open', open)
    fireEvent.click(btn)
    fireEvent.click(await screen.findByRole('menuitem', { name: /Microsoft 网页版/ }))
    expect(open).toHaveBeenCalledTimes(1)
    const [href, target, feat] = open.mock.calls[0] as [string, string, string]
    expect(href.startsWith('https://view.example/?src=')).toBe(true)
    expect(href).toContain('/d/a/a.txt?sign=sg')
    expect([target, feat]).toEqual(['_blank', 'noopener'])
  })
})
