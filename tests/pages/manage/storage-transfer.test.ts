import { describe, expect, it } from 'vitest'
import { parseStorageImport, storageExportJSON } from '~/pages/manage/storages/StorageTransfer'

describe('storage transfer JSON', () => {
  it('exports the draft without server bookkeeping and keeps addition a JSON string', () => {
    const json = storageExportJSON({
      driver: 'Local',
      common: {
        id: 3,
        status: 'work',
        modified: '2026-12-01T00:00:00Z',
        disabled: false,
        mount_path: '/本地存储',
        order: 1,
        addition: '{"stale":true}',
      },
      addition: { root_folder_path: '/data' },
    })
    const parsed = JSON.parse(json) as Record<string, unknown>
    expect(parsed['driver']).toBe('Local')
    expect(parsed['mount_path']).toBe('/本地存储')
    expect(parsed['order']).toBe(1)
    expect(parsed['addition']).toBe('{"root_folder_path":"/data"}')
    for (const key of ['id', 'status', 'modified', 'disabled']) expect(parsed).not.toHaveProperty(key)
  })

  it('parses an exported payload back, accepting addition as a string or an object', () => {
    const fromString = parseStorageImport(
      JSON.stringify({ driver: 'Local', mount_path: '/a', id: 7, addition: '{"root_folder_path":"/x"}' }),
    )
    expect(fromString.driver).toBe('Local')
    expect(fromString.common).toEqual({ mount_path: '/a' })
    expect(fromString.addition).toEqual({ root_folder_path: '/x' })

    const fromObject = parseStorageImport(JSON.stringify({ addition: { root_folder_path: '/y' } }))
    expect(fromObject.driver).toBe('')
    expect(fromObject.addition).toEqual({ root_folder_path: '/y' })
  })

  it('rejects text that is not a storage object', () => {
    expect(() => parseStorageImport('not json')).toThrow()
    expect(() => parseStorageImport('[1,2]')).toThrow('not an object')
    expect(() => parseStorageImport('null')).toThrow('not an object')
  })
})
