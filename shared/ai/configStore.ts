import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  DEFAULT_IMAGE_BASE_URL,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_LLM_BASE_URL,
  DEFAULT_LLM_MODEL,
  type AiConfigUpdate,
  type AiEndpointConfig,
  type AiPublicConfig,
  type AiPublicEndpoint,
  type AiRuntimeConfig,
} from './types'

interface StoredAiConfig {
  llm?: Partial<AiEndpointConfig>
  image?: Partial<AiEndpointConfig>
}

export function getAiConfigPath(): string {
  return resolve(process.env.STORYBOARD_AI_CONFIG_PATH || '.storyboard-ai-config.json')
}

function envValue(name: string): string {
  return (process.env[name] ?? '').trim()
}

function envDefaults(): AiRuntimeConfig {
  return {
    llm: {
      baseUrl: envValue('LLM_BASE_URL') || DEFAULT_LLM_BASE_URL,
      apiKey: envValue('LLM_API_KEY'),
      model: envValue('LLM_MODEL') || DEFAULT_LLM_MODEL,
    },
    image: {
      baseUrl: envValue('IMAGE_BASE_URL') || DEFAULT_IMAGE_BASE_URL,
      apiKey: envValue('IMAGE_API_KEY'),
      model: envValue('IMAGE_MODEL') || DEFAULT_IMAGE_MODEL,
    },
  }
}

function readStoredConfig(): StoredAiConfig {
  try {
    const parsed = JSON.parse(readFileSync(getAiConfigPath(), 'utf8')) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as StoredAiConfig
  } catch {
    return {}
  }
}

function pickString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

function mergeEndpoint(stored: Partial<AiEndpointConfig> | undefined, fallback: AiEndpointConfig): AiEndpointConfig {
  return {
    baseUrl: pickString(stored?.baseUrl, fallback.baseUrl).replace(/\/+$/, ''),
    apiKey: typeof stored?.apiKey === 'string' && stored.apiKey.trim() ? stored.apiKey.trim() : fallback.apiKey,
    model: pickString(stored?.model, fallback.model),
  }
}

export function readAiRuntimeConfig(): AiRuntimeConfig {
  const defaults = envDefaults()
  const stored = readStoredConfig()
  return {
    llm: mergeEndpoint(stored.llm, defaults.llm),
    image: mergeEndpoint(stored.image, defaults.image),
  }
}

export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim()
  if (!trimmed) return ''
  if (trimmed.length <= 8) return '****'
  return `${trimmed.slice(0, 3)}****${trimmed.slice(-4)}`
}

function toPublicEndpoint(endpoint: AiEndpointConfig): AiPublicEndpoint {
  const apiKeySet = Boolean(endpoint.apiKey)
  return {
    baseUrl: endpoint.baseUrl,
    model: endpoint.model,
    apiKeySet,
    apiKeyMasked: maskApiKey(endpoint.apiKey),
    configured: Boolean(endpoint.baseUrl && endpoint.apiKey && endpoint.model),
  }
}

export function readAiPublicConfig(): AiPublicConfig {
  const runtime = readAiRuntimeConfig()
  return {
    backend: true,
    llm: toPublicEndpoint(runtime.llm),
    image: toPublicEndpoint(runtime.image),
  }
}

function applyEndpointUpdate(
  current: AiEndpointConfig,
  stored: Partial<AiEndpointConfig> | undefined,
  update: AiConfigUpdate['llm'],
): AiEndpointConfig {
  const next: AiEndpointConfig = {
    baseUrl: pickString(update?.baseUrl, current.baseUrl).replace(/\/+$/, ''),
    model: pickString(update?.model, current.model),
    apiKey: current.apiKey,
  }

  if (update?.clearApiKey) {
    next.apiKey = ''
  } else if (typeof update?.apiKey === 'string' && update.apiKey.trim() && !isMaskedPlaceholder(update.apiKey)) {
    next.apiKey = update.apiKey.trim()
  } else if (typeof stored?.apiKey === 'string') {
    next.apiKey = stored.apiKey
  }

  return next
}

function isMaskedPlaceholder(value: string): boolean {
  return value.includes('****')
}

export function writeAiRuntimeConfig(update: AiConfigUpdate): AiPublicConfig {
  const current = readAiRuntimeConfig()
  const stored = readStoredConfig()
  const nextStored: StoredAiConfig = {
    llm: applyEndpointUpdate(current.llm, stored.llm, update.llm),
    image: applyEndpointUpdate(current.image, stored.image, update.image),
  }
  const filePath = getAiConfigPath()
  mkdirSync(dirname(filePath), { recursive: true })
  writeFileSync(filePath, `${JSON.stringify(nextStored, null, 2)}\n`, 'utf8')
  return readAiPublicConfig()
}

export function isEndpointConfigured(endpoint: AiEndpointConfig): boolean {
  return Boolean(endpoint.baseUrl && endpoint.apiKey && endpoint.model)
}
