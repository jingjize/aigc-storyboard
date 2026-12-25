import { enrichShotPrompts } from '../../shared/ai/promptCanon'
import type { Idea, Shot, ShotBeat } from '../types/storyboard'

function beat(
  id: string,
  startSec: number,
  endSec: number,
  shotType: string,
  cameraMove: string,
  action: string,
  dialogue?: string,
): ShotBeat {
  return { id, startSec, endSec, shotType, cameraMove, action, dialogue }
}

function exampleShot(
  visualStyle: string,
  shot: Omit<Shot, 'videoPrompt' | 'videoPromptEn'> & { videoPrompt?: string; videoPromptEn?: string },
): Shot {
  return enrichShotPrompts(
    {
      ...shot,
      videoPrompt: shot.videoPrompt ?? '',
      videoPromptEn: shot.videoPromptEn ?? '',
    },
    { visualStyle },
  )
}

const ACG_STYLE = '日系赛璐璐 · 霓虹雨雾 · 电影级景深'
const MV_STYLE = '赛博朋克 · 故障艺术 · 高对比霓虹'
const PRODUCT_STYLE = '3D 盲盒质感 · 柔光棚拍 · 极简留白'

/** 示例数据：仅供演示，非真实客户内容。画面预览默认使用按景别渲染的构图占位，不内嵌大图。 */
const RAW_IDEAS: Idea[] = [
  {
    id: 'idea-acg-001',
    title: '雨夜天台：觉醒者的最后一封信',
    tags: ['短视频', 'ACG'],
    visualStyle: ACG_STYLE,
    targetDurationSec: 45,
    createdAt: '2026-12-01T10:00:00.000Z',
    isExample: true,
    shots: [
      exampleShot(ACG_STYLE, {
        id: 'acg-s1',
        order: 0,
        scale: '远景',
        cameraMove: '推镜',
        durationSec: 6,
        sceneDescription: '暴雨中的未来都市天台，少女撑着透明伞站在边缘，城市霓虹在积水里碎成光斑。（示例数据）',
        imagePrompt:
          '分镜画面，远景，暴雨中的未来都市天台，少女撑着透明伞站在边缘，城市霓虹在积水里碎成光斑，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）',
        imagePromptEn:
          'anime cel-shaded, rainy rooftop at night, lone girl with translucent umbrella, neon city bokeh, cinematic wide shot, highly detailed --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深)',
        subtitle: '2-5s: 女主轻声说“如果记忆也会下雨，我想它永远不会停。”，口型与台词同步',
        audio: '暴雨砸在伞面，远处城市低频底噪',
        beats: [
          beat('acg-s1-b1', 0, 2, '远景', '推镜', '暴雨天台全貌入画，少女撑透明伞站在边缘，霓虹在积水里碎成光斑。'),
          beat(
            'acg-s1-b2',
            2,
            4,
            '中景',
            '跟拍',
            '镜头推近到少女侧脸与伞骨，雨水顺着透明伞沿滑落。',
            '女主轻声说“如果记忆也会下雨，我想它永远不会停。”，口型与台词同步',
          ),
          beat('acg-s1-b3', 4, 6, '近景', '固定', '少女抬眼望向雨幕，伞面停在画面上三分之一，霓虹倒影仍在脚下晃动。'),
        ],
      }),
      exampleShot(ACG_STYLE, {
        id: 'acg-s2',
        order: 1,
        scale: '中景',
        cameraMove: '摇镜',
        durationSec: 8,
        sceneDescription: '少女从口袋里掏出一封泛光的电子信，信封上浮现全息樱花纹路。（示例数据）',
        imagePrompt:
          '分镜画面，中景，少女从口袋里掏出一封泛光的电子信，信封上浮现全息樱花纹路，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）',
        imagePromptEn:
          'anime medium shot, holographic letter with cherry blossom patterns, soft rim light, emotional atmosphere --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深)',
        subtitle: '2-7s: 女主轻声说“这是……他临走前留下的最后一条消息。”，口型与台词同步',
        audio: '雨声压低，信纸展开的细碎电流声',
        beats: [
          beat('acg-s2-b1', 0, 3, '中景', '摇镜', '镜头从雨中的城市灯火摇到少女胸口，她把手伸进外套口袋。'),
          beat(
            'acg-s2-b2',
            3,
            6,
            '近景',
            '推镜',
            '少女抽出泛光电子信，信封表面浮起全息樱花纹路。',
            '女主轻声说“这是……他临走前留下的最后一条消息。”，口型与台词同步',
          ),
          beat('acg-s2-b3', 6, 8, '特写', '固定', '指尖停在信封封口，樱花纹路轻轻闪了一下。'),
        ],
      }),
      exampleShot(ACG_STYLE, {
        id: 'acg-s3',
        order: 2,
        scale: '特写',
        cameraMove: '固定',
        durationSec: 5,
        sceneDescription: '特写：少女瞳孔中倒映信笺文字，眼角一滴雨水滑落。（示例数据）',
        imagePrompt:
          '分镜画面，特写，特写：少女瞳孔中倒映信笺文字，眼角一滴雨水滑落，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）',
        imagePromptEn:
          'extreme close-up anime eye, text reflection in iris, single tear mixed with raindrop, dramatic lighting --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深)',
        subtitle: '1-4s: 女主轻声说“别为我回头。”，口型与台词同步',
        audio: '雨滴落在睫毛上的近景水声',
        beats: [
          beat('acg-s3-b1', 0, 2, '特写', '固定', '少女瞳孔里倒映信笺滚动的文字，睫毛上挂着细雨。'),
          beat(
            'acg-s3-b2',
            2,
            5,
            '特写',
            '推镜',
            '一滴雨水从眼角滑落，与泪痕混在一起。',
            '女主轻声说“别为我回头。”，口型与台词同步',
          ),
        ],
      }),
      exampleShot(ACG_STYLE, {
        id: 'acg-s4',
        order: 3,
        scale: '全景',
        cameraMove: '升降',
        durationSec: 10,
        sceneDescription: '信件化作光粒升空，少女向后退一步，伞面转出星屑轨迹，镜头缓缓升起俯瞰整座城市。（示例数据）',
        imagePrompt:
          '分镜画面，全景，信件化作光粒升空，少女向后退一步，伞面转出星屑轨迹，镜头缓缓升起俯瞰整座城市，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）',
        imagePromptEn:
          'anime wide aerial, letter dissolving into light particles, girl stepping back, starry umbrella trail, epic cityscape --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深)',
        subtitle: '2-9s: 女主轻声说“再见，我的共犯。”，口型与台词同步',
        audio: '光粒上升的细碎铃声，雨势渐缓',
        beats: [
          beat('acg-s4-b1', 0, 3, '全景', '升降', '信件在少女掌心化作光粒升起，她向后退开一步。'),
          beat(
            'acg-s4-b2',
            3,
            7,
            '中景',
            '环绕',
            '伞面转出一圈星屑轨迹，光粒绕着少女肩头盘旋。',
            '女主轻声说“再见，我的共犯。”，口型与台词同步',
          ),
          beat('acg-s4-b3', 7, 10, '远景', '升降', '镜头升起俯瞰整座雨夜城市，天台上只剩伞与光粒。'),
        ],
      }),
      exampleShot(ACG_STYLE, {
        id: 'acg-s5',
        order: 4,
        scale: '远景',
        cameraMove: '拉镜',
        durationSec: 16,
        sceneDescription: '城市灯火渐远，画面落版：标题字样与制作名单在雨幕中淡入。（示例数据）',
        imagePrompt:
          '分镜画面，远景，城市灯火渐远，画面落版：标题字样与制作名单在雨幕中淡入，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（日系赛璐璐 · 霓虹雨雾 · 电影级景深）',
        imagePromptEn:
          'cinematic end card, anime title typography in rain mist, minimalist credits layout, cool blue tones --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (日系赛璐璐 · 霓虹雨雾 · 电影级景深)',
        subtitle: '2-15s: 无台词，仅环境音',
        audio: '雨声拉远，雨滴落在天台积水里',
        beats: [
          beat('acg-s5-b1', 0, 6, '远景', '拉镜', '城市灯火逐渐退远，雨幕把天台轮廓洗成剪影。', '无台词，仅环境音'),
          beat('acg-s5-b2', 6, 11, '大远景', '固定', '标题字样在雨雾中淡入，字距保持可读。'),
          beat('acg-s5-b3', 11, 16, '远景', '固定', '制作名单在雨幕中依次浮现，画面停在落版安全区。'),
        ],
      }),
    ],
  },
  {
    id: 'idea-mv-002',
    title: 'SYNTH CORE · 赛博都市 AI MV',
    tags: ['MV', '短视频'],
    visualStyle: MV_STYLE,
    targetDurationSec: 60,
    createdAt: '2026-12-05T14:30:00.000Z',
    isExample: true,
    shots: [
      exampleShot(MV_STYLE, {
        id: 'mv-s1',
        order: 0,
        scale: '大远景',
        cameraMove: '移镜',
        durationSec: 8,
        sceneDescription: '俯瞰层叠的赛博摩天楼，全息广告牌闪烁「SYNTH CORE」字样，无人机穿梭。（示例数据）',
        imagePrompt:
          '分镜画面，大远景，俯瞰层叠的赛博摩天楼，全息广告牌闪烁「SYNTH CORE」字样，无人机穿梭，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）',
        imagePromptEn:
          'cyberpunk megacity aerial, stacked skyscrapers, holographic SYNTH CORE billboard, drone trails, teal-magenta palette --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹)',
        subtitle: '2-7s: 无台词，仅环境音',
        audio: '广告牌电流噼啪，无人机掠过的风声',
        beats: [
          beat('mv-s1-b1', 0, 3, '大远景', '移镜', '镜头横移掠过层叠摩天楼，全息广告牌亮起「SYNTH CORE」。', '无台词，仅环境音'),
          beat('mv-s1-b2', 3, 6, '远景', '推镜', '无人机从楼缝穿出，广告牌故障闪烁两次。'),
          beat('mv-s1-b3', 6, 8, '全景', '固定', '城市天际线停住，SYNTH CORE 字样保持在画面中心。'),
        ],
      }),
      exampleShot(MV_STYLE, {
        id: 'mv-s2',
        order: 1,
        scale: '中景',
        cameraMove: '跟镜',
        durationSec: 12,
        sceneDescription: 'AI 歌者走在雨巷镜面地面，身体由粒子与线框交替构成，脚步激起数字涟漪。（示例数据）',
        imagePrompt:
          '分镜画面，中景，AI 歌者走在雨巷镜面地面，身体由粒子与线框交替构成，脚步激起数字涟漪，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）',
        imagePromptEn:
          'cyberpunk AI singer, wireframe-to-solid glitch body, reflective wet alley, neon signs, music video framing --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹)',
        subtitle: '2-11s: AI 歌者轻声说“我在数据里重生，在节拍里失明。”，口型与台词同步',
        audio: '脚步激起电子涟漪，雨巷积水声',
        beats: [
          beat('mv-s2-b1', 0, 4, '中景', '跟拍', 'AI 歌者走进雨巷，镜面地面映出线框身体，脚步激起数字涟漪。'),
          beat(
            'mv-s2-b2',
            4,
            8,
            '近景',
            '跟拍',
            '歌者身体在粒子与实体之间切换，霓虹招牌从肩后掠过。',
            'AI 歌者轻声说“我在数据里重生，在节拍里失明。”，口型与台词同步',
          ),
          beat('mv-s2-b3', 8, 12, '全景', '拉镜', '歌者停在巷心，涟漪向外扩散到两侧积水。'),
        ],
      }),
      exampleShot(MV_STYLE, {
        id: 'mv-s3',
        order: 2,
        scale: '特写',
        cameraMove: '环绕',
        durationSec: 10,
        sceneDescription: '环绕特写：歌者口型与合成器波形叠化，唇边溢出 RGB 噪点。（示例数据）',
        imagePrompt:
          '分镜画面，特写，环绕特写：歌者口型与合成器波形叠化，唇边溢出 RGB 噪点，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）',
        imagePromptEn:
          'close-up cyber singer lips, audio waveform overlay, RGB noise particles, chrome micro details --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹)',
        subtitle: '2-9s: AI 歌者轻声说“Core · Core · 烧穿夜的寂静”，口型与台词同步',
        audio: '唇边电流噼啪与近景呼吸声',
        beats: [
          beat('mv-s3-b1', 0, 3, '特写', '环绕', '镜头绕到歌者唇边，合成器波形叠在口型上。'),
          beat(
            'mv-s3-b2',
            3,
            7,
            '特写',
            '固定',
            '唇边溢出 RGB 噪点，每一个音节都带动波形起伏。',
            'AI 歌者轻声说“Core · Core · 烧穿夜的寂静”，口型与台词同步',
          ),
          beat('mv-s3-b3', 7, 10, '近景', '拉镜', '镜头退到半张脸，噪点渐渐收束回皮肤纹理。'),
        ],
      }),
      exampleShot(MV_STYLE, {
        id: 'mv-s4',
        order: 3,
        scale: '全景',
        cameraMove: '推镜',
        durationSec: 15,
        sceneDescription: '巷口爆发全息演唱会场景，人群是低多边形虚影，主唱升上悬浮舞台。（示例数据）',
        imagePrompt:
          '分镜画面，全景，巷口爆发全息演唱会场景，人群是低多边形虚影，主唱升上悬浮舞台，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）',
        imagePromptEn:
          'holographic concert in cyber alley, low-poly crowd silhouettes, floating stage, laser arrays --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹)',
        subtitle: '2-14s: AI 歌者轻声说“把孤独编译成狂欢。”，口型与台词同步',
        audio: '激光扫过的电流声与人群脚步',
        beats: [
          beat('mv-s4-b1', 0, 5, '全景', '推镜', '巷口炸开全息舞台，低多边形人群虚影从地面升起。'),
          beat(
            'mv-s4-b2',
            5,
            10,
            '中景',
            '升降',
            '主唱升上悬浮舞台，激光阵列跟着副歌扫过人群。',
            'AI 歌者轻声说“把孤独编译成狂欢。”，口型与台词同步',
          ),
          beat('mv-s4-b3', 10, 15, '远景', '环绕', '镜头绕过舞台一周，全息人群在最高点同时抬手。'),
        ],
      }),
      exampleShot(MV_STYLE, {
        id: 'mv-s5',
        order: 4,
        scale: '远景',
        cameraMove: '拉镜',
        durationSec: 15,
        sceneDescription: '镜头拉远，城市变暗只剩 SYNTH CORE 徽标微弱闪烁，MV 落版。（示例数据）',
        imagePrompt:
          '分镜画面，远景，镜头拉远，城市变暗只剩 SYNTH CORE 徽标微弱闪烁，MV 落版，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（赛博朋克 · 故障艺术 · 高对比霓虹）',
        imagePromptEn:
          'dark cyber city pullback, lone glowing SYNTH CORE logo, minimalist end frame, film grain --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (赛博朋克 · 故障艺术 · 高对比霓虹)',
        subtitle: '2-14s: 无台词，仅环境音',
        audio: '灯光熄灭的电流声，城市底噪退去',
        beats: [
          beat('mv-s5-b1', 0, 6, '远景', '拉镜', '演唱会灯光一层层熄灭，镜头从舞台拉回整座城市。', '无台词，仅环境音'),
          beat('mv-s5-b2', 6, 11, '大远景', '固定', '楼宇陷入黑暗，只剩 SYNTH CORE 徽标微弱闪烁。'),
          beat('mv-s5-b3', 11, 15, '远景', '固定', '徽标停在画面中央，MV 落版保持可读。'),
        ],
      }),
    ],
  },
  {
    id: 'idea-product-003',
    title: '雾光耳机 · 30 秒概念广告',
    tags: ['短视频'],
    visualStyle: PRODUCT_STYLE,
    targetDurationSec: 30,
    createdAt: '2026-12-10T09:00:00.000Z',
    isExample: true,
    shots: [
      exampleShot(PRODUCT_STYLE, {
        id: 'prd-s1',
        order: 0,
        scale: '特写',
        cameraMove: '推镜',
        durationSec: 4,
        sceneDescription: '纯白背景中，雾光耳机从一团柔雾中浮现，表面磨砂材质微泛珍珠光泽。（示例数据）',
        imagePrompt:
          '分镜画面，特写，纯白背景中，雾光耳机从一团柔雾中浮现，表面磨砂材质微泛珍珠光泽，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）',
        imagePromptEn:
          '3D product hero, MistGlow wireless earbuds emerging from soft fog, matte pearl finish, studio lighting, minimal --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白)',
        subtitle: '1-3s: 旁白轻声说“听见雾里的清晰。”，口型与台词同步',
        audio: '柔雾散开的气声与细小电流',
        beats: [
          beat('prd-s1-b1', 0, 2, '特写', '推镜', '纯白背景里一团柔雾聚拢，雾光耳机轮廓开始显形。'),
          beat(
            'prd-s1-b2',
            2,
            4,
            '特写',
            '固定',
            '耳机完全浮出雾面，磨砂表面泛起珍珠光泽。',
            '旁白轻声说“听见雾里的清晰。”，口型与台词同步',
          ),
        ],
      }),
      exampleShot(PRODUCT_STYLE, {
        id: 'prd-s2',
        order: 1,
        scale: '近景',
        cameraMove: '移镜',
        durationSec: 6,
        sceneDescription: '侧向滑轨拍摄耳机仓缓缓打开，内部 LED 呼吸灯亮起淡青色。（示例数据）',
        imagePrompt:
          '分镜画面，近景，侧向滑轨拍摄耳机仓缓缓打开，内部 LED 呼吸灯亮起淡青色，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）',
        imagePromptEn:
          '3D close case opening, cyan breathing LED, blind-box toy aesthetic, satisfying mechanical detail --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白)',
        subtitle: '2-5s: 旁白轻声说“一键收纳，随身剧场。”，口型与台词同步',
        audio: '仓盖弹开的轻响与呼吸灯电流声',
        beats: [
          beat('prd-s2-b1', 0, 2, '近景', '移镜', '滑轨从耳机仓侧面移过，仓盖缝隙先亮起一线淡青光。'),
          beat(
            'prd-s2-b2',
            2,
            4,
            '特写',
            '固定',
            '仓盖缓缓打开，内部 LED 呼吸灯亮起淡青色。',
            '旁白轻声说“一键收纳，随身剧场。”，口型与台词同步',
          ),
          beat('prd-s2-b3', 4, 6, '近景', '推镜', '镜头停在打开的仓内，两只耳机整齐卡在槽位里。'),
        ],
      }),
      exampleShot(PRODUCT_STYLE, {
        id: 'prd-s3',
        order: 2,
        scale: '中景',
        cameraMove: '固定',
        durationSec: 8,
        sceneDescription: '风格化 3D 角色佩戴耳机闭目微笑，周围漂浮抽象音波几何体。（示例数据）',
        imagePrompt:
          '分镜画面，中景，风格化 3D 角色佩戴耳机闭目微笑，周围漂浮抽象音波几何体，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）',
        imagePromptEn:
          'stylized 3D character wearing earbuds, eyes closed, floating geometric sound waves, pastel gradient backdrop --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白)',
        subtitle: '2-7s: 旁白轻声说“降噪，也是降噪生活。”，口型与台词同步',
        audio: '环境噪声退去，只留轻微呼吸声',
        beats: [
          beat('prd-s3-b1', 0, 3, '中景', '固定', '风格化 3D 角色戴上耳机，周围抽象音波几何体开始缓慢漂浮。'),
          beat(
            'prd-s3-b2',
            3,
            6,
            '近景',
            '推镜',
            '角色闭目微笑，音波几何体随呼吸轻轻起伏。',
            '旁白轻声说“降噪，也是降噪生活。”，口型与台词同步',
          ),
          beat('prd-s3-b3', 6, 8, '中景', '固定', '角色保持微笑，背景噪声几何体淡出画面。'),
        ],
      }),
      exampleShot(PRODUCT_STYLE, {
        id: 'prd-s4',
        order: 3,
        scale: '全景',
        cameraMove: '环绕',
        durationSec: 7,
        sceneDescription: '360° 环绕产品全家福：耳机、充电仓、三种替换耳塞整齐陈列。（示例数据）',
        imagePrompt:
          '分镜画面，全景，360° 环绕产品全家福：耳机、充电仓、三种替换耳塞整齐陈列，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）',
        imagePromptEn:
          '3D knolling layout, earbuds case and eartips, turntable product shot, soft shadows --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白)',
        subtitle: '2-6s: 无台词，仅环境音',
        audio: '转台轻转与干净棚拍底噪',
        beats: [
          beat('prd-s4-b1', 0, 3, '全景', '环绕', '镜头绕过产品全家福，耳机、充电仓和三种耳塞依次入画。', '无台词，仅环境音'),
          beat('prd-s4-b2', 3, 5, '中景', '固定', '镜头停在充电仓正面，logo 压印清晰可读。'),
          beat('prd-s4-b3', 5, 7, '全景', '环绕', '继续绕回起始角度，整套产品保持整齐陈列。'),
        ],
      }),
      exampleShot(PRODUCT_STYLE, {
        id: 'prd-s5',
        order: 4,
        scale: '远景',
        cameraMove: '拉镜',
        durationSec: 5,
        sceneDescription: '画面拉远露出 slogan 与二维码占位，背景渐变为品牌雾蓝色。（示例数据）',
        imagePrompt:
          '分镜画面，远景，画面拉远露出 slogan 与二维码占位，背景渐变为品牌雾蓝色，电影感构图，高细节 --ar 16:9。人物外观严格参考人物参考图，保持角色外形前后一致，画面风格与色调严格参考画风参考图（3D 盲盒质感 · 柔光棚拍 · 极简留白）',
        imagePromptEn:
          'minimal end card, MistGlow slogan typography, placeholder QR block, mist blue gradient --ar 16:9. character appearance strictly follows the character reference image and stays consistent; visual style and color tone strictly follow the style reference image (3D 盲盒质感 · 柔光棚拍 · 极简留白)',
        subtitle: '1-4s: 旁白轻声说“雾光 · 即将发声”，口型与台词同步',
        audio: '品牌提示音与产品轻放声',
        beats: [
          beat('prd-s5-b1', 0, 2, '中景', '拉镜', '产品从画面中心退开，背景开始过渡到品牌雾蓝色。'),
          beat(
            'prd-s5-b2',
            2,
            5,
            '远景',
            '固定',
            'slogan 与二维码占位完整露出，落版停在平台安全区。',
            '旁白轻声说“雾光 · 即将发声”，口型与台词同步',
          ),
        ],
      }),
    ],
  },
]

export const MOCK_IDEAS: Idea[] = RAW_IDEAS

export const STORAGE_KEY = 'aigc-storyboard-v1'
export const SELECTED_KEY = 'aigc-storyboard-selected-v1'
