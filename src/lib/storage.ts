import { MOCK_IDEAS, SELECTED_KEY, STORAGE_KEY } from '../data/mockIdeas'
import type { Idea, StyleTemplate } from '../types/storyboard'
import { isBuiltinTemplateId } from './templates'
import {
  createInitialStore,
  mergeStores,
  normalizeIdeas,
  normalizeStore,
  normalizeTemplate,
  type StoryboardStore,
} from './storeNormalize'

export const TEMPLATES_KEY = 'aigc-storyboard-templates-v1'
export const STORE_SYNC_KEY = 'aigc-storyboard-store-synced-at-v1'

export interface SaveResult {
  ok: boolean
  quotaExceeded: boolean
  message?: string
}

export type StoreSyncMode = 'file' | 'local'

export interface SyncResult {
  mode: StoreSyncMode
  ideas: Idea[]
  customTemplates: StyleTemplate[]
  updatedAt: string | null
}

function readLocalStore(): StoryboardStore {
  return {
    ideas: loadIdeas(),
    customTemplates: loadCustomTemplates(),
    updatedAt: localStorage.getItem(STORE_SYNC_KEY) || new Date(0).toISOString(),
  }
}

function writeLocalStore(store: StoryboardStore): SaveResult {
  const ideasResult = saveIdeas(store.ideas, { pushRemote: false })
  if (!ideasResult.ok) return ideasResult
  const templatesResult = saveCustomTemplates(store.customTemplates, { pushRemote: false })
  if (!templatesResult.ok) return templatesResult
  localStorage.setItem(STORE_SYNC_KEY, store.updatedAt)
  return { ok: true, quotaExceeded: false }
}

async function fetchRemoteStore(): Promise<StoryboardStore | null> {
  try {
    const response = await fetch('/api/store', { headers: { Accept: 'application/json' } })
    if (!response.ok) return null
    return normalizeStore(await response.json())
  } catch {
    return null
  }
}

async function putRemoteStore(store: StoryboardStore): Promise<StoryboardStore | null> {
  try {
    const response = await fetch('/api/store', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(store),
    })
    if (!response.ok) return null
    return normalizeStore(await response.json())
  } catch {
    return null
  }
}

export async function probeSharedStore(): Promise<boolean> {
  return Boolean(await fetchRemoteStore())
}

export async function syncSharedStore(): Promise<SyncResult> {
  const remote = await fetchRemoteStore()
  if (!remote) {
    return {
      mode: 'local',
      ideas: loadIdeas(),
      customTemplates: loadCustomTemplates(),
      updatedAt: localStorage.getItem(STORE_SYNC_KEY),
    }
  }

  const merged = mergeStores(readLocalStore(), remote)
  const saved = (await putRemoteStore(merged)) ?? merged
  writeLocalStore(saved)
  return {
    mode: 'file',
    ideas: saved.ideas,
    customTemplates: saved.customTemplates,
    updatedAt: saved.updatedAt,
  }
}

async function pushLocalStore(): Promise<void> {
  const remote = await fetchRemoteStore()
  if (!remote) return
  const merged = mergeStores(readLocalStore(), remote)
  const saved = (await putRemoteStore(merged)) ?? merged
  writeLocalStore(saved)
}

export function loadCustomTemplates(): StyleTemplate[] {
  try {
    const raw = localStorage.getItem(TEMPLATES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .map(normalizeTemplate)
      .filter((item): item is StyleTemplate => item !== null && !isBuiltinTemplateId(item.id))
  } catch {
    return []
  }
}

export function saveCustomTemplates(
  templates: StyleTemplate[],
  options: { pushRemote?: boolean } = {},
): SaveResult {
  try {
    localStorage.setItem(
      TEMPLATES_KEY,
      JSON.stringify(templates.filter((item) => item.isCustom)),
    )
    localStorage.setItem(STORE_SYNC_KEY, new Date().toISOString())
    if (options.pushRemote !== false) void pushLocalStore()
    return { ok: true, quotaExceeded: false }
  } catch (error) {
    const quotaExceeded =
      error instanceof DOMException &&
      (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
    return {
      ok: false,
      quotaExceeded,
      message: quotaExceeded ? '浏览器本地存储空间不足，自定义模板未能保存。' : '自定义模板保存失败，请稍后重试。',
    }
  }
}

export function loadIdeas(): Idea[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return normalizeIdeas(structuredClone(MOCK_IDEAS))
    }
    const parsed = JSON.parse(raw) as Idea[]
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return normalizeIdeas(structuredClone(MOCK_IDEAS))
    }
    return normalizeIdeas(parsed)
  } catch {
    return normalizeIdeas(structuredClone(MOCK_IDEAS))
  }
}

export function saveIdeas(ideas: Idea[], options: { pushRemote?: boolean } = {}): SaveResult {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ideas))
    localStorage.setItem(STORE_SYNC_KEY, new Date().toISOString())
    if (options.pushRemote !== false) void pushLocalStore()
    return { ok: true, quotaExceeded: false }
  } catch (error) {
    const quotaExceeded =
      error instanceof DOMException &&
      (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
    return {
      ok: false,
      quotaExceeded,
      message: quotaExceeded
        ? '浏览器本地存储空间不足。请清除部分参考图，或压缩后再上传，然后再试一次。'
        : '保存到本地失败，请稍后重试。',
    }
  }
}

export function loadSelectedId(ideas: Idea[]): string | null {
  try {
    const saved = localStorage.getItem(SELECTED_KEY)
    if (saved && ideas.some((idea) => idea.id === saved)) {
      return saved
    }
  } catch {
    /* ignore */
  }
  return ideas[0]?.id ?? null
}

export function saveSelectedId(id: string | null): void {
  if (!id) {
    localStorage.removeItem(SELECTED_KEY)
    return
  }
  localStorage.setItem(SELECTED_KEY, id)
}

export function resetToMockIdeas(): Idea[] {
  const fresh = createInitialStore()
  writeLocalStore(fresh)
  saveSelectedId(fresh.ideas[0]?.id ?? null)
  void putRemoteStore(fresh)
  return fresh.ideas
}
