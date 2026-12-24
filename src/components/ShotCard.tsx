import { useState } from 'react'
import {
  applyDisplayedPrompt,
  composeExportPrompt,
  enrichShotPrompts,
  getDisplayedPrompt,
  type PromptLanguage,
} from '../../shared/ai/promptCanon'
import type { CameraMove, Shot, ShotScale, TemplatePreviewTint } from '../types/storyboard'
import { ShotPreview } from './ShotPreview'

const SCALES: ShotScale[] = ['特写', '近景', '中景', '全景', '远景', '大远景']
const MOVES: CameraMove[] = ['固定', '推镜', '拉镜', '摇镜', '移镜', '跟镜', '环绕', '升降']

interface ShotCardProps {
  shot: Shot
  index: number
  highlighted: boolean
  ideaId: string
  ideaTitle: string
  visualStyle: string
  tags: string[]
  previewTint?: TemplatePreviewTint
  onChange: (shot: Shot) => void
  onMoveUp: () => void
  onMoveDown: () => void
  onDelete: () => void
  onPrevShot: () => void
  onNextShot: () => void
  onOpenLightbox: () => void
  canMoveUp: boolean
  canMoveDown: boolean
  canDelete: boolean
  canPrevShot: boolean
  canNextShot: boolean
  attachReferenceImages: boolean
  referenceImages: Array<{ kind: 'character' | 'style'; label?: string; imageUrl: string }>
  promptLang: PromptLanguage
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const area = document.createElement('textarea')
      area.value = text
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="shrink-0 border border-line px-2 py-1 text-[10px] text-accent transition hover:border-accent"
      title={`复制${label}`}
    >
      {copied ? '已复制' : '复制'}
    </button>
  )
}

export function ShotCard({
  shot,
  index,
  highlighted,
  ideaId,
  ideaTitle,
  visualStyle,
  tags,
  previewTint,
  onChange,
  onMoveUp,
  onMoveDown,
  onDelete,
  onPrevShot,
  onNextShot,
  onOpenLightbox,
  canMoveUp,
  canMoveDown,
  canDelete,
  canPrevShot,
  canNextShot,
  attachReferenceImages,
  referenceImages,
  promptLang,
}: ShotCardProps) {
  const patch = (partial: Partial<Shot>) => onChange({ ...shot, ...partial })
  const promptContext = {
    visualStyle,
    characterLabels: referenceImages.filter((item) => item.kind === 'character').map((item) => item.label || '').filter(Boolean),
    styleLabel: referenceImages.find((item) => item.kind === 'style')?.label,
  }
  const syncPrompts = () => onChange(enrichShotPrompts(shot, promptContext))

  return (
    <article
      id={`shot-${shot.id}`}
      className={`border bg-surface p-4 transition ${
        highlighted ? 'border-accent ring-2 ring-accent/20' : 'border-line'
      }`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center bg-accent text-xs font-semibold text-[#fff8ef]">
            {index + 1}
          </span>
          <span className="text-sm font-medium text-ink">镜头 {index + 1}</span>
          <button
            type="button"
            disabled={!canPrevShot}
            onClick={onPrevShot}
            className="border border-line px-2 py-1 text-xs text-accent hover:border-accent disabled:opacity-30"
          >
            上一镜
          </button>
          <button
            type="button"
            disabled={!canNextShot}
            onClick={onNextShot}
            className="border border-line px-2 py-1 text-xs text-accent hover:border-accent disabled:opacity-30"
          >
            下一镜
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canMoveUp}
            onClick={onMoveUp}
            className="border border-line px-2 py-1 text-xs text-muted hover:text-ink disabled:opacity-30"
          >
            上移
          </button>
          <button
            type="button"
            disabled={!canMoveDown}
            onClick={onMoveDown}
            className="border border-line px-2 py-1 text-xs text-muted hover:text-ink disabled:opacity-30"
          >
            下移
          </button>
          <button
            type="button"
            disabled={!canDelete}
            onClick={onDelete}
            className="border border-line px-2 py-1 text-xs text-red-800 hover:border-red-800/40 disabled:opacity-30"
          >
            删除
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-4 md:flex-row">
        <ShotPreview
          shot={shot}
          index={index}
          ideaId={ideaId}
          ideaTitle={ideaTitle}
          visualStyle={visualStyle}
          tags={tags}
          previewTint={previewTint}
          onChange={onChange}
          onOpenLightbox={onOpenLightbox}
          attachReferenceImages={attachReferenceImages}
          referenceImages={referenceImages}
          promptLang={promptLang}
        />
        <div className="min-w-0 flex-1">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs text-muted">
          景别
          <select
            value={shot.scale}
            onChange={(event) => patch({ scale: event.target.value as ShotScale })}
            className="mt-1 w-full border border-line px-2 py-2 text-sm text-ink focus:border-accent focus:outline-none"
          >
            {SCALES.map((scale) => (
              <option key={scale} value={scale}>
                {scale}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-muted">
          运镜
          <select
            value={shot.cameraMove}
            onChange={(event) => patch({ cameraMove: event.target.value as CameraMove })}
            className="mt-1 w-full border border-line px-2 py-2 text-sm text-ink focus:border-accent focus:outline-none"
          >
            {MOVES.map((move) => (
              <option key={move} value={move}>
                {move}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-muted">
          时长（秒）
          <input
            type="number"
            min={1}
            max={120}
            value={shot.durationSec}
            onChange={(event) =>
              patch({ durationSec: Math.max(1, Number(event.target.value) || 1) })
            }
            className="mt-1 w-full border border-line px-2 py-2 text-sm text-ink focus:border-accent focus:outline-none"
          />
        </label>
      </div>

      <label className="mt-3 block text-xs text-muted">
        画面描述
        <textarea
          rows={3}
          value={shot.sceneDescription}
          onChange={(event) => patch({ sceneDescription: event.target.value })}
          className="mt-1 w-full border border-line px-3 py-2 text-sm leading-relaxed text-ink focus:border-accent focus:outline-none"
        />
      </label>

      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
        <span>当前提示词语言：{promptLang === 'zh' ? '中文' : 'EN'}</span>
        <button
          type="button"
          onClick={syncPrompts}
          className="border border-line px-2 py-1 text-[10px] text-accent hover:border-accent"
        >
          同步参考与时间段
        </button>
      </div>
      <PromptField
        label={`AI 生图 Prompt（${promptLang === 'zh' ? '中文' : 'EN'}）`}
        value={getDisplayedPrompt(shot, 'image', promptLang)}
        onChange={(value) => onChange(applyDisplayedPrompt(shot, 'image', promptLang, value))}
        copyText={composeExportPrompt('image', shot, promptContext, promptLang)}
        copyLabel="生图 Prompt"
      />
      <PromptField
        label={`AI 生视频 Prompt（${promptLang === 'zh' ? '中文' : 'EN'}）`}
        value={getDisplayedPrompt(shot, 'video', promptLang)}
        onChange={(value) => onChange(applyDisplayedPrompt(shot, 'video', promptLang, value))}
        copyText={composeExportPrompt('video', shot, promptContext, promptLang)}
        copyLabel="生视频 Prompt"
        rows={5}
      />

      <label className="mt-3 block text-xs text-muted">
        旁白 / 台词
        <textarea
          rows={2}
          value={shot.subtitle}
          onChange={(event) => patch({ subtitle: event.target.value })}
          className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
        />
      </label>

      <label className="mt-3 block text-xs text-muted">
        音效 / BGM
        <textarea
          rows={2}
          value={shot.audio ?? ''}
          onChange={(event) => patch({ audio: event.target.value })}
          className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
        />
      </label>
        </div>
      </div>
    </article>
  )
}

function PromptField({
  label,
  value,
  onChange,
  copyText,
  copyLabel,
  rows = 3,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  copyText: string
  copyLabel: string
  rows?: number
}) {
  return (
    <label className="mt-3 block text-xs text-muted">
      <span className="flex items-center justify-between gap-2">
        {label}
        <CopyButton text={copyText} label={copyLabel} />
      </span>
      <textarea
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full border border-line px-3 py-2 font-mono text-xs leading-relaxed text-ink focus:border-accent focus:outline-none"
      />
    </label>
  )
}
