import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { storyboardAiPlugin } from './shared/ai/vitePlugin'
import { handleAssetRequest } from './shared/assets'
import { getStoryboardDataPath, readSharedStore, writeSharedStore } from './shared/sharedStore'
import { normalizeStore } from './src/lib/storeNormalize'

function readBody(req: { on: (event: string, listener: (chunk?: unknown) => void) => void }): Promise<string> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function storyboardStorePlugin(): Plugin {
  return {
    name: 'storyboard-store-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0]
        const rawUrl = ((req as { originalUrl?: string }).originalUrl || req.url || '').split('?')[0]
        if (url === '/api/mcp-info' && req.method === 'GET') {
          const projectRoot = resolve('.')
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(
            JSON.stringify({
              projectRoot,
              dataPath: getStoryboardDataPath(),
              serverPath: resolve(projectRoot, 'dist-mcp/server.js'),
            }),
          )
          return
        }

        if (
          url === '/api/assets' ||
          url?.startsWith('/api/assets/') ||
          rawUrl === '/api/assets' ||
          rawUrl.startsWith('/api/assets/')
        ) {
          try {
            const handled = await handleAssetRequest(req, res)
            if (handled) return
          } catch {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify({ error: '素材接口处理失败。' }))
            return
          }
        }

        if (url !== '/api/store') {
          next()
          return
        }

        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(readSharedStore()))
          return
        }

        if (req.method === 'PUT') {
          try {
            const parsed = JSON.parse(await readBody(req)) as unknown
            const store = normalizeStore(parsed)
            if (!store) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json; charset=utf-8')
              res.end(JSON.stringify({ error: '无效的分镜存储结构，需要 ideas 与 customTemplates。' }))
              return
            }
            const saved = writeSharedStore({
              ...store,
              updatedAt: new Date().toISOString(),
            })
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify(saved))
          } catch {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify({ error: '无法解析或写入共享分镜数据。' }))
          }
          return
        }

        res.statusCode = 405
        res.end('Method Not Allowed')
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined) process.env[key] = value
  }

  return {
    plugins: [react(), tailwindcss(), storyboardStorePlugin(), storyboardAiPlugin()],
  }
})
