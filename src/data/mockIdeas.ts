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
          'anime cel-shaded, rainy rooftop at night, lone girl with translucent umbrella, neon city bokeh, cinematic wide shot, highly detailed --ar 16:9',
        videoPrompt:
          'slow push-in toward girl on rooftop, heavy rain particles, neon reflections on wet floor, moody anime style, 24fps',
        subtitle: '「如果记忆也会下雨，我想它永远不会停。」',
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
          'anime medium shot, holographic letter with cherry blossom patterns, soft rim light, emotional atmosphere --ar 16:9',
        videoPrompt:
          'gentle pan from city lights to hands opening glowing letter, subtle particle bloom, shallow depth of field',
        subtitle: '「这是……他临走前留下的最后一条消息。」',
      },
      {
        id: 'acg-s3',
        order: 2,
        scale: '特写',
        cameraMove: '固定',
        durationSec: 5,
        sceneDescription: '特写：少女瞳孔中倒映信笺文字，眼角一滴雨水滑落。（示例数据）',
        imagePrompt:
          'extreme close-up anime eye, text reflection in iris, single tear mixed with raindrop, dramatic lighting --ar 16:9',
        videoPrompt:
          'static macro shot, micro rain on eyelashes, text scrolling reflection in eye, emotional beat hold',
        subtitle: '「别为我回头。」',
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
          'anime wide aerial, letter dissolving into light particles, girl stepping back, starry umbrella trail, epic cityscape --ar 16:9',
        videoPrompt:
          'crane up from rooftop to bird-eye city, light particles spiral upward, rain slows, hopeful color grade shift',
        subtitle: '「再见，我的共犯。」',
      },
      {
        id: 'acg-s5',
        order: 4,
        scale: '远景',
        cameraMove: '拉镜',
        durationSec: 16,
        sceneDescription: '城市灯火渐远，画面落版：标题字样与制作名单在雨幕中淡入。（示例数据）',
        imagePrompt:
          'cinematic end card, anime title typography in rain mist, minimalist credits layout, cool blue tones --ar 16:9',
        videoPrompt:
          'slow pull back into dark sky, title fade-in with soft glow, gentle rain, hold for end slate',
        subtitle: '【完】',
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
          'cyberpunk megacity aerial, stacked skyscrapers, holographic SYNTH CORE billboard, drone trails, teal-magenta palette --ar 16:9',
        videoPrompt:
          'lateral drone-style move across skyline, glitch flicker on billboards, beat-sync light pulses every 2s',
        subtitle: '（前奏 · 无对白）',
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
          'cyberpunk AI singer, wireframe-to-solid glitch body, reflective wet alley, neon signs, music video framing --ar 16:9',
        videoPrompt:
          'tracking shot following singer walking, footstep digital ripples, body flickers on downbeat, handheld energy',
        subtitle: '「我在数据里重生，在节拍里失明。」',
      },
      {
        id: 'mv-s3',
        order: 2,
        scale: '特写',
        cameraMove: '环绕',
        durationSec: 10,
        sceneDescription: '环绕特写：歌者口型与合成器波形叠化，唇边溢出 RGB 噪点。（示例数据）',
        imagePrompt:
          'close-up cyber singer lips, audio waveform overlay, RGB noise particles, chrome micro details --ar 16:9',
        videoPrompt:
          'orbit 180 degrees around face, lip sync emphasis, waveform visualizer synced, chromatic aberration on chorus hit',
        subtitle: '「Core · Core · 烧穿夜的寂静」',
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
          'holographic concert in cyber alley, low-poly crowd silhouettes, floating stage, laser arrays --ar 16:9',
        videoPrompt:
          'fast push into stage, strobe lights on beat, crowd particles dissolve and reform, epic chorus energy',
        subtitle: '「把孤独编译成狂欢。」',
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
          'dark cyber city pullback, lone glowing SYNTH CORE logo, minimalist end frame, film grain --ar 16:9',
        videoPrompt:
          'slow pull out to city blackout except logo pulse, fade to black with reverb tail visual',
        subtitle: 'SYNTH CORE — OFFICIAL MV（示例）',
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
          '3D product hero, MistGlow wireless earbuds emerging from soft fog, matte pearl finish, studio lighting, minimal --ar 16:9',
        videoPrompt:
          'slow push on product reveal from mist, soft box lighting, clean premium commercial look',
        subtitle: '「听见雾里的清晰。」',
      },
      {
        id: 'prd-s2',
        order: 1,
        scale: '近景',
        cameraMove: '移镜',
        durationSec: 6,
        sceneDescription: '侧向滑轨拍摄耳机仓缓缓打开，内部 LED 呼吸灯亮起淡青色。（示例数据）',
        imagePrompt:
          '3D close case opening, cyan breathing LED, blind-box toy aesthetic, satisfying mechanical detail --ar 16:9',
        videoPrompt:
          'lateral slider move as case lid opens, LED ramp up, subtle product commercial pacing',
        subtitle: '「一键收纳，随身剧场。」',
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
          'stylized 3D character wearing earbuds, eyes closed, floating geometric sound waves, pastel gradient backdrop --ar 16:9',
        videoPrompt: 'static hero shot, sound wave primitives pulse gently, calm lifestyle mood',
        subtitle: '「降噪，也是降噪生活。」',
      },
      {
        id: 'prd-s4',
        order: 3,
        scale: '全景',
        cameraMove: '环绕',
        durationSec: 7,
        sceneDescription: '360° 环绕产品全家福：耳机、充电仓、三种替换耳塞整齐陈列。（示例数据）',
        imagePrompt:
          '3D knolling layout, earbuds case and eartips, turntable product shot, soft shadows --ar 16:9',
        videoPrompt: 'smooth 360 orbit around product family, hold on logo emboss at 5s mark',
        subtitle: 'MistGlow X1 — 概念款（示例）',
      },
      {
        id: 'prd-s5',
        order: 4,
        scale: '远景',
        cameraMove: '拉镜',
        durationSec: 5,
        sceneDescription: '画面拉远露出 slogan 与二维码占位，背景渐变为品牌雾蓝色。（示例数据）',
        imagePrompt:
          'minimal end card, MistGlow slogan typography, placeholder QR block, mist blue gradient --ar 16:9',
        videoPrompt:
          'gentle pull back to full frame end slate, logo lockup center, 1s hold for platform safe zone',
        subtitle: '「雾光 · 即将发声」',
      },
    ],
  },
]

export const STORAGE_KEY = 'aigc-storyboard-v1'
export const SELECTED_KEY = 'aigc-storyboard-selected-v1'
