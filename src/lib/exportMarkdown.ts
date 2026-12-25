import type { Idea } from '../types/storyboard'
import { reorderShots, totalDuration } from './generateStoryboard'
import { previewStatusLabel } from './preview'

export function toMarkdown(idea: Idea): string {
  const shots = reorderShots(idea.shots)
  const lines = [
    `# 分镜脚本：${idea.title}`,
    '',
    `- **标签**：${idea.tags.join('、')}`,
    `- **视觉风格**：${idea.visualStyle}`,
    `- **目标时长**：${idea.targetDurationSec}s（当前镜头合计 ${totalDuration(shots)}s）`,
  ]
  if (idea.templateName) {
    lines.push(`- **风格模板**：${idea.templateName}`)
  }
  if (idea.isExample) {
    lines.push('- **备注**：示例数据')
  }
  lines.push('', '---', '')

  shots.forEach((shot, index) => {
    lines.push(
      `## 镜头 ${index + 1}`,
      '',
      '| 字段 | 内容 |',
      '| --- | --- |',
      `| 景别 | ${shot.scale} |`,
      `| 运镜 | ${shot.cameraMove} |`,
      `| 时长 | ${shot.durationSec}s |`,
      `| 时间段节拍 | ${(shot.beats ?? [])
        .map((beat) => `${beat.startSec}-${beat.endSec}s ${beat.shotType}/${beat.cameraMove}：${beat.action}`)
        .join('；')
        .replace(/\|/g, '\\|') || '—'} |`,
      `| 画面预览 | ${previewStatusLabel(shot)} |`,
      `| 画面描述 | ${shot.sceneDescription.replace(/\|/g, '\\|')} |`,
      `| 生图 Prompt | \`${shot.imagePrompt}\` |`,
      `| 生视频 Prompt | \`${shot.videoPrompt}\` |`,
      `| 生图 Prompt EN | \`${shot.imagePromptEn || '—'}\` |`,
      `| 生视频 Prompt EN | \`${shot.videoPromptEn || '—'}\` |`,
      `| 字幕 | ${shot.subtitle.replace(/\|/g, '\\|')} |`,
      `| 音效（默认无 BGM） | ${(shot.audio || '—').replace(/\|/g, '\\|')} |`,
      '',
    )
  })

  return lines.join('\n')
}

export function toExportJson(idea: Idea) {
  return {
    id: idea.id,
    title: idea.title,
    tags: idea.tags,
    visualStyle: idea.visualStyle,
    targetDurationSec: idea.targetDurationSec,
    createdAt: idea.createdAt,
    isExample: idea.isExample ?? false,
    templateId: idea.templateId ?? null,
    templateName: idea.templateName ?? null,
    characterRefs: idea.characterRefs ?? [],
    characterRefImage: idea.characterRefImage ?? idea.characterRefs?.[0]?.imageUrl ?? null,
    sceneRef: idea.sceneRef ?? null,
    styleRef: idea.styleRef ?? null,
    attachReferenceImages: idea.attachReferenceImages ?? null,
    shots: reorderShots(idea.shots).map((shot) => ({
      id: shot.id,
      order: shot.order,
      scale: shot.scale,
      cameraMove: shot.cameraMove,
      durationSec: shot.durationSec,
      sceneDescription: shot.sceneDescription,
      imagePrompt: shot.imagePrompt,
      videoPrompt: shot.videoPrompt,
      imagePromptEn: shot.imagePromptEn ?? '',
      videoPromptEn: shot.videoPromptEn ?? '',
      subtitle: shot.subtitle,
      audio: shot.audio ?? '',
      beats: shot.beats ?? [],
      hasPreviewImage: Boolean(shot.imageUrl),
      imageSource: shot.imageSource ?? null,
      imageLabel: shot.imageLabel ?? previewStatusLabel(shot),
      usePrevShotRef: Boolean(shot.usePrevShotRef),
    })),
  }
}
