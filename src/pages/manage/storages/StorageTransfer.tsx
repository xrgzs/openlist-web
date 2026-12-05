import { createSignal, Show } from 'solid-js'
import { t } from '~/i18n'
import { copyText } from '~/lib/copytext'
import { Button } from '~/ui/Button'
import { Dialog, openModal } from '~/ui/Dialog'
import { InfoBar } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import { tm } from '../i18n'

/** The exported shape keeps `addition` a JSON string, exactly like the storage API does. */
export interface StorageExport {
  driver: string
  addition?: unknown
  [key: string]: unknown
}

export interface StorageImport {
  /** Driver named by the JSON; empty when the payload did not carry one. */
  driver: string
  /** Common fields (mount_path, order, …) as found in the JSON. */
  common: Record<string, unknown>
  /** Driver fields, already parsed out of `addition`. */
  addition: Record<string, unknown>
}

const VOLATILE = new Set(['id', 'status', 'modified', 'disabled'])

/** Builds the JSON shown in the export dialog: the draft storage minus server-side bookkeeping. */
export function storageExportJSON(o: { driver: string; common: Record<string, unknown>; addition: Record<string, unknown> }): string {
  const body: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o.common)) {
    if (!VOLATILE.has(k) && k !== 'addition' && k !== 'driver') body[k] = v
  }
  body['addition'] = JSON.stringify(o.addition)
  return JSON.stringify({ driver: o.driver, ...body }, null, 2)
}

function parseAdditionAny(raw: unknown): Record<string, unknown> {
  let value = raw
  if (typeof raw === 'string') {
    if (!raw.trim()) return {}
    try {
      value = JSON.parse(raw)
    } catch {
      return {}
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return { ...(value as Record<string, unknown>) }
}

/** Turns pasted text into an import payload; throws with a readable reason when it is not usable. */
export function parseStorageImport(text: string): StorageImport {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    throw new Error((e as Error).message)
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not an object')
  const src = raw as Record<string, unknown>
  const common: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(src)) {
    if (k === 'addition' || k === 'driver' || VOLATILE.has(k)) continue
    common[k] = v
  }
  return {
    driver: typeof src['driver'] === 'string' ? (src['driver'] as string) : '',
    common,
    addition: parseAdditionAny(src['addition']),
  }
}

/** Read-only JSON with a copy button: the exported config goes to the clipboard, not to a file. */
export function openStorageExport(o: { json: string }): Promise<void> {
  return openModal<void>((done) => {
    const [error, setError] = createSignal('')
    const copy = async (): Promise<void> => {
      const ok = await copyText(o.json)
      if (ok) {
        setError('')
        toast.success(tm('storages.copied'))
      } else {
        setError(tm('storages.copy_failed'))
      }
    }
    return (
      <Dialog
        open
        width={560}
        title={tm('storages.export_title')}
        okText={t('common.close')}
        onClose={() => done()}
        onConfirm={() => done()}
      >
        <p class="dlg-msg">{tm('storages.export_tips')}</p>
        <textarea
          class="mg-textarea"
          rows="10"
          readonly
          aria-label={tm('storages.export_title')}
          value={o.json}
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.currentTarget.select()}
        />
        <Show when={error()}>
          {(msg) => <InfoBar role="alert">{msg()}</InfoBar>}
        </Show>
        <div class="mg-transfer-acts">
          <Button icon="copy" onClick={() => void copy()}>
            {tm('storages.copy')}
          </Button>
        </div>
      </Dialog>
    )
  })
}

/** Paste dialog; resolves with the parsed payload, or null when the user backs out. */
export function openStorageImport(): Promise<StorageImport | null> {
  return openModal<StorageImport | null>((done) => {
    const [text, setText] = createSignal('')
    const [error, setError] = createSignal('')
    const submit = (): void => {
      try {
        done(parseStorageImport(text()))
      } catch (e) {
        setError(tm('storages.import_bad', { msg: (e as Error).message }))
      }
    }
    return (
      <Dialog
        open
        width={560}
        title={tm('storages.import_title')}
        okText={tm('storages.import')}
        okDisabled={!text().trim()}
        onClose={() => done(null)}
        onConfirm={submit}
      >
        <p class="dlg-msg">{tm('storages.import_tips')}</p>
        <textarea
          class="mg-textarea"
          rows="10"
          aria-label={tm('storages.import_title')}
          placeholder='{"driver":"Local","mount_path":"/…"}'
          value={text()}
          onInput={(e) => {
            setText(e.currentTarget.value)
            setError('')
          }}
        />
        <Show when={error()}>
          {(msg) => <InfoBar role="alert">{msg()}</InfoBar>}
        </Show>
      </Dialog>
    )
  })
}
