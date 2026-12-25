import { useEffect, useMemo, useState } from 'react'
import {
  applyDisplayedPrompt,
  composeExportPrompt,
  getDisplayedPrompt,
  type PromptLanguage,
} from '../../shared/ai/promptCanon'
import {
  applyComposedVideoPrompts,
  BEAT_CAMERA_MOVES,
  BEAT_SHOT_TYPES,
  createBeat,
  deriveBeatsFromShot,
  extendBeatToRecommendedDuration,
  promptsMatchBeats,
  rescaleBeats,
  summarizeBeatBadges,
  syncShotFromBeats,
} from '../../shared/ai/shotBeats'
import { analyzeDialoguePacing, formatDialoguePacingHint } from '../../shared/ai/dialoguePacing'
import { refineShotWithFallback } from '../lib/aiClient'
import type { GenerateImageReference } from '../lib/aiClient'
import type { Shot, ShotBeat, TemplatePreviewTint } from '../types/storyboard'
import { ShotPreview } from './ShotPreview'

const REFINE_PRESETS = ['背景改真实实拍风', '细化时间段动作', '增强电影运镜', '润色人物台词', '强化参考图一致性']

const REFINE_SCOPES = [
  { id: 'all', label: '全部联动（脚本+视频+生图）' },
  { id: 'video', label: '仅改生视频 Prompt' },
  { id: 'image', label: '仅改首帧生图 Prompt' },
] as const

type RefineScope = (typeof REFINE_SCOPES)[number]['id']

function refineUpdatedSummary(scope: RefineScope): string {
  if (scope === 'video') return '已按指令更新：时间段节拍、AI 生视频 Prompt'
  if (scope === 'image') return '已按指令更新：首帧生图 Prompt'
  return '已按指令更新：分镜脚本、AI 生视频 Prompt、首帧生图 Prompt'
}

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
  referenceImages: GenerateImageReference[]
  promptLang: PromptLanguage
  onPromptLangChange?: (language: PromptLanguage) => void
  prevShot?: Shot | null
  prevShotSummary?: string
  nextShotSummary?: string
}

function CopyButton({ text, label, prominent = false }: { text: string; label: string; prominent?: boolean }) {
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
      className={
        prominent
          ? 'border border-accent bg-accent px-2.5 py-1 text-[11px] font-medium text-[#fff8ef] hover:bg-accent-dim'
          : 'shrink-0 border border-line px-2 py-1 text-[10px] text-accent transition hover:border-accent'
      }
      title={`复制${label}`}
    >
      {copied ? '已复制' : prominent ? '一键复制' : '复制'}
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
  onPromptLangChange,
  prevShot,
  prevShotSummary,
  nextShotSummary,
}: ShotCardProps) {
  const [refineOpen, setRefineOpen] = useState(false)
  const [instruction, setInstruction] = useState('')
  const [refineScope, setRefineScope] = useState<RefineScope>('all')
  const [refining, setRefining] = useState(false)
  const [refineError, setRefineError] = useState<string | null>(null)
  const [refineSummary, setRefineSummary] = useState<string | null>(null)
  const [previousShot, setPreviousShot] = useState<Shot | null>(null)
  const [auxOpen, setAuxOpen] = useState(false)
  const [auxHighlight, setAuxHighlight] = useState(false)
  const [durationInput, setDurationInput] = useState(String(shot.durationSec))
  const [promptExpanded, setPromptExpanded] = useState(false)
  const beats = useMemo(() => deriveBeatsFromShot(shot), [shot])
  useEffect(() => {
    setDurationInput(String(shot.durationSec))
  }, [shot.durationSec])
  const badges = summarizeBeatBadges(beats)
  const sceneRef = referenceImages.find((item) => item.kind === 'scene')
  const characterRefs = referenceImages.filter((item) => item.kind === 'character')
  const styleRef = referenceImages.find((item) => item.kind === 'style')
  const promptContext = {
    visualStyle,
    characterLabels: characterRefs.map((item) => item.label || '').filter(Boolean),
    styleLabel: styleRef?.label,
    sceneLabel: sceneRef ? sceneRef.label || '场景' : undefined,
    characterRefCount: characterRefs.length,
    styleRefEnabled: Boolean(styleRef),
    sceneRefEnabled: Boolean(sceneRef),
    prevShotRefEnabled: Boolean(shot.usePrevShotRef && prevShot?.imageUrl),
  }
  const videoPrompt = getDisplayedPrompt(shot, 'video', promptLang)
  const promptRows = Math.max(promptExpanded ? 16 : 10, videoPrompt.split('\n').length + 1)

  const commitShot = (next: Shot, recompose: boolean) => {
    const synced = syncShotFromBeats({ ...next, beats: deriveBeatsFromShot(next) })
    onChange(recompose ? applyComposedVideoPrompts(synced, promptContext) : synced)
  }

  const updateBeats = (nextBeats: ShotBeat[], durationSec = shot.durationSec) => {
    const next = { ...shot, durationSec, beats: nextBeats }
    commitShot(next, promptsMatchBeats(shot, promptContext) || !shot.videoPrompt.trim())
  }

  const patchBeat = (beatId: string, partial: Partial<ShotBeat>) => {
    updateBeats(beats.map((beat) => (beat.id === beatId ? { ...beat, ...partial } : beat)))
  }

  const runRefine = async (nextInstruction = instruction) => {
    const text = nextInstruction.trim()
    if (!text) {
      setRefineError('请先写下本镜的修改指令。')
      return
    }
    setRefining(true)
    setRefineError(null)
    setRefineSummary(null)
    try {
      const snapshot = shot
      const result = await refineShotWithFallback({
        idea: {
          title: ideaTitle,
          visualStyle,
          characterLabels: promptContext.characterLabels,
          styleLabel: promptContext.styleLabel,
          sceneLabel: promptContext.sceneLabel,
          characterRefCount: promptContext.characterRefCount,
          styleRefEnabled: promptContext.styleRefEnabled,
          sceneRefEnabled: promptContext.sceneRefEnabled,
          prevShotRefEnabled: promptContext.prevShotRefEnabled,
          prevShotSummary,
          nextShotSummary,
        },
        shot,
        instruction: text,
        scope: refineScope,
      })
      setPreviousShot(snapshot)
      onChange(result.shot)
      setInstruction(text)
      setRefineSummary(refineUpdatedSummary(refineScope))
      if (refineScope === 'all' || refineScope === 'image') {
        setAuxOpen(true)
        setAuxHighlight(true)
      }
    } catch (error) {
      setRefineError(error instanceof Error ? error.message : '本镜修改失败')
    } finally {
      setRefining(false)
    }
  }

  return (
    <article
      id={`shot-${shot.id}`}
      className={`border bg-surface p-4 transition ${
        highlighted ? 'border-accent ring-2 ring-accent/20' : 'border-line'
      }`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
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
          <button
            type="button"
            onClick={() => setRefineOpen((open) => !open)}
            className="border border-accent bg-accent px-2 py-1 text-xs font-medium text-[#fff8ef] hover:bg-accent-dim"
          >
            AI 修改本镜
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

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="block text-xs text-muted">
          时长（秒）
          <input
            type="number"
            min={1}
            max={120}
            value={durationInput}
            onChange={(event) => {
              const raw = event.target.value
              setDurationInput(raw)
              const next = Number(raw)
              if (raw !== '' && Number.isFinite(next) && next >= 1) {
                const durationSec = Math.max(1, Math.round(next))
                updateBeats(rescaleBeats(beats, durationSec), durationSec)
              }
            }}
            onBlur={() => {
              const durationSec = Math.max(1, Math.round(Number(durationInput)) || shot.durationSec || 1)
              setDurationInput(String(durationSec))
              updateBeats(rescaleBeats(beats, durationSec), durationSec)
            }}
            className="mt-1 w-24 border border-line px-2 py-2 text-sm text-ink focus:border-accent focus:outline-none"
          />
        </label>
        <div className="flex flex-wrap gap-2 pb-1">
          <span className="border border-accent/40 bg-[#fff8ef] px-2 py-1 text-[11px] text-accent">{badges.scales}</span>
          <span className="border border-line bg-[#fffaf2] px-2 py-1 text-[11px] text-ink">{badges.moves}</span>
        </div>
      </div>

      {refineOpen && (
        <div className="mb-4 border border-accent/40 bg-[#fffaf2] p-3">
          <p className="text-xs text-ink">
            输入修改要求，AI 会按你的指令重写本镜脚本（含生视频 Prompt 与首帧生图 Prompt），已有预览图会保留
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="修改范围">
            {REFINE_SCOPES.map((scope) => (
              <button
                key={scope.id}
                type="button"
                role="radio"
                aria-checked={refineScope === scope.id}
                disabled={refining}
                onClick={() => setRefineScope(scope.id)}
                className={`rounded-full border px-2.5 py-1 text-[10px] ${
                  refineScope === scope.id
                    ? 'border-accent bg-accent text-[#fff8ef]'
                    : 'border-line bg-surface text-ink hover:border-accent'
                } disabled:opacity-50`}
              >
                {scope.label}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {REFINE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={refining}
                onClick={() => {
                  setInstruction(preset)
                  void runRefine(preset)
                }}
                className="border border-line px-2 py-1 text-[10px] text-ink hover:border-accent disabled:opacity-50"
              >
                {preset}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <textarea
              rows={3}
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void runRefine()
                }
              }}
              placeholder="例如：把背景改成真实手机实拍写实风，并调整动作。Enter 提交，Shift+Enter 换行"
              className="min-w-0 flex-1 border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            />
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={refining}
                onClick={() => {
                  void runRefine()
                }}
                className="bg-accent px-3 py-2 text-xs font-medium text-[#fff8ef] hover:bg-accent-dim disabled:opacity-70"
              >
                {refining ? '正在修改…' : '执行修改'}
              </button>
              <button
                type="button"
                disabled={!previousShot || refining}
                onClick={() => {
                  if (!previousShot) return
                  onChange(previousShot)
                  setPreviousShot(null)
                  setRefineSummary(null)
                  setAuxHighlight(false)
                }}
                className="border border-line px-3 py-2 text-xs text-muted hover:text-ink disabled:opacity-40"
              >
                撤销上次 AI 修改
              </button>
            </div>
          </div>
          {refineSummary && (
            <p className="mt-2 text-xs text-accent" role="status">
              {refineSummary}
            </p>
          )}
          {refineError && (
            <p className="mt-2 text-xs text-red-800" role="alert">
              {refineError}
            </p>
          )}
        </div>
      )}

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
          prevShot={prevShot}
        />
        <div className="min-w-0 flex-1">
          <section className="border-2 border-accent bg-[#fff8ef] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm text-accent">AI 生视频 Prompt</h3>
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex border border-accent/40 bg-[#fffaf2] p-0.5" role="group" aria-label="本镜提示词语言">
                  <button
                    type="button"
                    onClick={() => onPromptLangChange?.('zh')}
                    className={`px-2 py-1 text-[11px] ${promptLang === 'zh' ? 'bg-accent text-[#fff8ef]' : 'text-muted'}`}
                  >
                    中文
                  </button>
                  <button
                    type="button"
                    onClick={() => onPromptLangChange?.('en')}
                    className={`px-2 py-1 text-[11px] ${promptLang === 'en' ? 'bg-accent text-[#fff8ef]' : 'text-muted'}`}
                  >
                    EN
                  </button>
                </div>
                <CopyButton
                  prominent
                  text={composeExportPrompt('video', shot, promptContext, promptLang)}
                  label="生视频 Prompt"
                />
                <button
                  type="button"
                  onClick={() => onChange(applyComposedVideoPrompts(syncShotFromBeats({ ...shot, beats }), promptContext))}
                  className="border border-accent px-2 py-1 text-[11px] text-accent hover:bg-[#fffaf2]"
                >
                  从时间段合成
                </button>
                <button
                  type="button"
                  onClick={() => setRefineOpen((open) => !open)}
                  className="border border-accent bg-accent px-2 py-1 text-[11px] font-medium text-[#fff8ef] hover:bg-accent-dim"
                >
                  AI 修改本镜
                </button>
                <button
                  type="button"
                  onClick={() => setPromptExpanded((open) => !open)}
                  className="border border-line px-2 py-1 text-[11px] text-muted hover:text-ink"
                >
                  {promptExpanded ? '收起完整 Prompt' : '放大查看完整 Prompt'}
                </button>
              </div>
            </div>
            <textarea
              rows={promptRows}
              value={videoPrompt}
              onChange={(event) => onChange(applyDisplayedPrompt(shot, 'video', promptLang, event.target.value))}
              className="mt-2 w-full border border-accent/30 bg-[#fffaf2] px-3 py-3 font-mono text-sm leading-7 text-ink focus:border-accent focus:outline-none"
            />
          </section>

          <section className="mt-3 border border-line bg-[#fffaf2] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm text-ink">时间段节拍</h3>
              <div className="flex gap-2">
                {beats.length < 2 && (
                  <button
                    type="button"
                    onClick={() => updateBeats(deriveBeatsFromShot({ ...shot, beats: undefined }))}
                    className="border border-line px-2 py-1 text-[11px] text-accent hover:border-accent"
                  >
                    拆成多段
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const nextBeat = createBeat(beats[beats.length - 1], Math.max(shot.durationSec, (beats[beats.length - 1]?.endSec || 0) + 2))
                    updateBeats([...beats, nextBeat], Math.max(shot.durationSec, nextBeat.endSec))
                  }}
                  className="border border-accent px-2 py-1 text-[11px] text-accent hover:bg-[#fff8ef]"
                >
                  + 添加时间段
                </button>
              </div>
            </div>
            <div className="space-y-2">
              {beats.map((beat) => (
                <div key={beat.id} className="grid gap-2 border border-line bg-surface p-2 md:grid-cols-[88px_88px_88px_88px_minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <label className="text-[10px] text-muted">
                    起
                    <input
                      type="number"
                      min={0}
                      value={beat.startSec}
                      onChange={(event) => patchBeat(beat.id, { startSec: Math.max(0, Number(event.target.value) || 0) })}
                      className="mt-1 w-full border border-line px-2 py-1 text-xs text-ink"
                    />
                  </label>
                  <label className="text-[10px] text-muted">
                    止
                    <input
                      type="number"
                      min={1}
                      value={beat.endSec}
                      onChange={(event) => patchBeat(beat.id, { endSec: Math.max(beat.startSec + 1, Number(event.target.value) || 1) })}
                      className="mt-1 w-full border border-line px-2 py-1 text-xs text-ink"
                    />
                  </label>
                  <label className="text-[10px] text-muted">
                    景别
                    <select
                      value={beat.shotType}
                      onChange={(event) => patchBeat(beat.id, { shotType: event.target.value })}
                      className="mt-1 w-full border border-line px-1 py-1 text-xs text-ink"
                    >
                      {[beat.shotType, ...BEAT_SHOT_TYPES.filter((item) => item !== beat.shotType)].map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[10px] text-muted">
                    运镜
                    <select
                      value={beat.cameraMove}
                      onChange={(event) => patchBeat(beat.id, { cameraMove: event.target.value })}
                      className="mt-1 w-full border border-line px-1 py-1 text-xs text-ink"
                    >
                      {[beat.cameraMove, ...BEAT_CAMERA_MOVES.filter((item) => item !== beat.cameraMove)].map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[10px] text-muted">
                    画面动作
                    <input
                      value={beat.action}
                      onChange={(event) => patchBeat(beat.id, { action: event.target.value })}
                      className="mt-1 w-full border border-line px-2 py-1 text-xs text-ink"
                    />
                  </label>
                  <label className="text-[10px] text-muted">
                    本段台词
                    <input
                      value={beat.dialogue ?? ''}
                      onChange={(event) => patchBeat(beat.id, { dialogue: event.target.value })}
                      className="mt-1 w-full border border-line px-2 py-1 text-xs text-ink"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={beats.length <= 1}
                    onClick={() => updateBeats(beats.filter((item) => item.id !== beat.id))}
                    className="self-end border border-line px-2 py-1 text-[11px] text-red-800 disabled:opacity-30"
                  >
                    删除
                  </button>
                  {(() => {
                    const pacing = analyzeDialoguePacing(beat.dialogue || '', beat.endSec - beat.startSec)
                    if (!pacing.isTight || !pacing.recommendedDurationSec) return null
                    return (
                      <div className="md:col-span-7 flex flex-wrap items-center justify-between gap-2 border border-accent/40 bg-[#fff8ef] px-2 py-1" data-testid={`beat-pacing-warning-${beat.id}`}>
                        <p className="text-[11px] text-accent">{formatDialoguePacingHint(pacing)}</p>
                        <button
                          type="button"
                          data-testid={`beat-stretch-${beat.id}`}
                          onClick={() => {
                            const stretched = extendBeatToRecommendedDuration(beats, beat.id)
                            updateBeats(stretched.beats, stretched.durationSec)
                          }}
                          className="border border-accent px-2 py-1 text-[11px] text-accent hover:bg-white"
                        >
                          自动拉长本段
                        </button>
                      </div>
                    )
                  })()}
                </div>
              ))}
            </div>
          </section>

          <section className={`mt-3 border ${auxHighlight ? 'border-accent ring-2 ring-accent/20' : 'border-line'}`}>
            <button
              type="button"
              onClick={() => {
                setAuxOpen((open) => !open)
                setAuxHighlight(false)
              }}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-ink hover:bg-[#fffaf2]"
            >
              <span>辅助信息与首帧生图 Prompt</span>
              <span className="text-xs text-muted">{auxOpen ? '收起' : '展开'}</span>
            </button>
            {auxOpen && (
              <div className="border-t border-line p-3">
                <label className="block text-xs text-muted">
                  画面描述
                  <textarea
                    rows={3}
                    value={shot.sceneDescription}
                    onChange={(event) => onChange({ ...shot, sceneDescription: event.target.value })}
                    className="mt-1 w-full border border-line px-3 py-2 text-sm leading-relaxed text-ink focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="mt-3 block text-xs text-muted">
                  <span className="flex items-center justify-between gap-2">
                    AI 生图 Prompt（首帧参考 · {promptLang === 'zh' ? '中文' : 'EN'}）
                    <CopyButton
                      text={composeExportPrompt('image', shot, promptContext, promptLang)}
                      label="生图 Prompt"
                    />
                  </span>
                  <textarea
                    rows={3}
                    value={getDisplayedPrompt(shot, 'image', promptLang)}
                    onChange={(event) => onChange(applyDisplayedPrompt(shot, 'image', promptLang, event.target.value))}
                    className="mt-1 w-full border border-line px-3 py-2 font-mono text-xs leading-relaxed text-ink focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="mt-3 block text-xs text-muted">
                  旁白 / 台词汇总
                  <textarea
                    rows={2}
                    value={shot.subtitle}
                    onChange={(event) => onChange({ ...shot, subtitle: event.target.value })}
                    className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="mt-3 block text-xs text-muted">
                  音效（默认无 BGM）
                  <textarea
                    rows={2}
                    value={shot.audio ?? ''}
                    placeholder="默认无 BGM，仅保留环境音/动作音效，如需配乐可手动注明"
                    onChange={(event) => {
                      const next = { ...shot, audio: event.target.value }
                      onChange(promptsMatchBeats(shot, promptContext) ? applyComposedVideoPrompts(next, promptContext) : next)
                    }}
                    className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                  />
                </label>
              </div>
            )}
          </section>
        </div>
      </div>
    </article>
  )
}
