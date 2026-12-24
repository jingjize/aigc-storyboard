import type { Idea, TemplatePreviewTint } from '../types/storyboard'
import { reorderShots, totalDuration } from '../lib/generateStoryboard'
import { CompositionPlaceholder } from './CompositionPlaceholder'

interface TimelineViewProps {
  idea: Idea
  highlightedShotId: string | null
  previewTint?: TemplatePreviewTint
  onSelectShot: (shotId: string) => void
}

export function TimelineView({ idea, highlightedShotId, previewTint, onSelectShot }: TimelineViewProps) {
  const shots = reorderShots(idea.shots)
  const total = totalDuration(shots) || 1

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
          return (
            <button
              key={shot.id}
              type="button"
              style={{ flexGrow: shot.durationSec, flexBasis: 0, minWidth: 168 }}
              onClick={() => onSelectShot(shot.id)}
              className={`min-w-0 border-r border-workspace/80 text-left transition last:border-r-0 ${
                active ? 'ring-2 ring-inset ring-accent' : 'hover:brightness-95'
              }`}
              title={`镜头 ${index + 1} · ${shot.durationSec}s`}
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
        {shots.map((shot, index) => (
          <li key={shot.id}>
            <button
              type="button"
              onClick={() => onSelectShot(shot.id)}
              className={`flex w-full items-center gap-3 border px-3 py-2 text-left text-sm transition ${
                shot.id === highlightedShotId
                  ? 'border-accent bg-[#fff8ef]'
                  : 'border-line bg-[#fffaf2] hover:bg-workspace'
              }`}
            >
              <span className="h-10 w-[72px] shrink-0 overflow-hidden border border-line">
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
              <span className="font-medium text-ink">镜头 {index + 1}</span>
              <span className="text-muted">{shot.scale}</span>
              <span className="text-muted">·</span>
              <span className="text-muted">{shot.cameraMove}</span>
              <span className="ml-auto tabular-nums text-accent">{shot.durationSec}s</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
