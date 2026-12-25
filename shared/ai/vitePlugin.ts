import type { Plugin } from 'vite'
import {
  handleAiConfig,
  handleAiTest,
  handleCompleteSynopsis,
  handleGenerateImage,
  handleGenerateStoryboard,
  handlePlanStoryboard,
  handleRefineShot,
  handleRefineStoryboard,
} from './handlers'

export function storyboardAiPlugin(): Plugin {
  return {
    name: 'storyboard-ai-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0]
        try {
          if (url === '/api/ai/config') {
            await handleAiConfig(req, res)
            return
          }
          if (url === '/api/ai/test') {
            await handleAiTest(req, res)
            return
          }
          if (url === '/api/ai/complete-synopsis') {
            await handleCompleteSynopsis(req, res)
            return
          }
          if (url === '/api/ai/plan-storyboard') {
            await handlePlanStoryboard(req, res)
            return
          }
          if (url === '/api/ai/generate-storyboard') {
            await handleGenerateStoryboard(req, res)
            return
          }
          if (url === '/api/ai/refine-shot') {
            await handleRefineShot(req, res)
            return
          }
          if (url === '/api/ai/refine-storyboard') {
            await handleRefineStoryboard(req, res)
            return
          }
          if (url === '/api/ai/generate-image') {
            await handleGenerateImage(req, res)
            return
          }
        } catch {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ error: 'AI 代理处理失败。' }))
          return
        }
        next()
      })
    },
  }
}
