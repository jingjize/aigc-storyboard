interface ShotSwitcherBarProps {
  shotCount: number
  currentIndex: number
  mode: 'focus' | 'tile'
  onPrev: () => void
  onNext: () => void
  onSelect: (index: number) => void
  onModeChange: (mode: 'focus' | 'tile') => void
}

export function ShotSwitcherBar({
  shotCount,
  currentIndex,
  mode,
  onPrev,
  onNext,
  onSelect,
  onModeChange,
}: ShotSwitcherBarProps) {
  const canPrev = currentIndex > 0
  const canNext = currentIndex < shotCount - 1

  return (
    <div
      data-testid="shot-switcher"
      className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-6 py-2"
    >
      <button
        type="button"
        data-testid="shot-prev"
        disabled={!canPrev}
        onClick={onPrev}
        className="border border-line px-3 py-1.5 text-xs text-accent hover:border-accent disabled:opacity-30"
      >
        ← 上一镜
      </button>
      <span className="min-w-[5.5rem] text-center text-xs text-ink" data-testid="shot-counter">
        第 {currentIndex + 1} / {shotCount} 镜
      </span>
      <div className="flex max-w-full flex-wrap items-center gap-1" role="group" aria-label="镜号快速点选">
        {Array.from({ length: shotCount }, (_, index) => (
          <button
            key={index}
            type="button"
            data-testid={`shot-jump-${index + 1}`}
            onClick={() => onSelect(index)}
            className={`h-7 min-w-7 border px-1.5 text-[11px] ${
              index === currentIndex
                ? 'border-accent bg-accent text-[#fff8ef]'
                : 'border-line text-muted hover:border-accent hover:text-ink'
            }`}
          >
            {String(index + 1).padStart(2, '0')}
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid="shot-next"
        disabled={!canNext}
        onClick={onNext}
        className="border border-line px-3 py-1.5 text-xs text-accent hover:border-accent disabled:opacity-30"
      >
        下一镜 →
      </button>
      <span className="text-[10px] tracking-wide text-muted">← / →</span>
      <div className="ml-auto flex border border-line bg-[#fffaf2] p-0.5" role="group" aria-label="画板显示模式">
        <button
          type="button"
          data-testid="board-mode-focus"
          onClick={() => onModeChange('focus')}
          className={`px-2.5 py-1 text-[11px] ${mode === 'focus' ? 'bg-accent text-[#fff8ef]' : 'text-muted hover:text-ink'}`}
        >
          单镜聚焦
        </button>
        <button
          type="button"
          data-testid="board-mode-tile"
          onClick={() => onModeChange('tile')}
          className={`px-2.5 py-1 text-[11px] ${mode === 'tile' ? 'bg-accent text-[#fff8ef]' : 'text-muted hover:text-ink'}`}
        >
          全部平铺
        </button>
      </div>
    </div>
  )
}
