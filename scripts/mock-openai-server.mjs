import { createServer } from 'node:http'
import { deflateSync } from 'node:zlib'

const port = Number(process.env.MOCK_OPENAI_PORT || 8787)
const host = process.env.MOCK_OPENAI_HOST || '127.0.0.1'

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])))
  return Buffer.concat([length, typeBuffer, data, crc])
}

function createPreviewPng(label) {
  const width = 640
  const height = 360
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1)
    raw[row] = 0
    for (let x = 0; x < width; x += 1) {
      const i = row + 1 + x * 3
      raw[i] = 28 + Math.floor((x / width) * 40)
      raw[i + 1] = 18
      raw[i + 2] = 22 + Math.floor((y / height) * 50)
      if (x > 220 && x < 420 && y > 90 && y < 270) {
        raw[i] = 196
        raw[i + 1] = 92
        raw[i + 2] = 48
      }
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
  return { png, label }
}

const preview = createPreviewPng('mock-ai-frame')
const wavespeedTasks = new Map()
const wavespeedStats = {
  posts: 0,
  lastSize: '',
  lastModel: '',
  lastPath: '',
  lastBody: null,
  polls: 0,
}

function usesSeedreamAspectRatio(model) {
  return /(?:^|\/)bytedance\/seedream-v5(?:$|[./_-])/.test(String(model || '').toLowerCase())
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function send(res, status, payload, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
  res.end(typeof payload === 'string' || Buffer.isBuffer(payload) ? payload : JSON.stringify(payload))
}

function unauthorized(res) {
  send(res, 401, { error: { message: 'Invalid API key', type: 'invalid_request_error' } })
}

function storyboardPayload(fenced) {
  const json = JSON.stringify(
    {
      shots: [
        {
          scale: '远景',
          cameraMove: '推镜',
          durationSec: 6,
          sceneDescription: '雨夜巷口，纸灯笼在风里轻轻晃动。',
          subtitle: '今晚的风，好像把旧信又吹回来了。',
          audio: '远处雨声与低沉弦乐',
          imagePrompt: 'rainy alley at night, paper lantern, cinematic wide shot --ar 16:9',
          videoPrompt: 'slow push-in, rain particles, 24fps',
        },
        {
          scale: '中景',
          cameraMove: '摇镜',
          durationSec: 7,
          sceneDescription: '主角撑伞停在旧书店门口，橱窗映出暖光。',
          subtitle: '如果门还开着，我想再问一次。',
          audio: '门铃声与翻书声',
          imagePrompt: 'medium shot, person with umbrella at bookstore door, warm window light --ar 16:9',
          videoPrompt: 'gentle pan to bookstore window, 24fps',
        },
        {
          scale: '特写',
          cameraMove: '固定',
          durationSec: 5,
          sceneDescription: '手指抚过信封上未干的墨迹。',
          subtitle: '字还在，人却不在了。',
          audio: '纸页摩擦的近景音效',
          imagePrompt: 'close-up of handwritten letter, ink texture, shallow depth of field --ar 16:9',
          videoPrompt: 'static close-up, subtle hand movement, 24fps',
        },
        {
          scale: '全景',
          cameraMove: '拉镜',
          durationSec: 8,
          sceneDescription: '伞面抬起，巷口重新露出被雨水洗亮的石板路。',
          subtitle: '那就从这里重新开始。',
          audio: '雨势渐弱，钢琴进入',
          imagePrompt: 'wide shot, wet stone street after rain, figure walking away --ar 16:9',
          videoPrompt: 'slow pull back, rain easing, 24fps',
        },
      ],
    },
    null,
    2,
  )
  return fenced ? `当然可以，下面是分镜：\n\`\`\`json\n${json}\n\`\`\`\n` : json
}

function requestPath(url) {
  return (url || '').split('?')[0].replace(/^\/v1/, '')
}

const server = createServer(async (req, res) => {
  const path = requestPath(req.url)
  const auth = req.headers.authorization || ''

  if (req.method === 'GET' && path === '/mock-image.png') {
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' })
    res.end(preview.png)
    return
  }

  if (req.method === 'GET' && path === '/health') {
    send(res, 200, { ok: true })
    return
  }

  if (req.method === 'GET' && path === '/debug/wavespeed-stats') {
    send(res, 200, wavespeedStats)
    return
  }

  if (!auth.startsWith('Bearer ') || auth.slice(7).trim() === '' || auth.includes('invalid')) {
    unauthorized(res)
    return
  }

  if (req.method === 'GET' && path === '/models') {
    send(res, 200, { data: [{ id: 'mock-llm' }, { id: 'mock-b64' }, { id: 'mock-url' }] })
    return
  }

  if (req.method === 'POST' && path === '/chat/completions') {
    const body = JSON.parse((await readBody(req)) || '{}')
    const model = String(body.model || '')
    if (model.includes('401')) {
      unauthorized(res)
      return
    }
    if (model.includes('500')) {
      send(res, 500, { error: { message: 'mock llm exploded' } })
      return
    }
    const userText = JSON.stringify(body.messages || [])
    const content = userText.includes('ping')
      ? 'ok'
      : storyboardPayload(model.includes('fence') || userText.includes('fence'))
    send(res, 200, {
      id: 'chatcmpl-mock',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    })
    return
  }

  if (req.method === 'POST' && path.startsWith('/api/v3/') && !path.startsWith('/api/v3/predictions/')) {
    const model = path.slice('/api/v3/'.length)
    const raw = await readBody(req)
    const body = raw ? JSON.parse(raw) : {}
    wavespeedStats.posts += 1
    wavespeedStats.lastSize = String(body.size || '')
    wavespeedStats.lastModel = model
    wavespeedStats.lastPath = path
    wavespeedStats.lastBody = body
    if (model.includes('401') || auth.includes('invalid')) {
      send(res, 401, { code: 401, message: 'Invalid API key' })
      return
    }
    if (model.includes('code')) {
      send(res, 200, { code: 400, message: 'mock wavespeed rejected the task' })
      return
    }
    if (!body.prompt) {
      send(res, 400, { code: 400, message: 'prompt is required' })
      return
    }
    if (usesSeedreamAspectRatio(model)) {
      if (Object.prototype.hasOwnProperty.call(body, 'size')) {
        send(res, 400, { code: 400, message: 'seedream models do not accept size' })
        return
      }
      if (body.aspect_ratio !== '16:9' || body.resolution !== '1k' || body.output_format !== 'png') {
        send(res, 400, {
          code: 400,
          message: `unexpected seedream params ${JSON.stringify({
            aspect_ratio: body.aspect_ratio,
            resolution: body.resolution,
            output_format: body.output_format,
          })}`,
        })
        return
      }
    } else if (body.size !== '1280*720') {
      send(res, 400, { code: 400, message: `unexpected size ${body.size}` })
      return
    }
    const id = `ws-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    wavespeedTasks.set(id, { model, polls: 0 })
    send(res, 200, {
      code: 200,
      message: 'success',
      data: {
        id,
        status: 'created',
        urls: { get: `http://${host}:${port}/api/v3/predictions/${id}/result` },
      },
    })
    return
  }

  if (req.method === 'GET' && path.startsWith('/api/v3/predictions/') && path.endsWith('/result')) {
    const id = path.slice('/api/v3/predictions/'.length, -'/result'.length)
    wavespeedStats.polls += 1
    if (id === 'connectivity-probe') {
      send(res, 404, { code: 404, message: 'prediction not found' })
      return
    }
    const task = wavespeedTasks.get(id)
    if (!task) {
      send(res, 404, { code: 404, message: 'prediction not found' })
      return
    }
    task.polls += 1
    if (task.model.includes('fail')) {
      send(res, 200, {
        code: 200,
        message: 'success',
        data: { id, status: 'failed', error: 'mock wavespeed render failed' },
      })
      return
    }
    if (task.model.includes('timeout')) {
      send(res, 200, {
        code: 200,
        message: 'success',
        data: { id, status: 'timeout', error: 'mock wavespeed timed out' },
      })
      return
    }
    if (task.polls === 1) {
      send(res, 200, {
        code: 200,
        message: 'success',
        data: { id, status: 'processing' },
      })
      return
    }
    send(res, 200, {
      code: 200,
      message: 'success',
      data: {
        id,
        status: 'completed',
        outputs: [`http://${host}:${port}/mock-image.png`],
      },
    })
    return
  }

  if (req.method === 'POST' && path === '/images/generations') {
    const raw = await readBody(req)
    const body = raw ? JSON.parse(raw) : {}
    const model = String(body.model || '')
    if (model.includes('401')) {
      unauthorized(res)
      return
    }
    if (model.includes('500')) {
      send(res, 500, { error: { message: 'mock image exploded' } })
      return
    }
    if (!body.prompt) {
      send(res, 400, { error: { message: 'prompt is required' } })
      return
    }
    if (model.includes('url')) {
      send(res, 200, {
        data: [{ url: `http://${host}:${port}/mock-image.png` }],
      })
      return
    }
    send(res, 200, {
      data: [{ b64_json: preview.png.toString('base64') }],
    })
    return
  }

  send(res, 404, { error: { message: `No mock route for ${req.method} ${path}` } })
})

server.listen(port, host, () => {
  console.log(`MOCK_OPENAI_URL=http://${host}:${port}/v1`)
})
