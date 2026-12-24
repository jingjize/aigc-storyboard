export type AiProviderKind = 'llm' | 'image'

export interface AiEndpointConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export interface AiRuntimeConfig {
  llm: AiEndpointConfig
  image: AiEndpointConfig
}

export interface AiPublicEndpoint {
  baseUrl: string
  model: string
  apiKeySet: boolean
  apiKeyMasked: string
  configured: boolean
}

export interface AiPublicConfig {
  backend: true
  llm: AiPublicEndpoint
  image: AiPublicEndpoint
}

export interface AiConfigUpdate {
  llm?: {
    baseUrl?: string
    model?: string
    apiKey?: string
    clearApiKey?: boolean
  }
  image?: {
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

export const SHOT_SCALES = ['特写', '近景', '中景', '全景', '远景', '大远景'] as const
export const CAMERA_MOVES = ['固定', '推镜', '拉镜', '摇镜', '移镜', '跟镜', '环绕', '升降'] as const
