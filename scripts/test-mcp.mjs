import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const dataPath = resolve(process.env.STORYBOARD_DATA_PATH || '.storyboard-data.json')
if (existsSync(dataPath)) unlinkSync(dataPath)

function parseTool(result) {
  const text = result.content?.find((item) => item.type === 'text')?.text
  if (!text) throw new Error('MCP tool returned no text content')
  const parsed = JSON.parse(text)
  if (result.isError || parsed.error) {
    throw new Error(parsed.error || text)
  }
  return parsed
}

function countMarker(text, marker) {
  return text.split(marker).length - 1
}

const transport = new StdioClientTransport({
  command: 'node',
  args: ['dist-mcp/server.js'],
  cwd: process.cwd(),
  env: {
    ...process.env,
    STORYBOARD_DATA_PATH: dataPath,
  },
  stderr: 'pipe',
})

const client = new Client({ name: 'storyboard-mcp-test', version: '0.0.1' })
await client.connect(transport)

const tools = await client.listTools()
const toolNames = tools.tools.map((tool) => tool.name).sort()
const expectedTools = [
  'add_shot',
  'apply_template',
  'create_idea',
  'delete_shot',
  'export_storyboard',
  'get_idea',
  'list_ideas',
  'list_templates',
  'save_custom_template',
  'update_idea',
  'update_shot',
]
if (JSON.stringify(toolNames) !== JSON.stringify(expectedTools)) {
  throw new Error(`Unexpected tools: ${toolNames.join(', ')}`)
}

const resources = await client.listResources()
const resourceUris = resources.resources.map((resource) => resource.uri).sort()
if (!resourceUris.includes('storyboard://ideas') || !resourceUris.includes('storyboard://templates')) {
  throw new Error(`Unexpected resources: ${resourceUris.join(', ')}`)
}

const templates = parseTool(await client.callTool({ name: 'list_templates', arguments: {} }))
const templateNames = templates.templates.map((item) => item.name)
for (const name of ['赛璐珞卡通动画', '3D 写实', '毛绒玩偶', 'Live2D', '水彩绘本', '赛博霓虹 MV', '实拍+2D破次元']) {
  if (!templateNames.includes(name)) throw new Error(`Missing template ${name}`)
}

const created = parseTool(
  await client.callTool({
    name: 'create_idea',
    arguments: {
      title: 'MCP Live2D 分镜',
      templateId: 'live2d',
      targetDurationSec: 30,
    },
  }),
)
if (created.idea.templateId !== 'live2d') throw new Error('create_idea did not apply Live2D template')
if (!created.idea.shots[0].imagePrompt.includes('【模板风格】')) {
  throw new Error('create_idea shots missing template keyword markers')
}
if (!created.idea.shots[0].imagePrompt.includes('人物外观严格参考') || !created.idea.shots[0].videoPrompt.includes('0-')) {
  throw new Error('create_idea shots missing Chinese prompt canon')
}
if (!created.idea.shots[0].imagePromptEn || !created.idea.shots[0].videoPromptEn) {
  throw new Error('create_idea shots missing English prompt fields')
}

const added = parseTool(
  await client.callTool({
    name: 'add_shot',
    arguments: {
      ideaId: created.idea.id,
      sceneDescription: 'MCP 追加的窗边特写',
      subtitle: '发丝轻轻晃了一下。',
    },
  }),
)
if (added.idea.shots.length !== created.idea.shots.length + 1) {
  throw new Error('add_shot did not append a shot')
}

const updated = parseTool(
  await client.callTool({
    name: 'update_shot',
    arguments: {
      ideaId: created.idea.id,
      shotIndex: 0,
      scale: '特写',
      subtitle: '先看表情，再决定下一镜。',
    },
  }),
)
if (updated.shot.scale !== '特写' || updated.shot.subtitle !== '先看表情，再决定下一镜。') {
  throw new Error('update_shot did not persist shot edits')
}

const withScene = parseTool(
  await client.callTool({
    name: 'update_idea',
    arguments: {
      ideaId: created.idea.id,
      sceneRef: { imageUrl: '/api/assets/mcp-scene/scene-ref.png', label: '雨巷' },
      attachReferenceImages: true,
    },
  }),
)
if (withScene.idea.sceneRef?.imageUrl !== '/api/assets/mcp-scene/scene-ref.png' || withScene.idea.sceneRef?.label !== '雨巷') {
  throw new Error('update_idea did not persist sceneRef')
}

const chained = parseTool(
  await client.callTool({
    name: 'update_shot',
    arguments: {
      ideaId: created.idea.id,
      shotIndex: 1,
      usePrevShotRef: true,
    },
  }),
)
if (chained.shot.usePrevShotRef !== true) {
  throw new Error('update_shot did not persist usePrevShotRef')
}

parseTool(
  await client.callTool({
    name: 'apply_template',
    arguments: { ideaId: created.idea.id, templateId: 'plush-doll' },
  }),
)
const applied = parseTool(
  await client.callTool({
    name: 'apply_template',
    arguments: { ideaId: created.idea.id, templateId: 'plush-doll' },
  }),
)
const prompt = applied.idea.shots[0].imagePrompt
if (countMarker(prompt, '【模板风格】') !== 1 || !prompt.includes('plush doll')) {
  throw new Error(`apply_template duplicated or missed keywords: ${prompt}`)
}

const live2dIdea = parseTool(
  await client.callTool({
    name: 'create_idea',
    arguments: {
      title: '公园破次元',
      templateId: 'live-2d-break',
      targetDurationSec: 12,
      shotCount: 2,
      characterRefs: [{ id: 'c-live', name: '小满', label: '小满', imageUrl: '/api/assets/mcp-live/char.png' }],
      styleRef: { imageUrl: '/api/assets/mcp-live/style.png', label: '破次元' },
      sceneRef: { imageUrl: '/api/assets/mcp-live/scene.png', label: '公园' },
    },
  }),
)
if (live2dIdea.idea.templateId !== 'live-2d-break') throw new Error('create_idea did not apply 实拍+2D破次元')
const livePrompt = live2dIdea.idea.shots[0].videoPrompt
const liveImage = live2dIdea.idea.shots[0].imagePrompt
if (!livePrompt.includes('【模板风格】') || !livePrompt.includes('不要毛绒材质') || !livePrompt.includes('NOT kigurumi')) {
  throw new Error(`live-2d-break videoPrompt missing anti-plush keywords: ${livePrompt}`)
}
if (!liveImage.includes('NOT plush toy') || !liveImage.includes('flat 2D')) {
  throw new Error(`live-2d-break imagePrompt missing 2D overlay keywords: ${liveImage}`)
}
if (!livePrompt.includes('人物参考图 @image 1') || !livePrompt.includes('画风参考图 @image 2') || !livePrompt.includes('场景参考图 @image 3')) {
  throw new Error(`live-2d-break videoPrompt missing consecutive @image numbers: ${livePrompt}`)
}
const liveApplied = parseTool(
  await client.callTool({
    name: 'apply_template',
    arguments: { ideaId: live2dIdea.idea.id, templateId: 'live-2d-break' },
  }),
)
if (countMarker(liveApplied.idea.shots[0].videoPrompt, '【模板风格】') !== 1) {
  throw new Error('apply_template duplicated live-2d-break keywords')
}

const markdown = parseTool(
  await client.callTool({
    name: 'export_storyboard',
    arguments: { ideaId: created.idea.id, format: 'markdown' },
  }),
)
const json = parseTool(
  await client.callTool({
    name: 'export_storyboard',
    arguments: { ideaId: created.idea.id, format: 'json' },
  }),
)
const markdownText = String(markdown.content)
const jsonText = JSON.stringify(json.content)
if (markdownText.includes('data:image') || markdownText.includes('base64') || jsonText.includes('base64')) {
  throw new Error('export_storyboard unexpectedly contains base64')
}
if (!markdownText.includes('**风格模板**：毛绒玩偶')) {
  throw new Error('markdown export missing applied template name')
}
if (!jsonText.includes('sceneRef') || !jsonText.includes('/api/assets/mcp-scene/scene-ref.png')) {
  throw new Error('json export missing sceneRef')
}
if (!jsonText.includes('usePrevShotRef')) {
  throw new Error('json export missing usePrevShotRef')
}

const oneShot = parseTool(
  await client.callTool({
    name: 'create_idea',
    arguments: {
      title: '一秒转身',
      targetDurationSec: 1,
      shotCount: 1,
      visualStyle: '水彩绘本',
    },
  }),
)
if (oneShot.idea.shots.length !== 1) throw new Error(`create_idea should allow shotCount=1, got ${oneShot.idea.shots.length}`)
if (oneShot.idea.targetDurationSec !== 1) throw new Error(`create_idea should allow targetDurationSec=1, got ${oneShot.idea.targetDurationSec}`)
if (oneShot.idea.shots[0].durationSec !== 1) throw new Error(`create_idea one-shot duration should be 1s, got ${oneShot.idea.shots[0].durationSec}`)
const oneBeat = oneShot.idea.shots[0].beats?.[0]
if (!oneBeat || oneBeat.startSec !== 0 || oneBeat.endSec !== 1) {
  throw new Error(`create_idea 1s shot should have a legal 0-1s beat: ${JSON.stringify(oneShot.idea.shots[0].beats)}`)
}

const oneShotUpdated = parseTool(
  await client.callTool({
    name: 'update_shot',
    arguments: {
      ideaId: oneShot.idea.id,
      shotIndex: 0,
      durationSec: 1,
    },
  }),
)
if (oneShotUpdated.shot.durationSec !== 1) throw new Error('update_shot should keep durationSec=1')
const updatedBeat = oneShotUpdated.shot.beats?.[0]
if (!updatedBeat || updatedBeat.startSec !== 0 || updatedBeat.endSec !== 1) {
  throw new Error(`update_shot 1s beat should stay 0-1s: ${JSON.stringify(oneShotUpdated.shot.beats)}`)
}

if (!existsSync(dataPath)) throw new Error('MCP server did not write .storyboard-data.json')
const persisted = JSON.parse(readFileSync(dataPath, 'utf8'))
if (!persisted.ideas?.some((idea) => idea.id === created.idea.id && idea.templateName === '毛绒玩偶')) {
  throw new Error('Shared JSON store missing the MCP-created idea')
}

await client.close()
console.log('MCP end-to-end test passed')
