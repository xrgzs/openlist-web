import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData } from '~/api/types'

const clip = vi.hoisted(() => ({ copyText: vi.fn(async () => true) }))
vi.mock('~/lib/copytext', () => clip)

import type { ViewCtx } from '~/pages/viewer/context'
import { FlyfishViewer } from '~/pages/viewer/FlyfishViewer'
import { shortcutUrl, UrlView } from '~/pages/viewer/UrlView'

const bytes = (a: number[] | string) => (typeof a === 'string' ? new TextEncoder().encode(a) : new Uint8Array(a)).buffer
const data = (name: string, size = 5): FsGetData => ({
  name, size, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 0, raw_url: `http://h/d/${name}`, readme: '', header: '', provider: 'Local', related: null,
})

function ctxOf(o: { path: string; read: () => Promise<ArrayBuffer>; data?: FsGetData }) {
  const ctx: ViewCtx = {
    path: o.path, folder: '/a', data: o.data ?? data(o.path.slice(o.path.lastIndexOf('/') + 1)), writable: () => true, edit: false,
    tools: document.createElement('div'),
    bytes: vi.fn(o.read), link: 'http://h/d/a/x.url?sign=sg', download: vi.fn(), copyLink: vi.fn(), iframes: [], showIframe: vi.fn(),
    listing: () => [], switchTo: vi.fn(), autoplay: false, setGuard: vi.fn(), onKey: vi.fn(),
  }
  return ctx
}

describe('shortcutUrl', () => {
  it('reads the URL of an .url shortcut, quoted or not, and drops anything but http(s)', () => {
    expect(shortcutUrl('[InternetShortcut]\r\nURL=https://example.com/a?b=1\r\n')).toBe('https://example.com/a?b=1')
    expect(shortcutUrl('URL="http://example.com/"')).toBe('http://example.com/')
    expect(shortcutUrl('  url = https://example.com/x  ')).toBe('https://example.com/x')
    expect(shortcutUrl('[InternetShortcut]\nIconIndex=0')).toBe('')
    expect(shortcutUrl('URL=javascript:alert(1)')).toBe('')
    expect(shortcutUrl('URL=data:text/html,<b>x</b>')).toBe('')
    expect(shortcutUrl('URL=file:///etc/passwd')).toBe('')
  })
})

describe('UrlView', () => {
  beforeEach(() => clip.copyText.mockClear())
  afterEach(cleanup)

  it('shows the target with open and copy instead of the raw INI', async () => {
    const open = vi.fn()
    vi.stubGlobal('open', open)
    const ctx = ctxOf({ path: '/a/site.url', read: async () => bytes('[InternetShortcut]\nURL=https://example.com/docs\n') })
    render(() => <UrlView ctx={ctx} />)
    expect(await screen.findByText('https://example.com/docs')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '打开链接' }))
    expect(open).toHaveBeenCalledWith('https://example.com/docs', '_blank', 'noopener')
    fireEvent.click(screen.getByRole('button', { name: '复制链接' }))
    await waitFor(() => expect(clip.copyText).toHaveBeenCalledWith('https://example.com/docs'))
    vi.unstubAllGlobals()
  })

  it('refuses a shortcut that would run as this site', async () => {
    const ctx = ctxOf({ path: '/a/evil.url', read: async () => bytes('URL=javascript:alert(document.domain)') })
    render(() => <UrlView ctx={ctx} />)
    expect(await screen.findByText('这个快捷方式里没有可打开的网页地址')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '打开链接' })).toBeNull()
  })

  it('says so when the file cannot be read, and still offers the download', async () => {
    const ctx = ctxOf({ path: '/a/site.url', read: async () => Promise.reject(new Error('403')) })
    render(() => <UrlView ctx={ctx} />)
    expect(await screen.findByText('无法读取文件内容')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '下载' }))
    expect(ctx.download).toHaveBeenCalled()
  })
})

describe('FlyfishViewer', () => {
  const mountViewer = vi.fn(() => ({ destroy: vi.fn() }))

  beforeEach(() => {
    mountViewer.mockClear()
    // The script is "already loaded": the loader then resolves without touching the network.
    const script = document.createElement('script')
    script.id = 'flyfish-file-viewer-web-full'
    document.head.append(script)
    vi.stubGlobal('FlyfishFileViewerWebFull', { mountViewer })
  })

  afterEach(() => {
    cleanup()
    document.getElementById('flyfish-file-viewer-web-full')?.remove()
    delete (window as { FlyfishFileViewerWebFull?: unknown }).FlyfishFileViewerWebFull
    vi.unstubAllGlobals()
  })

  it('mounts the CDN viewer on the file link and destroys it with the frame', async () => {
    const ctx = ctxOf({ path: '/a/x.bin', read: async () => bytes('x') })
    const { unmount } = render(() => <FlyfishViewer ctx={ctx} />)
    await waitFor(() => expect(mountViewer).toHaveBeenCalled())
    const [host, options] = mountViewer.mock.calls[0] as unknown as [HTMLElement, Record<string, unknown>]
    expect(host.className).toBe('vw-ofv-host')
    expect((options as { url: string }).url).toBe('http://h/d/a/x.url?sign=sg')
    const made = mountViewer.mock.results[0]!.value as { destroy: ReturnType<typeof vi.fn> }
    unmount()
    expect(made.destroy).toHaveBeenCalled()
  })

  it('explains a viewer that cannot load and offers the download', async () => {
    delete (window as { FlyfishFileViewerWebFull?: unknown }).FlyfishFileViewerWebFull
    const ctx = ctxOf({ path: '/a/x.bin', read: async () => bytes('x') })
    render(() => <FlyfishViewer ctx={ctx} />)
    expect(await screen.findByText('万能预览加载失败，可以下载后用本地软件打开')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '下载' }))
    expect(ctx.download).toHaveBeenCalled()
  })
})
