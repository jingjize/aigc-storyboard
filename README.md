# AIGC 点子与分镜脚本工作台

纸质分镜本风格的创作者工作台：把零散灵感拆成可编辑分镜表，支持风格模板、时间轴节奏预览、Markdown / JSON 导出，以及可供 Agent 调用的标准 MCP Server。分镜由本地模拟逻辑生成，**尚未接入真实生图 / LLM API**。

技术栈：Vite + React + TypeScript + Tailwind CSS。界面保持米纸底、墨色字、朱砂强调色与宋体标题；分镜 16:9 预览框保持暗色，便于看构图。

## 本地启动

```bash
npm install
npm run dev
```

浏览器打开终端提示的本地地址（默认 `http://localhost:5173`）。

开发模式下，网页会通过 `/api/store` 与项目根目录 `.storyboard-data.json` 双向同步。可用环境变量 `STORYBOARD_DATA_PATH` 指定共享文件路径。静态打包且没有该接口时，会静默回退到浏览器 `localStorage`。

侧栏「重置示例数据」可恢复三条预置中文点子；「同步刷新」可立即拉取 Agent / MCP 写入的最新数据。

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

stdio Server 提供 10 个工具：`list_ideas`、`get_idea`、`create_idea`、`update_shot`、`add_shot`、`delete_shot`、`list_templates`、`apply_template`、`save_custom_template`、`export_storyboard`；并注册资源 `storyboard://ideas`、`storyboard://templates`。

## 测试

MCP 端到端测试（会写入并校验共享 JSON）：

```bash
npm run build:mcp
npm run test:mcp
```

浏览器走查（需先启动开发服务，并已构建 MCP）：

```bash
npm run build:mcp
npm run dev -- --host 127.0.0.1 --port 5173
BASE_URL=http://127.0.0.1:5173 npm run walkthrough
```

`scripts/walkthrough.mjs` 会通过 stdio MCP 写入一条点子，再在页面上确认同步、模板展示和「MCP 接入」弹窗。截图与录屏默认写到 `/opt/cursor/artifacts`。

## 构建

```bash
npm run build
npm run preview
```

`npm run build` 会先做 TypeScript 类型检查，再产出前端静态资源。

## 功能概览

- 左侧灵感库：标签筛选、关键词搜索、三条完整中文示例点子
- 新建点子：可先选风格模板，再本地模拟生成 4–6 镜分镜（不自动全量生图）
- 模板库：内置赛璐珞卡通动画、3D 写实、毛绒玩偶、Live2D、水彩绘本、赛博霓虹 MV，可套用到当前点子或保存自定义模板；套用时用 `【模板风格】…【/模板风格】` 原地替换 Prompt 关键词
- 分镜画板：16:9 画面预览、景别、运镜、时长、画面、生图/生视频 Prompt、字幕
- 画面预览：构图占位、本地上传/粘贴参考图、按需生成本地模拟示意帧（未接生图 API）
- 时间轴预览：固定行高缩略图条，按时长比例展示节奏，点击跳转镜头
- 导出：Markdown 分镜表与精简 JSON 下载
- MCP：stdio Server 提供点子、镜头、模板与导出工具，并与网页共享本地 JSON 数据

> 示例数据仅用于演示，非真实客户或生产内容。
