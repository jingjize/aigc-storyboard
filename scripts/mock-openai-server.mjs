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

let lastChatBody = null
let chatCount = 0

function pickCharacterName(userText) {
  const patterns = [/指定角色：([^\\n"]+)/, /人物参考角色：([^。\\n"]+)/]
  for (const pattern of patterns) {
    const match = userText.match(pattern)
    if (!match) continue
    const first = match[1].split(/[、,]/)[0].trim()
    if (first && first !== '无' && !first.startsWith('未指定')) return first
  }
  return '女主'
}

function withCharacterName(text, userText) {
  const name = pickCharacterName(userText)
  return name === '女主' ? text : text.replaceAll('女主', name)
}

function synopsisPayload(fenced, userText) {
  const name = pickCharacterName(userText)
  const json = JSON.stringify(
    {
      title: `${name}的未寄出的信`,
      synopsis: `${name}在雨夜捡到一封旧信，决定回到书店把没说完的话讲完。`,
    },
    null,
    2,
  )
  return fenced ? `当然可以，下面是梗概：\n\`\`\`json\n${json}\n\`\`\`\n` : json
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

function distributeDurations(total, count) {
  const safeTotal = Math.max(count, total)
  const base = Math.floor(safeTotal / count)
  const rest = safeTotal - base * count
  return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0))
}

function pickNumber(text, patterns, fallback) {
  for (const pattern of patterns) {
    const matched = text.match(pattern)
    if (matched?.[1] && Number.isFinite(Number(matched[1]))) return Number(matched[1])
  }
  return fallback
}

function spokenNeed(dialogue) {
  const quoted = String(dialogue || '').match(/[“"「『](.+?)[”"」』]/)?.[1] || ''
  const spoken = quoted.replace(/[，。！？、,.!?\s]/g, '')
  if (!spoken || /无台词|仅环境音/.test(dialogue || '')) return 0
  return Math.ceil(spoken.length / 3.5) + 1
}

function buildBeats(durationSec, scale, cameraMove, scene, dialogue) {
  const end = Math.max(1, durationSec)
  const need = spokenNeed(dialogue)
  if (need > 0 && end > need) {
    return [
      {
        id: 'beat-1',
        startSec: 0,
        endSec: need,
        shotType: scale,
        cameraMove,
        action: `${scene}，镜头对准说话人，把这句台词完整说完。`,
        dialogue,
      },
      {
        id: 'beat-2',
        startSec: need,
        endSec: end,
        shotType: scale === '特写' ? '近景' : '特写',
        cameraMove: '切镜',
        action: `${scene}，说完后再切到下一画面。`,
        dialogue: '无台词，仅环境音',
      },
    ]
  }
  if (end < 4) {
    return [
      {
        id: 'beat-1',
        startSec: 0,
        endSec: end,
        shotType: scale,
        cameraMove,
        action: `${scene}，人物动作与空间关系一次交代清楚。`,
        dialogue,
      },
    ]
  }
  const mid = Math.max(1, Math.round(end / 3))
  const late = Math.max(mid + 1, Math.round((end * 2) / 3))
  return [
    {
      id: 'beat-1',
      startSec: 0,
      endSec: mid,
      shotType: scale,
      cameraMove,
      action: `${scene}，先交代空间位置和人物朝向。`,
      dialogue: /无台词/.test(dialogue) ? dialogue : undefined,
    },
    {
      id: 'beat-2',
      startSec: mid,
      endSec: Math.min(end, late),
      shotType: scale === '特写' ? '近景' : '特写',
      cameraMove: cameraMove === '固定' ? '推镜' : '跟拍',
      action: `${scene}，动作推进到表情或关键道具。`,
      dialogue: /无台词/.test(dialogue) ? undefined : dialogue,
    },
    {
      id: 'beat-3',
      startSec: Math.min(end - 1, late),
      endSec: end,
      shotType: '中景',
      cameraMove: '固定',
      action: `${scene}，动作落到可剪辑的结束构图。`,
    },
  ].filter((beat) => beat.endSec > beat.startSec)
}

function timedVideoPrompt(durationSec, scale, cameraMove, scene, dialogue, audio) {
  const beats = buildBeats(durationSec, scale, cameraMove, scene, dialogue)
  return [
    '人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图',
    ...beats.map((beat) => `${beat.startSec}-${beat.endSec}s｜${beat.shotType}｜${beat.cameraMove}：${beat.action}${beat.dialogue ? `（台词：${beat.dialogue}）` : ''}`),
    `无 BGM，保留音效：${audio || '环境音与动作音效'}`,
  ].join('\n')
}

function timedVideoPromptEn(durationSec, scale, cameraMove, scene, dialogue, audio) {
  const beats = buildBeats(durationSec, scale, cameraMove, scene, dialogue)
  return [
    'character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image',
    ...beats.map((beat) => `${beat.startSec}-${beat.endSec}s｜${beat.shotType}｜${beat.cameraMove}: ${beat.action}${beat.dialogue ? ` (dialogue: ${beat.dialogue})` : ''}`),
    `No BGM, keep SFX: ${audio || 'ambient and action sound effects'}`,
  ].join('\n')
}

const BASE_SHOTS = [
  {
    scale: '远景',
    cameraMove: '推镜',
    sceneDescription: '雨夜巷口，纸灯笼在风里轻轻晃动。',
    subtitle: '2-5s: 女主轻声说“今晚的风，好像把旧信又吹回来了。”，口型与台词同步',
    audio: '远处雨声与巷口风声',
    dialogueEn: 'the heroine softly says “今晚的风，好像把旧信又吹回来了。”, lip sync with the spoken line',
  },
  {
    scale: '中景',
    cameraMove: '摇镜',
    sceneDescription: '主角撑伞停在旧书店门口，橱窗映出暖光。',
    subtitle: '2-6s: 女主轻声说“如果门还开着，我想再问一次。”，口型与台词同步',
    audio: '门铃声与翻书声',
    dialogueEn: 'the heroine softly says “如果门还开着，我想再问一次。”, lip sync with the spoken line',
  },
  {
    scale: '特写',
    cameraMove: '固定',
    sceneDescription: '手指抚过信封上未干的墨迹。',
    subtitle: '1-4s: 女主低声说“字还在，人却不在了。”，口型与台词同步',
    audio: '纸页摩擦的近景音效',
    dialogueEn: 'the heroine softly says “字还在，人却不在了。”, lip sync with the spoken line',
  },
  {
    scale: '全景',
    cameraMove: '拉镜',
    sceneDescription: '伞面抬起，巷口重新露出被雨水洗亮的石板路。',
    subtitle: '2-7s: 女主轻声说“那就从这里重新开始。”，口型与台词同步',
    audio: '雨势渐弱，石板路上的水花声',
    dialogueEn: 'the heroine softly says “那就从这里重新开始。”, lip sync with the spoken line',
  },
]

function buildShot(index, durationSec) {
  const base = BASE_SHOTS[index % BASE_SHOTS.length]
  const scene = index < BASE_SHOTS.length ? base.sceneDescription : `${base.sceneDescription}（续写第 ${index + 1} 镜）`
  const beats = buildBeats(durationSec, base.scale, base.cameraMove, scene, base.subtitle)
  return {
    scale: base.scale,
    cameraMove: base.cameraMove,
    durationSec,
    sceneDescription: scene,
    subtitle: base.subtitle,
    audio: base.audio,
    beats,
    imagePrompt: `分镜画面，${base.scale}，${scene}，电影感构图 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图`,
    videoPrompt: timedVideoPrompt(durationSec, base.scale, base.cameraMove, scene, base.subtitle, base.audio),
    imagePromptEn: `storyboard frame, ${scene} --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image`,
    videoPromptEn: timedVideoPromptEn(durationSec, base.scale, base.cameraMove, scene, base.dialogueEn, base.audio),
  }
}

function storyboardPayload(fenced, userText) {
  const requestedCount = pickNumber(userText, [/期望分镜数量：(\d+)/, /"shotCount"\s*:\s*(\d+)/], 0)
  const requestedDuration = pickNumber(userText, [/目标时长：(\d+)/, /"targetDurationSec"\s*:\s*(\d+)/], 0)
  const shotCount = requestedCount > 0 ? Math.max(1, Math.min(12, requestedCount)) : 4
  const targetDurationSec = requestedDuration > 0 ? Math.max(shotCount, requestedDuration) : shotCount === 4 ? 26 : shotCount * 6
  const durations = distributeDurations(targetDurationSec, shotCount)
  const json = JSON.stringify(
    {
      shots: durations.map((durationSec, index) => buildShot(index, durationSec)),
    },
    null,
    2,
  )
  return fenced ? `当然可以，下面是分镜：\n\`\`\`json\n${json}\n\`\`\`\n` : json
}

function planPayload(fenced, userText) {
  const shotCount = Math.max(1, Math.min(12, pickNumber(userText, [/期望分镜数量：(\d+)/], 5)))
  const targetDurationSec = Math.max(shotCount, pickNumber(userText, [/目标总时长：(\d+)/], 30))
  const durations = distributeDurations(targetDurationSec, shotCount)
  const stages = ['开场', '铺垫', '转折', '高潮', '收尾']
  const json = JSON.stringify(
    {
      title: '雨巷旧信',
      visualStyle: '水彩绘本',
      shotCount,
      targetDurationSec,
      pacing: `按 ${shotCount} 镜、合计 ${targetDurationSec} 秒推进：开场建立雨巷，中段回到书店，高潮读信，收尾重新出发。`,
      shots: durations.map((durationSec, index) => ({
        index: index + 1,
        stage: index === 0 ? '开场' : index === shotCount - 1 ? '收尾' : stages[Math.min(index, stages.length - 2)],
        durationSec,
        visual: index === 0 ? '雨夜巷口，纸灯笼在风里轻轻晃动。' : `第 ${index + 1} 镜围绕旧信与书店推进画面。`,
        dialogue: index === 0 ? '女主轻声说“今晚的风，好像把旧信又吹回来了。”' : index === shotCount - 1 ? '无台词，仅环境音' : '女主轻声说“我们先把这一步走完。”',
        dialogueIntent: index === 0 ? '女主轻声说“今晚的风，好像把旧信又吹回来了。”' : index === shotCount - 1 ? '无台词，仅环境音' : '女主轻声说“我们先把这一步走完。”',
      })),
    },
    null,
    2,
  )
  return fenced ? `当然可以，下面是规划：\n\`\`\`json\n${json}\n\`\`\`\n` : json
}

function refinePayload(fenced, userText) {
  const instructionMatch = userText.match(/修改指令：([^"\\]+)/)
  const instruction = instructionMatch?.[1]?.trim() || '细化动作'
  const scopeMatch = userText.match(/修改范围 \/ scope：(\w+)/)
  const scope = scopeMatch?.[1] === 'video' || scopeMatch?.[1] === 'image' ? scopeMatch[1] : 'all'
  const durationSec = pickNumber(userText, [/durationSec\\?"?\s*:\s*(\d+)/], 6)
  const liveAction = /实拍|写实/.test(instruction)
  const cameraMove = /运镜|电影/.test(instruction) ? '跟镜' : '推镜'
  const scene = liveAction
    ? '雨夜巷口，真实手机实拍写实风背景，二次元角色破次元同框，纸灯笼在风里轻轻晃动。'
    : /细化|动作/.test(instruction)
      ? '雨夜巷口，纸灯笼在风里轻轻晃动。（AI 细化）'
      : `雨夜巷口，纸灯笼在风里轻轻晃动。（按指令调整：${instruction}）`
  const dialogue = /台词|对白|润色/.test(instruction)
    ? '2-5s: 女主轻声说“今晚的风，好像把旧信又吹回来了。”，语气更清楚，口型与台词同步'
    : '2-5s: 女主轻声说“今晚的风，好像把旧信又吹回来了。”，口型与台词同步'
  const beats = buildBeats(durationSec, '远景', cameraMove, scene, dialogue)
  const styleNote = liveAction ? '背景为真实手机实拍写实风，角色保留二次元破次元同框' : '电影感构图'
  const customVideo = [
    `按指令重写细节：${instruction}`,
    timedVideoPrompt(durationSec, '远景', cameraMove, scene, dialogue, '远处雨声与巷口风声'),
  ].join('\n')
  const customVideoEn = [
    `rewritten per instruction: ${instruction}`,
    timedVideoPromptEn(durationSec, '远景', cameraMove, scene, 'the heroine softly says “今晚的风，好像把旧信又吹回来了。”, lip sync with the spoken line', '远处雨声与巷口风声'),
  ].join('\n')
  const imagePrompt = `首帧静帧，远景，雨夜巷口纸灯笼，${styleNote}。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图`
  const imagePromptEn = `static first frame, rainy alley at night, paper lantern, ${liveAction ? 'photoreal smartphone live-action background, anime character composited in the same frame' : 'cinematic lighting'}. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image`
  const json = JSON.stringify(
    {
      shotType: '远景',
      cameraMove,
      durationSec,
      visual: scene,
      dialogue,
      audio: '远处雨声与巷口风声',
      beats,
      imagePrompt: scope === 'video' ? 'KEEP_ORIGINAL_IMAGE_PROMPT' : imagePrompt,
      videoPrompt: scope === 'image' ? 'KEEP_ORIGINAL_VIDEO_PROMPT' : customVideo,
      imagePromptEn: scope === 'video' ? 'KEEP_ORIGINAL_IMAGE_PROMPT_EN' : imagePromptEn,
      videoPromptEn: scope === 'image' ? 'KEEP_ORIGINAL_VIDEO_PROMPT_EN' : customVideoEn,
    },
    null,
    2,
  )
  return fenced ? `当然可以，下面是修改结果：\n\`\`\`json\n${json}\n\`\`\`\n` : json
}

function refineStoryboardPayload(fenced, userText) {
  const instructionMatch = userText.match(/修改指令：([^"\\]+)/)
  const instruction = instructionMatch?.[1]?.trim() || '统一修改全片'
  const scopeMatch = userText.match(/修改范围 \/ scope：(\w+)/)
  const scope = scopeMatch?.[1] === 'video' || scopeMatch?.[1] === 'image' ? scopeMatch[1] : 'all'
  const countMatch = userText.match(/当前镜头数量：(\d+)/)
  const shotCount = Math.max(1, Number(countMatch?.[1] || 1))
  const park = /公园|白天/.test(instruction)
  const liveAction = /实拍|写实/.test(instruction)
  const shots = Array.from({ length: shotCount }, (_, index) => {
    const durationMatch = userText.match(new RegExp(`#${index} durationSec=(\\d+)`))
    const durationSec = Math.max(1, Number(durationMatch?.[1] || 6))
    const dialogue = /台词|对白|润色|压短/.test(instruction)
      ? '女主轻声说“今晚的风，好像把旧信又吹回来了。”，语气更清楚，口型与台词同步'
      : '女主轻声说“今晚的风，好像把旧信又吹回来了。”，口型与台词同步'
    const scene = park
      ? `白天真实公园，阳光穿过树叶，第 ${index + 1} 镜角色沿步道推进。`
      : liveAction
        ? `真实手机实拍写实风背景，第 ${index + 1} 镜角色继续当前动作。`
        : `第 ${index + 1} 镜按全片指令继续推进画面。（按指令调整：${instruction}）`
    const cameraMove = /运镜|电影|紧凑/.test(instruction) ? '跟镜' : '推镜'
    const beats = buildBeats(durationSec, '远景', cameraMove, scene, dialogue)
    const styleNote = park ? '白天真实公园实拍背景' : liveAction ? '背景为真实手机实拍写实风' : '电影感构图'
    const customVideo = [`按全片指令重写细节：${instruction}`, timedVideoPrompt(durationSec, '远景', cameraMove, scene, dialogue, '公园远处鸟鸣与脚步声')].join('\n')
    const customVideoEn = [
      `rewritten per storyboard instruction: ${instruction}`,
      timedVideoPromptEn(durationSec, '远景', cameraMove, scene, 'the heroine softly says the confirmed line, lip sync with the spoken line', 'distant birds and footsteps'),
    ].join('\n')
    const imagePrompt = `首帧静帧，远景，${scene}，${styleNote}。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图`
    const imagePromptEn = `static first frame, ${scene}, ${park || liveAction ? 'photoreal daytime park background' : 'cinematic lighting'}. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image`
    return {
      shotType: '远景',
      cameraMove,
      durationSec,
      visual: scene,
      dialogue,
      audio: park ? '公园远处鸟鸣与脚步声' : '远处环境底噪与衣料摩擦声',
      beats,
      imagePrompt: scope === 'video' ? 'KEEP_ORIGINAL_IMAGE_PROMPT' : imagePrompt,
      videoPrompt: scope === 'image' ? 'KEEP_ORIGINAL_VIDEO_PROMPT' : customVideo,
      imagePromptEn: scope === 'video' ? 'KEEP_ORIGINAL_IMAGE_PROMPT_EN' : imagePromptEn,
      videoPromptEn: scope === 'image' ? 'KEEP_ORIGINAL_VIDEO_PROMPT_EN' : customVideoEn,
    }
  })
  const json = JSON.stringify(
    {
      visualStyle: park ? '白天真实公园' : liveAction ? '真实实拍背景' : undefined,
      shots,
    },
    null,
    2,
  )
  return fenced ? `当然可以，下面是全片修改结果：\n\`\`\`json\n${json}\n\`\`\`\n` : json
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

  if (req.method === 'GET' && path === '/debug/last-chat') {
    send(res, 200, lastChatBody || {})
    return
  }

  if (req.method === 'GET' && path === '/debug/chat-count') {
    send(res, 200, { count: chatCount })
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
    lastChatBody = body
    chatCount += 1
    const model = String(body.model || '')
    if (model.includes('401')) {
      unauthorized(res)
      return
    }
    if (model.includes('500')) {
      send(res, 500, { error: { message: 'mock llm exploded' } })
      return
    }
    if (model.includes('no-json-mode') && body.response_format) {
      send(res, 400, { error: { message: 'response_format json_object is not supported' } })
      return
    }
    const userText = JSON.stringify(body.messages || [])
    const lastUser = Array.isArray(body.messages) ? body.messages[body.messages.length - 1] : null
    const lastUserText = typeof lastUser?.content === 'string' ? lastUser.content.trim() : ''
    if (model.includes('novision') && userText.includes('image_url')) {
      send(res, 400, { error: { message: 'this model does not support image_url / vision input' } })
      return
    }
    const fenced = model.includes('fence') || userText.includes('fence')
    const repairing = userText.includes('json-repair')
    let content = withCharacterName(
      lastUserText === 'ping'
        ? 'ok'
        : userText.includes('complete-synopsis') || (repairing && model.includes('json-repair') && userText.includes('synopsis'))
          ? synopsisPayload(fenced, userText)
          : userText.includes('plan-storyboard')
            ? planPayload(fenced, userText)
            : userText.includes('refine-storyboard')
              ? refineStoryboardPayload(fenced, userText)
              : userText.includes('refine-shot')
                ? refinePayload(fenced, userText)
                : storyboardPayload(fenced, userText),
      userText,
    )
    let finishReason = 'stop'
    if (model.includes('json-length')) {
      content = '{"shots":[{"scale":"中景","sceneDescription":"截断'
      finishReason = 'length'
    } else if (model.includes('json-repair') && !repairing) {
      content = '这不是合法 JSON：<<<broken>>>'
    } else if (model.includes('json-think') && !repairing) {
      content = `<think>先推理一下</think>\n${content}`
    }
    send(res, 200, {
      id: 'chatcmpl-mock',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finishReason }],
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
      if (/\/edit$/i.test(model)) {
        if (!Array.isArray(body.images) || body.images.length < 1) {
          send(res, 400, { code: 400, message: 'seedream edit requires images' })
          return
        }
        if (body.images.some((item) => typeof item !== 'string' || !(item.startsWith('data:image/') || item.startsWith('https://')))) {
          send(res, 400, { code: 400, message: 'seedream edit images must be data URLs or https URLs' })
          return
        }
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
