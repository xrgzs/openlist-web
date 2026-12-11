import { createSignal, Show } from 'solid-js'
import { setting } from '~/state/session'
import { resolvedTheme } from '~/state/theme'

// DogList mark (fork branding): the list card from https://statics.xrgzs.top/doglist/logo/logo.svg.
const LOGO_CARD = 'M9.5 4.5h13a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3v-17a3 3 0 0 1 3-3Z'
const LOGO_BARS =
  'M11.4 10.2h9.2a1.3 1.3 0 0 1 0 2.6h-9.2a1.3 1.3 0 0 1 0-2.6Z' +
  'M11.4 14.7h9.2a1.3 1.3 0 0 1 0 2.6h-9.2a1.3 1.3 0 0 1 0-2.6Z' +
  'M11.4 19.2h5.2a1.3 1.3 0 0 1 0 2.6h-5.2a1.3 1.3 0 0 1 0-2.6Z'

const DEFAULT_LOGO_URLS = new Set([
  'https://res.oplist.org/logo/logo.svg',
  'https://res.oplist.org/logo/logo.png',
  'https://cdn.jsdelivr.net/gh/OpenListTeam/Logo@main/logo.svg',
  'https://cdn.jsdelivr.net/gh/OpenListTeam/Logo@main/logo.png',
])

const SAFE_LOGO_URL = /^(?:https?:\/\/|\/(?!\/)|\.\/|data:image\/)/i

/**
 * Resolves a custom logo URL from the OpenList `logo` setting (`light\ndark` lines).
 * Returns '' when unset, unsafe, or pointing at OpenList's own default logo so the inline SVG is used instead.
 */
export function pickCustomLogo(raw: string, dark: boolean): string {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return ''
  const url = (dark && lines[1]) || lines[0]!
  if (DEFAULT_LOGO_URLS.has(url) || !SAFE_LOGO_URL.test(url)) return ''
  return url
}

/** DogList brand mark: honours a custom `logo` setting URL and falls back to the inline SVG. */
export function BrandLogo(props: { size?: number }) {
  const [failedUrl, setFailedUrl] = createSignal('')
  const size = () => props.size ?? 26
  const customUrl = () => {
    const url = pickCustomLogo(setting('logo'), resolvedTheme() === 'dark')
    return url && url !== failedUrl() ? url : ''
  }

  return (
    <Show
      when={customUrl()}
      fallback={
        <svg
          class="brand-logo"
          width={size()}
          height={size()}
          viewBox="0 0 32 32"
          aria-hidden="true"
        >
          <path class="brand-logo-bar" d={LOGO_CARD} />
          <path class="brand-logo-arc" d={LOGO_BARS} />
        </svg>
      }
    >
      {(url) => (
        <img
          class="brand-logo brand-logo-img"
          src={url()}
          width={size()}
          height={size()}
          alt=""
          aria-hidden="true"
          onError={() => setFailedUrl(url())}
        />
      )}
    </Show>
  )
}
