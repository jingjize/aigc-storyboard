import { chromium } from 'playwright'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'

const baseUrl = process.env.BASE_URL ?? 'http://127.0.0.1:5173'
const mockBase = process.env.MOCK_OPENAI_URL ?? 'http://127.0.0.1:8787/v1'
const artifacts = process.env.WALKTHROUGH_ARTIFACTS ?? '/opt/cursor/artifacts'
const videoDir = '/tmp/storyboard-ai-video'
const ideaTitle = '雨巷旧信 · 真实分镜'
const wavespeedBase = process.env.MOCK_WAVESPEED_URL ?? 'http://127.0.0.1:8787/api/v3'

await mkdir(artifacts, { recursive: true })
await mkdir(videoDir, { recursive: true })

function artifactPath(name) {
  return path.join(artifacts, name)
}

async function waitFor(url, timeoutMs = 20000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      /* retry */
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`Timed out waiting for ${url}`)
}

let mockProcess = null
if (!process.env.MOCK_OPENAI_URL) {
  let mockAlreadyUp = false
  try {
    const health = await fetch('http://127.0.0.1:8787/health')
    mockAlreadyUp = health.ok
  } catch {
    mockAlreadyUp = false
  }
  if (!mockAlreadyUp) {
    mockProcess = spawn('node', ['scripts/mock-openai-server.mjs'], {
      cwd: process.cwd(),
      env: { ...process.env, MOCK_OPENAI_PORT: '8787' },
      stdio: 'inherit',
    })
    await waitFor('http://127.0.0.1:8787/health')
  }
}

const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL ?? 'chrome',
})
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: videoDir, size: { width: 1440, height: 900 } },
})
const page = await context.newPage()
const consoleIssues = []
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    consoleIssues.push(`${message.type()}: ${message.text()}`)
  }
})
page.on('pageerror', (error) => {
  consoleIssues.push(`pageerror: ${error.message}`)
})

await page.goto(baseUrl, { waitUntil: 'networkidle' })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle' })
await page.getByRole('heading', { name: '灵感点子库' }).waitFor()

await page.getByRole('button', { name: '模型设置' }).click()
const settings = page.getByRole('dialog', { name: '模型设置' })
await settings.waitFor()
await settings.getByRole('button', { name: 'OpenAI' }).nth(0).click()
await settings.getByRole('button', { name: 'OpenAI' }).nth(1).click()
await settings.locator('input').nth(0).fill(mockBase)
await settings.locator('input').nth(1).fill('mock-fence')
await settings.locator('input[type="password"]').nth(0).fill('sk-walkthrough-llm')
await settings.locator('input').nth(3).fill(mockBase)
await settings.locator('input').nth(4).fill('mock-b64')
await settings.locator('input[type="password"]').nth(1).fill('sk-walkthrough-image')
await settings.getByRole('button', { name: '测试连通性' }).nth(0).click()
await settings.getByText('LLM 连通成功').waitFor({ timeout: 10000 })
await settings.getByRole('button', { name: '测试连通性' }).nth(1).click()
await settings.getByText('生图服务连通成功').waitFor({ timeout: 10000 })
await page.screenshot({ path: artifactPath('assets_openai_settings_ready.png') })
await settings.getByRole('button', { name: '保存配置' }).nth(0).click()
await settings.getByText('LLM 配置已保存').waitFor()
await settings.getByRole('button', { name: '保存配置' }).nth(1).click()
await settings.getByText('生图配置已保存').waitFor()
await settings.getByRole('button', { name: '关闭' }).click()

await page.getByRole('button', { name: '＋ 新建点子' }).click()
const modal = page.getByRole('dialog', { name: '新建点子' })
await modal.getByPlaceholder('例如：雨夜里女主在旧巷捡到一封未寄出的信，决定回到曾经离开的书店，把没说完的话讲完。').fill(
  '雨夜里女主在旧巷捡到一封未寄出的信，决定回到曾经离开的书店，把没说完的话讲完。',
)
await modal.getByPlaceholder('不填则由 AI 推荐').fill(ideaTitle)
await modal.getByRole('button', { name: '水彩绘本' }).click()
await modal.getByRole('button', { name: '5 镜' }).click()
await modal.getByRole('button', { name: '30s' }).click()
await modal.getByRole('button', { name: '获取 AI 分镜建议' }).click()
await modal.getByText('第 2 步 · 看建议').waitFor({ timeout: 15000 })
await modal.getByText('推荐标题').waitFor()
await page.screenshot({ path: artifactPath('plan_storyboard_modal_0360.png') })
await modal.getByLabel('分镜数量').fill('6')
await modal.getByLabel('目标总时长（秒）').fill('45')
await modal.getByRole('button', { name: '按方案生成完整分镜并保存' }).click()
await page.getByRole('heading', { name: ideaTitle }).waitFor({ timeout: 15000 })
await page.getByText('AI 生视频 Prompt').first().waitFor()
await page.locator('article').first().locator('textarea').first().waitFor()
await page.getByText('构图占位').first().waitFor()
const generatedShotCount = await page.locator('article').count()
if (generatedShotCount !== 6) throw new Error(`expected 6 generated shots, got ${generatedShotCount}`)
await page.screenshot({ path: artifactPath('assets_openai_board_ready.png') })

const firstGeneratedShot = page.locator('article').first()
const firstVideoPrompt = firstGeneratedShot.locator('section').filter({ hasText: 'AI 生视频 Prompt' }).locator('textarea')
await firstGeneratedShot.getByRole('button', { name: 'AI 修改本镜' }).first().click()
await firstGeneratedShot.getByPlaceholder('例如：把背景改成真实手机实拍写实风，并调整动作。Enter 提交，Shift+Enter 换行').fill('细化时间段动作')
await page.screenshot({ path: artifactPath('shot_ai_refine_bar_0360.png') })
await firstGeneratedShot.getByRole('button', { name: '执行修改' }).click()
await firstGeneratedShot.getByRole('button', { name: '正在修改…' }).waitFor({ timeout: 5000 }).catch(() => {})
await firstGeneratedShot.getByRole('button', { name: '执行修改' }).waitFor({ timeout: 15000 })
const refinedVideoPrompt = await firstVideoPrompt.inputValue()
if (!refinedVideoPrompt.includes('AI 细化') && !refinedVideoPrompt.includes('按指令重写细节')) {
  throw new Error('refine did not update the video prompt beats')
}
await firstGeneratedShot.getByRole('button', { name: '撤销上次 AI 修改' }).click()
await firstGeneratedShot.getByText('时间段节拍').waitFor()
await firstGeneratedShot.getByRole('button', { name: '执行修改' }).click()
await firstGeneratedShot.getByRole('button', { name: '执行修改' }).waitFor({ timeout: 15000 })
const refinedVideoPromptAgain = await firstVideoPrompt.inputValue()
if (!refinedVideoPromptAgain.includes('AI 细化') && !refinedVideoPromptAgain.includes('按指令重写细节')) {
  throw new Error('second refine did not update the video prompt beats')
}

await page.getByRole('button', { name: '生成分镜图' }).first().click()
await page.getByText('AI 生成').first().waitFor({ timeout: 15000 })
const preview = page.locator('article img').first()
await preview.waitFor()
const naturalWidth = await preview.evaluate((image) => image.naturalWidth)
if (!naturalWidth) throw new Error('AI preview image did not render')
const previewSrc = await preview.getAttribute('src')
if (!previewSrc?.startsWith('/api/assets/')) throw new Error(`AI preview did not use persisted asset path: ${previewSrc}`)
await page.screenshot({ path: artifactPath('assets_openai_board_preview.png') })

await page.getByRole('button', { name: '模型设置' }).click()
await settings.waitFor()
await settings.getByRole('button', { name: 'WaveSpeedAI · z-image/turbo' }).click()
await settings.getByLabel('协议').selectOption('wavespeed')
await settings.getByLabel('Base URL').nth(1).fill(wavespeedBase)
await settings.getByLabel('Model').nth(1).fill('wavespeed-ai/z-image/turbo')
await settings.locator('input[type="password"]').nth(1).fill('sk-walkthrough-wavespeed')
await settings.getByRole('button', { name: '测试连通性' }).nth(1).click()
await settings.getByText('未发起真实生图 POST').waitFor({ timeout: 10000 })
await page.screenshot({ path: artifactPath('assets_wavespeed_settings_ready.png') })
await settings.getByRole('button', { name: '保存配置' }).nth(1).click()
await settings.getByText('生图配置已保存').waitFor()
await settings.getByRole('button', { name: '关闭' }).click()

const firstShot = page.locator('article').first()
await firstShot.getByRole('button', { name: '重新生成' }).click()
await firstShot.getByText('正在生成分镜图…').waitFor({ timeout: 5000 })
await firstShot.getByText('正在生成分镜图…').waitFor({ state: 'hidden', timeout: 20000 })
await firstShot.getByText('已写入真实生图结果。').waitFor()
const wavespeedPreview = firstShot.locator('img')
await wavespeedPreview.waitFor()
const wavespeedWidth = await wavespeedPreview.evaluate((image) => image.naturalWidth)
if (!wavespeedWidth) throw new Error('WaveSpeed preview image did not render')
const wavespeedSrc = await wavespeedPreview.getAttribute('src')
if (!wavespeedSrc?.startsWith('/api/assets/')) {
  throw new Error(`WaveSpeed preview did not use persisted asset path: ${wavespeedSrc}`)
}
await page.screenshot({ path: artifactPath('assets_wavespeed_board_preview.png') })

await page.getByRole('button', { name: '时间轴预览' }).click()
await page.getByRole('heading', { name: '时间轴预览' }).waitFor()
const timelineThumb = page.locator('img').first()
await timelineThumb.waitFor()
const timelineWidth = await timelineThumb.evaluate((image) => image.naturalWidth)
if (!timelineWidth) throw new Error('Timeline thumbnail did not render persisted asset')
await page.screenshot({ path: artifactPath('assets_timeline_preview.png') })

await page.reload({ waitUntil: 'networkidle' })
await page.getByRole('heading', { name: ideaTitle }).waitFor({ timeout: 15000 })
if (!(await page.locator('article').first().locator('textarea').first().inputValue()).includes('AI 细化')) {
  throw new Error('reloaded board lost refined video prompt')
}
const reloadedPreview = page.locator('article img').first()
await reloadedPreview.waitFor()
const reloadedWidth = await reloadedPreview.evaluate((image) => image.naturalWidth)
if (!reloadedWidth) throw new Error('Reloaded board preview did not render persisted asset')
const reloadedSrc = await reloadedPreview.getAttribute('src')
if (!reloadedSrc?.startsWith('/api/assets/')) throw new Error(`Reload lost persisted asset path: ${reloadedSrc}`)
await page.screenshot({ path: artifactPath('assets_board_after_reload.png') })

const dataPath = path.resolve('.storyboard-data.json')
const assetsRoot = path.resolve('.storyboard-assets')
if (!existsSync(dataPath)) throw new Error('Missing .storyboard-data.json after generation')
if (!existsSync(assetsRoot)) throw new Error('Missing .storyboard-assets directory after generation')
const storeText = await readFile(dataPath, 'utf8')
if (!storeText.includes('/api/assets/')) throw new Error('Store JSON does not reference /api/assets paths')
if (storeText.includes('data:image/png;base64') || storeText.includes('data:image/jpeg;base64') || storeText.includes('data:image/webp;base64')) {
  throw new Error('Store JSON still embeds bitmap base64 after generation')
}
const assetEntries = await readdir(assetsRoot, { recursive: true })
if (!assetEntries.some((entry) => /\.(png|jpg|jpeg|webp|gif)$/i.test(String(entry)))) {
  throw new Error('No persisted image files found under .storyboard-assets')
}

if (consoleIssues.length) {
  throw new Error(`Browser console was not clean:\n${consoleIssues.join('\n')}`)
}

const video = page.video()
await page.close()
const videoPath = video ? await video.path() : null
await context.close()
await browser.close()
if (mockProcess) mockProcess.kill('SIGTERM')

if (!videoPath) throw new Error('Walkthrough video was not recorded')
const demoPath = artifactPath('demo-assets-persist-reload.mp4')
const ffmpeg = spawnSync(
  'ffmpeg',
  ['-y', '-i', videoPath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', demoPath],
  { encoding: 'utf8' },
)
if (ffmpeg.status !== 0) {
  throw new Error(ffmpeg.stderr || 'ffmpeg failed to write demo video')
}
console.log('VIDEO_PATH=' + demoPath)
console.log('AI walkthrough screenshots saved to', artifacts)
