import { useCallback, useEffect, useMemo, useState } from 'react'
import { IdeaSidebar } from './components/IdeaSidebar'
import { ShotCard } from './components/ShotCard'
import { ShotLightbox } from './components/ShotLightbox'
import { ShotSwitcherBar } from './components/ShotSwitcherBar'
import { StoryboardRefinePanel } from './components/StoryboardRefinePanel'
import { ReferencePanel } from './components/ReferencePanel'
import { TimelineView } from './components/TimelineView'
import { scrollToShot } from './lib/scroll'
import { NewIdeaModal } from './components/NewIdeaModal'
import { ExportModal } from './components/ExportModal'
import { TemplateLibraryModal } from './components/TemplateLibraryModal'
import { McpConnectModal } from './components/McpConnectModal'
import { ModelSettingsModal } from './components/ModelSettingsModal'
import { generateIdeaWithAiFallback } from './lib/aiClient'
import { summarizeShot } from '../shared/ai/refineShot'
import {
  createBlankShot,
  reorderShots,
  totalDuration,
} from './lib/generateStoryboard'
import {
  loadCustomTemplates,
  loadIdeas,
  loadSelectedId,
  resetToMockIdeas,
  saveCustomTemplates,
  saveIdeas,
  saveSelectedId,
  syncSharedStore,
} from './lib/storage'
import { applyComposedVideoPrompts, syncShotFromBeats } from '../shared/ai/shotBeats'
import { enrichImagePrompt } from '../shared/ai/promptCanon'
import { collectIdeaReferenceImages, ideaPromptContext, shouldAttachReferenceImages } from './lib/referenceImages'
import { touchIdea } from './lib/storeNormalize'
import { applyTemplateToIdea, createCustomTemplateFromIdea, findTemplate } from './lib/templates'
import type { Idea, IdeaFilterTag, MainView, NewIdeaForm, PromptLanguage, Shot, StyleTemplate } from './types/storyboard'

const PROMPT_LANG_KEY = 'aigc-storyboard-prompt-lang-v1'
const BOARD_MODE_KEY = 'aigc-storyboard-board-mode-v1'

function loadBoardMode(): 'focus' | 'tile' {
  try {
    return localStorage.getItem(BOARD_MODE_KEY) === 'tile' ? 'tile' : 'focus'
  } catch {
    return 'focus'
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function loadPromptLang(): PromptLanguage {
  try {
    return localStorage.getItem(PROMPT_LANG_KEY) === 'en' ? 'en' : 'zh'
  } catch {
    return 'zh'
  }
}

export default function App() {
  const [ideas, setIdeas] = useState<Idea[]>(() => loadIdeas())
  const [customTemplates, setCustomTemplates] = useState<StyleTemplate[]>(() => loadCustomTemplates())
  const [selectedId, setSelectedId] = useState<string | null>(() => loadSelectedId(loadIdeas()))
  const [filterTag, setFilterTag] = useState<IdeaFilterTag>('全部')
  const [search, setSearch] = useState('')
  const [mainView, setMainView] = useState<MainView>('board')
  const [promptLang, setPromptLang] = useState<PromptLanguage>(() => loadPromptLang())
  const [highlightedShotId, setHighlightedShotId] = useState<string | null>(null)
  const [focusedShotIndex, setFocusedShotIndex] = useState(0)
  const [boardMode, setBoardMode] = useState<'focus' | 'tile'>(() => loadBoardMode())
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [newModalOpen, setNewModalOpen] = useState(false)
  const [newIdeaTemplateId, setNewIdeaTemplateId] = useState<string | undefined>(undefined)
  const [templateLibraryOpen, setTemplateLibraryOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [mcpOpen, setMcpOpen] = useState(false)
  const [modelSettingsOpen, setModelSettingsOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<string | null>(null)
  const [storageError, setStorageError] = useState<string | null>(null)
  const [syncMode, setSyncMode] = useState<'file' | 'local' | 'unknown'>('unknown')
  const [syncing, setSyncing] = useState(false)

  const selected = ideas.find((idea) => idea.id === selectedId) ?? null
  const selectedTemplate = useMemo(
    () => findTemplate(selected?.templateId, customTemplates),
    [selected?.templateId, customTemplates],
  )

  useEffect(() => {
    saveSelectedId(selectedId)
  }, [selectedId])

  const applySync = useCallback(async (showBusy = false) => {
    if (showBusy) setSyncing(true)
    try {
      const result = await syncSharedStore()
      setIdeas(result.ideas)
      setCustomTemplates(result.customTemplates)
      setSyncMode(result.mode)
      setSelectedId((current) =>
        current && result.ideas.some((idea) => idea.id === current) ? current : (result.ideas[0]?.id ?? null),
      )
    } finally {
      if (showBusy) setSyncing(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void applySync()
    }, 0)
    const onFocus = () => {
      void applySync()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void applySync()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [applySync])

  const commitIdeas = useCallback((next: Idea[]) => {
    setIdeas(next)
    const result = saveIdeas(next)
    setStorageError(result.ok ? null : (result.message ?? '保存到本地失败'))
  }, [])

  const updateIdea = useCallback((id: string, updater: (idea: Idea) => Idea) => {
    setIdeas((prev) => {
      const next = prev.map((idea) => (idea.id === id ? touchIdea(updater(idea)) : idea))
      const result = saveIdeas(next)
      setStorageError(result.ok ? null : (result.message ?? '保存到本地失败'))
      return next
    })
  }, [])

  const persistCustomTemplates = (next: StyleTemplate[]) => {
    setCustomTemplates(next)
    const result = saveCustomTemplates(next)
    if (!result.ok) setStorageError(result.message ?? '自定义模板保存失败')
  }

  const openNewIdea = (templateId?: string) => {
    setNewIdeaTemplateId(templateId)
    setNewModalOpen(true)
  }

  const handleNewIdea = (form: NewIdeaForm) => {
    setGenerating(true)
    setGenerateError(null)
    void (async () => {
      try {
        const template = findTemplate(form.templateId, customTemplates)
        const result = await generateIdeaWithAiFallback(form, template)
        const idea = touchIdea(result.idea)
        setIdeas((prev) => {
          const next = [idea, ...prev]
          const saved = saveIdeas(next)
          setStorageError(saved.ok ? null : (saved.message ?? '保存到本地失败'))
          return next
        })
        setSelectedId(idea.id)
        setMainView('board')
        setHighlightedShotId(null)
        setFocusedShotIndex(0)
        setNewModalOpen(false)
        setNewIdeaTemplateId(undefined)
        if (result.source === 'mock' && result.warning) {
          setStorageError(result.warning)
        }
      } catch (error) {
        setGenerateError(error instanceof Error ? error.message : '分镜生成失败')
      } finally {
        setGenerating(false)
      }
    })()
  }

  const handleReset = () => {
    const fresh = resetToMockIdeas()
    commitIdeas(fresh)
    setSelectedId(fresh[0]?.id ?? null)
    setHighlightedShotId(null)
    setFocusedShotIndex(0)
    setFilterTag('全部')
    setSearch('')
    setMainView('board')
  }

  const updateShot = (shotId: string, shot: Shot) => {
    if (!selected) return
    updateIdea(selected.id, (idea) => ({
      ...idea,
      shots: idea.shots.map((item) => (item.id === shotId ? shot : item)),
    }))
  }

  const addShot = () => {
    if (!selected) return
    const shots = reorderShots(selected.shots)
    updateIdea(selected.id, (idea) => ({
      ...idea,
      shots: [
        ...shots,
        createBlankShot(shots.length, selectedTemplate, ideaPromptContext(selected)),
      ],
    }))
    setFocusedShotIndex(shots.length)
  }

  const moveShot = (shotId: string, direction: -1 | 1) => {
    if (!selected) return
    const shots = reorderShots(selected.shots)
    const index = shots.findIndex((shot) => shot.id === shotId)
    const next = index + direction
    if (index < 0 || next < 0 || next >= shots.length) return
    const swapped = [...shots]
    ;[swapped[index], swapped[next]] = [swapped[next], swapped[index]]
    updateIdea(selected.id, (idea) => ({
      ...idea,
      shots: swapped.map((shot, order) => ({ ...shot, order })),
    }))
  }

  const deleteShot = (shotId: string) => {
    if (!selected || selected.shots.length <= 1) return
    const remaining = selected.shots.filter((shot) => shot.id !== shotId)
    updateIdea(selected.id, (idea) => ({
      ...idea,
      shots: reorderShots(idea.shots.filter((shot) => shot.id !== shotId)),
    }))
    setFocusedShotIndex((current) => Math.max(0, Math.min(current, remaining.length - 1)))
  }

  const sortedShots = useMemo(() => (selected ? reorderShots(selected.shots) : []), [selected])
  const safeFocusedIndex = sortedShots.length ? Math.min(focusedShotIndex, sortedShots.length - 1) : 0

  const selectShotIndex = useCallback((index: number, scroll = boardMode === 'tile') => {
    const shot = sortedShots[index]
    if (!shot) return
    setFocusedShotIndex(index)
    setHighlightedShotId(shot.id)
    setMainView('board')
    if (scroll) {
      window.requestAnimationFrame(() => scrollToShot(shot.id))
    }
    window.setTimeout(() => {
      setHighlightedShotId((current) => (current === shot.id ? null : current))
    }, 1600)
  }, [boardMode, sortedShots])

  const jumpToShot = (shotId: string) => {
    const index = sortedShots.findIndex((shot) => shot.id === shotId)
    if (index >= 0) selectShotIndex(index, true)
  }

  const jumpToShotIndex = (index: number) => {
    selectShotIndex(index, boardMode === 'tile')
  }

  useEffect(() => {
    if (!selected || mainView !== 'board' || lightboxIndex !== null) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      if (isTypingTarget(event.target)) return
      event.preventDefault()
      if (event.key === 'ArrowLeft') selectShotIndex(safeFocusedIndex - 1)
      else selectShotIndex(safeFocusedIndex + 1)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selected, mainView, lightboxIndex, safeFocusedIndex, selectShotIndex])

  return (
    <div className="flex h-full min-h-screen bg-workspace text-ink">
      <IdeaSidebar
        ideas={ideas}
        selectedId={selectedId}
        filterTag={filterTag}
        search={search}
        onFilterChange={setFilterTag}
        onSearchChange={setSearch}
        onSelect={(id) => {
          setSelectedId(id)
          setHighlightedShotId(null)
          setFocusedShotIndex(0)
        }}
        onNewIdea={() => openNewIdea()}
        onOpenTemplates={() => setTemplateLibraryOpen(true)}
        onResetExamples={handleReset}
        onSync={() => {
          void applySync(true)
        }}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs tracking-[0.16em] text-muted">导演分镜本</p>
            <h1 className="truncate text-xl">
              {selected ? selected.title : '选择一个点子开始编辑'}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex border border-line bg-[#fffaf2] p-0.5" role="group" aria-label="提示词语言">
              <button
                type="button"
                onClick={() => {
                  setPromptLang('zh')
                  localStorage.setItem(PROMPT_LANG_KEY, 'zh')
                }}
                className={`px-3 py-1.5 text-xs transition ${
                  promptLang === 'zh' ? 'bg-accent text-[#fff8ef]' : 'text-muted hover:text-ink'
                }`}
              >
                中文
              </button>
              <button
                type="button"
                onClick={() => {
                  setPromptLang('en')
                  localStorage.setItem(PROMPT_LANG_KEY, 'en')
                }}
                className={`px-3 py-1.5 text-xs transition ${
                  promptLang === 'en' ? 'bg-accent text-[#fff8ef]' : 'text-muted hover:text-ink'
                }`}
              >
                EN
              </button>
            </div>
            <div className="flex border border-line bg-[#fffaf2] p-0.5">
              <button
                type="button"
                onClick={() => setMainView('board')}
                className={`px-3 py-1.5 text-xs transition ${
                  mainView === 'board' ? 'bg-accent text-[#fff8ef]' : 'text-muted hover:text-ink'
                }`}
              >
                分镜画板
              </button>
              <button
                type="button"
                onClick={() => setMainView('timeline')}
                className={`px-3 py-1.5 text-xs transition ${
                  mainView === 'timeline' ? 'bg-accent text-[#fff8ef]' : 'text-muted hover:text-ink'
                }`}
              >
                时间轴预览
              </button>
            </div>
            <button
              type="button"
              onClick={() => setTemplateLibraryOpen(true)}
              className="border border-line px-4 py-2 text-sm text-ink hover:border-accent"
            >
              模板库 / 套用模板
            </button>
            <button
              type="button"
              onClick={() => setModelSettingsOpen(true)}
              className="border border-line px-4 py-2 text-sm text-ink hover:border-accent"
            >
              模型设置
            </button>
            <button
              type="button"
              onClick={() => setMcpOpen(true)}
              className="border border-line px-4 py-2 text-sm text-ink hover:border-accent"
            >
              MCP 接入
            </button>
            <button
              type="button"
              disabled={!selected}
              onClick={() => setExportOpen(true)}
              className="border border-line px-4 py-2 text-sm text-ink hover:border-accent disabled:opacity-40"
            >
              导出脚本
            </button>
          </div>
        </header>

        {selected && mainView === 'board' && (
          <ShotSwitcherBar
            shotCount={sortedShots.length}
            currentIndex={safeFocusedIndex}
            mode={boardMode}
            onPrev={() => selectShotIndex(safeFocusedIndex - 1)}
            onNext={() => selectShotIndex(safeFocusedIndex + 1)}
            onSelect={(index) => selectShotIndex(index)}
            onModeChange={(mode) => {
              setBoardMode(mode)
              localStorage.setItem(BOARD_MODE_KEY, mode)
            }}
          />
        )}

        <div className="flex-1 overflow-y-auto p-6">
          {!selected ? (
            <p className="text-center text-muted">从左侧选择示例点子，或点击「新建点子」创建分镜脚本。</p>
          ) : mainView === 'timeline' ? (
            <TimelineView
              idea={selected}
              highlightedShotId={highlightedShotId}
              previewTint={selectedTemplate?.previewTint}
              onSelectShot={jumpToShot}
            />
          ) : (
            <div className="mx-auto max-w-6xl space-y-4">
              {storageError && (
                <p className="border border-red-800/30 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
                  {storageError}
                </p>
              )}
              <div className="border border-line bg-surface p-4">
                <IdeaMeta idea={selected} onOpenTemplates={() => setTemplateLibraryOpen(true)} />
              </div>
              <ReferencePanel
                idea={selected}
                onChange={(updater) =>
                  updateIdea(selected.id, (idea) => {
                    const next = updater(idea)
                    const refsChanged =
                      JSON.stringify(idea.characterRefs ?? []) !== JSON.stringify(next.characterRefs ?? []) ||
                      (idea.styleRef?.imageUrl || '') !== (next.styleRef?.imageUrl || '') ||
                      (idea.styleRef?.label || '') !== (next.styleRef?.label || '') ||
                      (idea.sceneRef?.imageUrl || '') !== (next.sceneRef?.imageUrl || '') ||
                      (idea.sceneRef?.label || '') !== (next.sceneRef?.label || '')
                    if (!refsChanged) return next
                    const shots = [...next.shots].sort((a, b) => a.order - b.order)
                    return {
                      ...next,
                      shots: shots.map((shot, index) => {
                        const context = ideaPromptContext(next, shot, shots[index - 1])
                        const recomposed = applyComposedVideoPrompts(syncShotFromBeats(shot), context)
                        return {
                          ...recomposed,
                          imagePrompt: enrichImagePrompt(recomposed.imagePrompt, context, 'zh'),
                          imagePromptEn: recomposed.imagePromptEn
                            ? enrichImagePrompt(recomposed.imagePromptEn, context, 'en')
                            : recomposed.imagePromptEn,
                        }
                      }),
                    }
                  })
                }
              />
              <StoryboardRefinePanel
                key={selected.id}
                idea={selected}
                shots={sortedShots}
                characterLabels={ideaPromptContext(selected).characterLabels}
                styleLabel={ideaPromptContext(selected).styleLabel}
                sceneLabel={ideaPromptContext(selected).sceneLabel}
                characterRefCount={ideaPromptContext(selected).characterRefCount}
                styleRefEnabled={ideaPromptContext(selected).styleRefEnabled}
                sceneRefEnabled={ideaPromptContext(selected).sceneRefEnabled}
                onApply={({ shots, visualStyle }) =>
                  updateIdea(selected.id, (idea) => ({
                    ...idea,
                    visualStyle: visualStyle?.trim() || idea.visualStyle,
                    shots,
                  }))
                }
              />
              {(boardMode === 'focus' ? sortedShots.filter((_, index) => index === safeFocusedIndex) : sortedShots).map(
                (shot) => {
                  const index = sortedShots.findIndex((item) => item.id === shot.id)
                  return (
                    <ShotCard
                      key={shot.id}
                      shot={shot}
                      index={index}
                      highlighted={shot.id === highlightedShotId || (boardMode === 'tile' && index === safeFocusedIndex)}
                      ideaId={selected.id}
                      ideaTitle={selected.title}
                      visualStyle={selected.visualStyle}
                      tags={selected.tags}
                      previewTint={selectedTemplate?.previewTint}
                      attachReferenceImages={shouldAttachReferenceImages(selected)}
                      referenceImages={collectIdeaReferenceImages(selected)}
                      promptLang={promptLang}
                      onPromptLangChange={(language) => {
                        setPromptLang(language)
                        localStorage.setItem(PROMPT_LANG_KEY, language)
                      }}
                      prevShot={sortedShots[index - 1] ?? null}
                      prevShotSummary={summarizeShot(sortedShots[index - 1])}
                      nextShotSummary={summarizeShot(sortedShots[index + 1])}
                      onChange={(next) => updateShot(shot.id, next)}
                      onMoveUp={() => moveShot(shot.id, -1)}
                      onMoveDown={() => moveShot(shot.id, 1)}
                      onDelete={() => deleteShot(shot.id)}
                      onPrevShot={() => jumpToShotIndex(index - 1)}
                      onNextShot={() => jumpToShotIndex(index + 1)}
                      onOpenLightbox={() => setLightboxIndex(index)}
                      canMoveUp={index > 0}
                      canMoveDown={index < sortedShots.length - 1}
                      canDelete={sortedShots.length > 1}
                      canPrevShot={index > 0}
                      canNextShot={index < sortedShots.length - 1}
                    />
                  )
                },
              )}
              <button
                type="button"
                onClick={addShot}
                className="w-full border border-dashed border-line py-4 text-sm text-muted transition hover:border-accent hover:text-accent"
              >
                ＋ 新增镜头
              </button>
            </div>
          )}
        </div>
      </main>

      <NewIdeaModal
        key={newModalOpen ? `new-idea-open-${newIdeaTemplateId ?? 'none'}` : 'new-idea-closed'}
        open={newModalOpen}
        generating={generating}
        error={generateError}
        templates={customTemplates}
        initialTemplateId={newIdeaTemplateId}
        onClose={() => {
          if (!generating) {
            setNewModalOpen(false)
            setNewIdeaTemplateId(undefined)
            setGenerateError(null)
          }
        }}
        onSubmit={handleNewIdea}
      />
      <TemplateLibraryModal
        key={templateLibraryOpen ? `template-library-${selected?.id ?? 'none'}` : 'template-library-closed'}
        open={templateLibraryOpen}
        idea={selected}
        templates={customTemplates}
        onClose={() => setTemplateLibraryOpen(false)}
        onApply={(template, options) => {
          if (!selected) return
          updateIdea(selected.id, (idea) => applyTemplateToIdea(idea, template, options))
        }}
        onSaveCustom={(name, description) => {
          if (!selected) return
          persistCustomTemplates([
            ...customTemplates,
            createCustomTemplateFromIdea(selected, name, description, customTemplates),
          ])
        }}
        onCreateIdea={(template) => {
          setTemplateLibraryOpen(false)
          openNewIdea(template.id)
        }}
        onDeleteCustom={(templateId) => {
          persistCustomTemplates(customTemplates.filter((item) => item.id !== templateId))
        }}
      />
      <ModelSettingsModal open={modelSettingsOpen} onClose={() => setModelSettingsOpen(false)} />
      <McpConnectModal
        open={mcpOpen}
        syncMode={syncMode}
        syncing={syncing}
        onClose={() => setMcpOpen(false)}
        onSync={() => {
          void applySync(true)
        }}
      />
      <ExportModal
        key={exportOpen ? 'export-open' : 'export-closed'}
        open={exportOpen}
        idea={selected}
        onClose={() => setExportOpen(false)}
      />
      {selected && lightboxIndex !== null && (
        <ShotLightbox
          shots={sortedShots}
          index={lightboxIndex}
          visualStyle={selected.visualStyle}
          tags={selected.tags}
          previewTint={selectedTemplate?.previewTint}
          onClose={() => setLightboxIndex(null)}
          onChangeIndex={(next) => {
            setLightboxIndex(next)
            const shot = sortedShots[next]
            if (shot) selectShotIndex(next, boardMode === 'tile')
          }}
        />
      )}
    </div>
  )
}

function IdeaMeta({ idea, onOpenTemplates }: { idea: Idea; onOpenTemplates: () => void }) {
  const duration = totalDuration(idea.shots)
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <p>
        <span className="text-muted">风格 </span>
        {idea.visualStyle}
      </p>
      <p>
        <span className="text-muted">目标 </span>
        {idea.targetDurationSec}s
      </p>
      <p>
        <span className="text-muted">当前合计 </span>
        <span className="text-accent">{duration}s</span>
      </p>
      <p>
        <span className="text-muted">镜头 </span>
        {idea.shots.length} 个
      </p>
      {idea.templateName && (
        <button
          type="button"
          onClick={onOpenTemplates}
          className="border border-accent px-2 py-0.5 text-xs text-accent hover:bg-[#fff8ef]"
        >
          模板 · {idea.templateName}
        </button>
      )}
      {idea.isExample && <p className="text-accent">示例数据</p>}
    </div>
  )
}
