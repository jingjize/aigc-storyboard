import { useId } from 'react'
import type { CameraMove, ShotScale, TemplatePreviewTint } from '../types/storyboard'
import { paletteForStyle } from '../lib/imagePreview'

interface CompositionPlaceholderProps {
  scale: ShotScale
  cameraMove: CameraMove
  visualStyle: string
  tags?: string[]
  shotIndex: number
  compact?: boolean
  previewTint?: TemplatePreviewTint
}

function subjectMetrics(scale: ShotScale) {
  switch (scale) {
    case '特写':
      return { cx: 160, cy: 78, head: 34, bodyW: 92, bodyH: 78, frame: { x: 78, y: 28, w: 164, h: 124 } }
    case '近景':
      return { cx: 160, cy: 86, head: 26, bodyW: 78, bodyH: 86, frame: { x: 92, y: 36, w: 136, h: 118 } }
    case '中景':
      return { cx: 160, cy: 92, head: 18, bodyW: 58, bodyH: 92, frame: { x: 108, y: 42, w: 104, h: 112 } }
    case '全景':
      return { cx: 160, cy: 96, head: 12, bodyW: 36, bodyH: 78, frame: { x: 124, y: 52, w: 72, h: 100 } }
    case '远景':
      return { cx: 168, cy: 108, head: 8, bodyW: 22, bodyH: 52, frame: { x: 138, y: 70, w: 52, h: 78 } }
    default:
      return { cx: 176, cy: 116, head: 5, bodyW: 14, bodyH: 34, frame: { x: 150, y: 86, w: 40, h: 58 } }
  }
}

export function CompositionPlaceholder({
  scale,
  cameraMove,
  visualStyle,
  tags = [],
  shotIndex,
  compact = false,
  previewTint,
}: CompositionPlaceholderProps) {
  const palette = paletteForStyle(visualStyle, tags, previewTint)
  const subject = subjectMetrics(scale)
  const gradientId = `ph-${useId().replace(/:/g, '')}`

  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio={compact ? 'xMidYMid slice' : 'xMidYMid meet'}
      className="h-full w-full"
      role="img"
      aria-label={`${scale}构图占位`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.bg} />
          <stop offset="100%" stopColor={palette.bg2} />
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill={`url(#${gradientId})`} />
      <circle cx="58" cy="42" r="28" fill={palette.glow} opacity="0.18" />
      <circle cx="270" cy="138" r="42" fill={palette.accent} opacity="0.12" />
      <path d="M0 128 C70 112, 120 146, 190 124 C240 108, 280 132, 320 118 L320 180 L0 180 Z" fill={palette.bg} opacity="0.45" />

      {[106.6, 213.3].map((x) => (
        <line key={`v-${x}`} x1={x} y1="0" x2={x} y2="180" stroke={palette.line} strokeWidth="1" />
      ))}
      {[60, 120].map((y) => (
        <line key={`h-${y}`} x1="0" y1={y} x2="320" y2={y} stroke={palette.line} strokeWidth="1" />
      ))}

      <rect
        x={subject.frame.x}
        y={subject.frame.y}
        width={subject.frame.w}
        height={subject.frame.h}
        fill="none"
        stroke={palette.accent}
        strokeWidth="1.5"
        rx="4"
      />
      <ellipse cx={subject.cx} cy={subject.cy} rx={subject.head} ry={subject.head * 1.1} fill={palette.subject} opacity="0.9" />
      <rect
        x={subject.cx - subject.bodyW / 2}
        y={subject.cy + subject.head * 0.9}
        width={subject.bodyW}
        height={subject.bodyH}
        rx="8"
        fill={palette.subject}
        opacity="0.78"
      />

      {!compact && (
        <>
          <rect x="10" y="10" width="54" height="20" rx="6" fill="rgba(8,10,16,0.62)" />
          <text x="37" y="24" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="700">
            镜 {shotIndex + 1}
          </text>
          <rect x="10" y="150" width="118" height="20" rx="6" fill="rgba(8,10,16,0.62)" />
          <text x="18" y="164" fill="#e2e8f0" fontSize="10">
            {scale} · {cameraMove}
          </text>
          <text x="310" y="164" textAnchor="end" fill={palette.accent} fontSize="10">
            构图占位
          </text>
        </>
      )}
    </svg>
  )
}
