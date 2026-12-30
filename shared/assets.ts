import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, extname, resolve, sep } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { StoryboardStore } from '../src/lib/storeNormalize'
import { readBody, sendJson } from './ai/http'

const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const BITMAP_DATA_URL =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

export function getStoryboardAssetsDir(): string {
  const override = (process.env.STORYBOARD_ASSETS_DIR || '').trim()
  if (override) return resolve(override)
  return resolve(dirname(resolve(process.env.STORYBOARD_DATA_PATH || '.storyboard-data.json')), '.storyboard-assets')
}

function sanitizeId(value: string | undefined, fallback: string): string {
  const cleaned = (value || '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || fallback
}

function detectMime(buffer: Buffer, fallback = 'image/png'): string {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png'
  }
  if (buffer.length >= 6 && buffer.subarray(0, 3).toString('ascii') === 'GIF') return 'image/gif'
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  return fallback
}

function extensionForMime(mime: string): string {
  if (mime === 'image/jpeg') return 'jpg'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/gif') return 'gif'
  return 'png'
}

function mimeFromExtension(filePath: string): string | null {
  return MIME_BY_EXT[extname(filePath).toLowerCase()] ?? null
}

export function decodeBitmapDataUrl(dataUrl: string): { buffer: Buffer; mime: string } | null {
  const match = BITMAP_DATA_URL.exec(dataUrl.trim())
  if (!match) return null
  const declared = match[1].toLowerCase()
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64')
  if (!buffer.length) return null
  const fallback = declared === 'jpg' || declared === 'jpeg' ? 'image/jpeg' : `image/${declared}`
  return { buffer, mime: detectMime(buffer, fallback) }
}

export function saveAssetBuffer(options: {
  ideaId?: string
  shotId?: string
  buffer: Buffer
  mime?: string
}): { publicPath: string; filePath: string; mime: string } {
  if (!options.buffer.length) {
    throw new Error('图片内容为空，无法写入素材目录。')
  }
  if (options.buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('图片过大，已拒绝写入本地素材目录。')
  }

  const mime = detectMime(options.buffer, options.mime && options.mime.startsWith('image/') ? options.mime : 'image/png')
  const ideaId = sanitizeId(options.ideaId, 'generated')
  const shotId = sanitizeId(options.shotId, 'image')
  const hash = createHash('sha1').update(options.buffer).digest('hex').slice(0, 8)
  const fileName = `${shotId}-${hash}.${extensionForMime(mime)}`
  const assetsDir = getStoryboardAssetsDir()
  const dir = resolve(assetsDir, ideaId)
  const filePath = resolve(dir, fileName)
  mkdirSync(dir, { recursive: true })
  if (!existsSync(filePath)) {
    writeFileSync(filePath, options.buffer)
  }
  return {
    publicPath: `/api/assets/${ideaId}/${fileName}`,
    filePath,
    mime,
  }
}

export function persistImageDataUrl(dataUrl: string, ideaId?: string, shotId?: string): string {
  const decoded = decodeBitmapDataUrl(dataUrl)
  if (!decoded) {
    throw new Error('无法解析待落盘的图片数据。')
  }
  return saveAssetBuffer({ ideaId, shotId, buffer: decoded.buffer, mime: decoded.mime }).publicPath
}

export function persistImageBuffer(buffer: Buffer, mime: string | undefined, ideaId?: string, shotId?: string): string {
  return saveAssetBuffer({ ideaId, shotId, buffer, mime }).publicPath
}

function isInsideAssetsDir(filePath: string): boolean {
  const root = resolve(getStoryboardAssetsDir())
  const resolved = resolve(filePath)
  return resolved === root || resolved.startsWith(root + sep)
}

export function resolveAssetRequestPath(urlPath: string): { filePath: string; mime: string } | { status: number; error: string } {
  const prefix = '/api/assets/'
  if (!urlPath.startsWith(prefix)) {
    return { status: 404, error: '未找到素材。' }
  }

  let relative = urlPath.slice(prefix.length)
  try {
    relative = decodeURIComponent(relative)
  } catch {
    return { status: 400, error: '素材路径无效。' }
  }

  if (!relative || relative.includes('\0') || relative.includes('\\')) {
    return { status: 400, error: '素材路径无效。' }
  }

  const parts = relative.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..')) {
    return { status: 400, error: '素材路径无效。' }
  }

  const filePath = resolve(getStoryboardAssetsDir(), ...parts)
  if (!isInsideAssetsDir(filePath)) {
    return { status: 400, error: '素材路径无效。' }
  }

  const mime = mimeFromExtension(filePath)
  if (!mime) {
    return { status: 400, error: '仅支持读取图片素材。' }
  }
  if (!existsSync(filePath)) {
    return { status: 404, error: '未找到素材。' }
  }
  return { filePath, mime }
}

function migrateBitmapUrl(imageUrl: string, ideaId: string, assetId: string): string | null {
  if (!imageUrl.startsWith('data:image/')) return null
  if (imageUrl.startsWith('data:image/svg')) return null
  const decoded = decodeBitmapDataUrl(imageUrl)
  if (!decoded) return null
  return saveAssetBuffer({
    ideaId,
    shotId: assetId,
    buffer: decoded.buffer,
    mime: decoded.mime,
  }).publicPath
}

export function imageUrlToWaveSpeedInput(imageUrl: string): string {
  const trimmed = imageUrl.trim()
  if (!trimmed) {
    throw new Error('参考图地址为空。')
  }
  if (trimmed.startsWith('data:image/') || trimmed.startsWith('https://')) {
    return trimmed
  }
  if (trimmed.startsWith('/api/assets/')) {
    const resolved = resolveAssetRequestPath(trimmed)
    if ('error' in resolved) {
      throw new Error(resolved.error)
    }
    const bytes = readFileSync(resolved.filePath)
    return `data:${resolved.mime};base64,${bytes.toString('base64')}`
  }
  throw new Error(`无法读取参考图：${trimmed}`)
}

export function migrateStoreAssets(store: StoryboardStore): { store: StoryboardStore; changed: boolean } {
  let changed = false
  const ideas = store.ideas.map((idea) => {
    const shots = idea.shots.map((shot) => {
      const imageUrl = typeof shot.imageUrl === 'string' ? shot.imageUrl : ''
      const migrated = migrateBitmapUrl(imageUrl, idea.id, shot.id)
      if (!migrated) return shot
      changed = true
      return { ...shot, imageUrl: migrated }
    })

    const characterRefs = Array.isArray(idea.characterRefs)
      ? idea.characterRefs.map((ref) => {
          const migrated = migrateBitmapUrl(ref.imageUrl, idea.id, `char-${ref.id}`)
          if (!migrated) return ref
          changed = true
          return { ...ref, imageUrl: migrated }
        })
      : idea.characterRefs

    let sceneRef = idea.sceneRef
    if (sceneRef?.imageUrl) {
      const migrated = migrateBitmapUrl(sceneRef.imageUrl, idea.id, 'scene-ref')
      if (migrated) {
        changed = true
        sceneRef = { ...sceneRef, imageUrl: migrated }
      }
    }

    let styleRef = idea.styleRef
    if (styleRef?.imageUrl) {
      const migrated = migrateBitmapUrl(styleRef.imageUrl, idea.id, 'style-ref')
      if (migrated) {
        changed = true
        styleRef = { ...styleRef, imageUrl: migrated }
      }
    }

    let characterRefImage = idea.characterRefImage
    if (typeof characterRefImage === 'string' && characterRefImage.trim()) {
      const migrated = migrateBitmapUrl(characterRefImage, idea.id, 'char-primary')
      if (migrated) {
        changed = true
        characterRefImage = migrated
      }
    }

    return { ...idea, shots, characterRefs, characterRefImage, sceneRef, styleRef }
  })

  return {
    store: changed ? { ...store, ideas } : store,
    changed,
  }
}

export async function handleAssetRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const urlPath = ((req as IncomingMessage & { originalUrl?: string }).originalUrl || req.url || '').split('?')[0]
  if (urlPath === '/api/assets' && req.method === 'POST') {
    try {
      const raw = await readBody(req)
      const body = JSON.parse(raw || '{}') as {
        ideaId?: string
        shotId?: string
        dataUrl?: string
        mime?: string
        base64?: string
      }
      let buffer: Buffer | null = null
      let mime = typeof body.mime === 'string' ? body.mime : undefined
      if (typeof body.dataUrl === 'string' && body.dataUrl.trim()) {
        const decoded = decodeBitmapDataUrl(body.dataUrl)
        if (!decoded) {
          sendJson(res, 400, { error: '仅支持上传 png / jpeg / webp / gif 位图。' })
          return true
        }
        buffer = decoded.buffer
        mime = decoded.mime
      } else if (typeof body.base64 === 'string' && body.base64.trim()) {
        buffer = Buffer.from(body.base64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').replace(/\s/g, ''), 'base64')
      }
      if (!buffer?.length) {
        sendJson(res, 400, { error: '上传内容为空或无法解析。' })
        return true
      }
      const saved = saveAssetBuffer({
        ideaId: body.ideaId,
        shotId: body.shotId,
        buffer,
        mime,
      })
      sendJson(res, 200, { imageUrl: saved.publicPath, mime: saved.mime })
    } catch (error) {
      const message = error instanceof Error ? error.message : '素材上传失败。'
      sendJson(res, 400, { error: message })
    }
    return true
  }

  if (!urlPath.startsWith('/api/assets/')) return false
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method Not Allowed' })
    return true
  }

  const resolved = resolveAssetRequestPath(urlPath)
  if ('error' in resolved) {
    sendJson(res, resolved.status, { error: resolved.error })
    return true
  }

  const bytes = readFileSync(resolved.filePath)
  res.statusCode = 200
  res.setHeader('Content-Type', resolved.mime)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Length', String(bytes.length))
  res.end(req.method === 'HEAD' ? undefined : bytes)
  return true
}
