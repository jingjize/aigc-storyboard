import { useState } from 'react'
import { refineStoryboardWithFallback } from '../lib/aiClient'
import type { Idea, Shot } from '../types/storyboard'

const REFINE_PRESETS = [
  '背景统一换白天实拍公园',
  '全片改真实实拍背景（去二次元画风词）',
  '统一压短台词防切镜抢跑',
  '全片节奏更紧凑',
  '统一润色人物台词',
]

const REFINE_SCOPES = [
  { id: 'all', label: '全部联动（脚本+视频+生图）' },
  { id: 'video', label: '仅改全片生视频 Prompt' },
  { id: 'image', label: '仅改全片首帧生图 Prompt' },
] as const

type RefineScope = (typeof REFINE_SCOPES)[number]['id']

function refineUpdatedSummary(scope: RefineScope, count: number): string {
  if (scope === 'video') return `已统一修改全部 ${count} 个镜头（生视频 Prompt）`
  if (scope === 'image') return `已统一修改全部 ${count} 个镜头（首帧生图 Prompt）`
  return `已统一修改全部 ${count} 个镜头（脚本 + 生视频 Prompt + 首帧生图 Prompt）`
}

interface StoryboardRefinePanelProps {
  idea: Idea
  shots: Shot[]
  characterLabels?: string[]
  styleLabel?: string
  sceneLabel?: string
  characterRefCount?: number
  styleRefEnabled?: boolean
  sceneRefEnabled?: boolean
  onApply: (next: { shots: Shot[]; visualStyle?: string }) => void
}

export function StoryboardRefinePanel({
  idea,
  shots,
  characterLabels,
  styleLabel,
  sceneLabel,
  characterRefCount,
  styleRefEnabled,
  sceneRefEnabled,
  onApply,
}: StoryboardRefinePanelProps) {
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<RefineScope>('all')
  const [instruction, setInstruction] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<{ shots: Shot[]; visualStyle: string } | null>(null)

  const runRefine = async (nextInstruction = instruction) => {
    const text = nextInstruction.trim()
    if (!text) {
      setError('请先写下全片修改指令。')
      return
    }
    setBusy(true)
    setError(null)
    setSummary(null)
    try {
      const previous = { shots: shots.map((shot) => ({ ...shot, beats: shot.beats?.map((beat) => ({ ...beat })) })), visualStyle: idea.visualStyle }
      const result = await refineStoryboardWithFallback({
        idea: {
          title: idea.title,
          visualStyle: idea.visualStyle,
          characterLabels,
          styleLabel,
          sceneLabel,
          characterRefCount,
          styleRefEnabled,
          sceneRefEnabled,
        },
        shots,
        instruction: text,
        scope,
      })
      setSnapshot(previous)
      onApply({ shots: result.shots, visualStyle: result.visualStyle })
      setInstruction(text)
      setSummary(refineUpdatedSummary(scope, result.shots.length))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '全片修改失败')
    } finally {
      setBusy(false)
    }
  }

  const undo = () => {
    if (!snapshot) return
    onApply(snapshot)
    setSnapshot(null)
    setSummary('已撤销上次全片修改，全部分镜已还原')
  }

  return (
    <div className="border border-line bg-surface p-4" data-testid="storyboard-refine-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg text-ink">全片统一修改</h2>
          <p className="mt-1 text-xs text-muted">一条指令同步改写当前点子的全部分镜脚本与提示词。</p>
        </div>
        <button
          type="button"
          data-testid="storyboard-refine-toggle"
          onClick={() => setOpen((value) => !value)}
          className="border border-accent bg-accent px-3 py-1.5 text-xs font-medium text-[#fff8ef] hover:bg-accent-dim"
        >
          {open ? '收起全片修改' : 'AI 统一修改全片'}
        </button>
      </div>

      {open && (
        <div className="mt-3 border border-accent/40 bg-[#fffaf2] p-3">
          <p className="text-xs text-ink">
            输入全局修改要求，AI 会一次性统一改写当前点子全部 {shots.length} 个镜头的脚本与提示词，已有预览图均会保留
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="全片修改范围">
            {REFINE_SCOPES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={scope === item.id}
                disabled={busy}
                onClick={() => setScope(item.id)}
                className={`rounded-full border px-2.5 py-1 text-[10px] ${
                  scope === item.id ? 'border-accent bg-accent text-[#fff8ef]' : 'border-line bg-surface text-ink hover:border-accent'
                } disabled:opacity-50`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {REFINE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={busy}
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
              data-testid="storyboard-refine-instruction"
              value={instruction}
              disabled={busy}
              onChange={(event) => setInstruction(event.target.value)}
              placeholder="例如：所有镜头背景统一换成白天真实公园，去掉日系赛璐璐描述"
              className="min-h-[4.5rem] flex-1 border border-line px-2 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            />
            <button
              type="button"
              data-testid="storyboard-refine-run"
              disabled={busy}
              onClick={() => void runRefine()}
              className="border border-accent bg-accent px-3 py-2 text-xs font-medium text-[#fff8ef] hover:bg-accent-dim disabled:opacity-50"
            >
              {busy ? `正在统一修改全部 ${shots.length} 镜…` : '执行全片修改'}
            </button>
          </div>
          {error && (
            <p className="mt-2 text-xs text-red-800" role="alert">
              {error}
            </p>
          )}
          {summary && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="text-xs text-accent" data-testid="storyboard-refine-summary">
                {summary}
              </p>
              {snapshot && (
                <button
                  type="button"
                  data-testid="storyboard-refine-undo"
                  onClick={undo}
                  className="border border-line px-2 py-1 text-[10px] text-ink hover:border-accent"
                >
                  撤销上次全片修改
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
