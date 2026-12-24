import type { Idea, Shot, TemplatePreviewTint } from '../types/storyboard'
import { reorderShots, totalDuration } from '../lib/generateStoryboard'
import { CompositionPlaceholder } from './CompositionPlaceholder'

interface TimelineViewProps {
  idea: Idea
  highlightedShotId: string | null
  previewTint?: TemplatePreviewTint
  onSelectShot: (shotId: string) => void
}

function trimText(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

function sceneDescriptionText(shot: Shot): string {
  return trimText(shot.sceneDescription)
}

function shotCueSummary(shot: Shot): string {
  const subtitle = trimText(shot.subtitle)
  const audio = trimText(shot.audio)
  const parts: string[] = []
  if (subtitle) parts.push(`旁白/台词：${subtitle}`)
  if (audio) parts.push(`音效/BGM：${audio}`)
  return parts.join('  ·  ')
}

function shotTimeRange(startSec: number, durationSec: number): string {
  return `${startSec}s – ${startSec + durationSec}s`
}

function timelineSegmentTitle(shot: Shot, index: number, startSec: number): string {
  const scene = sceneDescriptionText(shot) || '暂无画面描述'
  return `镜头 ${index + 1} · ${shot.scale}/${shot.cameraMove} · ${shotTimeRange(startSec, shot.durationSec)} · ${scene}`
}

export function TimelineView({ idea, highlightedShotId, previewTint, onSelectShot }: TimelineViewProps) {
  const shots = reorderShots(idea.shots)
  const total = totalDuration(shots) || 1
  const startTimes = shots.map((_, index) => shots.slice(0, index).reduce((sum, item) => sum + item.durationSec, 0))

  return (
    <div className="border border-line bg-surface p-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl text-ink">时间轴预览</h2>
          <p className="mt-1 text-sm text-muted">按时长比例展示镜头节奏与缩略图，点击片段跳转到对应镜头编辑。</p>
        </div>
        <div className="text-right">
          <p className="text-2xl tabular-nums text-accent">{total}s</p>
          <p className="text-xs text-muted">
            总时长 · {shots.length} 个镜头 · 目标 {idea.targetDurationSec}s
          </p>
        </div>
      </div>

      <div className="mb-2 flex w-full overflow-x-auto border border-line bg-[#fffaf2]">
        {shots.map((shot, index) => {
          const active = shot.id === highlightedShotId
          const startSec = startTimes[index] ?? 0
          return (
            <button
              key={shot.id}
              type="button"
              style={{ flexGrow: shot.durationSec, flexBasis: 0, minWidth: 168 }}
              onClick={() => onSelectShot(shot.id)}
              className={`min-w-0 border-r border-workspace/80 text-left transition last:border-r-0 ${
                active ? 'ring-2 ring-inset ring-accent' : 'hover:brightness-95'
              }`}
              title={timelineSegmentTitle(shot, index, startSec)}
            >
              <span className="relative block h-24 w-full overflow-hidden bg-workspace">
                {shot.imageUrl ? (
                  <img src={shot.imageUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <CompositionPlaceholder
                    scale={shot.scale}
                    cameraMove={shot.cameraMove}
                    visualStyle={idea.visualStyle}
                    tags={idea.tags}
                    shotIndex={index}
                    compact
                    previewTint={previewTint}
                  />
                )}
                <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/55 px-1.5 py-1 text-[10px] text-white">
                  <span>镜 {index + 1}</span>
                  <span>{shot.durationSec}s</span>
                </span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex justify-between text-[10px] text-muted">
        <span>0s</span>
        <span>{total}s</span>
      </div>

      <ul className="mt-6 space-y-2">
        {shots.map((shot, index) => {
          const startSec = startTimes[index] ?? 0
          const scene = sceneDescriptionText(shot)
          const cue = shotCueSummary(shot)
          return (
            <li key={shot.id}>
              <button
                type="button"
                onClick={() => onSelectShot(shot.id)}
                className={`flex w-full min-w-0 items-start gap-3 border px-3 py-2.5 text-left text-sm transition ${
                  shot.id === highlightedShotId
                    ? 'border-accent bg-[#fff8ef]'
                    : 'border-line bg-[#fffaf2] hover:bg-workspace'
                }`}
              >
                <span className="mt-0.5 h-12 w-[72px] shrink-0 overflow-hidden border border-line">
                  {shot.imageUrl ? (
                    <img src={shot.imageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <CompositionPlaceholder
                      scale={shot.scale}
                      cameraMove={shot.cameraMove}
                      visualStyle={idea.visualStyle}
                      tags={idea.tags}
                      shotIndex={index}
                      compact
                      previewTint={previewTint}
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-medium text-ink">镜头 {index + 1}</span>
                    <span className="text-xs text-muted">
                      {shot.scale} · {shot.cameraMove}
                    </span>
                  </span>
                  <span
                    className={`mt-1 line-clamp-2 block text-sm leading-5 ${scene ? 'text-ink' : 'text-muted'}`}
                  >
                    {scene || '暂无画面描述'}
                  </span>
                  {cue ? <span className="mt-1 block truncate text-xs leading-5 text-muted">{cue}</span> : null}
                </span>
                <span className="w-[4.75rem] shrink-0 text-right">
                  <span className="block tabular-nums text-accent">{shot.durationSec}s</span>
                  <span className="mt-0.5 block text-[10px] leading-4 tabular-nums text-muted">
                    {shotTimeRange(startSec, shot.durationSec)}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
