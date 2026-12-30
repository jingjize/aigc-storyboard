import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'

const mockPort = 18787
const appPort = 5179
const mockBase = `http://127.0.0.1:${mockPort}/v1`
const appBase = `http://127.0.0.1:${appPort}`
const workdir = mkdtempSync(join(tmpdir(), 'storyboard-ai-'))
const configPath = join(workdir, 'ai-config.json')
const dataPath = join(workdir, 'store.json')
const assetsDir = join(workdir, '.storyboard-assets')
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor(url, timeoutMs = 20000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url)
      if (response.ok || response.status === 404) return
    } catch {
      /* retry */
    }
    await wait(200)
  }
  throw new Error(`Timed out waiting for ${url}`)
}

function start(command, args, env) {
  const child = spawn(command, args, {
    cwd: process.cwd(),
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  child.stdout.on('data', (chunk) => process.stdout.write(chunk))
  child.stderr.on('data', (chunk) => process.stderr.write(chunk))
  return child
}

function stop(child) {
  if (!child?.pid) return
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    try {
      child.kill('SIGTERM')
    } catch {
      /* already exited */
    }
  }
}

async function jsonFetch(path, init) {
  const response = await fetch(`${appBase}${path}`, init)
  const payload = await response.json()
  return { response, payload }
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const BOILERPLATE = [
  '按镜头时长完成动作与运镜',
  '主体进入画面并建立动作起点',
  '主体推进核心动作',
  '主体完成收束动作',
  '表情与细节开始可读',
]

function assertBeatVideoPrompt(shot, label) {
  const prompt = String(shot.videoPrompt || '')
  const promptEn = String(shot.videoPromptEn || '')
  assert(Array.isArray(shot.beats) && shot.beats.length >= 1, `${label} missing beats`)
  if (shot.durationSec >= 6) {
    assert(shot.beats.length >= 2, `${label} should split a ${shot.durationSec}s shot into multiple beats`)
  }
  assert(prompt.includes('人物外观严格参考'), `${label} videoPrompt missing character reference: ${prompt}`)
  assert(prompt.includes('画风参考图'), `${label} videoPrompt missing style reference: ${prompt}`)
  assert(/(?:^|\n)0-\d+s｜/.test(prompt), `${label} videoPrompt missing beat line format: ${prompt}`)
  assert(new RegExp(`(?:^|\\n)\\d+-${shot.durationSec}s｜`).test(prompt), `${label} videoPrompt missing duration end: ${prompt}`)
  assert(prompt.includes('\n'), `${label} videoPrompt should be line-broken: ${prompt}`)
  assert(
    prompt.includes('无台词') || (/[“"].+[”"]/.test(prompt) && /(说|台词)/.test(prompt)),
    `${label} videoPrompt missing precise dialogue: ${prompt}`,
  )
  if (/[“"「『].+[”"」』]/.test(prompt)) {
    assert(prompt.includes('完整说完本段台词后再切画面'), `${label} videoPrompt missing anti-rush constraint: ${prompt}`)
    assert(
      promptEn.includes('Keep camera on the speaker until the line finishes before cutting'),
      `${label} videoPromptEn missing anti-rush constraint: ${promptEn}`,
    )
  }
  assert(prompt.includes('无 BGM，保留音效：'), `${label} videoPrompt missing default no-BGM SFX line: ${prompt}`)
  assert(!/(?:BGM|背景音乐|配乐)/.test(prompt.replace(/无 BGM/g, '')), `${label} videoPrompt still mentions BGM: ${prompt}`)
  assert(promptEn.includes('style reference') || promptEn.includes('character'), `${label} videoPromptEn missing reference: ${promptEn}`)
  assert(/(?:^|\n)0-\d+s｜/.test(promptEn), `${label} videoPromptEn missing beat line format: ${promptEn}`)
  assert(promptEn.includes('No BGM, keep SFX:'), `${label} videoPromptEn missing default no-BGM SFX line: ${promptEn}`)
  for (const marker of BOILERPLATE) {
    assert(!prompt.includes(marker) && !promptEn.includes(marker), `${label} still contains boilerplate "${marker}"`)
  }
  const scales = new Set(shot.beats.map((beat) => beat.shotType))
  const moves = new Set(shot.beats.map((beat) => beat.cameraMove))
  if (shot.beats.length > 1) {
    assert(scales.size >= 1 && moves.size >= 1, `${label} beats missing scale/move`)
  }
}

function listAssetFiles(dir = assetsDir) {
  if (!existsSync(dir)) return []
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listAssetFiles(full))
    else files.push(full)
  }
  return files
}

async function assertPersistedAsset(imageUrl, label) {
  assert(String(imageUrl).startsWith('/api/assets/'), `${label} did not return /api/assets path: ${imageUrl}`)
  const relative = String(imageUrl).slice('/api/assets/'.length)
  const filePath = join(assetsDir, relative)
  assert(existsSync(filePath), `${label} file missing: ${filePath}`)
  const bytes = readFileSync(filePath)
  assert(bytes.length > 8, `${label} file empty`)
  const response = await fetch(`${appBase}${imageUrl}`)
  assert(response.ok, `${label} GET ${imageUrl} failed: ${response.status}`)
  const contentType = response.headers.get('content-type') || ''
  assert(contentType.startsWith('image/'), `${label} Content-Type mismatch: ${contentType}`)
  const fetched = Buffer.from(await response.arrayBuffer())
  assert(fetched.equals(bytes), `${label} GET bytes did not match disk file`)
}

function rawGet(path) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: appPort, path, method: 'GET' }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () =>
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
        }),
      )
    })
    req.on('error', reject)
    req.end()
  })
}

const mock = start('node', ['scripts/mock-openai-server.mjs'], {
  MOCK_OPENAI_PORT: String(mockPort),
})
const vite = start('node', ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(appPort), '--strictPort', '--bypass-lock'], {
  STORYBOARD_AI_CONFIG_PATH: configPath,
  STORYBOARD_DATA_PATH: dataPath,
  STORYBOARD_ASSETS_DIR: assetsDir,
  LLM_API_KEY: '',
  IMAGE_API_KEY: '',
  LLM_BASE_URL: mockBase,
  IMAGE_BASE_URL: mockBase,
  IMAGE_PROVIDER: 'openai',
  WAVESPEED_POLL_INTERVAL_MS: '40',
  WAVESPEED_POLL_TIMEOUT_MS: '8000',
})

let failed = false
try {
  await waitFor(`http://127.0.0.1:${mockPort}/health`)
  await waitFor(`${appBase}/api/ai/config`)

  const bundled = join(workdir, 'parse-storyboard.mjs')
  await build({
    entryPoints: ['shared/ai/parseStoryboard.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: bundled,
  })
  const beatsBundled = join(workdir, 'shot-beats.mjs')
  await build({
    entryPoints: ['shared/ai/shotBeats.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: beatsBundled,
  })
  const { parseStoryboardContent } = await import(bundled)
  const { composeVideoPromptFromBeats, deriveBeatsFromShot, normalizeBeats, rescaleBeats } = await import(beatsBundled)
  const pacingBundled = join(workdir, 'dialogue-pacing.mjs')
  await build({
    entryPoints: ['shared/ai/dialoguePacing.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: pacingBundled,
  })
  const { analyzeDialoguePacing, countSpokenChars } = await import(pacingBundled)
  const prefixed = analyzeDialoguePacing('大肥鱼：今晚吃什么', 2)
  assert(countSpokenChars('大肥鱼：今晚吃什么') === 5, `speaker prefix should be ignored, got ${countSpokenChars('大肥鱼：今晚吃什么')}`)
  assert(prefixed.recommendedDurationSec === Math.ceil(5 / 3.5) + 1, 'recommended duration should follow 3.5 chars/sec plus 1')
  assert(prefixed.isTight === true, '2s should be tight for a 5-character line')
  const silent = analyzeDialoguePacing('无台词，仅环境音', 1)
  assert(silent.spokenChars === 0 && silent.recommendedDurationSec === null && silent.isTight === false, 'no-dialogue placeholder should not warn')
  const longLine = analyzeDialoguePacing('女主轻声说“今晚的风好像把那封旧信吹回来了。”，口型与台词同步', 2)
  assert(longLine.spokenChars === 15, `quoted line should count 15 spoken chars, got ${longLine.spokenChars}`)
  assert(longLine.recommendedDurationSec === 6 && longLine.isTight, '15-character line at 2s should recommend 6s')
  const audioBundled = join(workdir, 'audio-canon.mjs')
  await build({
    entryPoints: ['shared/ai/audioCanon.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: audioBundled,
  })
  const { formatVideoPromptAudioLine, sanitizeShotAudio } = await import(audioBundled)
  const composedZh = composeVideoPromptFromBeats(
    {
      durationSec: 6,
      scale: '全景',
      cameraMove: '推镜',
      sceneDescription: '雨夜巷口',
      subtitle: '女主轻声说“今晚的风，好像把旧信又吹回来了。”',
      audio: '远处雨声',
      beats: [
        {
          id: 'b1',
          startSec: 0,
          endSec: 3,
          shotType: '全景',
          cameraMove: '推镜',
          action: '雨夜巷口纸灯笼在风里轻轻晃动',
        },
        {
          id: 'b2',
          startSec: 3,
          endSec: 6,
          shotType: '特写',
          cameraMove: '静止',
          action: '灯笼穗子停在画面中央',
          dialogue: '女主轻声说“今晚的风，好像把旧信又吹回来了。”，口型与台词同步',
        },
      ],
    },
    { characterLabels: ['女主'], styleLabel: '水彩夜景' },
    'zh',
  )
  const composedEn = composeVideoPromptFromBeats(
    {
      durationSec: 6,
      scale: '全景',
      cameraMove: '推镜',
      sceneDescription: '雨夜巷口',
      subtitle: '女主轻声说“今晚的风，好像把旧信又吹回来了。”',
      audio: '远处雨声',
      beats: [
        {
          id: 'b1',
          startSec: 0,
          endSec: 3,
          shotType: '全景',
          cameraMove: '推镜',
          action: '雨夜巷口纸灯笼在风里轻轻晃动',
        },
        {
          id: 'b2',
          startSec: 3,
          endSec: 6,
          shotType: '特写',
          cameraMove: '静止',
          action: '灯笼穗子停在画面中央',
          dialogue: '女主轻声说“今晚的风，好像把旧信又吹回来了。”，口型与台词同步',
        },
      ],
    },
    { characterLabels: ['女主'], styleLabel: '水彩夜景' },
    'en',
  )
  assert(composedZh.includes('人物外观严格参考人物参考图（女主）'), 'composed Chinese prompt missing named character reference')
  assert(!composedZh.includes('场景严格参考场景参考图'), 'composed Chinese prompt should omit scene reference when unset')
  assert(!composedEn.includes('Scene strictly follows the scene reference image'), 'composed English prompt should omit scene reference when unset')
  const composedZhScene = composeVideoPromptFromBeats(
    {
      durationSec: 6,
      scale: '全景',
      cameraMove: '推镜',
      sceneDescription: '雨夜巷口',
      subtitle: '女主轻声说“今晚的风，好像把旧信又吹回来了。”',
      audio: '远处雨声',
      beats: [
        {
          id: 'b1',
          startSec: 0,
          endSec: 3,
          shotType: '全景',
          cameraMove: '推镜',
          action: '雨夜巷口纸灯笼在风里轻轻晃动',
        },
        {
          id: 'b2',
          startSec: 3,
          endSec: 6,
          shotType: '特写',
          cameraMove: '静止',
          action: '灯笼穗子停在画面中央',
          dialogue: '女主轻声说“今晚的风，好像把旧信又吹回来了。”，口型与台词同步',
        },
      ],
    },
    { characterLabels: ['女主'], styleLabel: '水彩夜景', sceneLabel: '雨巷' },
    'zh',
  )
  const composedEnScene = composeVideoPromptFromBeats(
    {
      durationSec: 6,
      scale: '全景',
      cameraMove: '推镜',
      sceneDescription: '雨夜巷口',
      subtitle: '女主轻声说“今晚的风，好像把旧信又吹回来了。”',
      audio: '远处雨声',
      beats: [
        {
          id: 'b1',
          startSec: 0,
          endSec: 3,
          shotType: '全景',
          cameraMove: '推镜',
          action: '雨夜巷口纸灯笼在风里轻轻晃动',
        },
      ],
    },
    { characterLabels: ['女主'], styleLabel: '水彩夜景', sceneLabel: '雨巷' },
    'en',
  )
  assert(
    composedZhScene.includes('场景严格参考场景参考图中的空间布局与光影'),
    'composed Chinese prompt missing scene reference wording',
  )
  assert(
    composedEnScene.includes("Scene strictly follows the scene reference image's layout and lighting"),
    'composed English prompt missing scene reference wording',
  )

  const numberedZhScene = composeVideoPromptFromBeats(
    {
      durationSec: 6,
      scale: '全景',
      cameraMove: '推镜',
      sceneDescription: '白天公园',
      subtitle: '无台词，仅环境音',
      audio: '风声',
      beats: [
        {
          id: 'n1',
          startSec: 0,
          endSec: 6,
          shotType: '全景',
          cameraMove: '推镜',
          action: '角色走进白天公园',
        },
      ],
    },
    {
      characterLabels: ['小满'],
      styleLabel: '实拍破次元',
      sceneLabel: '公园',
      characterRefCount: 1,
      styleRefEnabled: true,
      sceneRefEnabled: true,
    },
    'zh',
  )
  const numberedEnScene = composeVideoPromptFromBeats(
    {
      durationSec: 6,
      scale: '全景',
      cameraMove: '推镜',
      sceneDescription: 'day park',
      subtitle: 'no dialogue, ambient sound only',
      audio: 'wind',
      beats: [
        {
          id: 'n1',
          startSec: 0,
          endSec: 6,
          shotType: '全景',
          cameraMove: '推镜',
          action: 'character walks into a daytime park',
        },
      ],
    },
    {
      characterLabels: ['小满'],
      styleLabel: '实拍破次元',
      sceneLabel: '公园',
      characterRefCount: 1,
      styleRefEnabled: true,
      sceneRefEnabled: true,
    },
    'en',
  )
  assert(numberedZhScene.includes('人物参考图 @image 1'), `numbered Chinese prompt missing character @image 1: ${numberedZhScene}`)
  assert(numberedZhScene.includes('画风参考图 @image 2'), `numbered Chinese prompt missing style @image 2: ${numberedZhScene}`)
  assert(numberedZhScene.includes('场景参考图 @image 3'), `numbered Chinese prompt missing scene @image 3: ${numberedZhScene}`)
  assert(numberedEnScene.includes('character reference image @image 1'), `numbered English prompt missing character @image 1: ${numberedEnScene}`)
  assert(numberedEnScene.includes('style reference image @image 2'), `numbered English prompt missing style @image 2: ${numberedEnScene}`)
  assert(numberedEnScene.includes("scene reference image @image 3's layout and lighting"), `numbered English prompt missing scene @image 3: ${numberedEnScene}`)
  const numberedSceneOnly = composeVideoPromptFromBeats(
    {
      durationSec: 4,
      scale: '中景',
      cameraMove: '固定',
      sceneDescription: '公园',
      subtitle: '无台词，仅环境音',
      audio: '风声',
    },
    { sceneLabel: '公园', sceneRefEnabled: true },
    'zh',
  )
  assert(numberedSceneOnly.includes('场景参考图 @image 1'), `scene-only prompt should number scene as @image 1: ${numberedSceneOnly}`)
  assert(!numberedSceneOnly.includes('@image 2'), `unuploaded refs should not occupy numbers: ${numberedSceneOnly}`)

  const refsBundled = join(workdir, 'reference-images.mjs')
  await build({
    entryPoints: ['src/lib/referenceImages.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: refsBundled,
  })
  const { collectIdeaReferenceImages, mergeGenerateReferences } = await import(refsBundled)
  const collected = collectIdeaReferenceImages({
    characterRefs: [{ id: 'c1', label: '阿宁', imageUrl: '/api/assets/idea/char.png' }],
    sceneRef: { imageUrl: '/api/assets/idea/scene.png', label: '雨巷' },
    styleRef: { imageUrl: '/api/assets/idea/style.png', label: '水彩夜景' },
  })
  assert(collected.some((item) => item.kind === 'scene' && item.imageUrl === '/api/assets/idea/scene.png'), 'collectIdeaReferenceImages should include scene ref')
  const mergedPrev = mergeGenerateReferences(collected, { imageUrl: '/api/assets/idea/shot-1.png' }, true)
  assert(mergedPrev.some((item) => item.kind === 'prev-shot' && item.imageUrl === '/api/assets/idea/shot-1.png'), 'mergeGenerateReferences should append previous shot image')
  const mergedDup = mergeGenerateReferences(collected, { imageUrl: '/api/assets/idea/scene.png' }, true)
  assert(mergedDup.filter((item) => item.imageUrl === '/api/assets/idea/scene.png').length === 1, 'mergeGenerateReferences should dedupe identical URLs')

  const templatesBundled = join(workdir, 'templates.mjs')
  await build({
    entryPoints: ['src/lib/templates.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: templatesBundled,
  })
  const { listTemplates, applyTemplateToIdea } = await import(templatesBundled)
  const oldCustom = {
    id: 'custom-keep-me',
    name: '我的自定义模板',
    subtitle: '自定义模板',
    description: '保留这条自定义模板',
    defaultTags: ['短视频'],
    visualStyle: '自定义水彩',
    imagePromptKeywords: 'custom watercolor',
    videoPromptKeywords: 'slow pan',
    defaultDurationSec: 30,
    recommendedShots: [{ scale: '中景', cameraMove: '固定' }],
    previewTint: {
      bg: '#1b2420',
      bg2: '#314038',
      accent: '#86b39a',
      glow: '#d7eadc',
      subject: '#eef6f0',
      line: 'rgba(134,179,154,0.35)',
    },
    isCustom: true,
  }
  const mergedTemplates = listTemplates([
    oldCustom,
    { ...oldCustom, id: 'cel-anime', name: '旧赛璐珞', isCustom: true },
  ])
  assert(mergedTemplates.some((item) => item.id === 'live-2d-break' && item.name === '实拍+2D破次元'), 'missing builtin template 实拍+2D破次元')
  assert(mergedTemplates.filter((item) => !item.isCustom).length === 7, `expected 7 builtin templates, got ${mergedTemplates.filter((item) => !item.isCustom).length}`)
  assert(mergedTemplates.some((item) => item.id === 'custom-keep-me' && item.name === '我的自定义模板'), 'custom template was dropped during builtin merge')
  assert(mergedTemplates.filter((item) => item.id === 'cel-anime').length === 1, 'builtin merge duplicated cel-anime')
  const live2dTemplate = mergedTemplates.find((item) => item.id === 'live-2d-break')
  const appliedIdea = applyTemplateToIdea(
    {
      id: 'idea-live-2d',
      title: '公园散步',
      tags: ['短视频'],
      visualStyle: '日系赛璐璐',
      targetDurationSec: 12,
      createdAt: '2026-12-01T00:00:00.000Z',
      characterRefs: [{ id: 'c1', label: '小满', name: '小满', imageUrl: '/api/assets/idea/char.png' }],
      styleRef: { imageUrl: '/api/assets/idea/style.png', label: '破次元' },
      sceneRef: { imageUrl: '/api/assets/idea/scene.png', label: '公园' },
      shots: [
        {
          id: 's1',
          order: 0,
          scale: '中景',
          cameraMove: '固定',
          durationSec: 6,
          sceneDescription: '公园步道',
          imagePrompt: '分镜画面，中景，公园步道。人物外观严格参考人物参考图（小满），画面风格与色调严格参考画风参考图（破次元），场景严格参考场景参考图中的空间布局与光影',
          videoPrompt: '人物外观严格参考人物参考图（小满），画面风格与色调严格参考画风参考图（破次元），场景严格参考场景参考图中的空间布局与光影\n0-6s｜中景｜固定：公园步道',
          imagePromptEn: 'storyboard frame. character appearance strictly follows the character reference image (小满); visual style and color tone strictly follow the style reference image; Scene strictly follows the scene reference image layout and lighting',
          videoPromptEn: 'character appearance strictly follows the character reference image (小满); visual style and color tone strictly follow the style reference image; Scene strictly follows the scene reference image layout and lighting\n0-6s｜medium shot｜static: park path',
          subtitle: '无台词，仅环境音',
        },
      ],
    },
    live2dTemplate,
  )
  const appliedShot = appliedIdea.shots[0]
  assert(appliedIdea.templateId === 'live-2d-break', 'applyTemplateToIdea did not set live-2d-break')
  assert(String(appliedShot.imagePrompt).includes('【模板风格】') && String(appliedShot.imagePrompt).includes('NOT plush toy'), `applied imagePrompt missing anti-plush keywords: ${appliedShot.imagePrompt}`)
  assert(String(appliedShot.videoPrompt).includes('不要毛绒材质') && String(appliedShot.videoPrompt).includes('NOT kigurumi'), `applied videoPrompt missing anti-kigurumi keywords: ${appliedShot.videoPrompt}`)
  assert(String(appliedShot.imagePromptEn).includes('flat 2D hand-drawn Japanese cel-shaded anime character'), `applied imagePromptEn missing 2D overlay keywords: ${appliedShot.imagePromptEn}`)
  assert(String(appliedShot.videoPromptEn).includes('handheld live-action smartphone footage'), `applied videoPromptEn missing live-action keywords: ${appliedShot.videoPromptEn}`)
  assert(String(appliedShot.videoPrompt).includes('人物参考图 @image 1'), `applied videoPrompt missing character @image 1: ${appliedShot.videoPrompt}`)
  assert(String(appliedShot.videoPrompt).includes('画风参考图 @image 2'), `applied videoPrompt missing style @image 2: ${appliedShot.videoPrompt}`)
  assert(String(appliedShot.videoPrompt).includes('场景参考图 @image 3'), `applied videoPrompt missing scene @image 3: ${appliedShot.videoPrompt}`)
  assert(String(appliedShot.videoPromptEn).includes('scene reference image @image 3'), `applied videoPromptEn missing scene @image 3: ${appliedShot.videoPromptEn}`)
  assert(composedZh.includes('0-3s｜全景｜推镜'), 'composed Chinese prompt missing first beat')
  assert(composedZh.includes('3-6s｜特写｜静止'), 'composed Chinese prompt missing second beat')
  assert(composedZh.includes('今晚的风，好像把旧信又吹回来了。'), 'composed Chinese prompt missing exact dialogue')
  assert(composedZh.includes('无 BGM，保留音效：远处雨声'), 'composed Chinese prompt missing default no-BGM SFX line')
  assert(!composedZh.includes('配乐') && !composedZh.includes('背景音乐'), 'composed Chinese prompt should not mention BGM by default')
  assert(composedEn.includes('character reference image (女主)'), 'composed English prompt missing named character reference')
  assert(composedEn.includes('3-6s｜close-up｜static hold') || composedEn.includes('3-6s｜特写｜静止'), 'composed English prompt missing second beat')
  assert(composedEn.includes('No BGM, keep SFX: 远处雨声'), 'composed English prompt missing default no-BGM SFX line')
  const keptBgm = formatVideoPromptAudioLine('结尾加入轻柔钢琴 BGM', 'zh')
  assert(keptBgm.includes('BGM') && !keptBgm.startsWith('无 BGM'), 'explicit user BGM should be preserved')
  assert(!sanitizeShotAudio('环境底噪与轻钢琴').includes('钢琴'), 'default sanitize should strip background music phrases')
  assert(sanitizeShotAudio('环境底噪与轻钢琴').includes('环境底噪'), 'default sanitize should keep remaining SFX')
  assert(sanitizeShotAudio('用户要求加入配乐').includes('配乐'), 'explicit user 配乐 should be preserved')
  for (const marker of BOILERPLATE) {
    assert(!composedZh.includes(marker) && !composedEn.includes(marker), `composed prompt still contains boilerplate "${marker}"`)
  }

  const parsed = parseStoryboardContent(
    '前言\n```json\n{"shots":[{"scale":"特写","cameraMove":"固定","durationSec":4,"sceneDescription":"窗边","subtitle":"你好","audio":"风铃"}]}\n```\n',
    { targetDurationSec: 20, visualStyle: '水彩' },
  )
  assert(parsed[0].scale === '特写' && parsed[0].audio === '风铃', 'markdown fence parse failed')
  assert(String(parsed[0].imagePrompt).includes('人物外观严格参考'), 'parsed imagePrompt should default to Chinese canon')
  assert(String(parsed[0].imagePromptEn || '').includes('character reference'), 'parsed imagePromptEn missing')
  assertBeatVideoPrompt(parsed[0], 'parsed shot')
  assert(String(parsed[0].subtitle).includes('无台词') || /[“"].+[”"]/.test(String(parsed[0].subtitle)), 'parsed subtitle missing precise dialogue canon')

  const emptyConfig = await jsonFetch('/api/ai/config')
  assert(emptyConfig.payload.llm.apiKeySet === false, 'GET /api/ai/config should not invent a key')
  assert(!JSON.stringify(emptyConfig.payload).includes('sk-'), 'public config leaked a key')

  const fallback = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '未配置回退', visualStyle: '水彩', targetDurationSec: 30, tags: ['短视频'] }),
  })
  assert(fallback.response.status === 409 && fallback.payload.fallback === true, 'missing key should request local fallback')

  const planFallback = await jsonFetch('/api/ai/plan-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '雨夜里女主捡到一封旧信，决定回到书店。',
      visualStyle: '水彩绘本',
      targetDurationSec: 30,
      shotCount: 5,
      tags: ['短视频'],
    }),
  })
  assert(planFallback.response.ok, `plan fallback failed: ${JSON.stringify(planFallback.payload)}`)
  assert(planFallback.payload.source === 'mock', 'missing key plan should use local mock')
  assert(planFallback.payload.plan.shots.length === 5, 'mock plan should honor shotCount')
  assert(
    planFallback.payload.plan.shots.reduce((sum, shot) => sum + shot.durationSec, 0) === 30,
    'mock plan durations should sum to targetDurationSec',
  )
  assert(planFallback.payload.plan.shots[0].stage && planFallback.payload.plan.shots[0].visual, 'mock plan shot missing stage/visual')

  const oneSecondBeats = deriveBeatsFromShot({
    scale: '中景',
    cameraMove: '固定',
    durationSec: 1,
    sceneDescription: '一秒钟定格',
    subtitle: '无台词，仅环境音',
  })
  assert(oneSecondBeats.length === 1, '1s shot should derive a single beat')
  assert(oneSecondBeats[0].startSec === 0 && oneSecondBeats[0].endSec === 1, `1s beat should be 0-1s: ${JSON.stringify(oneSecondBeats)}`)
  const normalizedOne = normalizeBeats([{ startSec: 0, endSec: 1, shotType: '中景', cameraMove: '固定', action: '定格' }], 1)
  assert(normalizedOne[0]?.startSec === 0 && normalizedOne[0]?.endSec === 1, 'normalizeBeats should keep a legal 0-1s beat')
  const rescaledOne = rescaleBeats(
    [
      { id: 'b1', startSec: 0, endSec: 3, shotType: '全景', cameraMove: '推镜', action: '起' },
      { id: 'b2', startSec: 3, endSec: 6, shotType: '特写', cameraMove: '固定', action: '落' },
    ],
    1,
  )
  assert(rescaledOne.length === 1 && rescaledOne[0].startSec === 0 && rescaledOne[0].endSec === 1, 'rescaleBeats should collapse to 0-1s')

  const planOneFallback = await jsonFetch('/api/ai/plan-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '一秒钟定格一个转身。',
      visualStyle: '水彩绘本',
      targetDurationSec: 1,
      shotCount: 1,
      tags: ['短视频'],
    }),
  })
  assert(planOneFallback.response.ok, `one-shot plan fallback failed: ${JSON.stringify(planOneFallback.payload)}`)
  assert(planOneFallback.payload.plan.shots.length === 1, 'mock plan should allow shotCount=1')
  assert(planOneFallback.payload.plan.targetDurationSec === 1, 'mock plan should allow targetDurationSec=1')
  assert(planOneFallback.payload.plan.shots[0].durationSec === 1, 'mock plan one-shot duration should be 1s')

  const generateBundled = join(workdir, 'generate-storyboard.mjs')
  await build({
    entryPoints: ['src/lib/generateStoryboard.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: generateBundled,
  })
  const { generateShotsFromForm, createIdeaFromForm } = await import(generateBundled)
  const localOneShots = generateShotsFromForm({
    title: '一秒转身',
    tags: ['短视频'],
    visualStyle: '水彩绘本',
    targetDurationSec: 1,
    shotCount: 1,
    concept: '一秒钟定格一个转身。',
  })
  assert(localOneShots.length === 1, 'local generate should allow shotCount=1')
  assert(localOneShots[0].durationSec === 1, 'local generate should allow durationSec=1')
  assert(localOneShots[0].beats?.length === 1, 'local 1s shot should have one beat')
  assert(
    localOneShots[0].beats[0].startSec === 0 && localOneShots[0].beats[0].endSec === 1,
    `local 1s beat should be 0-1s: ${JSON.stringify(localOneShots[0].beats)}`,
  )

  const normalizeBundled = join(workdir, 'store-normalize.mjs')
  await build({
    entryPoints: ['src/lib/storeNormalize.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: normalizeBundled,
  })
  const { normalizeIdeas } = await import(normalizeBundled)
  const normalizedIdeas = normalizeIdeas([
    {
      id: 'one-shot',
      title: '一秒转身',
      tags: ['短视频'],
      visualStyle: '水彩绘本',
      targetDurationSec: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      shots: [
        {
          id: 'shot-1',
          order: 0,
          scale: '中景',
          cameraMove: '固定',
          durationSec: 1,
          sceneDescription: '一秒钟定格一个转身',
          imagePrompt: '中景，转身',
          videoPrompt: '',
          subtitle: '无台词，仅环境音',
          beats: [{ id: 'b1', startSec: 1, endSec: 1, shotType: '中景', cameraMove: '固定', action: '转身定格' }],
        },
      ],
    },
  ])
  assert(normalizedIdeas[0].shots.length === 1, 'normalizeIdeas should keep a single shot')
  assert(normalizedIdeas[0].shots[0].durationSec === 1, 'normalizeIdeas should keep durationSec=1')
  assert(normalizedIdeas[0].targetDurationSec === 1, 'normalizeIdeas should keep targetDurationSec=1')
  const normalizedBeat = normalizedIdeas[0].shots[0].beats?.[0]
  assert(normalizedBeat?.startSec === 0 && normalizedBeat?.endSec === 1, `normalizeIdeas should repair 1s beat to 0-1s: ${JSON.stringify(normalizedIdeas[0].shots[0].beats)}`)

  const synopsisFallback = await jsonFetch('/api/ai/complete-synopsis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '雨夜捡到一封旧信',
      visualStyle: '水彩绘本',
      tags: ['短视频'],
      characterRefs: [{ id: 'c-mock', name: '小咕嘎', label: '小咕嘎', imageUrl: '/api/assets/draft-new-idea/char.png', note: '短发米色风衣' }],
    }),
  })
  assert(synopsisFallback.response.ok, `complete-synopsis mock failed: ${JSON.stringify(synopsisFallback.payload)}`)
  assert(synopsisFallback.payload.source === 'mock', 'missing key complete-synopsis should use local mock')
  assert(String(synopsisFallback.payload.synopsis).includes('小咕嘎'), 'mock synopsis should use specified character name')
  assert(String(synopsisFallback.payload.title).includes('小咕嘎'), 'mock synopsis should suggest a title from character name')

  const synopsisSceneFallback = await jsonFetch('/api/ai/complete-synopsis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '白天去公园散步',
      visualStyle: '水彩绘本',
      tags: ['短视频'],
      sceneRef: { imageUrl: '/api/assets/draft-new-idea/scene-ref.png', label: '白天公园休闲活动广场、前景石板凳、自然日光' },
    }),
  })
  assert(synopsisSceneFallback.response.ok, `scene complete-synopsis mock failed: ${JSON.stringify(synopsisSceneFallback.payload)}`)
  assert(String(synopsisSceneFallback.payload.synopsis).includes('白天公园休闲活动广场'), 'mock synopsis should keep scene note')

  const jsonBundled = join(workdir, 'json-extract.mjs')
  await build({
    entryPoints: ['shared/ai/jsonExtract.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: jsonBundled,
  })
  const { parseModelJson } = await import(jsonBundled)
  const thinkParsed = parseModelJson('<think>先推理</think>\n{"title":"雨巷","synopsis":"女主回头。"}')
  assert(thinkParsed.title === '雨巷', 'think-wrapped JSON should parse')
  const unclosedThink = parseModelJson('<think>未闭合推理\n{"title":"雨巷","synopsis":"女主回头。"}')
  assert(unclosedThink.synopsis === '女主回头。', 'unclosed think block should still parse trailing JSON')
  const fencedParsed = parseModelJson('说明如下：\n```json\n{"title":"雨巷","synopsis":"女主回头。"}\n```\n谢谢')
  assert(fencedParsed.title === '雨巷', 'markdown-fenced JSON should parse')
  const unclosedFence = parseModelJson('```json\n{"title":"雨巷","synopsis":"女主回头。"}')
  assert(unclosedFence.title === '雨巷', 'unclosed markdown fence should parse')
  const newlineParsed = parseModelJson('{"synopsis":"第一行\n第二行"}')
  assert(String(newlineParsed.synopsis).includes('第一行') && String(newlineParsed.synopsis).includes('第二行'), 'raw newline inside JSON string should be repaired')
  const commaParsed = parseModelJson('{"shots":[{"id":1,},],}')
  assert(Array.isArray(commaParsed.shots) && commaParsed.shots[0].id === 1, 'trailing commas should be repaired')
  const quoteParsed = parseModelJson('{"subtitle":"女主说"今晚回去"，口型同步"}')
  assert(String(quoteParsed.subtitle).includes('今晚回去'), 'unescaped quotes in Chinese dialogue should be repaired')
  const noisyParsed = parseModelJson('前言 {"title":"雨巷","nested":{"ok":true}} 后记 {"ignore":true}')
  assert(noisyParsed.title === '雨巷' && noisyParsed.nested.ok === true, 'balanced extraction should ignore trailing prose and extra objects')

  const refineFallback = await jsonFetch('/api/ai/refine-shot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '细化 0-Xs 动作',
      idea: { title: '雨巷旧信', visualStyle: '水彩绘本', characterLabels: ['女主'], styleLabel: '水彩夜景' },
      shot: {
        id: 'shot-fallback',
        order: 0,
        scale: '远景',
        cameraMove: '固定',
        durationSec: 6,
        sceneDescription: '雨夜巷口，纸灯笼在风里轻轻晃动。',
        subtitle: '2-5s: 女主轻声说“今晚的风，好像把旧信又吹回来了。”，口型与台词同步',
        imagePrompt: '分镜画面，远景，雨夜巷口 --ar 16:9',
        videoPrompt: '推镜，雨夜巷口，24fps',
        imageUrl: '/api/assets/keep-me.png',
        imageSource: 'ai-gen',
      },
    }),
  })
  assert(refineFallback.response.ok, `refine fallback failed: ${JSON.stringify(refineFallback.payload)}`)
  assert(refineFallback.payload.source === 'mock', 'missing key refine should use local mock')
  assert(refineFallback.payload.shot.id === 'shot-fallback', 'refine fallback should keep shot id')
  assert(refineFallback.payload.shot.imageUrl === '/api/assets/keep-me.png', 'refine fallback should keep preview image')
  assert(String(refineFallback.payload.shot.sceneDescription).includes('AI 细化'), 'refine fallback should apply instruction')
  assert(/[\u4e00-\u9fff]/.test(String(refineFallback.payload.shot.imagePrompt)), 'refine fallback imagePrompt should stay Chinese')
  assert(String(refineFallback.payload.shot.imagePromptEn || '').includes('character reference'), 'refine fallback missing imagePromptEn')
  assertBeatVideoPrompt(refineFallback.payload.shot, 'refine fallback')
  assert(/[“"].+[”"]/.test(String(refineFallback.payload.shot.subtitle)), 'refine fallback should keep precise dialogue')
  assert(String(refineFallback.payload.shot.imagePrompt) !== '分镜画面，远景，雨夜巷口 --ar 16:9', 'refine fallback should update imagePrompt')
  assert(!/--ar\s*16:9/i.test(String(refineFallback.payload.shot.imagePrompt)), 'refine fallback imagePrompt should drop --ar 16:9')
  assert(String(refineFallback.payload.shot.videoPrompt).includes('AI 细化') || String(refineFallback.payload.shot.videoPrompt).includes('纸灯笼'), 'refine fallback should update videoPrompt')

  const refineFallbackVideo = await jsonFetch('/api/ai/refine-shot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '细化时间段动作',
      scope: 'video',
      idea: { title: '雨巷旧信', visualStyle: '水彩绘本', characterLabels: ['女主'], styleLabel: '水彩夜景' },
      shot: {
        id: 'shot-fallback-video',
        order: 1,
        scale: '远景',
        cameraMove: '固定',
        durationSec: 6,
        sceneDescription: '雨夜巷口，纸灯笼在风里轻轻晃动。',
        subtitle: '2-5s: 女主轻声说“今晚的风，好像把旧信又吹回来了。”，口型与台词同步',
        imagePrompt: 'KEEP_IMAGE_PROMPT_VIDEO_SCOPE --ar 16:9',
        imagePromptEn: 'KEEP_IMAGE_PROMPT_EN_VIDEO_SCOPE',
        videoPrompt: '推镜，雨夜巷口，24fps',
        imageUrl: '/api/assets/keep-me.png',
        imageSource: 'ai-gen',
        imageLabel: 'keep-label',
        usePrevShotRef: true,
      },
    }),
  })
  assert(refineFallbackVideo.response.ok, `refine fallback video scope failed: ${JSON.stringify(refineFallbackVideo.payload)}`)
  assert(refineFallbackVideo.payload.shot.imagePrompt === 'KEEP_IMAGE_PROMPT_VIDEO_SCOPE --ar 16:9', 'video scope should keep original imagePrompt')
  assert(refineFallbackVideo.payload.shot.imagePromptEn === 'KEEP_IMAGE_PROMPT_EN_VIDEO_SCOPE', 'video scope should keep original imagePromptEn')
  assert(refineFallbackVideo.payload.shot.id === 'shot-fallback-video', 'video scope should keep shot id')
  assert(refineFallbackVideo.payload.shot.order === 1, 'video scope should keep shot order')
  assert(refineFallbackVideo.payload.shot.imageUrl === '/api/assets/keep-me.png', 'video scope should keep preview image')
  assert(refineFallbackVideo.payload.shot.usePrevShotRef === true, 'video scope should keep usePrevShotRef')
  assertBeatVideoPrompt(refineFallbackVideo.payload.shot, 'refine fallback video scope')

  const refineFallbackImage = await jsonFetch('/api/ai/refine-shot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '背景改真实实拍风',
      scope: 'image',
      idea: { title: '雨巷旧信', visualStyle: '日系赛璐璐结合写实', characterLabels: ['女主'], styleLabel: '赛璐璐' },
      shot: {
        id: 'shot-fallback-image',
        order: 2,
        scale: '中景',
        cameraMove: '固定',
        durationSec: 6,
        sceneDescription: '雨夜巷口，纸灯笼在风里轻轻晃动。',
        subtitle: '2-5s: 女主轻声说“今晚的风，好像把旧信又吹回来了。”，口型与台词同步',
        imagePrompt: '分镜画面，中景，日系赛璐璐结合写实 --ar 16:9',
        imagePromptEn: 'cel-shaded alley --ar 16:9',
        videoPrompt: 'KEEP_VIDEO_PROMPT_IMAGE_SCOPE',
        videoPromptEn: 'KEEP_VIDEO_PROMPT_EN_IMAGE_SCOPE',
        beats: [
          { id: 'beat-keep', startSec: 0, endSec: 6, shotType: '中景', cameraMove: '固定', action: 'KEEP_BEAT_ACTION', dialogue: '女主轻声说“今晚的风，好像把旧信又吹回来了。”' },
        ],
      },
    }),
  })
  assert(refineFallbackImage.response.ok, `refine fallback image scope failed: ${JSON.stringify(refineFallbackImage.payload)}`)
  assert(refineFallbackImage.payload.shot.videoPrompt === 'KEEP_VIDEO_PROMPT_IMAGE_SCOPE', 'image scope should keep original videoPrompt')
  assert(refineFallbackImage.payload.shot.videoPromptEn === 'KEEP_VIDEO_PROMPT_EN_IMAGE_SCOPE', 'image scope should keep original videoPromptEn')
  assert(refineFallbackImage.payload.shot.beats?.[0]?.action === 'KEEP_BEAT_ACTION', 'image scope should keep original beats')
  assert(String(refineFallbackImage.payload.shot.imagePrompt).includes('真实手机实拍'), 'image scope fallback should rewrite imagePrompt for live-action instruction')
  assert(!String(refineFallbackImage.payload.shot.imagePrompt).includes('日系赛璐璐'), 'image scope fallback should drop conflicting cel-shaded style')
  assert(!/--ar\s*16:9/i.test(String(refineFallbackImage.payload.shot.imagePrompt)), 'image scope fallback should drop --ar 16:9')

  const storyboardFallbackShots = [
    {
      id: 'story-fallback-1',
      order: 0,
      scale: '远景',
      cameraMove: '固定',
      durationSec: 6,
      sceneDescription: '雨夜巷口，纸灯笼在风里轻轻晃动。',
      subtitle: '2-5s: 女主轻声说“今晚的风，好像把旧信又吹回来了。”，口型与台词同步',
      imagePrompt: '分镜画面，远景，雨夜巷口，日系赛璐璐 --ar 16:9',
      imagePromptEn: 'cel-shaded rainy alley --ar 16:9',
      videoPrompt: '推镜，雨夜巷口，日系赛璐璐，24fps',
      imageUrl: '/api/assets/keep-story-1.png',
      imageSource: 'ai-gen',
      imageLabel: 'keep-1',
    },
    {
      id: 'story-fallback-2',
      order: 1,
      scale: '中景',
      cameraMove: '固定',
      durationSec: 6,
      sceneDescription: '雨夜书店门口。',
      subtitle: '2-5s: 女主轻声说“我们先把这一步走完。”，口型与台词同步',
      imagePrompt: '分镜画面，中景，雨夜书店，日系赛璐璐 --ar 16:9',
      imagePromptEn: 'cel-shaded bookstore --ar 16:9',
      videoPrompt: '固定，雨夜书店，日系赛璐璐，24fps',
      imageUrl: '/api/assets/keep-story-2.png',
      imageSource: 'upload',
      usePrevShotRef: true,
    },
  ]
  const storyboardFallback = await jsonFetch('/api/ai/refine-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '所有镜头背景统一换成白天真实公园，去掉日系赛璐璐描述',
      idea: { title: '雨巷旧信', visualStyle: '日系赛璐璐结合写实', characterLabels: ['女主'], styleLabel: '赛璐璐' },
      shots: storyboardFallbackShots,
    }),
  })
  assert(storyboardFallback.response.ok, `refine-storyboard fallback failed: ${JSON.stringify(storyboardFallback.payload)}`)
  assert(storyboardFallback.payload.source === 'mock', 'missing key refine-storyboard should use local mock')
  assert(storyboardFallback.payload.shots.length === 2, 'fallback storyboard refine should keep shot count')
  for (const [index, shot] of storyboardFallback.payload.shots.entries()) {
    const original = storyboardFallbackShots[index]
    assert(shot.id === original.id, `fallback storyboard refine should keep shot id ${original.id}`)
    assert(shot.order === original.order, `fallback storyboard refine should keep shot order ${original.order}`)
    assert(shot.imageUrl === original.imageUrl, `fallback storyboard refine should keep preview image ${original.id}`)
    assert(String(shot.imagePrompt).includes('公园') || String(shot.sceneDescription).includes('公园'), `fallback storyboard refine should apply park scene: ${shot.imagePrompt}`)
    assert(!String(shot.imagePrompt).includes('日系赛璐璐'), `fallback storyboard imagePrompt should drop cel-shaded style: ${shot.imagePrompt}`)
    assert(!String(shot.videoPrompt).includes('日系赛璐璐'), `fallback storyboard videoPrompt should drop cel-shaded style: ${shot.videoPrompt}`)
    assert(!/--ar\s*16:9/i.test(String(shot.imagePrompt)), 'fallback storyboard imagePrompt should drop --ar 16:9')
    assertBeatVideoPrompt(shot, `fallback storyboard shot ${index + 1}`)
  }
  assert(storyboardFallback.payload.shots[1].usePrevShotRef === true, 'fallback storyboard refine should keep usePrevShotRef')

  const storyboardFallbackVideo = await jsonFetch('/api/ai/refine-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '细化时间段动作',
      scope: 'video',
      idea: { title: '雨巷旧信', visualStyle: '水彩绘本', characterLabels: ['女主'] },
      shots: storyboardFallbackShots.map((shot) => ({
        ...shot,
        imagePrompt: `KEEP_STORY_IMAGE_${shot.id}`,
        imagePromptEn: `KEEP_STORY_IMAGE_EN_${shot.id}`,
      })),
    }),
  })
  assert(storyboardFallbackVideo.response.ok, `refine-storyboard fallback video failed: ${JSON.stringify(storyboardFallbackVideo.payload)}`)
  assert(storyboardFallbackVideo.payload.shots[0].imagePrompt === 'KEEP_STORY_IMAGE_story-fallback-1', 'storyboard video scope should keep imagePrompt')
  assert(storyboardFallbackVideo.payload.shots[1].imagePromptEn === 'KEEP_STORY_IMAGE_EN_story-fallback-2', 'storyboard video scope should keep imagePromptEn')
  assertBeatVideoPrompt(storyboardFallbackVideo.payload.shots[0], 'fallback storyboard video scope')

  const storyboardFallbackImage = await jsonFetch('/api/ai/refine-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '背景改真实实拍风',
      scope: 'image',
      idea: { title: '雨巷旧信', visualStyle: '日系赛璐璐结合写实', characterLabels: ['女主'] },
      shots: storyboardFallbackShots.map((shot) => ({
        ...shot,
        videoPrompt: `KEEP_STORY_VIDEO_${shot.id}`,
        videoPromptEn: `KEEP_STORY_VIDEO_EN_${shot.id}`,
        beats: [{ id: `beat-${shot.id}`, startSec: 0, endSec: 6, shotType: '中景', cameraMove: '固定', action: 'KEEP_STORY_BEAT', dialogue: shot.subtitle }],
      })),
    }),
  })
  assert(storyboardFallbackImage.response.ok, `refine-storyboard fallback image failed: ${JSON.stringify(storyboardFallbackImage.payload)}`)
  assert(storyboardFallbackImage.payload.shots[0].videoPrompt === 'KEEP_STORY_VIDEO_story-fallback-1', 'storyboard image scope should keep videoPrompt')
  assert(storyboardFallbackImage.payload.shots[1].beats?.[0]?.action === 'KEEP_STORY_BEAT', 'storyboard image scope should keep beats')
  assert(String(storyboardFallbackImage.payload.shots[0].imagePrompt).includes('真实手机实拍'), 'storyboard image scope should rewrite imagePrompt')
  assert(!/--ar\s*16:9/i.test(String(storyboardFallbackImage.payload.shots[0].imagePrompt)), 'storyboard image scope should drop --ar 16:9')

  const saved = await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      llm: { baseUrl: mockBase, apiKey: 'sk-test-llm-key', model: 'mock-fence' },
      image: { baseUrl: mockBase, apiKey: 'sk-test-image-key', model: 'mock-b64' },
    }),
  })
  assert(saved.payload.llm.configured === true, 'config save failed')
  assert(saved.payload.llm.apiKeyMasked.includes('****'), 'config response should mask key')
  assert(!JSON.stringify(saved.payload).includes('sk-test-llm-key'), 'saved config returned plaintext key')

  const imageBeforeLlmOnly = { ...saved.payload.image }
  const llmOnly = await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      llm: { baseUrl: mockBase, model: 'mock-fence-partial' },
    }),
  })
  assert(llmOnly.payload.llm.model === 'mock-fence-partial', 'llm-only save should update llm model')
  assert(llmOnly.payload.llm.apiKeySet === true, 'llm-only save should keep existing llm key')
  assert(llmOnly.payload.image.model === imageBeforeLlmOnly.model, 'llm-only save must keep image model')
  assert(llmOnly.payload.image.baseUrl === imageBeforeLlmOnly.baseUrl, 'llm-only save must keep image base URL')
  assert(llmOnly.payload.image.provider === imageBeforeLlmOnly.provider, 'llm-only save must keep image provider')
  assert(llmOnly.payload.image.apiKeyMasked === imageBeforeLlmOnly.apiKeyMasked, 'llm-only save must keep image key')
  const storedAfterLlmOnly = JSON.parse(readFileSync(configPath, 'utf8'))
  assert(storedAfterLlmOnly.image?.apiKey === 'sk-test-image-key', 'llm-only save must keep stored image API key')
  assert(storedAfterLlmOnly.llm?.apiKey === 'sk-test-llm-key', 'llm-only save must keep stored llm API key')

  const llmBeforeImageOnly = { ...llmOnly.payload.llm }
  const imageOnly = await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image: { baseUrl: mockBase, model: 'mock-b64-partial' },
    }),
  })
  assert(imageOnly.payload.image.model === 'mock-b64-partial', 'image-only save should update image model')
  assert(imageOnly.payload.image.apiKeySet === true, 'image-only save should keep existing image key')
  assert(imageOnly.payload.llm.model === llmBeforeImageOnly.model, 'image-only save must keep llm model')
  assert(imageOnly.payload.llm.baseUrl === llmBeforeImageOnly.baseUrl, 'image-only save must keep llm base URL')
  assert(imageOnly.payload.llm.apiKeyMasked === llmBeforeImageOnly.apiKeyMasked, 'image-only save must keep llm key')
  const storedAfterImageOnly = JSON.parse(readFileSync(configPath, 'utf8'))
  assert(storedAfterImageOnly.llm?.apiKey === 'sk-test-llm-key', 'image-only save must keep stored llm API key')
  assert(storedAfterImageOnly.image?.apiKey === 'sk-test-image-key', 'image-only save must keep stored image API key')

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      llm: { baseUrl: mockBase, model: 'mock-fence' },
      image: { baseUrl: mockBase, model: 'mock-b64' },
    }),
  })

  const llmTest = await jsonFetch('/api/ai/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: 'llm' }),
  })
  assert(llmTest.payload.results.llm.ok === true, `LLM connectivity failed: ${JSON.stringify(llmTest.payload)}`)

  const imageTest = await jsonFetch('/api/ai/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: 'image' }),
  })
  assert(imageTest.payload.results.image.ok === true, `image connectivity failed: ${JSON.stringify(imageTest.payload)}`)

  const storyboard = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '雨巷旧信',
      visualStyle: '水彩绘本',
      targetDurationSec: 30,
      tags: ['短视频'],
      templateId: 'watercolor',
    }),
  })
  assert(storyboard.response.ok, `storyboard generation failed: ${JSON.stringify(storyboard.payload)}`)
  assert(storyboard.payload.shots.length >= 4, 'storyboard should contain shots')
  assert(storyboard.payload.shots[0].sceneDescription.includes('雨夜'), 'storyboard content mismatch')
  assert(storyboard.payload.shots[0].imagePrompt.includes('【模板风格】'), 'template keywords missing')
  for (const shot of storyboard.payload.shots) {
    assert(/[\u4e00-\u9fff]/.test(String(shot.imagePrompt)), `imagePrompt should default to Chinese: ${shot.imagePrompt}`)
    assert(String(shot.imagePrompt).includes('人物外观严格参考'), `imagePrompt missing character reference: ${shot.imagePrompt}`)
    assert(String(shot.imagePrompt).includes('画风参考图'), `imagePrompt missing style reference: ${shot.imagePrompt}`)
    assert(!String(shot.videoPrompt).includes('场景严格参考场景参考图'), `videoPrompt should omit scene reference when unset: ${shot.videoPrompt}`)
    assertBeatVideoPrompt(shot, 'generated shot')
    assert(
      String(shot.subtitle).includes('无台词') || (/[“"].+[”"]/.test(String(shot.subtitle)) && /(说|台词|\d+\s*-\s*\d+s)/.test(String(shot.subtitle))),
      `subtitle missing precise dialogue: ${shot.subtitle}`,
    )
    assert(String(shot.imagePromptEn || '').includes('character reference'), `imagePromptEn missing: ${shot.imagePromptEn}`)
  }

  const planLlm = await jsonFetch('/api/ai/plan-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '雨夜里女主捡到一封旧信，决定回到书店。',
      title: '雨巷旧信',
      visualStyle: '水彩绘本',
      targetDurationSec: 45,
      shotCount: 6,
      tags: ['短视频'],
    }),
  })
  assert(planLlm.response.ok, `plan llm failed: ${JSON.stringify(planLlm.payload)}`)
  assert(planLlm.payload.source === 'llm', 'configured plan should use llm')
  assert(planLlm.payload.plan.shots.length === 6, 'llm plan should honor shotCount')
  assert(planLlm.payload.plan.targetDurationSec === 45, 'llm plan should honor targetDurationSec')

  const planOneLlm = await jsonFetch('/api/ai/plan-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '一秒钟定格一个转身。',
      visualStyle: '水彩绘本',
      targetDurationSec: 1,
      shotCount: 1,
      tags: ['短视频'],
    }),
  })
  assert(planOneLlm.response.ok, `one-shot llm plan failed: ${JSON.stringify(planOneLlm.payload)}`)
  assert(planOneLlm.payload.plan.shots.length === 1, 'llm plan should allow shotCount=1')
  assert(planOneLlm.payload.plan.targetDurationSec === 1, 'llm plan should allow targetDurationSec=1')
  assert(planOneLlm.payload.plan.shots[0].durationSec === 1, 'llm plan one-shot duration should be 1s')

  const generateOne = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '一秒转身',
      concept: '一秒钟定格一个转身。',
      visualStyle: '水彩绘本',
      targetDurationSec: 1,
      shotCount: 1,
      tags: ['短视频'],
      plan: planOneLlm.payload.plan,
    }),
  })
  assert(generateOne.response.ok, `one-shot generate failed: ${JSON.stringify(generateOne.payload)}`)
  assert(generateOne.payload.shots.length === 1, 'generate-storyboard should allow shotCount=1')
  assert(generateOne.payload.shots[0].durationSec === 1, 'generate-storyboard should allow durationSec=1')
  assert(Array.isArray(generateOne.payload.shots[0].beats) && generateOne.payload.shots[0].beats.length === 1, '1s generated shot should have one beat')
  assert(
    generateOne.payload.shots[0].beats[0].startSec === 0 && generateOne.payload.shots[0].beats[0].endSec === 1,
    `1s generated beat should be 0-1s: ${JSON.stringify(generateOne.payload.shots[0].beats)}`,
  )
  assert(String(generateOne.payload.shots[0].videoPrompt).includes('0-1s｜') || String(generateOne.payload.shots[0].videoPrompt).includes('0-1s'), '1s videoPrompt should include 0-1s beat')

  const lockedLine = '女主轻声说“今晚的风好像把那封旧信吹回来了。”，口型与台词同步'
  const lockedPlan = {
    title: '锁定台词',
    visualStyle: '水彩绘本',
    shotCount: 1,
    targetDurationSec: 6,
    pacing: '单镜说完再切',
    shots: [
      {
        index: 1,
        stage: '开场',
        durationSec: 6,
        visual: '雨夜巷口，女主把这句话说完。',
        dialogue: lockedLine,
        dialogueIntent: lockedLine,
      },
    ],
  }
  const lockedGenerate = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '锁定台词',
      concept: '一镜说完再切画面。',
      visualStyle: '水彩绘本',
      targetDurationSec: 6,
      shotCount: 1,
      tags: ['短视频'],
      plan: lockedPlan,
    }),
  })
  assert(lockedGenerate.response.ok, `locked generate failed: ${JSON.stringify(lockedGenerate.payload)}`)
  assert(lockedGenerate.payload.shots.length === 1, 'locked generate should keep one shot')
  assert(lockedGenerate.payload.shots[0].durationSec === 6, `locked generate should keep duration 6, got ${lockedGenerate.payload.shots[0].durationSec}`)
  assert(String(lockedGenerate.payload.shots[0].subtitle).includes('今晚的风好像把那封旧信吹回来了'), 'locked generate should keep the confirmed line')
  assert(
    String(lockedGenerate.payload.shots[0].beats?.[0]?.dialogue || '').includes('今晚的风好像把那封旧信吹回来了'),
    `locked generate should keep the confirmed line on the speaking beat: ${JSON.stringify(lockedGenerate.payload.shots[0].beats)}`,
  )
  assert(
    String(lockedGenerate.payload.shots[0].videoPrompt).includes('今晚的风好像把那封旧信吹回来了'),
    `locked videoPrompt should keep the confirmed line: ${lockedGenerate.payload.shots[0].videoPrompt}`,
  )
  assert(
    !String(lockedGenerate.payload.shots[0].videoPrompt).includes('好像把旧信又吹回来了'),
    'locked videoPrompt should not replace the confirmed line with the model default line',
  )
  assert(String(lockedGenerate.payload.shots[0].videoPrompt).includes('完整说完本段台词后再切画面'), `locked videoPrompt missing anti-rush: ${lockedGenerate.payload.shots[0].videoPrompt}`)
  assert(String(lockedGenerate.payload.shots[0].videoPromptEn || '').includes('Keep camera on the speaker until the line finishes before cutting'), 'locked English prompt missing anti-rush')
  assert(String(lockedGenerate.payload.shots[0].videoPrompt).includes('无 BGM，保留音效：'), 'locked prompt should keep default no-BGM SFX line')
  assert(planLlm.payload.plan.pacing, 'llm plan missing pacing')

  const synopsisAsset = await jsonFetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ideaId: 'draft-new-idea', shotId: 'char-synopsis', dataUrl: TINY_PNG }),
  })
  assert(synopsisAsset.response.ok && String(synopsisAsset.payload.imageUrl).startsWith('/api/assets/'), 'synopsis character upload failed')

  const synopsisVision = await jsonFetch('/api/ai/complete-synopsis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '雨夜捡到一封旧信',
      visualStyle: '水彩绘本',
      tags: ['短视频'],
      characterRefs: [
        {
          id: 'c-vision',
          name: '小咕嘎',
          label: '小咕嘎',
          imageUrl: synopsisAsset.payload.imageUrl,
          note: '短发米色风衣',
        },
      ],
    }),
  })
  assert(synopsisVision.response.ok, `complete-synopsis vision failed: ${JSON.stringify(synopsisVision.payload)}`)
  assert(synopsisVision.payload.source === 'llm', 'configured complete-synopsis should use llm')
  assert(synopsisVision.payload.mode === 'vision', 'configured complete-synopsis should prefer vision')
  assert(String(synopsisVision.payload.synopsis).includes('小咕嘎'), 'vision synopsis should keep specified character name')
  const lastVisionChat = await fetch(`http://127.0.0.1:${mockPort}/debug/last-chat`).then((response) => response.json())
  const visionContent = lastVisionChat?.messages?.[1]?.content
  assert(Array.isArray(visionContent), 'vision complete-synopsis should send multimodal content parts')
  assert(
    visionContent.some((part) => part?.type === 'image_url' && String(part?.image_url?.url || '').startsWith('data:image/')),
    'vision complete-synopsis should send local assets as data URLs',
  )
  assert(
    visionContent.some((part) => part?.type === 'text' && String(part?.text || '').includes('小咕嘎')),
    'vision complete-synopsis text should include specified character name',
  )

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ llm: { baseUrl: mockBase, model: 'mock-novision' } }),
  })
  const synopsisText = await jsonFetch('/api/ai/complete-synopsis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '雨夜捡到一封旧信',
      visualStyle: '水彩绘本',
      tags: ['短视频'],
      characterRefs: [
        {
          id: 'c-text',
          name: '小咕嘎',
          label: '小咕嘎',
          imageUrl: synopsisAsset.payload.imageUrl,
          note: '短发米色风衣',
        },
      ],
    }),
  })
  assert(synopsisText.response.ok, `complete-synopsis text fallback failed: ${JSON.stringify(synopsisText.payload)}`)
  assert(synopsisText.payload.mode === 'text', 'non-vision model should fall back to text mode')
  assert(String(synopsisText.payload.warning || '').includes('文本模式'), 'non-vision fallback should return a light warning')
  assert(String(synopsisText.payload.synopsis).includes('小咕嘎'), 'text fallback synopsis should keep specified character name')
  const lastTextChat = await fetch(`http://127.0.0.1:${mockPort}/debug/last-chat`).then((response) => response.json())
  assert(typeof lastTextChat?.messages?.[1]?.content === 'string', 'text fallback should send plain text content')
  assert(String(lastTextChat.messages[1].content).includes('小咕嘎'), 'text fallback should include specified character name')
  assert(!JSON.stringify(lastTextChat.messages).includes('image_url'), 'text fallback should not send image_url')

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ llm: { baseUrl: mockBase, model: 'mock-fence' } }),
  })

  const namedPlan = await jsonFetch('/api/ai/plan-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '雨夜里小咕嘎捡到一封旧信，决定回到书店。',
      title: '雨巷旧信',
      visualStyle: '水彩绘本',
      targetDurationSec: 30,
      shotCount: 4,
      tags: ['短视频'],
      characterRefs: [{ id: 'c-plan', name: '小咕嘎', label: '小咕嘎', imageUrl: synopsisAsset.payload.imageUrl }],
    }),
  })
  assert(namedPlan.response.ok, `named plan failed: ${JSON.stringify(namedPlan.payload)}`)
  assert(
    namedPlan.payload.plan.shots.some((shot) => String(shot.dialogueIntent).includes('小咕嘎')),
    'named plan should use specified character name in dialogue intent',
  )

  const namedStoryboard = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '雨巷旧信',
      concept: '雨夜里小咕嘎捡到一封旧信，决定回到书店。',
      visualStyle: '水彩绘本',
      targetDurationSec: 30,
      shotCount: 4,
      tags: ['短视频'],
      characterRefs: [{ id: 'c-gen', name: '小咕嘎', label: '小咕嘎', imageUrl: synopsisAsset.payload.imageUrl, note: '短发米色风衣' }],
    }),
  })
  assert(namedStoryboard.response.ok, `named storyboard failed: ${JSON.stringify(namedStoryboard.payload)}`)
  assert(
    namedStoryboard.payload.shots.some((shot) => String(shot.subtitle).includes('小咕嘎') || String(shot.videoPrompt).includes('小咕嘎')),
    'named storyboard should use specified character name in dialogue or video prompt',
  )
  assert(
    namedStoryboard.payload.shots.every((shot) => String(shot.imagePrompt).includes('小咕嘎') || String(shot.imagePrompt).includes('人物外观严格参考')),
    'named storyboard should keep character reference wording',
  )

  const draftSceneAsset = await jsonFetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ideaId: 'draft-new-idea', shotId: 'scene-ref', dataUrl: TINY_PNG }),
  })
  assert(draftSceneAsset.response.ok && String(draftSceneAsset.payload.imageUrl).startsWith('/api/assets/'), 'synopsis scene upload failed')

  const synopsisSceneVision = await jsonFetch('/api/ai/complete-synopsis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '白天去公园散步',
      visualStyle: '水彩绘本',
      tags: ['短视频'],
      characterRefs: [
        {
          id: 'c-scene',
          name: '小咕嘎',
          label: '小咕嘎',
          imageUrl: synopsisAsset.payload.imageUrl,
        },
      ],
      sceneRef: { imageUrl: draftSceneAsset.payload.imageUrl, label: '白天公园休闲活动广场、前景石板凳、自然日光' },
    }),
  })
  assert(synopsisSceneVision.response.ok, `scene complete-synopsis vision failed: ${JSON.stringify(synopsisSceneVision.payload)}`)
  assert(synopsisSceneVision.payload.mode === 'vision', 'scene complete-synopsis should prefer vision')
  const lastSceneVision = await fetch(`http://127.0.0.1:${mockPort}/debug/last-chat`).then((response) => response.json())
  const sceneVisionContent = lastSceneVision?.messages?.[1]?.content
  assert(Array.isArray(sceneVisionContent), 'scene vision complete-synopsis should send multimodal content')
  assert(
    sceneVisionContent.filter((part) => part?.type === 'image_url').length >= 2,
    'scene vision complete-synopsis should send character and scene images',
  )
  assert(
    sceneVisionContent.some((part) => part?.type === 'text' && String(part?.text || '').includes('白天公园休闲活动广场')),
    'scene vision complete-synopsis text should include scene note',
  )

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ llm: { baseUrl: mockBase, model: 'mock-novision' } }),
  })
  const synopsisSceneText = await jsonFetch('/api/ai/complete-synopsis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '白天去公园散步',
      visualStyle: '水彩绘本',
      tags: ['短视频'],
      sceneRef: { imageUrl: draftSceneAsset.payload.imageUrl, label: '白天公园休闲活动广场、前景石板凳、自然日光' },
    }),
  })
  assert(synopsisSceneText.response.ok, `scene complete-synopsis text fallback failed: ${JSON.stringify(synopsisSceneText.payload)}`)
  assert(synopsisSceneText.payload.mode === 'text', 'non-vision scene complete-synopsis should fall back to text')
  const lastSceneText = await fetch(`http://127.0.0.1:${mockPort}/debug/last-chat`).then((response) => response.json())
  assert(typeof lastSceneText?.messages?.[1]?.content === 'string', 'scene text fallback should send plain text')
  assert(String(lastSceneText.messages[1].content).includes('白天公园休闲活动广场'), 'scene text fallback should include scene note')
  assert(!JSON.stringify(lastSceneText.messages).includes('image_url'), 'scene text fallback should not send image_url')

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ llm: { baseUrl: mockBase, model: 'mock-fence' } }),
  })

  const scenePlan = await jsonFetch('/api/ai/plan-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '白天小咕嘎在公园散步。',
      title: '公园日光',
      visualStyle: '水彩绘本',
      targetDurationSec: 30,
      shotCount: 4,
      tags: ['短视频'],
      characterRefs: [{ id: 'c-plan-scene', name: '小咕嘎', label: '小咕嘎', imageUrl: synopsisAsset.payload.imageUrl }],
      sceneRef: { imageUrl: draftSceneAsset.payload.imageUrl, label: '白天公园休闲活动广场、前景石板凳、自然日光' },
    }),
  })
  assert(scenePlan.response.ok, `scene plan failed: ${JSON.stringify(scenePlan.payload)}`)
  const lastScenePlan = await fetch(`http://127.0.0.1:${mockPort}/debug/last-chat`).then((response) => response.json())
  assert(JSON.stringify(lastScenePlan).includes('白天公园休闲活动广场'), 'plan-storyboard should receive scene note')

  const newIdeaSceneStoryboard = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '公园日光',
      concept: '白天小咕嘎在公园散步。',
      visualStyle: '水彩绘本',
      targetDurationSec: 30,
      shotCount: 4,
      tags: ['短视频'],
      characterRefs: [{ id: 'c-gen-scene', name: '小咕嘎', label: '小咕嘎', imageUrl: synopsisAsset.payload.imageUrl }],
      sceneRef: { imageUrl: draftSceneAsset.payload.imageUrl, label: '白天公园休闲活动广场、前景石板凳、自然日光' },
    }),
  })
  assert(newIdeaSceneStoryboard.response.ok, `new-idea scene storyboard failed: ${JSON.stringify(newIdeaSceneStoryboard.payload)}`)
  for (const shot of newIdeaSceneStoryboard.payload.shots) {
    assert(String(shot.videoPrompt).includes('人物参考图 @image 1'), `new-idea scene videoPrompt missing character @image 1: ${shot.videoPrompt}`)
    assert(String(shot.videoPrompt).includes('场景参考图 @image 2'), `new-idea scene videoPrompt missing scene @image 2: ${shot.videoPrompt}`)
    assert(String(shot.imagePrompt).includes('场景参考图 @image 2'), `new-idea scene imagePrompt missing scene @image 2: ${shot.imagePrompt}`)
    assert(String(shot.videoPromptEn || '').includes('scene reference image @image 2'), `new-idea scene videoPromptEn missing scene @image 2: ${shot.videoPromptEn}`)
  }

  const boundSceneIdea = createIdeaFromForm({
    title: '公园日光',
    tags: ['短视频'],
    visualStyle: '水彩绘本',
    targetDurationSec: 12,
    shotCount: 2,
    concept: '白天小咕嘎在公园散步。',
    characterRefs: [{ id: 'c-bind-scene', name: '小咕嘎', label: '小咕嘎', imageUrl: synopsisAsset.payload.imageUrl }],
    sceneRef: { imageUrl: draftSceneAsset.payload.imageUrl, label: '白天公园休闲活动广场、前景石板凳、自然日光' },
  })
  assert(boundSceneIdea.sceneRef?.imageUrl === draftSceneAsset.payload.imageUrl, 'createIdeaFromForm should bind scene reference image')
  assert(boundSceneIdea.sceneRef?.label === '白天公园休闲活动广场、前景石板凳、自然日光', 'createIdeaFromForm should bind scene note')
  assert(String(boundSceneIdea.shots[0].videoPrompt).includes('场景参考图 @image 2'), `bound idea videoPrompt missing scene @image 2: ${boundSceneIdea.shots[0].videoPrompt}`)

  const localSceneShots = generateShotsFromForm({
    title: '公园日光',
    tags: ['短视频'],
    visualStyle: '水彩绘本',
    targetDurationSec: 12,
    shotCount: 2,
    concept: '白天小咕嘎在公园散步。',
    characterRefs: [{ id: 'c-local-scene', name: '小咕嘎', label: '小咕嘎', imageUrl: synopsisAsset.payload.imageUrl }],
    sceneRef: { imageUrl: draftSceneAsset.payload.imageUrl, label: '白天公园休闲活动广场' },
  })
  assert(String(localSceneShots[0].videoPrompt).includes('场景参考图 @image 2'), `local generate missing scene @image 2: ${localSceneShots[0].videoPrompt}`)

  const sceneStoryboard = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '雨巷旧信',
      visualStyle: '水彩绘本',
      targetDurationSec: 30,
      tags: ['短视频'],
      templateId: 'watercolor',
      sceneRef: { imageUrl: '/api/assets/idea-scene/scene-ref.png', label: '雨巷' },
    }),
  })
  assert(sceneStoryboard.response.ok, `scene storyboard generation failed: ${JSON.stringify(sceneStoryboard.payload)}`)
  for (const shot of sceneStoryboard.payload.shots) {
    assert(
      String(shot.videoPrompt).includes('场景参考图 @image 1') && String(shot.videoPrompt).includes('空间布局与光影'),
      `scene storyboard videoPrompt missing numbered scene reference: ${shot.videoPrompt}`,
    )
    assert(
      String(shot.videoPromptEn || '').includes('scene reference image @image 1'),
      `scene storyboard videoPromptEn missing numbered scene reference: ${shot.videoPromptEn}`,
    )
  }

  const plannedStoryboard = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '雨巷旧信',
      concept: '雨夜里女主捡到一封旧信，决定回到书店。',
      visualStyle: '水彩绘本',
      targetDurationSec: 45,
      shotCount: 6,
      tags: ['短视频'],
      templateId: 'watercolor',
      plan: planLlm.payload.plan,
    }),
  })
  assert(plannedStoryboard.response.ok, `planned storyboard failed: ${JSON.stringify(plannedStoryboard.payload)}`)
  assert(plannedStoryboard.payload.shots.length === 6, 'generate-storyboard should honor shotCount')
  assert(
    plannedStoryboard.payload.shots.reduce((sum, shot) => sum + shot.durationSec, 0) === 45,
    'generate-storyboard durations should sum to targetDurationSec',
  )
  for (const shot of plannedStoryboard.payload.shots) {
    assert(/[\u4e00-\u9fff]/.test(String(shot.imagePrompt)), `planned imagePrompt should default to Chinese: ${shot.imagePrompt}`)
    assert(String(shot.imagePromptEn || '').includes('character reference'), `planned imagePromptEn missing: ${shot.imagePromptEn}`)
    assertBeatVideoPrompt(shot, 'planned shot')
    assert(
      String(shot.subtitle).includes('无台词') || (/[“"].+[”"]/.test(String(shot.subtitle)) && /(说|台词|\d+\s*-\s*\d+s)/.test(String(shot.subtitle))),
      `planned subtitle missing precise dialogue: ${shot.subtitle}`,
    )
  }

  const refineLlm = await jsonFetch('/api/ai/refine-shot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '增强电影运镜',
      idea: {
        title: '雨巷旧信',
        visualStyle: '水彩绘本',
        characterLabels: ['女主'],
        styleLabel: '水彩夜景',
        prevShotSummary: '无',
        nextShotSummary: '中景，书店门口',
      },
      shot: plannedStoryboard.payload.shots[0],
    }),
  })
  assert(refineLlm.response.ok, `refine llm failed: ${JSON.stringify(refineLlm.payload)}`)
  assert(refineLlm.payload.source === 'llm', 'configured refine should use llm')
  assert(refineLlm.payload.shot.id === plannedStoryboard.payload.shots[0].id, 'refine llm should keep shot id')
  assert(refineLlm.payload.shot.cameraMove === '跟镜', 'refine llm should apply camera instruction')
  assert(/[\u4e00-\u9fff]/.test(String(refineLlm.payload.shot.imagePrompt)), 'refine llm imagePrompt should stay Chinese')
  assert(String(refineLlm.payload.shot.imagePromptEn || '').includes('character reference'), 'refine llm missing imagePromptEn')
  assertBeatVideoPrompt(refineLlm.payload.shot, 'refine llm')
  assert(/[“"].+[”"]/.test(String(refineLlm.payload.shot.subtitle)), 'refine llm should keep precise dialogue')
  assert(String(refineLlm.payload.shot.videoPrompt).includes('按指令重写细节：增强电影运镜'), 'refine llm should keep custom videoPrompt details')
  assert(!/--ar\s*16:9/i.test(String(refineLlm.payload.shot.imagePrompt)), 'refine llm imagePrompt should drop --ar 16:9')

  const refineLlmStyle = await jsonFetch('/api/ai/refine-shot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '背景改成真实手机实拍写实风，角色保留二次元破次元同框',
      scope: 'all',
      idea: {
        title: '雨巷旧信',
        visualStyle: '日系赛璐璐结合写实',
        characterLabels: ['女主'],
        styleLabel: '赛璐璐',
      },
      shot: {
        ...plannedStoryboard.payload.shots[0],
        imagePrompt: '分镜画面，远景，日系赛璐璐结合写实 --ar 16:9',
        videoPrompt: `${plannedStoryboard.payload.shots[0].videoPrompt}\n日系赛璐璐结合`,
      },
    }),
  })
  assert(refineLlmStyle.response.ok, `refine llm style failed: ${JSON.stringify(refineLlmStyle.payload)}`)
  assert(String(refineLlmStyle.payload.shot.videoPrompt).includes('按指令重写细节'), 'style refine should keep LLM videoPrompt rewrite')
  assert(String(refineLlmStyle.payload.shot.videoPrompt).includes('真实手机实拍') || String(refineLlmStyle.payload.shot.imagePrompt).includes('真实手机实拍'), 'style refine should apply live-action wording')
  assert(!String(refineLlmStyle.payload.shot.imagePrompt).includes('日系赛璐璐'), 'style refine should remove conflicting cel-shaded imagePrompt')
  assert(!String(refineLlmStyle.payload.shot.videoPrompt).includes('日系赛璐璐'), 'style refine should remove conflicting cel-shaded videoPrompt')
  assert(!/--ar\s*16:9/i.test(String(refineLlmStyle.payload.shot.imagePrompt)), 'style refine imagePrompt should drop --ar 16:9')
  assert(refineLlmStyle.payload.shot.id === plannedStoryboard.payload.shots[0].id, 'style refine should keep shot id')

  const refineLlmVideo = await jsonFetch('/api/ai/refine-shot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '细化时间段动作',
      scope: 'video',
      idea: { title: '雨巷旧信', visualStyle: '水彩绘本', characterLabels: ['女主'], styleLabel: '水彩夜景' },
      shot: {
        ...plannedStoryboard.payload.shots[0],
        imagePrompt: 'KEEP_LLM_IMAGE_PROMPT',
        imagePromptEn: 'KEEP_LLM_IMAGE_PROMPT_EN',
      },
    }),
  })
  assert(refineLlmVideo.response.ok, `refine llm video scope failed: ${JSON.stringify(refineLlmVideo.payload)}`)
  assert(refineLlmVideo.payload.shot.imagePrompt === 'KEEP_LLM_IMAGE_PROMPT', 'llm video scope should keep original imagePrompt')
  assert(refineLlmVideo.payload.shot.imagePromptEn === 'KEEP_LLM_IMAGE_PROMPT_EN', 'llm video scope should keep original imagePromptEn')
  assert(String(refineLlmVideo.payload.shot.videoPrompt).includes('按指令重写细节：细化时间段动作'), 'llm video scope should keep custom videoPrompt')

  const refineLlmImage = await jsonFetch('/api/ai/refine-shot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '背景改真实实拍风',
      scope: 'image',
      idea: { title: '雨巷旧信', visualStyle: '日系赛璐璐结合写实', characterLabels: ['女主'], styleLabel: '赛璐璐' },
      shot: {
        ...plannedStoryboard.payload.shots[0],
        videoPrompt: 'KEEP_LLM_VIDEO_PROMPT',
        videoPromptEn: 'KEEP_LLM_VIDEO_PROMPT_EN',
        imagePrompt: '分镜画面，远景，日系赛璐璐结合写实 --ar 16:9',
      },
    }),
  })
  assert(refineLlmImage.response.ok, `refine llm image scope failed: ${JSON.stringify(refineLlmImage.payload)}`)
  assert(refineLlmImage.payload.shot.videoPrompt === 'KEEP_LLM_VIDEO_PROMPT', 'llm image scope should keep original videoPrompt')
  assert(refineLlmImage.payload.shot.videoPromptEn === 'KEEP_LLM_VIDEO_PROMPT_EN', 'llm image scope should keep original videoPromptEn')
  assert(String(refineLlmImage.payload.shot.imagePrompt).includes('真实手机实拍'), 'llm image scope should update imagePrompt')
  assert(!/--ar\s*16:9/i.test(String(refineLlmImage.payload.shot.imagePrompt)), 'llm image scope should drop --ar 16:9')

  const storyboardLlmShots = plannedStoryboard.payload.shots.slice(0, 2).map((shot, index) => ({
    ...shot,
    imageUrl: `/api/assets/keep-llm-${index + 1}.png`,
    imageSource: 'ai-gen',
    imageLabel: `keep-llm-${index + 1}`,
    usePrevShotRef: index === 1,
    imagePrompt: `${shot.imagePrompt}\n日系赛璐璐 --ar 16:9`,
    videoPrompt: `${shot.videoPrompt}\n日系赛璐璐`,
  }))
  const storyboardLlm = await jsonFetch('/api/ai/refine-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '所有镜头背景统一换成白天真实公园，去掉日系赛璐璐描述',
      scope: 'all',
      idea: {
        title: '雨巷旧信',
        visualStyle: '日系赛璐璐结合写实',
        characterLabels: ['女主'],
        styleLabel: '赛璐璐',
      },
      shots: storyboardLlmShots,
    }),
  })
  assert(storyboardLlm.response.ok, `refine-storyboard llm failed: ${JSON.stringify(storyboardLlm.payload)}`)
  assert(storyboardLlm.payload.source === 'llm', 'configured refine-storyboard should use llm')
  assert(storyboardLlm.payload.shots.length === storyboardLlmShots.length, 'llm storyboard refine should keep shot count')
  for (const [index, shot] of storyboardLlm.payload.shots.entries()) {
    const original = storyboardLlmShots[index]
    assert(shot.id === original.id, `llm storyboard refine should keep shot id ${original.id}`)
    assert(shot.order === original.order, `llm storyboard refine should keep shot order ${original.order}`)
    assert(shot.imageUrl === original.imageUrl, `llm storyboard refine should keep preview image ${original.id}`)
    assert(String(shot.videoPrompt).includes('按全片指令重写细节'), `llm storyboard should keep custom videoPrompt: ${shot.videoPrompt}`)
    assert(String(shot.videoPrompt).includes('公园') || String(shot.imagePrompt).includes('公园'), `llm storyboard should apply park scene: ${shot.videoPrompt}`)
    assert(!String(shot.imagePrompt).includes('日系赛璐璐'), `llm storyboard imagePrompt should drop cel-shaded style: ${shot.imagePrompt}`)
    assert(!String(shot.videoPrompt).includes('日系赛璐璐'), `llm storyboard videoPrompt should drop cel-shaded style: ${shot.videoPrompt}`)
    assert(!/--ar\s*16:9/i.test(String(shot.imagePrompt)), 'llm storyboard imagePrompt should drop --ar 16:9')
    assertBeatVideoPrompt(shot, `llm storyboard shot ${index + 1}`)
  }
  assert(storyboardLlm.payload.shots[1].usePrevShotRef === true, 'llm storyboard refine should keep usePrevShotRef')

  const storyboardLlmVideo = await jsonFetch('/api/ai/refine-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '细化时间段动作',
      scope: 'video',
      idea: { title: '雨巷旧信', visualStyle: '水彩绘本', characterLabels: ['女主'] },
      shots: storyboardLlmShots.map((shot) => ({
        ...shot,
        imagePrompt: `KEEP_LLM_STORY_IMAGE_${shot.id}`,
        imagePromptEn: `KEEP_LLM_STORY_IMAGE_EN_${shot.id}`,
      })),
    }),
  })
  assert(storyboardLlmVideo.response.ok, `refine-storyboard llm video failed: ${JSON.stringify(storyboardLlmVideo.payload)}`)
  assert(storyboardLlmVideo.payload.shots[0].imagePrompt === `KEEP_LLM_STORY_IMAGE_${storyboardLlmShots[0].id}`, 'llm storyboard video scope should keep imagePrompt')
  assert(String(storyboardLlmVideo.payload.shots[0].videoPrompt).includes('按全片指令重写细节'), 'llm storyboard video scope should keep custom videoPrompt')

  const storyboardLlmImage = await jsonFetch('/api/ai/refine-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '背景改真实实拍风',
      scope: 'image',
      idea: { title: '雨巷旧信', visualStyle: '日系赛璐璐结合写实', characterLabels: ['女主'] },
      shots: storyboardLlmShots.map((shot) => ({
        ...shot,
        videoPrompt: `KEEP_LLM_STORY_VIDEO_${shot.id}`,
        videoPromptEn: `KEEP_LLM_STORY_VIDEO_EN_${shot.id}`,
      })),
    }),
  })
  assert(storyboardLlmImage.response.ok, `refine-storyboard llm image failed: ${JSON.stringify(storyboardLlmImage.payload)}`)
  assert(storyboardLlmImage.payload.shots[0].videoPrompt === `KEEP_LLM_STORY_VIDEO_${storyboardLlmShots[0].id}`, 'llm storyboard image scope should keep videoPrompt')
  assert(String(storyboardLlmImage.payload.shots[0].imagePrompt).includes('真实手机实拍') || String(storyboardLlmImage.payload.shots[0].imagePrompt).includes('公园') || String(storyboardLlmImage.payload.shots[0].imagePrompt).includes('实拍'), 'llm storyboard image scope should update imagePrompt')
  assert(!/--ar\s*16:9/i.test(String(storyboardLlmImage.payload.shots[0].imagePrompt)), 'llm storyboard image scope should drop --ar 16:9')

  const refineScene = await jsonFetch('/api/ai/refine-shot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '增强电影运镜',
      idea: {
        title: '雨巷旧信',
        visualStyle: '水彩绘本',
        characterLabels: ['女主'],
        styleLabel: '水彩夜景',
        sceneLabel: '雨巷',
        prevShotSummary: '无',
        nextShotSummary: '中景，书店门口',
      },
      shot: plannedStoryboard.payload.shots[0],
    }),
  })
  assert(refineScene.response.ok, `refine scene failed: ${JSON.stringify(refineScene.payload)}`)
  assert(
    String(refineScene.payload.shot.videoPrompt).includes('场景参考图') && String(refineScene.payload.shot.videoPrompt).includes('@image'),
    `refine scene videoPrompt missing numbered scene reference: ${refineScene.payload.shot.videoPrompt}`,
  )
  assert(
    String(refineScene.payload.shot.videoPromptEn || '').includes('scene reference image') &&
      String(refineScene.payload.shot.videoPromptEn || '').includes('@image'),
    `refine scene videoPromptEn missing numbered scene reference: ${refineScene.payload.shot.videoPromptEn}`,
  )

  const imageB64 = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'watercolor alley --ar 16:9', ideaId: 'idea-b64', shotId: 'shot-b64' }),
  })
  assert(imageB64.response.ok, `b64 image generation failed: ${JSON.stringify(imageB64.payload)}`)
  assert(imageB64.payload.sourceFormat === 'b64_json', 'expected b64_json source format')
  await assertPersistedAsset(imageB64.payload.imageUrl, 'OpenAI b64_json')

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image: { baseUrl: mockBase, model: 'mock-url' },
    }),
  })
  const imageUrl = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'watercolor alley --ar 16:9', ideaId: 'idea-url', shotId: 'shot-url' }),
  })
  assert(imageUrl.response.ok, `url image generation failed: ${JSON.stringify(imageUrl.payload)}`)
  assert(imageUrl.payload.sourceFormat === 'url', 'expected url source format')
  await assertPersistedAsset(imageUrl.payload.imageUrl, 'OpenAI url')

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      llm: { model: 'mock-401' },
      image: { model: 'mock-500' },
    }),
  })
  const llm401 = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '鉴权失败', visualStyle: '写实', targetDurationSec: 30, tags: ['短视频'] }),
  })
  assert(llm401.response.status === 401, '401 should be passed through')
  assert(String(llm401.payload.error).includes('401'), `401 error should be readable: ${llm401.payload.error}`)

  const image500 = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'fail please' }),
  })
  assert(image500.response.status === 500, '500 should be passed through')
  assert(String(image500.payload.error).includes('500'), `500 error should be readable: ${image500.payload.error}`)

  const wavespeedBase = `http://127.0.0.1:${mockPort}/api/v3`
  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image: {
        provider: 'wavespeed',
        baseUrl: wavespeedBase,
        apiKey: 'sk-test-wavespeed-key',
        model: 'wavespeed-ai/z-image/turbo',
      },
    }),
  })
  const wavespeedConfig = await jsonFetch('/api/ai/config')
  assert(wavespeedConfig.payload.image.provider === 'wavespeed', 'image provider should persist as wavespeed')

  const wavespeedProbe = await jsonFetch('/api/ai/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: 'image' }),
  })
  assert(wavespeedProbe.payload.results.image.ok === true, `WaveSpeed connectivity failed: ${JSON.stringify(wavespeedProbe.payload)}`)
  assert(
    String(wavespeedProbe.payload.results.image.message).includes('未发起真实生图 POST'),
    'WaveSpeed connectivity should state that no billable POST was made',
  )
  const statsAfterProbe = await fetch(`http://127.0.0.1:${mockPort}/debug/wavespeed-stats`).then((response) => response.json())
  assert(statsAfterProbe.posts === 0, 'WaveSpeed connectivity test must not submit a generation task')

  const wavespeedImage = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'watercolor alley --ar 16:9', ideaId: 'idea-wavespeed', shotId: 'shot-wavespeed' }),
  })
  assert(wavespeedImage.response.ok, `WaveSpeed image generation failed: ${JSON.stringify(wavespeedImage.payload)}`)
  assert(wavespeedImage.payload.provider === 'wavespeed', 'expected wavespeed provider on image response')
  await assertPersistedAsset(wavespeedImage.payload.imageUrl, 'WaveSpeed')
  const statsAfterGenerate = await fetch(`http://127.0.0.1:${mockPort}/debug/wavespeed-stats`).then((response) => response.json())
  assert(statsAfterGenerate.posts === 1, 'WaveSpeed submit POST should happen once without automatic retry')
  assert(statsAfterGenerate.lastSize === '1280*720', `WaveSpeed size should use asterisk separator: ${statsAfterGenerate.lastSize}`)
  assert(statsAfterGenerate.lastPath === '/api/v3/wavespeed-ai/z-image/turbo', `z-image path mismatch: ${statsAfterGenerate.lastPath}`)
  assert(statsAfterGenerate.polls >= 2, 'WaveSpeed client should poll through processing to completed')

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: { model: 'bytedance/seedream-v5.5' } }),
  })
  const seedreamImage = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'watercolor alley --ar 16:9', ideaId: 'idea-seedream', shotId: 'shot-seedream' }),
  })
  assert(seedreamImage.response.ok, `Seedream image generation failed: ${JSON.stringify(seedreamImage.payload)}`)
  assert(seedreamImage.payload.provider === 'wavespeed', 'expected wavespeed provider on Seedream response')
  await assertPersistedAsset(seedreamImage.payload.imageUrl, 'Seedream 5.5')
  const statsAfterSeedream = await fetch(`http://127.0.0.1:${mockPort}/debug/wavespeed-stats`).then((response) => response.json())
  assert(statsAfterSeedream.posts === 2, 'Seedream submit POST should happen once without automatic retry')
  assert(
    statsAfterSeedream.lastPath === '/api/v3/bytedance/seedream-v5.5',
    `Seedream path mismatch: ${statsAfterSeedream.lastPath}`,
  )
  assert(statsAfterSeedream.lastBody?.aspect_ratio === '16:9', 'Seedream request should send aspect_ratio 16:9')
  assert(statsAfterSeedream.lastBody?.resolution === '1k', 'Seedream request should send resolution 1k')
  assert(statsAfterSeedream.lastBody?.output_format === 'png', 'Seedream request should send output_format png')
  assert(!Object.prototype.hasOwnProperty.call(statsAfterSeedream.lastBody || {}, 'size'), 'Seedream request must not include size')
  assert(statsAfterSeedream.polls >= 4, 'Seedream client should poll through processing to completed')

  const characterAsset = await jsonFetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ideaId: 'idea-seedream-edit', shotId: 'char-hero', dataUrl: TINY_PNG }),
  })
  const sceneAsset = await jsonFetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ideaId: 'idea-seedream-edit', shotId: 'scene-ref', dataUrl: TINY_PNG }),
  })
  const styleAsset = await jsonFetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ideaId: 'idea-seedream-edit', shotId: 'style-ref', dataUrl: TINY_PNG }),
  })
  const prevShotAsset = await jsonFetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ideaId: 'idea-seedream-edit', shotId: 'shot-prev', dataUrl: TINY_PNG }),
  })
  assert(characterAsset.response.ok && String(characterAsset.payload.imageUrl).startsWith('/api/assets/'), 'character ref upload failed')
  assert(sceneAsset.response.ok && String(sceneAsset.payload.imageUrl).startsWith('/api/assets/'), 'scene ref upload failed')
  assert(styleAsset.response.ok && String(styleAsset.payload.imageUrl).startsWith('/api/assets/'), 'style ref upload failed')
  assert(prevShotAsset.response.ok && String(prevShotAsset.payload.imageUrl).startsWith('/api/assets/'), 'prev shot upload failed')

  const seedreamEdit = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'watercolor alley --ar 16:9',
      ideaId: 'idea-seedream-edit',
      shotId: 'shot-seedream-edit',
      attachReferenceImages: true,
      referenceImages: [
        { kind: 'character', label: '阿宁', imageUrl: characterAsset.payload.imageUrl },
        { kind: 'scene', label: '雨巷', imageUrl: sceneAsset.payload.imageUrl },
        { kind: 'style', label: '水彩夜景', imageUrl: styleAsset.payload.imageUrl },
        { kind: 'prev-shot', label: '上一镜', imageUrl: prevShotAsset.payload.imageUrl },
      ],
    }),
  })
  assert(seedreamEdit.response.ok, `Seedream edit generation failed: ${JSON.stringify(seedreamEdit.payload)}`)
  await assertPersistedAsset(seedreamEdit.payload.imageUrl, 'Seedream 5.5 edit')
  const statsAfterSeedreamEdit = await fetch(`http://127.0.0.1:${mockPort}/debug/wavespeed-stats`).then((response) => response.json())
  assert(
    statsAfterSeedreamEdit.lastPath === '/api/v3/bytedance/seedream-v5.5/edit',
    `Seedream edit path mismatch: ${statsAfterSeedreamEdit.lastPath}`,
  )
  assert(Array.isArray(statsAfterSeedreamEdit.lastBody?.images), 'Seedream edit should send images array')
  assert(statsAfterSeedreamEdit.lastBody.images.length === 4, 'Seedream edit should send character, scene, style and previous-shot refs')
  assert(
    statsAfterSeedreamEdit.lastBody.images.every((item) => typeof item === 'string' && item.startsWith('data:image/')),
    'Seedream edit images should be encoded data URLs',
  )
  assert(statsAfterSeedreamEdit.lastBody?.aspect_ratio === '16:9', 'Seedream edit should send aspect_ratio 16:9')
  assert(statsAfterSeedreamEdit.lastBody?.resolution === '1k', 'Seedream edit should send resolution 1k')
  assert(statsAfterSeedreamEdit.lastBody?.output_format === 'png', 'Seedream edit should send output_format png')
  assert(!Object.prototype.hasOwnProperty.call(statsAfterSeedreamEdit.lastBody || {}, 'size'), 'Seedream edit must not include size')
  assert(String(statsAfterSeedreamEdit.lastBody?.prompt || '').includes('阿宁'), 'Seedream edit prompt should mention character ref')
  assert(String(statsAfterSeedreamEdit.lastBody?.prompt || '').includes('水彩夜景'), 'Seedream edit prompt should mention style ref')
  assert(
    String(statsAfterSeedreamEdit.lastBody?.prompt || '').includes('人物外观严格参考人物参考图'),
    'Seedream edit prompt should use strict character reference wording',
  )

  const boundAsset = await jsonFetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ideaId: 'idea-bound-cast', shotId: 'char-bound', dataUrl: TINY_PNG }),
  })
  assert(boundAsset.response.ok && String(boundAsset.payload.imageUrl).startsWith('/api/assets/'), 'bound character upload failed')
  const storeBeforeBind = await jsonFetch('/api/store')
  const boundStore = structuredClone(storeBeforeBind.payload)
  boundStore.ideas = [
    {
      id: 'idea-bound-cast',
      title: '绑定人物参考',
      tags: ['短视频'],
      visualStyle: '水彩绘本',
      targetDurationSec: 30,
      createdAt: new Date().toISOString(),
      characterRefs: [
        {
          id: 'c-bound',
          name: '小咕嘎',
          label: '小咕嘎',
          imageUrl: boundAsset.payload.imageUrl,
          note: '短发米色风衣',
        },
      ],
      characterRefImage: boundAsset.payload.imageUrl,
      attachReferenceImages: true,
      shots: namedStoryboard.payload.shots,
    },
    ...(boundStore.ideas || []),
  ]
  const savedBound = await jsonFetch('/api/store', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(boundStore),
  })
  assert(savedBound.response.ok, `saving bound character idea failed: ${JSON.stringify(savedBound.payload)}`)
  const reloadedBound = await jsonFetch('/api/store')
  const boundIdea = reloadedBound.payload.ideas.find((idea) => idea.id === 'idea-bound-cast')
  assert(boundIdea?.characterRefs?.[0]?.imageUrl === boundAsset.payload.imageUrl, 'saved idea should keep bound character ref image')
  assert(boundIdea?.characterRefImage === boundAsset.payload.imageUrl, 'saved idea should keep primary characterRefImage')
  assert(boundIdea?.characterRefs?.[0]?.name === '小咕嘎' || boundIdea?.characterRefs?.[0]?.label === '小咕嘎', 'saved idea should keep specified character name')

  const boundGenerate = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'watercolor alley --ar 16:9。人物外观严格参考人物参考图（小咕嘎）',
      ideaId: 'idea-bound-cast',
      shotId: 'shot-bound-cast',
      attachReferenceImages: true,
      referenceImages: [{ kind: 'character', label: '小咕嘎', imageUrl: boundAsset.payload.imageUrl }],
    }),
  })
  assert(boundGenerate.response.ok, `bound character image generation failed: ${JSON.stringify(boundGenerate.payload)}`)
  const statsAfterBound = await fetch(`http://127.0.0.1:${mockPort}/debug/wavespeed-stats`).then((response) => response.json())
  assert(statsAfterBound.lastPath === '/api/v3/bytedance/seedream-v5.5/edit', `bound character generate should use Seedream edit: ${statsAfterBound.lastPath}`)
  assert(Array.isArray(statsAfterBound.lastBody?.images) && statsAfterBound.lastBody.images.length >= 1, 'bound character generate should pass images[]')
  assert(
    statsAfterBound.lastBody.images.every((item) => typeof item === 'string' && item.startsWith('data:image/')),
    'bound character generate should encode local refs as data URLs',
  )
  assert(statsAfterBound.lastBody?.aspect_ratio === '16:9', 'bound character generate should keep aspect_ratio 16:9')
  assert(
    String(statsAfterSeedreamEdit.lastBody?.prompt || '').includes('画面风格与色调严格参考画风参考图'),
    'Seedream edit prompt should use strict style reference wording',
  )
  assert(
    String(statsAfterSeedreamEdit.lastBody?.prompt || '').includes('场景严格参考场景参考图中的空间布局与光影'),
    'Seedream edit prompt should mention scene reference layout and lighting',
  )
  assert(
    String(statsAfterSeedreamEdit.lastBody?.prompt || '').includes('画面延续上一镜的人物穿搭、场景陈设与光线连续性'),
    'Seedream edit prompt should mention previous-shot continuity',
  )

  const seedreamPlainAgain = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'plain seedream again', ideaId: 'idea-seedream', shotId: 'shot-seedream-plain' }),
  })
  assert(seedreamPlainAgain.response.ok, `Seedream plain generation failed: ${JSON.stringify(seedreamPlainAgain.payload)}`)
  const statsAfterSeedreamPlain = await fetch(`http://127.0.0.1:${mockPort}/debug/wavespeed-stats`).then((response) => response.json())
  assert(
    statsAfterSeedreamPlain.lastPath === '/api/v3/bytedance/seedream-v5.5',
    `Seedream without refs should stay on text-to-image path: ${statsAfterSeedreamPlain.lastPath}`,
  )

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: { model: 'mock-wavespeed-fail' } }),
  })
  const wavespeedFail = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'fail please' }),
  })
  assert(!wavespeedFail.response.ok, 'WaveSpeed failed status should error')
  assert(String(wavespeedFail.payload.error).includes('mock wavespeed render failed'), `failed error unreadable: ${wavespeedFail.payload.error}`)

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: { model: 'mock-wavespeed-timeout' } }),
  })
  const wavespeedTimeout = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'timeout please' }),
  })
  assert(!wavespeedTimeout.response.ok, 'WaveSpeed timeout status should error')
  assert(String(wavespeedTimeout.payload.error).includes('mock wavespeed timed out'), `timeout error unreadable: ${wavespeedTimeout.payload.error}`)

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: { model: 'mock-wavespeed-code' } }),
  })
  const wavespeedCode = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'code please' }),
  })
  assert(!wavespeedCode.response.ok, 'WaveSpeed code !== 200 should error')
  assert(String(wavespeedCode.payload.error).includes('mock wavespeed rejected'), `code error unreadable: ${wavespeedCode.payload.error}`)

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: { model: 'mock-401' } }),
  })
  const wavespeed401 = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'auth please' }),
  })
  assert(wavespeed401.response.status === 401, 'WaveSpeed 401 should be passed through')
  assert(String(wavespeed401.payload.error).includes('401'), `WaveSpeed 401 error should be readable: ${wavespeed401.payload.error}`)

  writeFileSync(configPath, `${JSON.stringify({ llm: { apiKey: '' }, image: { apiKey: '' } }, null, 2)}\n`)
  const fallbackAgain = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '再次回退', visualStyle: '水彩', targetDurationSec: 30, tags: ['短视频'] }),
  })
  assert(fallbackAgain.response.status === 409 && fallbackAgain.payload.fallback === true, 'cleared key should fall back again')

  const planFallbackAgain = await jsonFetch('/api/ai/plan-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      concept: '再次回退规划',
      visualStyle: '水彩',
      targetDurationSec: 30,
      shotCount: 4,
      tags: ['短视频'],
    }),
  })
  assert(planFallbackAgain.response.ok && planFallbackAgain.payload.source === 'mock', 'cleared key plan should fall back to mock')
  assert(planFallbackAgain.payload.plan.shots.length === 4, 'cleared key plan should honor shotCount')

  const refineFallbackAgain = await jsonFetch('/api/ai/refine-shot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: '润色人物台词',
      idea: { title: '再次回退', visualStyle: '水彩' },
      shot: {
        id: 'shot-fallback-again',
        order: 0,
        scale: '中景',
        cameraMove: '固定',
        durationSec: 5,
        sceneDescription: '书店门口',
        subtitle: '2-4s: 女主轻声说“如果门还开着，我想再问一次。”，口型与台词同步',
        imagePrompt: '分镜画面，中景，书店门口 --ar 16:9',
        videoPrompt: '固定镜头，书店门口，24fps',
      },
    }),
  })
  assert(refineFallbackAgain.response.ok && refineFallbackAgain.payload.source === 'mock', 'cleared key refine should fall back to mock')
  assert(String(refineFallbackAgain.payload.shot.subtitle).includes('语气更清楚'), 'cleared key refine should polish dialogue')
  assert(String(refineFallbackAgain.payload.shot.imagePrompt) !== '分镜画面，中景，书店门口 --ar 16:9', 'cleared key refine should update imagePrompt')
  assert(!/--ar\s*16:9/i.test(String(refineFallbackAgain.payload.shot.imagePrompt)), 'cleared key refine imagePrompt should drop --ar 16:9')

  const uploaded = await jsonFetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ideaId: 'upload-idea', shotId: 'upload-shot', dataUrl: TINY_PNG }),
  })
  assert(uploaded.response.ok, `POST /api/assets failed: ${JSON.stringify(uploaded.payload)}`)
  await assertPersistedAsset(uploaded.payload.imageUrl, 'upload')

  const initialStore = await jsonFetch('/api/store')
  assert(initialStore.response.ok, 'GET /api/store failed before migration')
  const legacyStore = structuredClone(initialStore.payload)
  assert(legacyStore.ideas?.[0]?.shots?.[0], 'store should contain a shot for migration')
  legacyStore.ideas[0].shots[0].imageUrl = TINY_PNG
  writeFileSync(dataPath, `${JSON.stringify(legacyStore, null, 2)}\n`)
  const migrated = await jsonFetch('/api/store')
  const migratedUrl = migrated.payload.ideas[0].shots[0].imageUrl
  assert(String(migratedUrl).startsWith('/api/assets/'), `legacy base64 was not migrated: ${migratedUrl}`)
  await assertPersistedAsset(migratedUrl, 'migrated store')
  const diskStore = JSON.parse(readFileSync(dataPath, 'utf8'))
  assert(String(diskStore.ideas[0].shots[0].imageUrl).startsWith('/api/assets/'), 'migrated JSON still contains a data URL')
  assert(!JSON.stringify(diskStore).includes('data:image/png;base64'), 'migrated JSON still embeds bitmap base64')

  const putLegacy = structuredClone(diskStore)
  putLegacy.ideas[0].shots[0].imageUrl = TINY_PNG
  const putMigrated = await jsonFetch('/api/store', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(putLegacy),
  })
  assert(putMigrated.response.ok, `PUT /api/store migration failed: ${JSON.stringify(putMigrated.payload)}`)

  const legacyTemplates = structuredClone(putMigrated.payload)
  legacyTemplates.customTemplates = [
    {
      id: 'cel-anime',
      name: '赛璐珞卡通动画',
      subtitle: 'Cel-shaded Anime',
      description: '旧内置模板',
      defaultTags: ['短视频'],
      visualStyle: '日系赛璐珞',
      imagePromptKeywords: 'cel-shaded anime',
      videoPromptKeywords: 'anime timing',
      defaultDurationSec: 45,
      recommendedShots: [{ scale: '远景', cameraMove: '推镜' }],
      previewTint: {
        bg: '#07111f',
        bg2: '#12304d',
        accent: '#38bdf8',
        glow: '#818cf8',
        subject: '#dbeafe',
        line: 'rgba(56,189,248,0.35)',
      },
      isCustom: true,
    },
    {
      id: 'custom-keep-store',
      name: '存量自定义模板',
      subtitle: '自定义模板',
      description: '不要丢掉',
      defaultTags: ['短视频'],
      visualStyle: '自定义',
      imagePromptKeywords: 'custom keep',
      videoPromptKeywords: 'slow pan',
      defaultDurationSec: 20,
      recommendedShots: [{ scale: '中景', cameraMove: '固定' }],
      previewTint: {
        bg: '#1b2420',
        bg2: '#314038',
        accent: '#86b39a',
        glow: '#d7eadc',
        subject: '#eef6f0',
        line: 'rgba(134,179,154,0.35)',
      },
      isCustom: true,
    },
  ]
  const mergedStore = await jsonFetch('/api/store', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(legacyTemplates),
  })
  assert(mergedStore.response.ok, `PUT /api/store builtin merge failed: ${JSON.stringify(mergedStore.payload)}`)
  assert(
    mergedStore.payload.customTemplates?.some((item) => item.id === 'custom-keep-store'),
    'store merge dropped existing custom template',
  )
  assert(
    !mergedStore.payload.customTemplates?.some((item) => item.id === 'cel-anime' || item.id === 'live-2d-break'),
    'store should keep builtins out of customTemplates and fill them at list time',
  )
  assert(mergedStore.payload.ideas?.length === legacyTemplates.ideas.length, 'store merge dropped ideas')
  assert(
    String(putMigrated.payload.ideas[0].shots[0].imageUrl).startsWith('/api/assets/'),
    'PUT /api/store did not migrate bitmap data URL',
  )

  const traversal = await rawGet('/api/assets/../../package.json')
  assert(traversal.status === 400 || traversal.status === 403, `path traversal should be rejected, got ${traversal.status}`)
  assert(!traversal.body.toString('utf8').includes('"name": "aigc-storyboard"'), 'path traversal leaked package.json')
  const encodedTraversal = await rawGet('/api/assets/%2e%2e/%2e%2e/package.json')
  assert(
    encodedTraversal.status === 400 || encodedTraversal.status === 403,
    `encoded path traversal should be rejected, got ${encodedTraversal.status}`,
  )
  assert(!encodedTraversal.body.toString('utf8').includes('"name": "aigc-storyboard"'), 'encoded traversal leaked package.json')

  assert(listAssetFiles().length >= 4, 'expected generated, uploaded and migrated files under assets dir')

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ llm: { baseUrl: mockBase, apiKey: 'sk-test-llm-key', model: 'mock-no-json-mode' } }),
  })
  const jsonModeFallback = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '雨巷旧信',
      concept: '雨夜里女主捡到一封旧信。',
      visualStyle: '水彩绘本',
      targetDurationSec: 12,
      shotCount: 2,
      tags: ['短视频'],
    }),
  })
  assert(jsonModeFallback.response.ok, `response_format fallback failed: ${JSON.stringify(jsonModeFallback.payload)}`)
  const lastJsonModeChat = await fetch(`http://127.0.0.1:${mockPort}/debug/last-chat`).then((response) => response.json())
  assert(!lastJsonModeChat.response_format, 'unsupported response_format should be dropped on retry')

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ llm: { baseUrl: mockBase, apiKey: 'sk-test-llm-key', model: 'mock-json-repair' } }),
  })
  const repairedStoryboard = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '雨巷旧信',
      concept: '雨夜里女主捡到一封旧信。',
      visualStyle: '水彩绘本',
      targetDurationSec: 12,
      shotCount: 2,
      tags: ['短视频'],
    }),
  })
  assert(repairedStoryboard.response.ok, `json repair retry failed: ${JSON.stringify(repairedStoryboard.payload)}`)
  assert(Array.isArray(repairedStoryboard.payload.shots) && repairedStoryboard.payload.shots.length === 2, 'json repair retry should return parsed shots')

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ llm: { baseUrl: mockBase, apiKey: 'sk-test-llm-key', model: 'mock-json-length' } }),
  })
  const truncatedStoryboard = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: '雨巷旧信',
      concept: '雨夜里女主捡到一封旧信。',
      visualStyle: '水彩绘本',
      targetDurationSec: 12,
      shotCount: 2,
      tags: ['短视频'],
    }),
  })
  assert(!truncatedStoryboard.response.ok, 'truncated model output should fail')
  assert(
    String(truncatedStoryboard.payload.error || '').includes('finish_reason=length') &&
      String(truncatedStoryboard.payload.error || '').includes('截断'),
    `truncated output should mention finish_reason=length: ${JSON.stringify(truncatedStoryboard.payload)}`,
  )

  await jsonFetch('/api/ai/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ llm: { baseUrl: mockBase, apiKey: 'sk-test-llm-key', model: 'mock-fence' } }),
  })

  console.log('AI end-to-end test passed')
} catch (error) {
  failed = true
  console.error(error)
} finally {
  stop(mock)
  stop(vite)
  rmSync(workdir, { recursive: true, force: true })
}

process.exit(failed ? 1 : 0)
