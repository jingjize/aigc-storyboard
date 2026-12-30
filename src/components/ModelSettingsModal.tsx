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

const LLM_PRESETS = [
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'siliconflow', name: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V3' },
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
] as const

const IMAGE_PRESETS = [
  {
    id: 'openai',
    name: 'OpenAI',
    provider: 'openai' as const,
    baseUrl: 'https://api.openai.com/v1',
    model: 'dall-e-3',
  },
  {
    id: 'siliconflow-flux',
    name: '硅基流动 FLUX',
    provider: 'openai' as const,
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'black-forest-labs/FLUX.1-schnell',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    provider: 'openai' as const,
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/dall-e-3',
  },
  {
    id: 'wavespeed-z-image',
    name: 'WaveSpeedAI · z-image/turbo',
    provider: 'wavespeed' as const,
    baseUrl: 'https://api.wavespeed.ai/api/v3',
    model: 'wavespeed-ai/z-image/turbo',
  },
  {
    id: 'wavespeed-seedream',
    name: 'WaveSpeedAI · Seedream 5.5',
    provider: 'wavespeed' as const,
    baseUrl: 'https://api.wavespeed.ai/api/v3',
    model: 'bytedance/seedream-v5.5',
  },
] as const

const EMPTY_DRAFT = {
  llm: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '' },
  image: { provider: 'openai' as ImageProvider, baseUrl: 'https://api.openai.com/v1', model: 'dall-e-3', apiKey: '' },
}

export function ModelSettingsModal({ open, onClose }: ModelSettingsModalProps) {
  const [config, setConfig] = useState<AiPublicConfig | null>(null)
  const [backendReady, setBackendReady] = useState(true)
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [saving, setSaving] = useState<'llm' | 'image' | null>(null)
  const [testing, setTesting] = useState<'llm' | 'image' | null>(null)
  const [llmFeedback, setLlmFeedback] = useState<string | null>(null)
  const [llmError, setLlmError] = useState<string | null>(null)
  const [imageFeedback, setImageFeedback] = useState<string | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)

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

  const applyLlmPreset = (preset: (typeof LLM_PRESETS)[number]) => {
    setDraft((prev) => ({
      ...prev,
      llm: { ...prev.llm, baseUrl: preset.baseUrl, model: preset.model },
    }))
    setLlmError(null)
    setLlmFeedback(`已填入 ${preset.name} LLM 预设，请补全 API Key 后保存。`)
  }

  const applyImagePreset = (preset: (typeof IMAGE_PRESETS)[number]) => {
    setDraft((prev) => ({
      ...prev,
      image: {
        ...prev.image,
        provider: preset.provider,
        baseUrl: preset.baseUrl,
        model: preset.model,
      },
    }))
    setImageError(null)
    setImageFeedback(`已填入 ${preset.name} 生图预设，请补全 API Key 后保存。`)
  }

  const handleSaveLlm = async () => {
    setSaving('llm')
    setLlmError(null)
    try {
      const saved = await saveAiConfig({ llm: draft.llm })
      setConfig(saved)
      setDraft((prev) => ({ ...prev, llm: { ...prev.llm, apiKey: '' } }))
      setLlmFeedback('LLM 配置已保存到本地文件，页面不会回传明文 Key。')
    } catch (err) {
      setLlmError(err instanceof Error ? err.message : 'LLM 保存失败')
    } finally {
      setSaving(null)
    }
  }

  const handleSaveImage = async () => {
    setSaving('image')
    setImageError(null)
    try {
      const saved = await saveAiConfig({ image: draft.image })
      setConfig(saved)
      setDraft((prev) => ({ ...prev, image: { ...prev.image, apiKey: '' } }))
      setImageFeedback('生图配置已保存到本地文件，页面不会回传明文 Key。')
    } catch (err) {
      setImageError(err instanceof Error ? err.message : '生图保存失败')
    } finally {
      setSaving(null)
    }
  }

  const handleTestLlm = async () => {
    setTesting('llm')
    setLlmError(null)
    try {
      const saved = await saveAiConfig({ llm: draft.llm })
      setConfig(saved)
      setDraft((prev) => ({ ...prev, llm: { ...prev.llm, apiKey: '' } }))
      const result = await testAiConnectivity('llm')
      const item = result.results.llm
      if (!item?.ok) {
        setLlmError(item?.message || 'LLM 连通性测试失败')
        return
      }
      setLlmFeedback(item.message)
    } catch (err) {
      setLlmError(err instanceof Error ? err.message : 'LLM 连通性测试失败')
    } finally {
      setTesting(null)
    }
  }

  const handleTestImage = async () => {
    setTesting('image')
    setImageError(null)
    try {
      const saved = await saveAiConfig({ image: draft.image })
      setConfig(saved)
      setDraft((prev) => ({ ...prev, image: { ...prev.image, apiKey: '' } }))
      const result = await testAiConnectivity('image')
      const item = result.results.image
      if (!item?.ok) {
        setImageError(item?.message || '生图连通性测试失败')
        return
      }
      setImageFeedback(item.message)
    } catch (err) {
      setImageError(err instanceof Error ? err.message : '生图连通性测试失败')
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
            LLM 分镜生成与分镜生图分开配置、分开保存。Key 只保存在本地服务端文件，不会写进前端代码。
          </p>
        </div>

        <div className="space-y-4 overflow-y-auto p-6">
          {!backendReady && (
            <p className="border border-line bg-[#fffaf2] px-4 py-3 text-sm text-muted">
              当前是静态或无后端环境，无法保存模型配置。分镜与生图会继续使用本地模拟。
            </p>
          )}

          <EndpointFields
            title="LLM 分镜生成"
            hint="POST {baseUrl}/chat/completions"
            status={config?.llm}
            draft={draft.llm}
            presets={LLM_PRESETS}
            saving={saving === 'llm'}
            testing={testing === 'llm'}
            disabled={!backendReady}
            feedback={llmFeedback}
            error={llmError}
            onApplyPreset={applyLlmPreset}
            onChange={(next) => setDraft((prev) => ({ ...prev, llm: next }))}
            onSave={() => void handleSaveLlm()}
            onTest={() => void handleTestLlm()}
          />
          <ImageEndpointFields
            status={config?.image}
            draft={draft.image}
            presets={IMAGE_PRESETS}
            saving={saving === 'image'}
            testing={testing === 'image'}
            disabled={!backendReady}
            feedback={imageFeedback}
            error={imageError}
            onApplyPreset={applyImagePreset}
            onChange={(next) => setDraft((prev) => ({ ...prev, image: next }))}
            onSave={() => void handleSaveImage()}
            onTest={() => void handleTestImage()}
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-6 py-3">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-muted hover:text-ink">
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}

function PresetButtons<T extends { id: string; name: string }>({
  presets,
  disabled,
  onApply,
}: {
  presets: readonly T[]
  disabled: boolean
  onApply: (preset: T) => void
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {presets.map((preset) => (
        <button
          key={preset.id}
          type="button"
          disabled={disabled}
          onClick={() => onApply(preset)}
          className="border border-line px-3 py-1.5 text-xs text-ink hover:border-accent disabled:opacity-50"
        >
          {preset.name}
        </button>
      ))}
    </div>
  )
}

function CardActions({
  saving,
  testing,
  disabled,
  onSave,
  onTest,
}: {
  saving: boolean
  testing: boolean
  disabled: boolean
  onSave: () => void
  onTest: () => void
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        disabled={disabled || saving}
        onClick={onSave}
        className="bg-accent px-3 py-1.5 text-xs text-[#fff8ef] hover:bg-accent-dim disabled:opacity-50"
      >
        {saving ? '正在保存…' : '保存配置'}
      </button>
      <button
        type="button"
        disabled={disabled || testing}
        onClick={onTest}
        className="border border-line px-3 py-1.5 text-xs text-ink hover:border-accent disabled:opacity-50"
      >
        {testing ? '正在测试…' : '测试连通性'}
      </button>
    </div>
  )
}

function CardFeedback({ feedback, error }: { feedback: string | null; error: string | null }) {
  return (
    <>
      {feedback && (
        <p className="mt-2 text-xs text-accent" role="status">
          {feedback}
        </p>
      )}
      {error && (
        <p className="mt-2 text-xs text-red-800" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

function EndpointFields({
  title,
  hint,
  status,
  draft,
  presets,
  saving,
  testing,
  disabled,
  feedback,
  error,
  onApplyPreset,
  onChange,
  onSave,
  onTest,
}: {
  title: string
  hint: string
  status?: AiPublicConfig['llm']
  draft: { baseUrl: string; model: string; apiKey: string }
  presets: typeof LLM_PRESETS
  saving: boolean
  testing: boolean
  disabled: boolean
  feedback: string | null
  error: string | null
  onApplyPreset: (preset: (typeof LLM_PRESETS)[number]) => void
  onChange: (next: { baseUrl: string; model: string; apiKey: string }) => void
  onSave: () => void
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
      <PresetButtons presets={presets} disabled={disabled} onApply={onApplyPreset} />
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
      <CardActions saving={saving} testing={testing} disabled={disabled} onSave={onSave} onTest={onTest} />
      <CardFeedback feedback={feedback} error={error} />
    </div>
  )
}

function ImageEndpointFields({
  status,
  draft,
  presets,
  saving,
  testing,
  disabled,
  feedback,
  error,
  onApplyPreset,
  onChange,
  onSave,
  onTest,
}: {
  status?: AiPublicConfig['image']
  draft: { provider: ImageProvider; baseUrl: string; model: string; apiKey: string }
  presets: typeof IMAGE_PRESETS
  saving: boolean
  testing: boolean
  disabled: boolean
  feedback: string | null
  error: string | null
  onApplyPreset: (preset: (typeof IMAGE_PRESETS)[number]) => void
  onChange: (next: { provider: ImageProvider; baseUrl: string; model: string; apiKey: string }) => void
  onSave: () => void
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
      <PresetButtons presets={presets} disabled={disabled} onApply={onApplyPreset} />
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
      <CardActions saving={saving} testing={testing} disabled={disabled} onSave={onSave} onTest={onTest} />
      <CardFeedback feedback={feedback} error={error} />
    </div>
  )
}
