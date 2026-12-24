import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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

const mock = start('node', ['scripts/mock-openai-server.mjs'], {
  MOCK_OPENAI_PORT: String(mockPort),
})
const vite = start('node', ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(appPort), '--strictPort'], {
  STORYBOARD_AI_CONFIG_PATH: configPath,
  STORYBOARD_DATA_PATH: dataPath,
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
  const { parseStoryboardContent } = await import(bundled)
  const parsed = parseStoryboardContent(
    '前言\n```json\n{"shots":[{"scale":"特写","cameraMove":"固定","durationSec":4,"sceneDescription":"窗边","subtitle":"你好","audio":"风铃"}]}\n```\n',
    { targetDurationSec: 20, visualStyle: '水彩' },
  )
  assert(parsed[0].scale === '特写' && parsed[0].audio === '风铃', 'markdown fence parse failed')

  const emptyConfig = await jsonFetch('/api/ai/config')
  assert(emptyConfig.payload.llm.apiKeySet === false, 'GET /api/ai/config should not invent a key')
  assert(!JSON.stringify(emptyConfig.payload).includes('sk-'), 'public config leaked a key')

  const fallback = await jsonFetch('/api/ai/generate-storyboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '未配置回退', visualStyle: '水彩', targetDurationSec: 30, tags: ['短视频'] }),
  })
  assert(fallback.response.status === 409 && fallback.payload.fallback === true, 'missing key should request local fallback')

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

  const imageB64 = await jsonFetch('/api/ai/generate-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'watercolor alley --ar 16:9' }),
  })
  assert(imageB64.response.ok, `b64 image generation failed: ${JSON.stringify(imageB64.payload)}`)
  assert(String(imageB64.payload.imageUrl).startsWith('data:image/'), 'b64_json was not converted to data URL')
  assert(imageB64.payload.sourceFormat === 'b64_json', 'expected b64_json source format')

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
    body: JSON.stringify({ prompt: 'watercolor alley --ar 16:9' }),
  })
  assert(imageUrl.response.ok, `url image generation failed: ${JSON.stringify(imageUrl.payload)}`)
  assert(String(imageUrl.payload.imageUrl).startsWith('data:image/'), 'url image was not proxied to data URL')
  assert(imageUrl.payload.sourceFormat === 'url', 'expected url source format')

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
    body: JSON.stringify({ prompt: 'watercolor alley --ar 16:9' }),
  })
  assert(wavespeedImage.response.ok, `WaveSpeed image generation failed: ${JSON.stringify(wavespeedImage.payload)}`)
  assert(String(wavespeedImage.payload.imageUrl).startsWith('data:image/'), 'WaveSpeed output URL was not converted to data URL')
  assert(wavespeedImage.payload.provider === 'wavespeed', 'expected wavespeed provider on image response')
  const statsAfterGenerate = await fetch(`http://127.0.0.1:${mockPort}/debug/wavespeed-stats`).then((response) => response.json())
  assert(statsAfterGenerate.posts === 1, 'WaveSpeed submit POST should happen once without automatic retry')
  assert(statsAfterGenerate.lastSize === '1280*720', `WaveSpeed size should use asterisk separator: ${statsAfterGenerate.lastSize}`)
  assert(statsAfterGenerate.polls >= 2, 'WaveSpeed client should poll through processing to completed')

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
