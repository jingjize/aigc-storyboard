export type AiProviderKind = 'llm' | 'image'
export type ImageProvider = 'openai' | 'wavespeed'

export interface AiEndpointConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export interface AiImageEndpointConfig extends AiEndpointConfig {
  provider: ImageProvider
}

export interface AiRuntimeConfig {
  llm: AiEndpointConfig
  image: AiImageEndpointConfig
}

export interface AiPublicEndpoint {
  baseUrl: string
  model: string
  apiKeySet: boolean
  apiKeyMasked: string
  configured: boolean
}

export interface AiPublicImageEndpoint extends AiPublicEndpoint {
  provider: ImageProvider
}

export interface AiPublicConfig {
  backend: true
  llm: AiPublicEndpoint
  image: AiPublicImageEndpoint
}

export interface AiConfigUpdate {
  llm?: {
    baseUrl?: string
    model?: string
    apiKey?: string
    clearApiKey?: boolean
  }
  image?: {
    provider?: ImageProvider
    baseUrl?: string
    model?: string
    apiKey?: string
    clearApiKey?: boolean
  }
}

export interface AiErrorPayload {
  error: string
  code?: string
  status?: number
  fallback?: boolean
}

export const DEFAULT_LLM_BASE_URL = 'https://api.openai.com/v1'
export const DEFAULT_IMAGE_BASE_URL = 'https://api.openai.com/v1'
export const DEFAULT_LLM_MODEL = 'gpt-4o-mini'
export const DEFAULT_IMAGE_MODEL = 'dall-e-3'
export const DEFAULT_IMAGE_PROVIDER = 'openai' as const
export const DEFAULT_WAVESPEED_BASE_URL = 'https://api.wavespeed.ai/api/v3'
export const DEFAULT_WAVESPEED_IMAGE_MODEL = 'wavespeed-ai/z-image/turbo'
export const WAVESPEED_SEEDREAM_V55_MODEL = 'bytedance/seedream-v5.5'
export const WAVESPEED_SEEDREAM_V50_PRO_MODEL = 'bytedance/seedream-v5.0-pro'
export const MAX_REFERENCE_IMAGES = 10
export const WAVESPEED_DEFAULT_SIZE = '1280*720'
export const WAVESPEED_DEFAULT_ASPECT_RATIO = '16:9'
export const WAVESPEED_DEFAULT_RESOLUTION = '1k'
export const WAVESPEED_DEFAULT_OUTPUT_FORMAT = 'png'

export function normalizeImageProvider(value: unknown): ImageProvider {
  return value === 'wavespeed' ? 'wavespeed' : 'openai'
}

export const SHOT_SCALES = ['特写', '近景', '中景', '全景', '远景', '大远景'] as const
export const CAMERA_MOVES = ['固定', '推镜', '拉镜', '摇镜', '移镜', '跟镜', '环绕', '升降'] as const
