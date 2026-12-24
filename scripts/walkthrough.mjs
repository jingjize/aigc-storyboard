import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const baseUrl = process.env.BASE_URL ?? 'http://127.0.0.1:5173'
const artifacts = process.env.WALKTHROUGH_ARTIFACTS ?? '/opt/cursor/artifacts'
const videoDir = '/tmp/storyboard-mcp-video'
const mcpIdeaTitle = 'MCP 网页同步验收'

await mkdir(artifacts, { recursive: true })
await mkdir(videoDir, { recursive: true })

function artifactPath(name) {
  return path.join(artifacts, name)
}

function parseTool(result) {
  const text = result.content?.find((item) => item.type === 'text')?.text
  if (!text) throw new Error('MCP tool returned no text content')
  const parsed = JSON.parse(text)
  if (result.isError || parsed.error) throw new Error(parsed.error || text)
  return parsed
}

const transport = new StdioClientTransport({
  command: 'node',
  args: ['dist-mcp/server.js'],
  cwd: process.cwd(),
  stderr: 'pipe',
})
const client = new Client({ name: 'storyboard-walkthrough', version: '0.0.1' })
await client.connect(transport)
parseTool(
  await client.callTool({
    name: 'create_idea',
    arguments: {
      title: mcpIdeaTitle,
      templateId: 'live2d',
      targetDurationSec: 30,
    },
  }),
)
await client.close()

const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL ?? 'chrome',
})
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: videoDir, size: { width: 1440, height: 900 } },
  permissions: ['clipboard-read', 'clipboard-write'],
})
const page = await context.newPage()

await page.goto(baseUrl, { waitUntil: 'networkidle' })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle' })
await page.getByRole('heading', { name: '灵感点子库' }).waitFor()
await page.getByRole('button', { name: '同步刷新' }).click()
await page.getByRole('button', { name: new RegExp(mcpIdeaTitle) }).waitFor({ timeout: 5000 })
await page.getByRole('button', { name: new RegExp(mcpIdeaTitle) }).click()
await page.getByRole('heading', { name: mcpIdeaTitle }).waitFor()
await page.getByRole('button', { name: '模板 · Live2D' }).waitFor()
await page.waitForTimeout(300)
await page.screenshot({ path: artifactPath('08-mcp-synced-idea.png') })

await page.getByRole('button', { name: 'MCP 接入' }).click()
await page.getByRole('dialog', { name: 'MCP 接入' }).waitFor()
await page.getByText('已连接本地共享文件').waitFor()
await page.getByText('list_ideas').waitFor()
await page.getByRole('button', { name: '复制配置' }).click()
await page.getByText('已复制 MCP 配置').waitFor()
await page.waitForTimeout(300)
await page.screenshot({ path: artifactPath('08-mcp-modal.png') })

const video = page.video()
await page.close()
const videoPath = video ? await video.path() : null
await context.close()
await browser.close()

if (!videoPath) {
  throw new Error('Walkthrough video was not recorded')
}

const demoPath = artifactPath('demo-mcp.mp4')
const ffmpeg = spawnSync(
  'ffmpeg',
  ['-y', '-i', videoPath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', demoPath],
  { encoding: 'utf8' },
)
if (ffmpeg.status !== 0) {
  throw new Error(ffmpeg.stderr || 'ffmpeg failed to write demo video')
}
console.log('VIDEO_PATH=' + demoPath)
console.log('Walkthrough screenshots saved to', artifacts)
