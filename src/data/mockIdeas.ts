import type { Idea } from '../types/storyboard'

/** 示例数据：仅供演示，非真实客户内容。画面预览默认使用按景别渲染的构图占位，不内嵌大图。 */
export const MOCK_IDEAS: Idea[] = [
  {
    id: 'idea-acg-001',
    title: '雨夜天台：觉醒者的最后一封信',
    tags: ['短视频', 'ACG'],
    visualStyle: '日系赛璐璐 · 霓虹雨雾 · 电影级景深',
    targetDurationSec: 45,
    createdAt: '2026-12-01T10:00:00.000Z',
    isExample: true,
    shots: [
      {
        id: 'acg-s1',
        order: 0,
        scale: '远景',
        cameraMove: '推镜',
        durationSec: 6,
        sceneDescription:
          '暴雨中的未来都市天台，少女撑着透明伞站在边缘，城市霓虹在积水里碎成光斑。（示例数据）',
        imagePrompt:
          '分镜画面，远景，暴雨中的未来都市天台，少女撑着透明伞站在边缘，城市霓虹在积水里碎成光斑，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）',
        videoPrompt:
          '按镜头时长完成动作与运镜，推镜，暴雨中的未来都市天台，少女撑着透明伞站在边缘，城市霓虹在积水里碎成光斑，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头推镜；暴雨中的未来都市天台，少女撑着透明伞站在边缘，城市霓虹在积水里碎成光斑。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持推镜；2-5s: 女主轻声说“如果记忆也会下雨，我想它永远不会停。”，口型与台词同步; 4-6s: 主体完成收束动作，表情或关键细节落定，镜头推镜并停在结束构图',
        imagePromptEn:
          'anime cel-shaded, rainy rooftop at night, lone girl with translucent umbrella, neon city bokeh, cinematic wide shot, highly detailed --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深)',
        videoPromptEn:
          'slow push-in toward girl on rooftop, heavy rain particles, neon reflections on wet floor, moody anime style, 24fps. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 推镜; 暴雨中的未来都市天台，少女撑着透明伞站在边缘，城市霓虹在积水里碎成光斑。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 推镜；2-5s: the heroine softly says “如果记忆也会下雨，我想它永远不会停。”, lip sync with the spoken line; 4-6s: subject completes the closing action, expression or key detail settles, camera 推镜 holds the ending frame',
        subtitle: '2-5s: 女主轻声说“如果记忆也会下雨，我想它永远不会停。”，口型与台词同步',
      },
      {
        id: 'acg-s2',
        order: 1,
        scale: '中景',
        cameraMove: '摇镜',
        durationSec: 8,
        sceneDescription:
          '少女从口袋里掏出一封泛光的电子信，信封上浮现全息樱花纹路。（示例数据）',
        imagePrompt:
          '分镜画面，中景，少女从口袋里掏出一封泛光的电子信，信封上浮现全息樱花纹路，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）',
        videoPrompt:
          '按镜头时长完成动作与运镜，摇镜，少女从口袋里掏出一封泛光的电子信，信封上浮现全息樱花纹路，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头摇镜；少女从口袋里掏出一封泛光的电子信，信封上浮现全息樱花纹路。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持摇镜；2-7s: 女主轻声说“这是……他临走前留下的最后一条消息。”，口型与台词同步; 4-6s: 主体推进核心动作，表情与细节继续变化，镜头保持摇镜; 6-8s: 主体完成收束动作，表情或关键细节落定，镜头摇镜并停在结束构图',
        imagePromptEn:
          'anime medium shot, holographic letter with cherry blossom patterns, soft rim light, emotional atmosphere --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深)',
        videoPromptEn:
          'gentle pan from city lights to hands opening glowing letter, subtle particle bloom, shallow depth of field. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 摇镜; 少女从口袋里掏出一封泛光的电子信，信封上浮现全息樱花纹路。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 摇镜；2-7s: the heroine softly says “这是……他临走前留下的最后一条消息。”, lip sync with the spoken line; 4-6s: subject advances the core action, expression and details keep changing, camera continues 摇镜; 6-8s: subject completes the closing action, expression or key detail settles, camera 摇镜 holds the ending frame',
        subtitle: '2-7s: 女主轻声说“这是……他临走前留下的最后一条消息。”，口型与台词同步',
      },
      {
        id: 'acg-s3',
        order: 2,
        scale: '特写',
        cameraMove: '固定',
        durationSec: 5,
        sceneDescription:
          '特写：少女瞳孔中倒映信笺文字，眼角一滴雨水滑落。（示例数据）',
        imagePrompt:
          '分镜画面，特写，特写：少女瞳孔中倒映信笺文字，眼角一滴雨水滑落，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）',
        videoPrompt:
          '按镜头时长完成动作与运镜，固定，特写：少女瞳孔中倒映信笺文字，眼角一滴雨水滑落，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头固定；特写：少女瞳孔中倒映信笺文字，眼角一滴雨水滑落。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持固定；1-4s: 女主轻声说“别为我回头。”，口型与台词同步; 4-5s: 主体完成收束动作，表情或关键细节落定，镜头固定并停在结束构图',
        imagePromptEn:
          'extreme close-up anime eye, text reflection in iris, single tear mixed with raindrop, dramatic lighting --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深)',
        videoPromptEn:
          'static macro shot, micro rain on eyelashes, text scrolling reflection in eye, emotional beat hold. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 固定; 特写：少女瞳孔中倒映信笺文字，眼角一滴雨水滑落。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 固定；1-4s: the heroine softly says “别为我回头。”, lip sync with the spoken line; 4-5s: subject completes the closing action, expression or key detail settles, camera 固定 holds the ending frame',
        subtitle: '1-4s: 女主轻声说“别为我回头。”，口型与台词同步',
      },
      {
        id: 'acg-s4',
        order: 3,
        scale: '全景',
        cameraMove: '升降',
        durationSec: 10,
        sceneDescription:
          '信件化作光粒升空，少女向后退一步，伞面转出星屑轨迹，镜头缓缓升起俯瞰整座城市。（示例数据）',
        imagePrompt:
          '分镜画面，全景，信件化作光粒升空，少女向后退一步，伞面转出星屑轨迹，镜头缓缓升起俯瞰整座城市，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）',
        videoPrompt:
          '按镜头时长完成动作与运镜，升降，信件化作光粒升空，少女向后退一步，伞面转出星屑轨迹，镜头缓缓升起俯瞰整座城市，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头升降；信件化作光粒升空，少女向后退一步，伞面转出星屑轨迹，镜头缓缓升起俯瞰整座城市。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持升降；2-9s: 女主轻声说“再见，我的共犯。”，口型与台词同步; 4-6s: 主体推进核心动作，表情与细节继续变化，镜头保持升降; 6-8s: 主体推进核心动作，表情与细节继续变化，镜头保持升降; 8-10s: 主体完成收束动作，表情或关键细节落定，镜头升降并停在结束构图',
        imagePromptEn:
          'anime wide aerial, letter dissolving into light particles, girl stepping back, starry umbrella trail, epic cityscape --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深)',
        videoPromptEn:
          'crane up from rooftop to bird-eye city, light particles spiral upward, rain slows, hopeful color grade shift. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 升降; 信件化作光粒升空，少女向后退一步，伞面转出星屑轨迹，镜头缓缓升起俯瞰整座城市。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 升降；2-9s: the heroine softly says “再见，我的共犯。”, lip sync with the spoken line; 4-6s: subject advances the core action, expression and details keep changing, camera continues 升降; 6-8s: subject advances the core action, expression and details keep changing, camera continues 升降; 8-10s: subject completes the closing action, expression or key detail settles, camera 升降 holds the ending frame',
        subtitle: '2-9s: 女主轻声说“再见，我的共犯。”，口型与台词同步',
      },
      {
        id: 'acg-s5',
        order: 4,
        scale: '远景',
        cameraMove: '拉镜',
        durationSec: 16,
        sceneDescription:
          '城市灯火渐远，画面落版：标题字样与制作名单在雨幕中淡入。（示例数据）',
        imagePrompt:
          '分镜画面，远景，城市灯火渐远，画面落版：标题字样与制作名单在雨幕中淡入，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）',
        videoPrompt:
          '按镜头时长完成动作与运镜，拉镜，城市灯火渐远，画面落版：标题字样与制作名单在雨幕中淡入，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头拉镜；城市灯火渐远，画面落版：标题字样与制作名单在雨幕中淡入。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜；2-15s: 无台词，仅环境音; 4-6s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜; 6-8s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜; 8-10s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜; 10-12s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜; 12-14s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜; 14-16s: 主体完成收束动作，表情或关键细节落定，镜头拉镜并停在结束构图',
        imagePromptEn:
          'cinematic end card, anime title typography in rain mist, minimalist credits layout, cool blue tones --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深)',
        videoPromptEn:
          'slow pull back into dark sky, title fade-in with soft glow, gentle rain, hold for end slate. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 拉镜; 城市灯火渐远，画面落版：标题字样与制作名单在雨幕中淡入。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 拉镜；2-15s: no dialogue, ambient sound only; 4-6s: subject advances the core action, expression and details keep changing, camera continues 拉镜; 6-8s: subject advances the core action, expression and details keep changing, camera continues 拉镜; 8-10s: subject advances the core action, expression and details keep changing, camera continues 拉镜; 10-12s: subject advances the core action, expression and details keep changing, camera continues 拉镜; 12-14s: subject advances the core action, expression and details keep changing, camera continues 拉镜; 14-16s: subject completes the closing action, expression or key detail settles, camera 拉镜 holds the ending frame',
        subtitle: '2-15s: 无台词，仅环境音',
      },
    ],
  },
  {
    id: 'idea-mv-002',
    title: 'SYNTH CORE · 赛博都市 AI MV',
    tags: ['MV', '短视频'],
    visualStyle: '赛博朋克 · 故障艺术 · 高对比霓虹',
    targetDurationSec: 60,
    createdAt: '2026-12-05T14:30:00.000Z',
    isExample: true,
    shots: [
      {
        id: 'mv-s1',
        order: 0,
        scale: '大远景',
        cameraMove: '移镜',
        durationSec: 8,
        sceneDescription:
          '俯瞰层叠的赛博摩天楼，全息广告牌闪烁「SYNTH CORE」字样，无人机穿梭。（示例数据）',
        imagePrompt:
          '分镜画面，大远景，俯瞰层叠的赛博摩天楼，全息广告牌闪烁「SYNTH CORE」字样，无人机穿梭，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）',
        videoPrompt:
          '按镜头时长完成动作与运镜，移镜，俯瞰层叠的赛博摩天楼，全息广告牌闪烁「SYNTH CORE」字样，无人机穿梭，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头移镜；俯瞰层叠的赛博摩天楼，全息广告牌闪烁「SYNTH CORE」字样，无人机穿梭。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持移镜；2-7s: 无台词，仅环境音; 4-6s: 主体推进核心动作，表情与细节继续变化，镜头保持移镜; 6-8s: 主体完成收束动作，表情或关键细节落定，镜头移镜并停在结束构图',
        imagePromptEn:
          'cyberpunk megacity aerial, stacked skyscrapers, holographic SYNTH CORE billboard, drone trails, teal-magenta palette --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹)',
        videoPromptEn:
          'lateral drone-style move across skyline, glitch flicker on billboards, beat-sync light pulses every 2s. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 移镜; 俯瞰层叠的赛博摩天楼，全息广告牌闪烁「SYNTH CORE」字样，无人机穿梭。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 移镜；2-7s: no dialogue, ambient sound only; 4-6s: subject advances the core action, expression and details keep changing, camera continues 移镜; 6-8s: subject completes the closing action, expression or key detail settles, camera 移镜 holds the ending frame',
        subtitle: '2-7s: 无台词，仅环境音',
      },
      {
        id: 'mv-s2',
        order: 1,
        scale: '中景',
        cameraMove: '跟镜',
        durationSec: 12,
        sceneDescription:
          'AI 歌者走在雨巷镜面地面，身体由粒子与线框交替构成，脚步激起数字涟漪。（示例数据）',
        imagePrompt:
          '分镜画面，中景，AI 歌者走在雨巷镜面地面，身体由粒子与线框交替构成，脚步激起数字涟漪，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）',
        videoPrompt:
          '按镜头时长完成动作与运镜，跟镜，AI 歌者走在雨巷镜面地面，身体由粒子与线框交替构成，脚步激起数字涟漪，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头跟镜；AI 歌者走在雨巷镜面地面，身体由粒子与线框交替构成，脚步激起数字涟漪。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持跟镜；2-11s: AI 歌者轻声说“我在数据里重生，在节拍里失明。”，口型与台词同步; 4-6s: 主体推进核心动作，表情与细节继续变化，镜头保持跟镜; 6-8s: 主体推进核心动作，表情与细节继续变化，镜头保持跟镜; 8-10s: 主体推进核心动作，表情与细节继续变化，镜头保持跟镜; 10-12s: 主体完成收束动作，表情或关键细节落定，镜头跟镜并停在结束构图',
        imagePromptEn:
          'cyberpunk AI singer, wireframe-to-solid glitch body, reflective wet alley, neon signs, music video framing --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹)',
        videoPromptEn:
          'tracking shot following singer walking, footstep digital ripples, body flickers on downbeat, handheld energy. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 跟镜; AI 歌者走在雨巷镜面地面，身体由粒子与线框交替构成，脚步激起数字涟漪。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 跟镜；2-11s: the AI singer softly says “我在数据里重生，在节拍里失明。”, lip sync with the spoken line; 4-6s: subject advances the core action, expression and details keep changing, camera continues 跟镜; 6-8s: subject advances the core action, expression and details keep changing, camera continues 跟镜; 8-10s: subject advances the core action, expression and details keep changing, camera continues 跟镜; 10-12s: subject completes the closing action, expression or key detail settles, camera 跟镜 holds the ending frame',
        subtitle: '2-11s: AI 歌者轻声说“我在数据里重生，在节拍里失明。”，口型与台词同步',
      },
      {
        id: 'mv-s3',
        order: 2,
        scale: '特写',
        cameraMove: '环绕',
        durationSec: 10,
        sceneDescription:
          '环绕特写：歌者口型与合成器波形叠化，唇边溢出 RGB 噪点。（示例数据）',
        imagePrompt:
          '分镜画面，特写，环绕特写：歌者口型与合成器波形叠化，唇边溢出 RGB 噪点，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）',
        videoPrompt:
          '按镜头时长完成动作与运镜，环绕，环绕特写：歌者口型与合成器波形叠化，唇边溢出 RGB 噪点，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头环绕；环绕特写：歌者口型与合成器波形叠化，唇边溢出 RGB 噪点。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持环绕；2-9s: AI 歌者轻声说“Core · Core · 烧穿夜的寂静”，口型与台词同步; 4-6s: 主体推进核心动作，表情与细节继续变化，镜头保持环绕; 6-8s: 主体推进核心动作，表情与细节继续变化，镜头保持环绕; 8-10s: 主体完成收束动作，表情或关键细节落定，镜头环绕并停在结束构图',
        imagePromptEn:
          'close-up cyber singer lips, audio waveform overlay, RGB noise particles, chrome micro details --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹)',
        videoPromptEn:
          'orbit 180 degrees around face, lip sync emphasis, waveform visualizer synced, chromatic aberration on chorus hit. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 环绕; 环绕特写：歌者口型与合成器波形叠化，唇边溢出 RGB 噪点。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 环绕；2-9s: the AI singer softly says “Core · Core · 烧穿夜的寂静”, lip sync with the spoken line; 4-6s: subject advances the core action, expression and details keep changing, camera continues 环绕; 6-8s: subject advances the core action, expression and details keep changing, camera continues 环绕; 8-10s: subject completes the closing action, expression or key detail settles, camera 环绕 holds the ending frame',
        subtitle: '2-9s: AI 歌者轻声说“Core · Core · 烧穿夜的寂静”，口型与台词同步',
      },
      {
        id: 'mv-s4',
        order: 3,
        scale: '全景',
        cameraMove: '推镜',
        durationSec: 15,
        sceneDescription:
          '巷口爆发全息演唱会场景，人群是低多边形虚影，主唱升上悬浮舞台。（示例数据）',
        imagePrompt:
          '分镜画面，全景，巷口爆发全息演唱会场景，人群是低多边形虚影，主唱升上悬浮舞台，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）',
        videoPrompt:
          '按镜头时长完成动作与运镜，推镜，巷口爆发全息演唱会场景，人群是低多边形虚影，主唱升上悬浮舞台，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头推镜；巷口爆发全息演唱会场景，人群是低多边形虚影，主唱升上悬浮舞台。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持推镜；2-14s: AI 歌者轻声说“把孤独编译成狂欢。”，口型与台词同步; 4-6s: 主体推进核心动作，表情与细节继续变化，镜头保持推镜; 6-8s: 主体推进核心动作，表情与细节继续变化，镜头保持推镜; 8-10s: 主体推进核心动作，表情与细节继续变化，镜头保持推镜; 10-12s: 主体推进核心动作，表情与细节继续变化，镜头保持推镜; 12-14s: 主体推进核心动作，表情与细节继续变化，镜头保持推镜; 14-15s: 主体完成收束动作，表情或关键细节落定，镜头推镜并停在结束构图',
        imagePromptEn:
          'holographic concert in cyber alley, low-poly crowd silhouettes, floating stage, laser arrays --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹)',
        videoPromptEn:
          'fast push into stage, strobe lights on beat, crowd particles dissolve and reform, epic chorus energy. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 推镜; 巷口爆发全息演唱会场景，人群是低多边形虚影，主唱升上悬浮舞台。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 推镜；2-14s: the AI singer softly says “把孤独编译成狂欢。”, lip sync with the spoken line; 4-6s: subject advances the core action, expression and details keep changing, camera continues 推镜; 6-8s: subject advances the core action, expression and details keep changing, camera continues 推镜; 8-10s: subject advances the core action, expression and details keep changing, camera continues 推镜; 10-12s: subject advances the core action, expression and details keep changing, camera continues 推镜; 12-14s: subject advances the core action, expression and details keep changing, camera continues 推镜; 14-15s: subject completes the closing action, expression or key detail settles, camera 推镜 holds the ending frame',
        subtitle: '2-14s: AI 歌者轻声说“把孤独编译成狂欢。”，口型与台词同步',
      },
      {
        id: 'mv-s5',
        order: 4,
        scale: '远景',
        cameraMove: '拉镜',
        durationSec: 15,
        sceneDescription:
          '镜头拉远，城市变暗只剩 SYNTH CORE 徽标微弱闪烁，MV 落版。（示例数据）',
        imagePrompt:
          '分镜画面，远景，镜头拉远，城市变暗只剩 SYNTH CORE 徽标微弱闪烁，MV 落版，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）',
        videoPrompt:
          '按镜头时长完成动作与运镜，拉镜，镜头拉远，城市变暗只剩 SYNTH CORE 徽标微弱闪烁，MV 落版，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头拉镜；镜头拉远，城市变暗只剩 SYNTH CORE 徽标微弱闪烁，MV 落版。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜；2-14s: 无台词，仅环境音; 4-6s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜; 6-8s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜; 8-10s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜; 10-12s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜; 12-14s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜; 14-15s: 主体完成收束动作，表情或关键细节落定，镜头拉镜并停在结束构图',
        imagePromptEn:
          'dark cyber city pullback, lone glowing SYNTH CORE logo, minimalist end frame, film grain --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹)',
        videoPromptEn:
          'slow pull out to city blackout except logo pulse, fade to black with reverb tail visual. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 拉镜; 镜头拉远，城市变暗只剩 SYNTH CORE 徽标微弱闪烁，MV 落版。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 拉镜；2-14s: no dialogue, ambient sound only; 4-6s: subject advances the core action, expression and details keep changing, camera continues 拉镜; 6-8s: subject advances the core action, expression and details keep changing, camera continues 拉镜; 8-10s: subject advances the core action, expression and details keep changing, camera continues 拉镜; 10-12s: subject advances the core action, expression and details keep changing, camera continues 拉镜; 12-14s: subject advances the core action, expression and details keep changing, camera continues 拉镜; 14-15s: subject completes the closing action, expression or key detail settles, camera 拉镜 holds the ending frame',
        subtitle: '2-14s: 无台词，仅环境音',
      },
    ],
  },
  {
    id: 'idea-product-003',
    title: '雾光耳机 · 30 秒概念广告',
    tags: ['短视频'],
    visualStyle: '3D 盲盒质感 · 柔光棚拍 · 极简留白',
    targetDurationSec: 30,
    createdAt: '2026-12-10T09:00:00.000Z',
    isExample: true,
    shots: [
      {
        id: 'prd-s1',
        order: 0,
        scale: '特写',
        cameraMove: '推镜',
        durationSec: 4,
        sceneDescription:
          '纯白背景中，雾光耳机从一团柔雾中浮现，表面磨砂材质微泛珍珠光泽。（示例数据）',
        imagePrompt:
          '分镜画面，特写，纯白背景中，雾光耳机从一团柔雾中浮现，表面磨砂材质微泛珍珠光泽，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）',
        videoPrompt:
          '按镜头时长完成动作与运镜，推镜，纯白背景中，雾光耳机从一团柔雾中浮现，表面磨砂材质微泛珍珠光泽，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头推镜；纯白背景中，雾光耳机从一团柔雾中浮现，表面磨砂材质微泛珍珠光泽。; 2-4s: 主体完成收束动作，表情或关键细节落定，镜头推镜并停在结束构图；1-3s: 旁白轻声说“听见雾里的清晰。”，口型与台词同步',
        imagePromptEn:
          '3D product hero, MistGlow wireless earbuds emerging from soft fog, matte pearl finish, studio lighting, minimal --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白)',
        videoPromptEn:
          'slow push on product reveal from mist, soft box lighting, clean premium commercial look. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 推镜; 纯白背景中，雾光耳机从一团柔雾中浮现，表面磨砂材质微泛珍珠光泽。; 2-4s: subject completes the closing action, expression or key detail settles, camera 推镜 holds the ending frame；1-3s: the narrator softly says “听见雾里的清晰。”, lip sync with the spoken line',
        subtitle: '1-3s: 旁白轻声说“听见雾里的清晰。”，口型与台词同步',
      },
      {
        id: 'prd-s2',
        order: 1,
        scale: '近景',
        cameraMove: '移镜',
        durationSec: 6,
        sceneDescription:
          '侧向滑轨拍摄耳机仓缓缓打开，内部 LED 呼吸灯亮起淡青色。（示例数据）',
        imagePrompt:
          '分镜画面，近景，侧向滑轨拍摄耳机仓缓缓打开，内部 LED 呼吸灯亮起淡青色，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）',
        videoPrompt:
          '按镜头时长完成动作与运镜，移镜，侧向滑轨拍摄耳机仓缓缓打开，内部 LED 呼吸灯亮起淡青色，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头移镜；侧向滑轨拍摄耳机仓缓缓打开，内部 LED 呼吸灯亮起淡青色。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持移镜；2-5s: 旁白轻声说“一键收纳，随身剧场。”，口型与台词同步; 4-6s: 主体完成收束动作，表情或关键细节落定，镜头移镜并停在结束构图',
        imagePromptEn:
          '3D close case opening, cyan breathing LED, blind-box toy aesthetic, satisfying mechanical detail --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白)',
        videoPromptEn:
          'lateral slider move as case lid opens, LED ramp up, subtle product commercial pacing. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 移镜; 侧向滑轨拍摄耳机仓缓缓打开，内部 LED 呼吸灯亮起淡青色。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 移镜；2-5s: the narrator softly says “一键收纳，随身剧场。”, lip sync with the spoken line; 4-6s: subject completes the closing action, expression or key detail settles, camera 移镜 holds the ending frame',
        subtitle: '2-5s: 旁白轻声说“一键收纳，随身剧场。”，口型与台词同步',
      },
      {
        id: 'prd-s3',
        order: 2,
        scale: '中景',
        cameraMove: '固定',
        durationSec: 8,
        sceneDescription:
          '风格化 3D 角色佩戴耳机闭目微笑，周围漂浮抽象音波几何体。（示例数据）',
        imagePrompt:
          '分镜画面，中景，风格化 3D 角色佩戴耳机闭目微笑，周围漂浮抽象音波几何体，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）',
        videoPrompt:
          '按镜头时长完成动作与运镜，固定，风格化 3D 角色佩戴耳机闭目微笑，周围漂浮抽象音波几何体，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头固定；风格化 3D 角色佩戴耳机闭目微笑，周围漂浮抽象音波几何体。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持固定；2-7s: 旁白轻声说“降噪，也是降噪生活。”，口型与台词同步; 4-6s: 主体推进核心动作，表情与细节继续变化，镜头保持固定; 6-8s: 主体完成收束动作，表情或关键细节落定，镜头固定并停在结束构图',
        imagePromptEn:
          'stylized 3D character wearing earbuds, eyes closed, floating geometric sound waves, pastel gradient backdrop --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白)',
        videoPromptEn:
          'static hero shot, sound wave primitives pulse gently, calm lifestyle mood. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 固定; 风格化 3D 角色佩戴耳机闭目微笑，周围漂浮抽象音波几何体。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 固定；2-7s: the narrator softly says “降噪，也是降噪生活。”, lip sync with the spoken line; 4-6s: subject advances the core action, expression and details keep changing, camera continues 固定; 6-8s: subject completes the closing action, expression or key detail settles, camera 固定 holds the ending frame',
        subtitle: '2-7s: 旁白轻声说“降噪，也是降噪生活。”，口型与台词同步',
      },
      {
        id: 'prd-s4',
        order: 3,
        scale: '全景',
        cameraMove: '环绕',
        durationSec: 7,
        sceneDescription:
          '360° 环绕产品全家福：耳机、充电仓、三种替换耳塞整齐陈列。（示例数据）',
        imagePrompt:
          '分镜画面，全景，360° 环绕产品全家福：耳机、充电仓、三种替换耳塞整齐陈列，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）',
        videoPrompt:
          '按镜头时长完成动作与运镜，环绕，360° 环绕产品全家福：耳机、充电仓、三种替换耳塞整齐陈列，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头环绕；360° 环绕产品全家福：耳机、充电仓、三种替换耳塞整齐陈列。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持环绕；2-6s: 无台词，仅环境音; 4-6s: 主体推进核心动作，表情与细节继续变化，镜头保持环绕; 6-7s: 主体完成收束动作，表情或关键细节落定，镜头环绕并停在结束构图',
        imagePromptEn:
          '3D knolling layout, earbuds case and eartips, turntable product shot, soft shadows --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白)',
        videoPromptEn:
          'smooth 360 orbit around product family, hold on logo emboss at 5s mark. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 环绕; 360° 环绕产品全家福：耳机、充电仓、三种替换耳塞整齐陈列。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 环绕；2-6s: no dialogue, ambient sound only; 4-6s: subject advances the core action, expression and details keep changing, camera continues 环绕; 6-7s: subject completes the closing action, expression or key detail settles, camera 环绕 holds the ending frame',
        subtitle: '2-6s: 无台词，仅环境音',
      },
      {
        id: 'prd-s5',
        order: 4,
        scale: '远景',
        cameraMove: '拉镜',
        durationSec: 5,
        sceneDescription:
          '画面拉远露出 slogan 与二维码占位，背景渐变为品牌雾蓝色。（示例数据）',
        imagePrompt:
          '分镜画面，远景，画面拉远露出 slogan 与二维码占位，背景渐变为品牌雾蓝色，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）',
        videoPrompt:
          '按镜头时长完成动作与运镜，拉镜，画面拉远露出 slogan 与二维码占位，背景渐变为品牌雾蓝色，24fps。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）; 0-2s: 主体进入画面并建立动作起点，表情与细节开始可读，镜头拉镜；画面拉远露出 slogan 与二维码占位，背景渐变为品牌雾蓝色。; 2-4s: 主体推进核心动作，表情与细节继续变化，镜头保持拉镜；1-4s: 旁白轻声说“雾光 · 即将发声”，口型与台词同步; 4-5s: 主体完成收束动作，表情或关键细节落定，镜头拉镜并停在结束构图',
        imagePromptEn:
          'minimal end card, MistGlow slogan typography, placeholder QR block, mist blue gradient --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白)',
        videoPromptEn:
          'gentle pull back to full frame end slate, logo lockup center, 1s hold for platform safe zone. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白); 0-2s: subject enters and establishes the opening action, expression and details become readable, camera 拉镜; 画面拉远露出 slogan 与二维码占位，背景渐变为品牌雾蓝色。; 2-4s: subject advances the core action, expression and details keep changing, camera continues 拉镜；1-4s: the narrator softly says “雾光 · 即将发声”, lip sync with the spoken line; 4-5s: subject completes the closing action, expression or key detail settles, camera 拉镜 holds the ending frame',
        subtitle: '1-4s: 旁白轻声说“雾光 · 即将发声”，口型与台词同步',
      },
    ],
  },
]

export const STORAGE_KEY = 'aigc-storyboard-v1'
export const SELECTED_KEY = 'aigc-storyboard-selected-v1'
