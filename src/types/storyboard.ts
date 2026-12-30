export type IdeaFilterTag = '全部' | '短视频' | 'ACG' | 'MV'

export type IdeaTag = '短视频' | 'ACG' | 'MV'

export type ShotScale = '特写' | '近景' | '中景' | '全景' | '远景' | '大远景'

export type CameraMove = '固定' | '推镜' | '拉镜' | '摇镜' | '移镜' | '跟镜' | '环绕' | '升降'

export type ShotImageSource = 'upload' | 'paste' | 'mock-gen' | 'ai-gen'

export interface ShotBeat {
  id: string
  startSec: number
  endSec: number
  shotType: string
  cameraMove: string
  action: string
  dialogue?: string
}

export interface Shot {
  id: string
  order: number
  scale: ShotScale
  cameraMove: CameraMove
  durationSec: number
  sceneDescription: string
  imagePrompt: string
  videoPrompt: string
  imagePromptEn?: string
  videoPromptEn?: string
  subtitle: string
  audio?: string
  beats?: ShotBeat[]
  imageUrl?: string
  imageSource?: ShotImageSource
  imageLabel?: string
  usePrevShotRef?: boolean
}

export interface TemplatePreviewTint {
  bg: string
  bg2: string
  accent: string
  glow: string
  subject: string
  line: string
}

export interface RecommendedShot {
  scale: ShotScale
  cameraMove: CameraMove
}

export interface StyleTemplate {
  id: string
  name: string
  subtitle: string
  description: string
  defaultTags: IdeaTag[]
  visualStyle: string
  imagePromptKeywords: string
  videoPromptKeywords: string
  defaultDurationSec: number
  recommendedShots: RecommendedShot[]
  previewTint: TemplatePreviewTint
  isCustom?: boolean
}

export interface AppliedTemplateKeywords {
  image: string
  video: string
}

export interface CharacterRef {
  id: string
  label: string
  imageUrl: string
  name?: string
  note?: string
}

export interface StyleRef {
  imageUrl: string
  label?: string
}

export interface SceneRef {
  imageUrl: string
  label?: string
}

export interface Idea {
  id: string
  title: string
  tags: IdeaTag[]
  visualStyle: string
  targetDurationSec: number
  shots: Shot[]
  createdAt: string
  updatedAt?: string
  isExample?: boolean
  templateId?: string
  templateName?: string
  appliedTemplateKeywords?: AppliedTemplateKeywords
  characterRefs?: CharacterRef[]
  characterRefImage?: string
  sceneRef?: SceneRef | null
  styleRef?: StyleRef | null
  attachReferenceImages?: boolean
}

export type MainView = 'board' | 'timeline'

export type PromptLanguage = 'zh' | 'en'

export type StoryboardStage = '开场' | '铺垫' | '转折' | '高潮' | '收尾'

export interface StoryboardPlanShot {
  index: number
  stage: StoryboardStage | string
  durationSec: number
  visual: string
  dialogueIntent: string
  dialogue?: string
}

export interface StoryboardPlan {
  title: string
  visualStyle: string
  shotCount: number
  targetDurationSec: number
  pacing: string
  shots: StoryboardPlanShot[]
}

export interface NewIdeaForm {
  title: string
  tags: IdeaTag[]
  visualStyle: string
  targetDurationSec: number
  templateId?: string
  concept?: string
  shotCount?: number
  characterNotes?: string
  styleNotes?: string
  characterRefs?: CharacterRef[]
  sceneRef?: SceneRef | null
  plan?: StoryboardPlan
}
