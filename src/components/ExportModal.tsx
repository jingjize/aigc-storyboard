import { useEffect, useMemo, useState } from 'react'
import type { Idea } from '../types/storyboard'
import { toExportJson, toMarkdown } from '../lib/exportMarkdown'

interface ExportModalProps {
  open: boolean
  idea: Idea | null
  onClose: () => void
}

export function ExportModal({ open, idea, onClose }: ExportModalProps) {
  const [feedback, setFeedback] = useState<string | null>(null)
  const markdown = useMemo(() => (idea ? toMarkdown(idea) : ''), [idea])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open || !idea) return null

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdown)
    } catch {
      const area = document.createElement('textarea')
      area.value = markdown
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
    }
    setFeedback('已复制 Markdown 分镜表到剪贴板')
    window.setTimeout(() => setFeedback(null), 3000)
  }

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(toExportJson(idea), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    const safeName = idea.title.replace(/[^\w\u4e00-\u9fa5]+/g, '_').slice(0, 40)
    anchor.href = url
    anchor.download = `${safeName || 'storyboard'}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    setFeedback('已下载 JSON 文件')
    window.setTimeout(() => setFeedback(null), 3000)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#241c14]/45 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col border border-line bg-surface shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-line p-6">
          <h2 id="export-title" className="text-xl text-ink">
            导出脚本
          </h2>
          <p className="mt-1 text-sm text-muted">{idea.title}</p>
          <p className="mt-2 text-xs text-muted">
            JSON 仅保留 hasPreviewImage / imageSource 等精简字段，不写入超长图片数据。
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copyMarkdown}
              className="bg-accent px-4 py-2 text-sm font-medium text-[#fff8ef] hover:bg-accent-dim"
            >
              复制 Markdown
            </button>
            <button
              type="button"
              onClick={downloadJson}
              className="border border-line px-4 py-2 text-sm text-ink hover:border-accent"
            >
              下载 JSON
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ml-auto px-4 py-2 text-sm text-muted hover:text-ink"
            >
              关闭
            </button>
          </div>
          {feedback && (
            <p className="mt-3 border border-accent/30 bg-[#fff8ef] px-3 py-2 text-sm text-accent" role="status">
              {feedback}
            </p>
          )}
        </div>
        <div className="flex-1 overflow-auto p-6">
          <p className="mb-2 text-xs text-muted">Markdown 预览</p>
          <pre className="whitespace-pre-wrap border border-line bg-[#fffaf2] p-4 font-mono text-xs leading-relaxed text-ink">
            {markdown}
          </pre>
        </div>
      </div>
    </div>
  )
}
