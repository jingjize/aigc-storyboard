# AIGC 点子与分镜脚本工作台

纸质分镜本风格的创作者工作台：把零散灵感拆成可编辑分镜表，支持风格模板、时间轴节奏预览、Markdown / JSON 导出，以及可供 Agent 调用的标准 MCP Server。开发模式下可通过 OpenAI 兼容协议接入真实 LLM 分镜生成与真实分镜生图；未配置 Key 或静态无后端时，自动回退到本地模拟逻辑。

技术栈：Vite + React + TypeScript + Tailwind CSS。界面保持米纸底、墨色字、朱砂强调色与宋体标题；分镜 16:9 预览框保持暗色，便于看构图。

## 本地启动

```bash
npm install
npm run dev
```

浏览器打开终端提示的本地地址（默认 `http://localhost:5173`）。

开发模式下，网页会通过 `/api/store` 与项目根目录 `.storyboard-data.json` 双向同步。可用环境变量 `STORYBOARD_DATA_PATH` 指定共享文件路径。静态打包且没有该接口时，会静默回退到浏览器 `localStorage`。

分镜图片默认落盘到与数据文件同级的 `.storyboard-assets/`（默认即项目根目录），可用 `STORYBOARD_ASSETS_DIR` 覆盖。文件按 `.storyboard-assets/<ideaId>/<shotId>-<短哈希>.<png|jpg|webp|gif>` 组织，方便直接在文件夹里取原图。该目录已加入 `.gitignore`。开发服务器提供 `GET /api/assets/...` 读取图片，以及 `POST /api/assets` 上传参考图。读取或写入共享 JSON 时，会把旧的 `data:image/(png|jpeg|jpg|webp|gif);base64,...` 自动迁出为独立文件，并把字段替换为 `/api/assets/...`；本地轻量模拟示意 SVG 保持原样。

侧栏「重置示例数据」可恢复三条预置中文点子；「同步刷新」可立即拉取 Agent / MCP 写入的最新数据。

## 真实 LLM / 生图接入

顶栏「模型设置」把 LLM 分镜生成与分镜生图拆成两张独立卡片：各自有快捷预设、保存配置和连通性测试，互不覆盖。LLM 预设为 OpenAI、DeepSeek、硅基流动、OpenRouter；生图预设为 OpenAI、硅基流动 FLUX、OpenRouter、WaveSpeedAI · z-image/turbo、WaveSpeedAI · Seedream 5.5。任意兼容下列协议的服务都可以接入：

- 分镜生成：`POST {baseUrl}/chat/completions`
- 分镜生图（默认）：`POST {baseUrl}/images/generations`
- 分镜生图（WaveSpeedAI v3）：`POST {baseUrl}/{model}` 提交任务，再轮询 `predictions/{id}/result`
- 分镜生图（Seedream 5.5 参考图）：勾选附带参考图时改走 `POST {baseUrl}/bytedance/seedream-v5.5/edit`

浏览器不直接持有 Key。开发服务器提供同源代理：

- `GET/PUT /api/ai/config`
- `POST /api/ai/test`
- `POST /api/ai/complete-synopsis`
- `POST /api/ai/plan-storyboard`
- `POST /api/ai/generate-storyboard`
- `POST /api/ai/refine-shot`
- `POST /api/ai/refine-storyboard`
- `POST /api/ai/generate-image`
- `GET /api/assets/...` / `POST /api/assets`

页面保存的配置写入项目根目录 `.storyboard-ai-config.json`（已加入 `.gitignore`）。`PUT /api/ai/config` 支持只传 `{ llm }` 或只传 `{ image }` 的局部更新，另一侧已保存的配置和 API Key 会完整保留。`GET /api/ai/config` 只返回脱敏后的 Key 状态。也可先复制 `.env.example` 为 `.env`，用环境变量提供默认值：

- `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`
- `IMAGE_PROVIDER`（`openai` 或 `wavespeed`） / `IMAGE_BASE_URL` / `IMAGE_API_KEY` / `IMAGE_MODEL`

新建点子改为两步：第 1 步可上传一张或多张人物参考图并指定角色名，也可上传一张场景参考图并填写场景说明；点击角色胶囊把名字插入梗概。也可先写一句话灵感或留空，调用 `POST /api/ai/complete-synopsis` 结合参考图补全故事梗概。已配置真实 LLM 且存在人物或场景参考图时，会把本地 `/api/assets/...` 转成 Base64 data URL，按多模态 `image_url` 发给模型；若模型不支持视觉输入，自动降级为角色与场景设定文本模式并给出轻提示。随后填写镜数与目标时长，调用 `POST /api/ai/plan-storyboard` 获取分镜规划；确认或微调逐镜大纲后，再调用 `POST /api/ai/generate-storyboard` 按选定镜数和总时长生成完整脚本，并使用指定角色名。保存后，上传的人物参考图会绑定到新点子（兼容 `characterRefImage` 主图，并写入 `characterRefs` 多角色卡），场景参考图和场景说明会写入点子的 `sceneRef`。LLM 返回的 JSON 会先去掉 `<think>` 与 Markdown 围栏，再按括号配对提取并修复常见语法问题；若上游不支持 `response_format` 会自动去掉后重试，解析失败时再自动做 1 次 JSON 修复。输出被截断时会明确提示 `finish_reason=length`。已配置 LLM 则走真实模型；未配置 Key 时，规划与单镜完善返回结构化本地模拟建议。生成后**不会自动全量生图**。已保存镜头可在卡片上使用「AI 修改本镜」，调用 `POST /api/ai/refine-shot` 按指令和范围（全部联动 / 仅改生视频 Prompt / 仅改首帧生图 Prompt）更新当前镜头并保留预览图，也可撤销上次修改。分镜画板顶部还可使用「AI 统一修改全片」，调用 `POST /api/ai/refine-storyboard` 用一条全局指令同步改写全部镜头，并支持整片撤销。在分镜卡片 16:9 预览框中按需点击「生成分镜图」，生图接口使用当前显示语言的有效提示词。预览会区分「AI 生成」与「本地模拟示意」；失败时展示状态码和原因，可重试或改用本地示意。生图接口若返回 `url` 或 `b64_json`，由服务端拉取/解码后写入 `.storyboard-assets/`，并返回 `/api/assets/...`，避免把高清图塞进 JSON 与 `localStorage`。手动上传或粘贴参考图在开发模式下也会先落盘；静态无后端时继续回退 Base64，保证离线可用。

选用 WaveSpeedAI 时，默认 Base URL 为 `https://api.wavespeed.ai/api/v3`。`wavespeed-ai/z-image/turbo` 等模型提交 `{ prompt, size: "1280*720" }` 以适配 16:9 预览框。`bytedance/seedream-v5.5`（以及同类 `bytedance/seedream-v5*`）提交 `{ prompt, aspect_ratio: "16:9", resolution: "1k", output_format: "png" }`，不传 `size`。若当前点子配置了人物/场景/风格参考图且勾选「生图时附带参考图」，或勾选了「参考上一镜」，Seedream 5.5 / 5.0 Pro 会改请求 `POST {baseUrl}/bytedance/seedream-v5.5/edit`（模型已以 `/edit` 结尾则不重复拼接），并把本地 `/api/assets/...` 参考图转成 data URL 放入 `images`，同时显式传 `aspect_ratio: "16:9"`。未配置参考图或未勾选附带时，仍走纯文生图。OpenAI 兼容生图和 `z-image/turbo` 不支持参考图输入，会继续纯文生图并提示切换 Seedream 5.5。提交任务不会自动重试，避免重复计费；结果轮询仅对瞬态网络错误、429 和 5xx 重试，完成后由服务端拉取并写入 `.storyboard-assets/`。WaveSpeedAI 的「测试连通性」只做配置校验和非计费 GET 探测，不会发起真实生图 POST。

未配置 Key、或静态打包没有上述代理时，分镜与示意帧继续走原来的本地模拟逻辑，不影响离线编辑、`.storyboard-data.json` 同步和 stdio MCP Server。

## MCP 构建与 Cursor 配置

```bash
npm run build:mcp
```

编译产物为 `dist-mcp/server.js`，可用 Node 18+ 直接运行：

```bash
node dist-mcp/server.js
```

Cursor / Claude Desktop 配置示例：

```json
{
  "mcpServers": {
    "aigc-storyboard": {
      "command": "node",
      "args": ["<项目绝对路径>/dist-mcp/server.js"],
      "env": {
        "STORYBOARD_DATA_PATH": "<项目绝对路径>/.storyboard-data.json"
      }
    }
  }
}
```

网页顶栏「MCP 接入」可复制当前项目的实际配置。MCP 与网页共用同一份 JSON 文件，因此 Agent 新建的点子在工作台同步后即可打开编辑。

stdio Server 提供 11 个工具：`list_ideas`、`get_idea`、`create_idea`、`update_idea`、`update_shot`、`add_shot`、`delete_shot`、`list_templates`、`apply_template`、`save_custom_template`、`export_storyboard`；并注册资源 `storyboard://ideas`、`storyboard://templates`。MCP 新建点子仍使用本地模拟分镜，避免在无 Key 环境下破坏原有 Agent 流程。`create_idea` / `update_idea` 的人物参考图继续兼容 `label`，也可传入 `name` 与 `note`。

## 测试

MCP 端到端测试（会写入并校验共享 JSON）：

```bash
npm run build:mcp
npm run test:mcp
```

AI 真实链路测试（启动本地 Mock Server 与开发服务，覆盖 markdown fence、中英双语分镜 Prompt、精确台词与 `0-Xs` 时间段、`complete-synopsis` 多模态构造 / 非视觉模型自动降级 / mock 补全、带指定人物的 `plan-storyboard` / 按方案生成 / `refine-shot` 的 mock LLM 与本地模拟回退、保存点子时人物参考图落盘与 Seedream 生图透传、`b64_json` / `url` 生图落盘、`POST /api/assets` 上传、旧 Base64 自动迁移、路径穿越拒绝、只保存 LLM 或只保存生图时另一侧配置与 Key 完整保留、WaveSpeedAI v3 异步轮询、Seedream 5.5 的 `aspect_ratio` 请求体、Seedream 5.5 带本地参考图走 `/edit`、401/500 报错和未配置回退）：

```bash
npm run test:ai
```

浏览器走查（需先启动开发服务，并已构建 MCP）：

```bash
npm run build:mcp
npm run dev -- --host 127.0.0.1 --port 5173
BASE_URL=http://127.0.0.1:5173 npm run walkthrough
```

真实 AI 浏览器走查（脚本会拉起 Mock OpenAI Server；需先启动开发服务）：

```bash
npm run dev -- --host 127.0.0.1 --port 5173
BASE_URL=http://127.0.0.1:5173 npm run walkthrough:ai
```

`scripts/walkthrough.mjs` 会通过 stdio MCP 写入一条点子，再在页面上确认同步、模板展示和「MCP 接入」弹窗。`scripts/walkthrough-ai.mjs` 会配置模型、测试连通性、走真实分镜生成与单镜生图。截图与录屏默认写到 `/opt/cursor/artifacts`。

## 构建

```bash
npm run build
npm run preview
```

`npm run build` 会先做 TypeScript 类型检查，再产出前端静态资源。`vite preview` 没有开发代理，因此预览静态包时会回退本地模拟。

## 功能概览

- 左侧灵感库：标签筛选、关键词搜索、三条完整中文示例点子
- 新建点子：两步式 AI 分镜规划。第 1 步可上传人物参考图、指定角色名，也可上传场景参考图并填写场景说明，再用 AI 结合参考图补全故事梗概；保存后场景参考图会自动绑定到新点子；再选择镜数/时长（均可从 1 开始），查看并微调 AI 建议后再生成完整分镜；分镜建议可逐镜规定台词与时长，台词超长会提示并支持按语速拉长，生成时锁定已确认的台词和秒数，并在生视频 Prompt 中要求说完再切画面。不自动全量生图
- 模板库：内置赛璐珞卡通动画、3D 写实、毛绒玩偶、Live2D、水彩绘本、赛博霓虹 MV、实拍+2D破次元，可套用到当前点子或保存自定义模板；套用时用 `【模板风格】…【/模板风格】` 原地替换 Prompt 关键词。旧数据加载时会按 id 自动补齐缺失的内置模板，并保留自定义模板与全部点子
- 分镜画板：默认「单镜聚焦」，顶部固定切换条提供上一镜 / 下一镜、镜号点选和「全部平铺」；按钮位置不随镜头内容高度变化。键盘 `←` / `→` 可切镜。每个镜头卡片以「AI 生视频 Prompt」为主区，下方编辑多段时间节拍 `beats`；画面描述、首帧生图 Prompt、台词汇总和音效收在默认折叠的辅助区。左侧 16:9 预览和灯箱保持不变；每镜可「AI 修改本镜」并撤销上次修改
- 视频提示词规范：每个镜头默认显示中文 `imagePrompt` / `videoPrompt`，并保存对应英文 `imagePromptEn` / `videoPromptEn`。画板顶部和镜头主区都可切换「中文 / EN」。`videoPrompt` 按时间段换行书写：第 1 行人物/画风参考（若已设置场景参考图则追加场景参考说明），已上传的参考图按人物、画风、场景连续标注 `@image 1`、`@image 2`、`@image 3`，未上传的不占号；随后每段一行 `0-3s｜全景｜推镜：……`，尾行默认写「无 BGM，保留音效：……」。有台词时写清谁说话和精确原话，无台词标注「无台词，仅环境音」。只有用户明确要求 BGM/配乐时才写入配乐。旧镜头没有 `beats` 时会自动派生；「从时间段合成」可按当前节拍重写 Prompt，手动改过的 Prompt 不会被静默覆盖
- 参考图设定：每个点子可保存最多 8 张人物参考图、1 张场景参考图和 1 张画面风格参考图，开发模式独立落盘；勾选后 Seedream 5.5 生图会带入参考图。第 2 镜起可勾选「参考上一镜」，把上一镜预览图一并作为连续性参考
- 画面预览：构图占位、本地上传/粘贴参考图、按需真实生图或本地模拟示意帧
- 时间轴预览：固定行高缩略图条按时长比例展示节奏，列表行展示画面描述、旁白/音效摘要与起止时间，点击跳转镜头
- 导出：Markdown 分镜表与精简 JSON 下载
- MCP：stdio Server 提供点子、镜头、模板与导出工具，并与网页共享本地 JSON 数据；点子级场景参考图和镜头「参考上一镜」字段可读写并随 JSON 导出
- 模型设置：LLM 分镜生成与分镜生图独立预设、独立保存与连通性测试、WaveSpeedAI v3 异步生图（含 Seedream 5.5）与本地模拟回退

> 示例数据仅用于演示，非真实客户或生产内容。
