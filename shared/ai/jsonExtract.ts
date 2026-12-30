export class StoryboardParseError extends Error {
  readonly reason: string

  constructor(message: string, reason = message) {
    super(message)
    this.name = 'StoryboardParseError'
    this.reason = reason
  }
}

const THINK_BLOCK = /<think\b[^>]*>[\s\S]*?<\/think>/gi
const FENCE_BLOCK = /```(?:json|javascript|js)?\s*([\s\S]*?)```/i
const FENCE_OPEN = /```(?:json|javascript|js)?\s*([\s\S]*)$/i

export function stripThinkBlocks(raw: string): string {
  let text = raw.replace(THINK_BLOCK, '\n')
  const open = text.search(/<think\b[^>]*>/i)
  if (open < 0) return text
  const after = text.slice(open).replace(/<think\b[^>]*>/i, '')
  const jsonAt = findJsonStart(after)
  return `${text.slice(0, open)}${jsonAt >= 0 ? after.slice(jsonAt) : ''}`
}

export function stripMarkdownFences(raw: string): string {
  const closed = raw.match(FENCE_BLOCK)
  if (closed?.[1]?.trim()) return closed[1]
  const opened = raw.match(FENCE_OPEN)
  if (opened?.[1] && /[\[{]/.test(opened[1])) return opened[1]
  return raw
}

function findJsonStart(text: string): number {
  const objectStart = text.indexOf('{')
  const arrayStart = text.indexOf('[')
  if (objectStart < 0) return arrayStart
  if (arrayStart < 0) return objectStart
  return Math.min(objectStart, arrayStart)
}

export function extractBalancedJson(text: string): string {
  const start = findJsonStart(text)
  if (start < 0) {
    throw new StoryboardParseError('模型返回中未找到 JSON 对象或数组。', 'missing-json')
  }

  const stack: string[] = []
  let inString = false
  let escaped = false

  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) {
        escaped = false
        continue
      }
      if (char === '\\') {
        escaped = true
        continue
      }
      if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      continue
    }
    if (char === '{' || char === '[') {
      stack.push(char)
      continue
    }
    if (char === '}' || char === ']') {
      const open = stack.pop()
      const matched = (char === '}' && open === '{') || (char === ']' && open === '[')
      if (!matched) {
        throw new StoryboardParseError('模型返回的 JSON 括号不匹配。', 'bracket-mismatch')
      }
      if (stack.length === 0) return text.slice(start, index + 1)
    }
  }

  throw new StoryboardParseError('模型返回的 JSON 不完整。', 'incomplete-json')
}

function nextSignificant(text: string, from: number): string {
  for (let index = from; index < text.length; index += 1) {
    const char = text[index]
    if (char !== ' ' && char !== '\n' && char !== '\r' && char !== '\t') return char
  }
  return ''
}

function escapeControl(char: string): string {
  if (char === '\n') return '\\n'
  if (char === '\r') return '\\r'
  if (char === '\t') return '\\t'
  const code = char.charCodeAt(0)
  if (code < 32) return `\\u${code.toString(16).padStart(4, '0')}`
  return char
}

export function repairJsonText(text: string): string {
  let output = ''
  let inString = false
  let escaped = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) {
        output += char
        escaped = false
        continue
      }
      if (char === '\\') {
        output += char
        escaped = true
        continue
      }
      if (char === '"') {
        const next = nextSignificant(text, index + 1)
        if (!next || next === ',' || next === '}' || next === ']' || next === ':') {
          output += char
          inString = false
        } else {
          output += '\\"'
        }
        continue
      }
      output += escapeControl(char)
      continue
    }

    if (char === '"') {
      inString = true
      output += char
      continue
    }
    if (char === ',') {
      const next = nextSignificant(text, index + 1)
      if (next === '}' || next === ']') continue
    }
    output += char
  }

  return output
}

export function parseModelJson(raw: string): unknown {
  const trimmed = raw.trim()
  if (!trimmed) throw new StoryboardParseError('模型返回为空，无法解析 JSON。', 'empty')

  const cleaned = stripMarkdownFences(stripThinkBlocks(trimmed)).trim()
  const extracted = extractBalancedJson(cleaned)
  try {
    return JSON.parse(extracted) as unknown
  } catch (firstError) {
    const repaired = repairJsonText(extracted)
    try {
      return JSON.parse(repaired) as unknown
    } catch (secondError) {
      const detail = secondError instanceof Error ? secondError.message : firstError instanceof Error ? firstError.message : 'JSON 语法错误'
      throw new StoryboardParseError(
        `模型返回的 JSON 无法解析，请重试或改用本地模拟生成。原因：JSON 语法错误（${detail}）`,
        `json-syntax: ${detail}`,
      )
    }
  }
}

export function extractJsonText(raw: string): string {
  return JSON.stringify(parseModelJson(raw))
}

export function snippetForLog(raw: string, limit = 400): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, limit)
}
