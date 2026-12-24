import { useEffect, useMemo, useState } from 'react'

interface McpConnectModalProps {
  open: boolean
  syncMode: 'file' | 'local' | 'unknown'
  syncing: boolean
  onClose: () => void
  onSync: () => void
}

const TOOLS = [
  ['list_ideas', '列出点子，可按标签或关键词筛选'],
  ['get_idea', '按 ID 读取完整点子与全部分镜'],
  ['create_idea', '新建点子，可套用模板或直接写入分镜'],
  ['update_shot', '更新某一镜的景别、运镜、Prompt 或字幕'],
  ['add_shot', '向点子插入或追加一镜'],
  ['delete_shot', '删除一镜，至少保留 1 镜'],
  ['list_templates', '列出内置与自定义风格模板'],
  ['apply_template', '无损套用风格模板并替换 Prompt 关键词'],
  ['save_custom_template', '把当前风格保存为自定义模板'],
  ['export_storyboard', '导出 Markdown 或 JSON 分镜脚本'],
] as const

export function McpConnectModal({ open, syncMode, syncing, onClose, onSync }: McpConnectModalProps) {
  const [feedback, setFeedback] = useState<string | null>(null)
  const [info, setInfo] = useState<{ projectRoot: string; dataPath: string; serverPath: string } | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    void fetch('/api/mcp-info')
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (payload?.projectRoot && payload?.dataPath && payload?.serverPath) {
          setInfo(payload)
        }
      })
      .catch(() => {
        setInfo(null)
      })
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const configText = useMemo(() => {
    const serverPath = info?.serverPath ?? '<项目绝对路径>/dist-mcp/server.js'
    const dataPath = info?.dataPath ?? '<项目绝对路径>/.storyboard-data.json'
    return JSON.stringify(
      {
        mcpServers: {
          'aigc-storyboard': {
            command: 'node',
            args: [serverPath],
            env: {
              STORYBOARD_DATA_PATH: dataPath,
            },
          },
        },
      },
      null,
      2,
    )
  }, [info])

  if (!open) return null

  const copyConfig = async () => {
    try {
      await navigator.clipboard.writeText(configText)
    } catch {
      const area = document.createElement('textarea')
      area.value = configText
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
    }
    setFeedback('已复制 MCP 配置')
    window.setTimeout(() => setFeedback(null), 2400)
  }

  const statusLabel =
    syncMode === 'file' ? '已连接本地共享文件 · 开发模式实时同步' : '仅浏览器本地模式 · 静态打包无后端时回退 localStorage'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241c14]/45 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mcp-connect-title"
        className="flex max-h-[92vh] w-full max-w-3xl flex-col border border-line bg-surface shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-line px-6 py-4">
          <h2 id="mcp-connect-title" className="text-xl text-ink">
            MCP 接入
          </h2>
          <p className="mt-1 text-sm text-muted">让 Cursor / Claude Desktop 里的 Agent 直接读写同一份分镜数据。</p>
        </div>

        <div className="space-y-4 overflow-y-auto p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-line bg-[#fffaf2] px-4 py-3">
            <p className="text-sm text-ink">{statusLabel}</p>
            <button
              type="button"
              onClick={onSync}
              disabled={syncing}
              className="border border-line px-3 py-1.5 text-xs text-ink hover:border-accent disabled:opacity-50"
            >
              {syncing ? '正在同步…' : '立即同步'}
            </button>
          </div>

          <div className="border border-line bg-[#fffaf2] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm text-ink">一键复制 MCP 配置</h3>
              <button
                type="button"
                onClick={() => void copyConfig()}
                className="bg-accent px-3 py-1.5 text-xs text-[#fff8ef] hover:bg-accent-dim"
              >
                复制配置
              </button>
            </div>
            <p className="mt-2 text-xs text-muted">先执行 `npm run build:mcp`，再把下面配置粘进 Cursor 或 Claude Desktop。</p>
            <pre className="mt-3 overflow-x-auto border border-line bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink">
              {`npm run build:mcp\n\n${configText}`}
            </pre>
            {feedback && (
              <p className="mt-2 text-xs text-accent" role="status">
                {feedback}
              </p>
            )}
          </div>

          <div className="border border-line bg-[#fffaf2] p-4">
            <h3 className="text-sm text-ink">可用工具清单</h3>
            <ul className="mt-3 space-y-1.5">
              {TOOLS.map(([name, summary]) => (
                <li key={name} className="flex flex-wrap gap-x-3 text-xs">
                  <code className="text-accent">{name}</code>
                  <span className="text-muted">{summary}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-2 text-xs leading-relaxed text-muted">
              <p>示例 1：帮我新建一个 Live2D 30 秒分镜并导出 Markdown。</p>
              <p>示例 2：把当前点子套用毛绒玩偶模板，再补一镜特写并更新旁白。</p>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-line px-6 py-3">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-muted hover:text-ink">
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}
