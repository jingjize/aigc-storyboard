import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createInitialStore, normalizeStore, type StoryboardStore } from '../src/lib/storeNormalize'

export type { StoryboardStore }

export function getStoryboardDataPath(): string {
  return resolve(process.env.STORYBOARD_DATA_PATH || '.storyboard-data.json')
}

export function readSharedStore(): StoryboardStore {
  const filePath = getStoryboardDataPath()
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as unknown
    const normalized = normalizeStore(parsed)
    if (normalized) return normalized
  } catch {
    /* missing or invalid file falls through to initialization */
  }
  const initial = createInitialStore()
  writeSharedStore(initial)
  return initial
}

export function writeSharedStore(store: StoryboardStore): StoryboardStore {
  const filePath = getStoryboardDataPath()
  const next: StoryboardStore = {
    ideas: store.ideas,
    customTemplates: store.customTemplates,
    updatedAt: store.updatedAt || new Date().toISOString(),
  }
  mkdirSync(dirname(filePath), { recursive: true })
  writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return next
}

export function updateSharedStore(updater: (store: StoryboardStore) => StoryboardStore): StoryboardStore {
  const current = readSharedStore()
  const next = updater(current)
  return writeSharedStore({
    ...next,
    updatedAt: new Date().toISOString(),
  })
}
