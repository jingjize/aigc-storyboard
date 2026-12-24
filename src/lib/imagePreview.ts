import type { CameraMove, ShotScale } from '../types/storyboard'

const MAX_WIDTH = 960
const QUALITY = 0.78

export interface Palette {
  bg: string
  bg2: string
  accent: string
  glow: string
  subject: string
  line: string
}

export function paletteForStyle(visualStyle: string, tags: string[] = [], previewTint?: Palette): Palette {
  if (previewTint) return previewTint
  const style = visualStyle.toLowerCase()
  if (style.includes('赛璐璐') || tags.includes('ACG')) {
    return {
      bg: '#07111f',
      bg2: '#12304d',
      accent: '#38bdf8',
      glow: '#818cf8',
      subject: '#dbeafe',
      line: 'rgba(56,189,248,0.35)',
    }
  }
  if (style.includes('赛博') || tags.includes('MV')) {
    return {
      bg: '#12081c',
      bg2: '#2a1140',
      accent: '#f472b6',
      glow: '#22d3ee',
      subject: '#e9d5ff',
      line: 'rgba(244,114,182,0.35)',
    }
  }
  if (style.includes('盲盒') || style.includes('棚拍') || style.includes('雾光')) {
    return {
      bg: '#102033',
      bg2: '#1b3348',
      accent: '#7dd3fc',
      glow: '#94a3b8',
      subject: '#e2e8f0',
      line: 'rgba(125,211,252,0.35)',
    }
  }
  if (style.includes('胶片')) {
    return {
      bg: '#1c140c',
      bg2: '#3b2a18',
      accent: '#f59e0b',
      glow: '#fde68a',
      subject: '#f5e6c8',
      line: 'rgba(245,158,11,0.35)',
    }
  }
  return {
    bg: '#0b1220',
    bg2: '#1e293b',
    accent: '#5b8def',
    glow: '#2dd4bf',
    subject: '#e2e8f0',
    line: 'rgba(91,141,239,0.35)',
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片读取失败'))
    image.src = src
  })
}

export async function compressImageBlob(blob: Blob): Promise<string> {
  const objectUrl = URL.createObjectURL(blob)
  try {
    const image = await loadImage(objectUrl)
    const scale = Math.min(1, MAX_WIDTH / Math.max(image.width, 1))
    const width = Math.max(1, Math.round(image.width * scale))
    const height = Math.max(1, Math.round(image.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法创建画布')
    ctx.drawImage(image, 0, 0, width, height)
    const webp = canvas.toDataURL('image/webp', QUALITY)
    if (webp.startsWith('data:image/webp')) return webp
    return canvas.toDataURL('image/jpeg', QUALITY)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

function subjectBox(scale: ShotScale): { x: number; y: number; w: number; h: number } {
  switch (scale) {
    case '特写':
      return { x: 300, y: 70, w: 360, h: 400 }
    case '近景':
      return { x: 330, y: 90, w: 300, h: 380 }
    case '中景':
      return { x: 360, y: 120, w: 240, h: 340 }
    case '全景':
      return { x: 400, y: 150, w: 160, h: 300 }
    case '远景':
      return { x: 430, y: 210, w: 100, h: 220 }
    default:
      return { x: 455, y: 250, w: 70, h: 160 }
  }
}

export function generateMockFrame(options: {
  title: string
  scale: ShotScale
  cameraMove: CameraMove
  visualStyle: string
  tags?: string[]
  shotIndex: number
  previewTint?: Palette
}): string {
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 540
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建画布')

  const palette = paletteForStyle(options.visualStyle, options.tags, options.previewTint)
  const gradient = ctx.createLinearGradient(0, 0, 960, 540)
  gradient.addColorStop(0, palette.bg)
  gradient.addColorStop(1, palette.bg2)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 960, 540)

  ctx.fillStyle = palette.glow
  ctx.globalAlpha = 0.18
  ctx.beginPath()
  ctx.arc(180, 120, 90, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(820, 400, 140, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1

  ctx.strokeStyle = palette.line
  ctx.lineWidth = 1
  for (const x of [320, 640]) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, 540)
    ctx.stroke()
  }
  for (const y of [180, 360]) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(960, y)
    ctx.stroke()
  }

  const box = subjectBox(options.scale)
  ctx.fillStyle = palette.subject
  ctx.globalAlpha = 0.88
  ctx.beginPath()
  ctx.ellipse(box.x + box.w / 2, box.y + box.h * 0.22, box.w * 0.22, box.h * 0.18, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillRect(box.x + box.w * 0.28, box.y + box.h * 0.38, box.w * 0.44, box.h * 0.52)
  ctx.globalAlpha = 1

  ctx.strokeStyle = palette.accent
  ctx.lineWidth = 3
  ctx.strokeRect(box.x, box.y, box.w, box.h)

  ctx.fillStyle = 'rgba(8,10,16,0.62)'
  ctx.fillRect(0, 0, 960, 54)
  ctx.fillRect(0, 486, 960, 54)

  ctx.fillStyle = '#f8fafc'
  ctx.font = '600 22px sans-serif'
  ctx.fillText(`镜头 ${options.shotIndex + 1}  ·  ${options.scale}  ·  ${options.cameraMove}`, 24, 34)
  ctx.font = '16px sans-serif'
  ctx.fillStyle = '#cbd5e1'
  const title = options.title.length > 28 ? `${options.title.slice(0, 28)}…` : options.title
  ctx.fillText(title, 24, 508)
  ctx.fillStyle = palette.accent
  ctx.font = '600 16px sans-serif'
  ctx.fillText('本地模拟示意 · 未接生图 API', 620, 508)

  const webp = canvas.toDataURL('image/webp', QUALITY)
  if (webp.startsWith('data:image/webp')) return webp
  return canvas.toDataURL('image/jpeg', QUALITY)
}
