import type { Idea, IdeaFilterTag } from '../types/storyboard'
import { totalDuration } from '../lib/generateStoryboard'

const FILTERS: IdeaFilterTag[] = ['全部', '短视频', 'ACG', 'MV']

interface IdeaSidebarProps {
  ideas: Idea[]
  selectedId: string | null
  filterTag: IdeaFilterTag
  search: string
  onFilterChange: (tag: IdeaFilterTag) => void
  onSearchChange: (query: string) => void
  onSelect: (id: string) => void
  onNewIdea: () => void
  onOpenTemplates: () => void
  onResetExamples: () => void
  onSync: () => void
}

export function IdeaSidebar({
  ideas,
  selectedId,
  filterTag,
  search,
  onFilterChange,
  onSearchChange,
  onSelect,
  onNewIdea,
  onOpenTemplates,
  onResetExamples,
  onSync,
}: IdeaSidebarProps) {
  const filtered = ideas.filter((idea) => {
    const tagOk =
      filterTag === '全部' || idea.tags.includes(filterTag as Exclude<IdeaFilterTag, '全部'>)
    const query = search.trim().toLowerCase()
    const searchOk =
      !query ||
      idea.title.toLowerCase().includes(query) ||
      idea.visualStyle.toLowerCase().includes(query) ||
      idea.tags.some((tag) => tag.toLowerCase().includes(query))
    return tagOk && searchOk
  })

  return (
    <aside className="flex h-full w-[300px] shrink-0 flex-col border-r border-line bg-surface">
      <div className="border-b border-line p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] tracking-[0.22em] text-muted">分镜本</p>
            <h1 className="text-base text-ink">灵感点子库</h1>
          </div>
          <span className="border border-line px-1.5 py-0.5 text-[10px] text-muted">示例数据</span>
        </div>
        <button
          type="button"
          onClick={onNewIdea}
          className="mb-3 w-full bg-accent px-3 py-2 text-sm font-medium text-[#fff8ef] transition hover:bg-accent-dim"
        >
          ＋ 新建点子
        </button>
        <button
          type="button"
          onClick={onOpenTemplates}
          className="mb-3 w-full border border-line px-3 py-2 text-sm text-ink transition hover:border-accent hover:text-accent"
        >
          模板库 / 套用模板
        </button>
        <input
          type="search"
          placeholder="搜索标题、风格、标签…"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          className="mb-3 w-full border border-line px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onFilterChange(tag)}
              className={`px-2 py-1 text-xs transition ${
                filterTag === tag
                  ? 'bg-accent text-[#fff8ef]'
                  : 'border border-line text-muted hover:text-ink'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {filtered.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted">没有匹配的点子，试试其他筛选条件。</p>
        ) : (
          <ul className="space-y-1">
            {filtered.map((idea) => {
              const active = idea.id === selectedId
              const duration = totalDuration(idea.shots)
              return (
                <li key={idea.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(idea.id)}
                    className={`w-full border px-3 py-3 text-left transition ${
                      active
                        ? 'border-accent bg-[#fff8ef]'
                        : 'border-transparent hover:border-line hover:bg-[#fff8ef]/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium leading-snug text-ink">{idea.title}</span>
                      {idea.isExample && <span className="shrink-0 text-[10px] text-accent">示例</span>}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted">{idea.visualStyle}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {idea.tags.map((tag) => (
                        <span
                          key={tag}
                          className="border border-line px-1.5 py-0.5 text-[10px] text-muted"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="mt-2 text-[10px] text-muted">
                      {idea.shots.length} 镜 · 约 {duration}s
                    </p>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2 border-t border-line p-3">
        <button
          type="button"
          onClick={onSync}
          className="w-full border border-line px-3 py-2 text-xs text-muted transition hover:border-accent hover:text-accent"
        >
          同步刷新
        </button>
        <button
          type="button"
          onClick={onResetExamples}
          className="w-full border border-line px-3 py-2 text-xs text-muted transition hover:border-accent hover:text-accent"
        >
          重置示例数据
        </button>
      </div>
    </aside>
  )
}
