import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import {
  addShot,
  applyTemplate,
  createIdea,
  deleteShot,
  exportStoryboard,
  getIdea,
  listAllTemplates,
  listIdeas,
  readIdeasResource,
  readTemplatesResource,
  saveCustomTemplate,
  updateIdea,
  updateShot,
} from './operations'

const ideaTagSchema = z.enum(['短视频', 'ACG', 'MV'])
const shotScaleSchema = z.enum(['特写', '近景', '中景', '全景', '远景', '大远景'])
const cameraMoveSchema = z.enum(['固定', '推镜', '拉镜', '摇镜', '移镜', '跟镜', '环绕', '升降'])

const shotInputSchema = z.object({
  id: z.string().optional(),
  scale: shotScaleSchema.optional(),
  cameraMove: cameraMoveSchema.optional(),
  durationSec: z.number().positive().optional(),
  sceneDescription: z.string().optional(),
  imagePrompt: z.string().optional(),
  videoPrompt: z.string().optional(),
  imagePromptEn: z.string().optional(),
  videoPromptEn: z.string().optional(),
  subtitle: z.string().optional(),
  audio: z.string().optional(),
  beats: z
    .array(
      z.object({
        id: z.string().optional(),
        startSec: z.number(),
        endSec: z.number(),
        shotType: z.string(),
        cameraMove: z.string(),
        action: z.string(),
        dialogue: z.string().optional(),
      }),
    )
    .optional(),
})

function jsonResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  }
}

function errorResult(error: unknown) {
  const message = error instanceof Error ? error.message : 'MCP 工具执行失败'
  return {
    content: [{ type: 'text' as const, text: JSON.stringify({ error: message }, null, 2) }],
    isError: true,
  }
}

function createServer() {
  const server = new McpServer({
    name: 'aigc-storyboard',
    version: '0.1.0',
  })

  server.registerTool(
    'list_ideas',
    {
      title: '列出点子 / List ideas',
      description: '列出分镜工作台中的点子，支持按标签 tag 与关键词 query 筛选。List storyboard ideas with optional tag/query filters.',
      inputSchema: {
        tag: z.string().optional().describe('可选标签：全部 / 短视频 / ACG / MV'),
        query: z.string().optional().describe('可选关键词，匹配标题、风格或标签'),
      },
    },
    async ({ tag, query }) => {
      try {
        return jsonResult(listIdeas({ tag, query }))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'get_idea',
    {
      title: '获取点子 / Get idea',
      description: '按 ideaId 获取完整点子与全部分镜。Get one idea and all of its shots.',
      inputSchema: {
        ideaId: z.string().min(1).describe('点子 ID'),
      },
    },
    async ({ ideaId }) => {
      try {
        return jsonResult(getIdea(ideaId))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'create_idea',
    {
      title: '创建点子 / Create idea',
      description:
        '创建新点子。必填 title；可选 tags、visualStyle、targetDurationSec、templateId。可直接传入 shots 写入精细分镜，否则走本地模拟生成。Create an idea, optionally from a style template or explicit shots.',
      inputSchema: {
        title: z.string().min(1).describe('点子标题'),
        tags: z.array(ideaTagSchema).optional(),
        visualStyle: z.string().optional(),
        targetDurationSec: z.number().int().min(1).max(180).optional(),
        shotCount: z.number().int().min(1).max(12).optional().describe('期望分镜数量，最少 1 镜'),
        templateId: z.string().optional().describe('风格模板 ID，例如 live2d、plush-doll'),
        shots: z.array(shotInputSchema).optional().describe('可选精细分镜；不传则按 shotCount 或本地模拟生成'),
        characterRefs: z
          .array(
            z.object({
              id: z.string().optional(),
              label: z.string().optional(),
              name: z.string().optional(),
              note: z.string().optional(),
              imageUrl: z.string(),
            }),
          )
          .optional(),
        sceneRef: z.object({ imageUrl: z.string(), label: z.string().optional() }).nullable().optional(),
        styleRef: z.object({ imageUrl: z.string(), label: z.string().optional() }).nullable().optional(),
        attachReferenceImages: z.boolean().optional(),
      },
    },
    async (args) => {
      try {
        return jsonResult(createIdea(args))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'update_shot',
    {
      title: '更新镜头 / Update shot',
      description: '更新指定点子中某一镜的景别、运镜、时长、画面描述、Prompt 或旁白字幕。Update one shot on an idea.',
      inputSchema: {
        ideaId: z.string().min(1),
        shotId: z.string().optional(),
        shotIndex: z.number().int().min(0).optional().describe('从 0 开始的镜头序号'),
        scale: shotScaleSchema.optional(),
        cameraMove: cameraMoveSchema.optional(),
        durationSec: z.number().positive().optional(),
        sceneDescription: z.string().optional(),
        imagePrompt: z.string().optional(),
        videoPrompt: z.string().optional(),
        imagePromptEn: z.string().optional(),
        videoPromptEn: z.string().optional(),
        subtitle: z.string().optional(),
        usePrevShotRef: z.boolean().optional().describe('第 2 镜起是否在生图时参考上一镜画面'),
      },
    },
    async (args) => {
      try {
        return jsonResult(updateShot(args))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'update_idea',
    {
      title: '更新点子参考图 / Update idea references',
      description:
        '更新点子级人物参考图、场景参考图、画面风格参考图，以及是否在生图时附带参考图。Update idea-level character, scene, and style reference images.',
      inputSchema: {
        ideaId: z.string().min(1),
        characterRefs: z
          .array(
            z.object({
              id: z.string().optional(),
              label: z.string().optional(),
              name: z.string().optional(),
              note: z.string().optional(),
              imageUrl: z.string(),
            }),
          )
          .optional(),
        sceneRef: z.object({ imageUrl: z.string(), label: z.string().optional() }).nullable().optional(),
        styleRef: z.object({ imageUrl: z.string(), label: z.string().optional() }).nullable().optional(),
        attachReferenceImages: z.boolean().optional(),
      },
    },
    async (args) => {
      try {
        return jsonResult(updateIdea(args))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'add_shot',
    {
      title: '新增镜头 / Add shot',
      description: '向指定点子新增一镜，可指定 insertIndex，默认追加到末尾。Add a shot to an idea.',
      inputSchema: {
        ideaId: z.string().min(1),
        insertIndex: z.number().int().min(0).optional(),
        scale: shotScaleSchema.optional(),
        cameraMove: cameraMoveSchema.optional(),
        durationSec: z.number().positive().optional(),
        sceneDescription: z.string().optional(),
        imagePrompt: z.string().optional(),
        videoPrompt: z.string().optional(),
        imagePromptEn: z.string().optional(),
        videoPromptEn: z.string().optional(),
        subtitle: z.string().optional(),
      },
    },
    async (args) => {
      try {
        return jsonResult(addShot(args))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'delete_shot',
    {
      title: '删除镜头 / Delete shot',
      description: '删除指定点子中的某一镜。每个点子至少保留 1 镜。Delete a shot but keep at least one.',
      inputSchema: {
        ideaId: z.string().min(1),
        shotId: z.string().optional(),
        shotIndex: z.number().int().min(0).optional(),
      },
    },
    async (args) => {
      try {
        return jsonResult(deleteShot(args))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'list_templates',
    {
      title: '列出风格模板 / List templates',
      description:
        '列出全部内置与自定义风格模板，包括赛璐珞卡通动画、3D 写实、毛绒玩偶、Live2D、水彩绘本、赛博霓虹 MV、实拍+2D破次元。List built-in and custom style templates.',
      inputSchema: {},
    },
    async () => {
      try {
        return jsonResult(listAllTemplates())
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'apply_template',
    {
      title: '套用风格模板 / Apply template',
      description:
        '给指定点子无损套用风格模板。可选 syncTags、refreshShotStyle。Prompt 使用【模板风格】原地替换，避免重复拼接。Apply a style template without duplicating prompt keywords.',
      inputSchema: {
        ideaId: z.string().min(1),
        templateId: z.string().min(1),
        syncTags: z.boolean().optional(),
        refreshShotStyle: z.boolean().optional().describe('是否按模板推荐刷新景别/运镜，默认 false'),
      },
    },
    async (args) => {
      try {
        return jsonResult(applyTemplate(args))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'save_custom_template',
    {
      title: '保存自定义模板 / Save custom template',
      description: '保存新的自定义风格模板。可从 ideaId 提取当前风格，或直接传入风格字段。Save a custom style template.',
      inputSchema: {
        name: z.string().min(1),
        description: z.string().optional(),
        ideaId: z.string().optional(),
        visualStyle: z.string().optional(),
        defaultTags: z.array(ideaTagSchema).optional(),
        imagePromptKeywords: z.string().optional(),
        videoPromptKeywords: z.string().optional(),
        defaultDurationSec: z.number().int().positive().optional(),
      },
    },
    async (args) => {
      try {
        return jsonResult(saveCustomTemplate(args))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerTool(
    'export_storyboard',
    {
      title: '导出分镜脚本 / Export storyboard',
      description: '按 markdown 或 json 导出指定点子的分镜脚本，不含图片 base64。Export a storyboard without image base64.',
      inputSchema: {
        ideaId: z.string().min(1),
        format: z.enum(['markdown', 'json']),
      },
    },
    async (args) => {
      try {
        return jsonResult(exportStoryboard(args))
      } catch (error) {
        return errorResult(error)
      }
    },
  )

  server.registerResource(
    'ideas',
    'storyboard://ideas',
    {
      title: '分镜点子库',
      description: '当前共享存储中的全部点子与分镜摘要',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(readIdeasResource(), null, 2) }],
    }),
  )

  server.registerResource(
    'templates',
    'storyboard://templates',
    {
      title: '风格模板库',
      description: '内置与自定义风格模板列表',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(readTemplatesResource(), null, 2) }],
    }),
  )

  return server
}

const server = createServer()
const transport = new StdioServerTransport()
await server.connect(transport)
console.error('AIGC storyboard MCP server running on stdio')
