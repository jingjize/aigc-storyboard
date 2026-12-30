import type { AiEndpointConfig } from './types'
import { createChatCompletionDetailed, type ChatMessage } from './openaiClient'
import { snippetForLog, StoryboardParseError } from './jsonExtract'

function logParseFailure(stage: string, error: unknown, raw: string, finishReason: string): void {
  const reason = error instanceof StoryboardParseError ? error.reason : error instanceof Error ? error.message : 'unknown'
  console.error(`[ai-json] ${stage} parse failed: ${reason}; finish_reason=${finishReason || 'unknown'}; snippet=${snippetForLog(raw)}`)
}

function truncationError(): StoryboardParseError {
  return new StoryboardParseError(
    '模型输出超长被截断，可减少单次镜数或调大输出上限。原因：finish_reason=length',
    'finish_reason=length',
  )
}

export async function requestParsedModelJson<T>(
  endpoint: AiEndpointConfig,
  messages: ChatMessage[],
  parse: (raw: string) => T,
  options: { maxTokens?: number; timeoutMs?: number } = {},
): Promise<T> {
  const first = await createChatCompletionDetailed(endpoint, messages, { ...options, jsonMode: true })
  try {
    return parse(first.content)
  } catch (error) {
    if (!(error instanceof StoryboardParseError)) throw error
    logParseFailure('initial', error, first.content, first.finishReason)

    try {
      const repaired = await createChatCompletionDetailed(
        endpoint,
        [
          {
            role: 'system',
            content: '你只负责修复 JSON。只输出一个合法 JSON 对象或数组，不要解释，不要 Markdown，不要思考过程。',
          },
          {
            role: 'user',
            content: [
              '任务：修复 JSON / json-repair',
              `解析失败原因：${error.reason}`,
              first.finishReason === 'length' ? '上一次输出可能被截断，请补全为合法 JSON。' : '请修复下列内容中的 JSON 语法错误。',
              first.content.slice(0, 12000),
            ].join('\n'),
          },
        ],
        { temperature: 0, maxTokens: options.maxTokens, timeoutMs: options.timeoutMs, jsonMode: true },
      )
      try {
        return parse(repaired.content)
      } catch (retryError) {
        logParseFailure('repair', retryError, repaired.content, repaired.finishReason)
        if (first.finishReason === 'length' || repaired.finishReason === 'length') throw truncationError()
        const reason =
          retryError instanceof StoryboardParseError
            ? retryError.reason
            : retryError instanceof Error
              ? retryError.message
              : 'JSON 语法错误'
        throw new StoryboardParseError(
          `模型返回的 JSON 无法解析，请重试或改用本地模拟生成。原因：${reason}`,
          reason,
        )
      }
    } catch (repairRequestError) {
      if (repairRequestError instanceof StoryboardParseError) throw repairRequestError
      if (first.finishReason === 'length') throw truncationError()
      throw repairRequestError
    }
  }
}
