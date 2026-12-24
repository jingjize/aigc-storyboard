import { useEffect, useState } from 'react'
import {
  fetchAiConfig,
  saveAiConfig,
  testAiConnectivity,
  type AiPublicConfig,
  type ImageProvider,
} from '../lib/aiClient'

interface ModelSettingsModalProps {
  open: boolean
  onClose: () => void
}

const PRESETS = [
  {
    id: 'openai',
    name: 'OpenAI',
    llm: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    image: { baseUrl: 'https://api.openai.com/v1', model: 'dall-e-3' },
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    llm: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    image: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'black-forest-labs/FLUX.1-schnell' },
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    llm: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V3' },
    image: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'black-forest-labs/FLUX.1-schnell' },
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    llm: { baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
    image: { baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/dall-e-3' },
  },
] as const

const WAVESPEED_PRESET = {
  provider: 'wavespeed' as const,
  baseUrl: 'https://api.wavespeed.ai/api/v3',
  model: 'wavespeed-ai/z-image/turbo',
}

const WAVESPEED_SEEDREAM_PRESET = {
  provider: 'wavespeed' as const,
  baseUrl: 'https://api.wavespeed.ai/api/v3',
  model: 'bytedance/seedream-v5.5',
}

const EMPTY_DRAFT = {
  llm: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '' },
  image: { provider: 'openai' as ImageProvider, baseUrl: 'https://api.openai.com/v1', model: 'dall-e-3', apiKey: '' },
}

export function ModelSettingsModal({ open, onClose }: ModelSettingsModalProps) {
  const [config, setConfig] = useState<AiPublicConfig | null>(null)
  const [backendReady, setBackendReady] = useState(true)
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState<'llm' | 'image' | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    void fetchAiConfig().then((payload) => {
      if (!payload) {
        setBackendReady(false)
        setConfig(null)
        return
      }
      setBackendReady(true)
      setConfig(payload)
      setDraft({
        llm: { baseUrl: payload.llm.baseUrl, model: payload.llm.model, apiKey: '' },
        image: {
          provider: payload.image.provider === 'wavespeed' ? 'wavespeed' : 'openai',
          baseUrl: payload.image.baseUrl,
          model: payload.image.model,
          apiKey: '',
        },
      })
    })
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setDraft((prev) => ({
      llm: { ...prev.llm, ...preset.llm },
      image: { ...prev.image, ...preset.image, provider: 'openai' },
    }))
    setFeedback(`已填入 ${preset.name} 预设，请补全 API Key 后保存。`)
  }

  const applyWaveSpeedPreset = (preset: typeof WAVESPEED_PRESET, label: string) => {
    setDraft((prev) => ({
      ...prev,
      image: { ...prev.image, ...preset },
    }))
    setFeedback(`已填入 ${label} 预设，请补全 API Key 后保存。`)
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    try {
      const saved = await saveAiConfig(draft)
      setConfig(saved)
      setDraft((prev) => ({
        llm: { ...prev.llm, apiKey: '' },
        image: { ...prev.image, apiKey: '' },
      }))
      setFeedback('模型配置已保存到本地文件，页面不会回传明文 Key。')
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async (target: 'llm' | 'image') => {
    setTesting(target)
    setError(null)
    try {
      if (draft.llm.apiKey || draft.image.apiKey || draft.llm.baseUrl || draft.image.baseUrl) {
        const saved = await saveAiConfig(draft)
        setConfig(saved)
        setDraft((prev) => ({
          llm: { ...prev.llm, apiKey: '' },
          image: { ...prev.image, apiKey: '' },
        }))
      }
      const result = await testAiConnectivity(target)
      const item = result.results[target]
      if (!item?.ok) {
        setError(item?.message || '连通性测试失败')
        return
      }
      setFeedback(item.message)
    } catch (err) {
      setError(err instanceof Error ? err.message : '连通性测试失败')
    } finally {
      setTesting(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#241c14]/45 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-settings-title"
        className="flex max-h-[92vh] w-full max-w-3xl flex-col border border-line bg-surface shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-line px-6 py-4">
          <h2 id="model-settings-title" className="text-xl text-ink">
            模型设置
          </h2>
          <p className="mt-1 text-sm text-muted">
            配置 OpenAI 兼容的 LLM，以及 OpenAI 兼容或 WaveSpeedAI v3 生图服务。Key 只保存在本地服务端文件，不会写进前端代码。
          </p>
        </div>

        <div className="space-y-4 overflow-y-auto p-6">
          {!backendReady && (
            <p className="border border-line bg-[#fffaf2] px-4 py-3 text-sm text-muted">
              当前是静态或无后端环境，无法保存模型配置。分镜与生图会继续使用本地模拟。
            </p>
          )}

          <div className="border border-line bg-[#fffaf2] p-4">
            <h3 className="text-sm text-ink">常见厂商预设</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="border border-line px-3 py-1.5 text-xs text-ink hover:border-accent"
                >
                  {preset.name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => applyWaveSpeedPreset(WAVESPEED_PRESET, 'WaveSpeedAI')}
                className="border border-line px-3 py-1.5 text-xs text-ink hover:border-accent"
              >
                WaveSpeedAI
              </button>
              <button
                type="button"
                onClick={() => applyWaveSpeedPreset(WAVESPEED_SEEDREAM_PRESET, 'WaveSpeedAI · Seedream 5.5')}
                className="border border-line px-3 py-1.5 text-xs text-ink hover:border-accent"
              >
                WaveSpeedAI · Seedream 5.5
              </button>
            </div>
          </div>

          <EndpointFields
            title="LLM 分镜生成"
            hint="POST {baseUrl}/chat/completions"
            status={config?.llm}
            draft={draft.llm}
            testing={testing === 'llm'}
            disabled={!backendReady}
            onChange={(next) => setDraft((prev) => ({ ...prev, llm: next }))}
            onTest={() => void handleTest('llm')}
          />
          <ImageEndpointFields
            status={config?.image}
            draft={draft.image}
            testing={testing === 'image'}
            disabled={!backendReady}
            onChange={(next) => setDraft((prev) => ({ ...prev, image: next }))}
            onTest={() => void handleTest('image')}
          />

          {feedback && (
            <p className="text-xs text-accent" role="status">
              {feedback}
            </p>
          )}
          {error && (
            <p className="text-xs text-red-800" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-6 py-3">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-muted hover:text-ink">
            关闭
          </button>
          <button
            type="button"
            disabled={!backendReady || saving}
            onClick={() => void handleSave()}
            className="bg-accent px-4 py-2 text-sm text-[#fff8ef] hover:bg-accent-dim disabled:opacity-50"
          >
            {saving ? '正在保存…' : '保存配置'}
          </button>
        </div>
      </div>
    </div>
  )
}

function EndpointFields({
  title,
  hint,
  status,
  draft,
  testing,
  disabled,
  onChange,
  onTest,
}: {
  title: string
  hint: string
  status?: AiPublicConfig['llm']
  draft: { baseUrl: string; model: string; apiKey: string }
  testing: boolean
  disabled: boolean
  onChange: (next: { baseUrl: string; model: string; apiKey: string }) => void
  onTest: () => void
}) {
  return (
    <div className="border border-line bg-[#fffaf2] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm text-ink">{title}</h3>
          <p className="text-[11px] text-muted">{hint}</p>
        </div>
        <p className="text-xs text-muted">
          {status?.configured ? `已配置 · ${status.apiKeyMasked}` : '未配置 Key · 将回退本地模拟'}
        </p>
      </div>
      <label className="mt-3 block text-xs text-muted">
        Base URL
        <input
          value={draft.baseUrl}
          disabled={disabled}
          onChange={(event) => onChange({ ...draft, baseUrl: event.target.value })}
          className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
        />
      </label>
      <label className="mt-3 block text-xs text-muted">
        Model
        <input
          value={draft.model}
          disabled={disabled}
          onChange={(event) => onChange({ ...draft, model: event.target.value })}
          className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
        />
      </label>
      <label className="mt-3 block text-xs text-muted">
        API Key
        <input
          type="password"
          value={draft.apiKey}
          disabled={disabled}
          placeholder={status?.apiKeySet ? '已保存，留空则保持不变' : '粘贴 API Key'}
          onChange={(event) => onChange({ ...draft, apiKey: event.target.value })}
          className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
        />
      </label>
      <button
        type="button"
        disabled={disabled || testing}
        onClick={onTest}
        className="mt-3 border border-line px-3 py-1.5 text-xs text-ink hover:border-accent disabled:opacity-50"
      >
        {testing ? '正在测试…' : '测试连通性'}
      </button>
    </div>
  )
}

function ImageEndpointFields({
  status,
  draft,
  testing,
  disabled,
  onChange,
  onTest,
}: {
  status?: AiPublicConfig['image']
  draft: { provider: ImageProvider; baseUrl: string; model: string; apiKey: string }
  testing: boolean
  disabled: boolean
  onChange: (next: { provider: ImageProvider; baseUrl: string; model: string; apiKey: string }) => void
  onTest: () => void
}) {
  const wavespeed = draft.provider === 'wavespeed'
  return (
    <div className="border border-line bg-[#fffaf2] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm text-ink">分镜生图</h3>
          <p className="text-[11px] text-muted">
            {wavespeed ? 'POST {baseUrl}/{model}，再轮询 predictions/{id}/result' : 'POST {baseUrl}/images/generations'}
          </p>
        </div>
        <p className="text-xs text-muted">
          {status?.configured ? `已配置 · ${status.apiKeyMasked}` : '未配置 Key · 将回退本地模拟'}
        </p>
      </div>
      <label className="mt-3 block text-xs text-muted">
        协议
        <select
          value={draft.provider}
          disabled={disabled}
          onChange={(event) => onChange({ ...draft, provider: event.target.value as ImageProvider })}
          className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
        >
          <option value="openai">OpenAI 兼容 /images/generations</option>
          <option value="wavespeed">WaveSpeedAI v3</option>
        </select>
      </label>
      <label className="mt-3 block text-xs text-muted">
        Base URL
        <input
          value={draft.baseUrl}
          disabled={disabled}
          onChange={(event) => onChange({ ...draft, baseUrl: event.target.value })}
          className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
        />
      </label>
      <label className="mt-3 block text-xs text-muted">
        Model
        <input
          value={draft.model}
          disabled={disabled}
          onChange={(event) => onChange({ ...draft, model: event.target.value })}
          className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
        />
      </label>
      <label className="mt-3 block text-xs text-muted">
        API Key
        <input
          type="password"
          value={draft.apiKey}
          disabled={disabled}
          placeholder={status?.apiKeySet ? '已保存，留空则保持不变' : '粘贴 API Key'}
          onChange={(event) => onChange({ ...draft, apiKey: event.target.value })}
          className="mt-1 w-full border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
        />
      </label>
      {wavespeed && (
        <p className="mt-2 text-[11px] text-muted">
          连通性测试只做配置校验和非计费 GET 探测，不会发起真实生图 POST，避免误扣费。
          {/seedream-v5/i.test(draft.model)
            ? ' Seedream 5.5 等模型使用 aspect_ratio=16:9、resolution=1k、output_format=png，不传 size。'
            : ' z-image/turbo 等模型使用 size=1280*720。'}
        </p>
      )}
      <button
        type="button"
        disabled={disabled || testing}
        onClick={onTest}
        className="mt-3 border border-line px-3 py-1.5 text-xs text-ink hover:border-accent disabled:opacity-50"
      >
        {testing ? '正在测试…' : '测试连通性'}
      </button>
    </div>
  )
}
