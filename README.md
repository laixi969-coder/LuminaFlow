# LuminaFlow — Local-First AI Visual Canvas & Multi-Provider Studio

面向电商视觉与商业短片团队的本地优先 AI 节点画布与 Skill 创作平台。无需后端数据库，克隆到本地 `npm run dev` 即可直接运行（默认本地 Demo 预览模式），在界面右上角 **「API 配置」** 中填入密钥即可无缝切换为真实生产生成。

## 核心能力

- **AI 无限节点画布（`@xyflow/react`）**：内置 9 种节点（`文字`、`图片`、`视频`、`音频`、`脚本`、`影片合成`、`图片编辑台`、`导演台`、`素材上传`），支持自由连线、上游上下文自动汇总注入、防环拓扑自动排版（整理版面）、小地图、网格吸附与右侧可拖拽 AI 编排助手。
- **渐进式 Skill 技能引擎**：内置 12 大分类 + 26 个视觉与电商技能（含正向触发、负向排除边界与成本护栏），支持 `/` 快捷唤起与自定义新建技能。
- **18 个垂直视觉应用工作台**：包含 **三光源球面布光（灯光控制）**、**3D 导演台取景视口**、**专属模特资产锁定**、**批量变量生图（`{变体A|变体B}`）** 等统一三栏工作台。
- **工作台 7 大分区**：商品档案（SPU/SKU）、画布项目、异步任务队列、团队工作流、素材库、品牌套件（色板/字体/固定模特/禁忌项自动注入）与回收站。
- **四大真实生图/生视频协议适配层**：
  - **可灵 Kling 官方**：原生 Node `HS256 JWT`（AK/SK 签名）+ `/v1/images/generations` & `/v1/videos/{text2video,image2video}` + 异步轮询
  - **即梦（火山方舟 Ark）**：Seedream 5.0/4.0 同步生图 + Seedance 2.0/1.5 `/contents/generations/tasks` 异步视频任务轮询
  - **Fal.ai 队列**：`queue.fal.run`（`Authorization: Key`）托管 FLUX.2 Pro / Imagen 4 / Kling V3 / Veo 3 / Wan 2.2
  - **本地 ComfyUI**：直连 `http://127.0.0.1:8188`（`/prompt` → `/history` → `/view`），支持 `{{PROMPT}}`/`{{SEED}}`/`{{WIDTH}}`/`{{HEIGHT}}` 安全替换与导出 API JSON 自动注入

## 快速启动

```bash
npm install
npm run dev
```

访问 `http://localhost:3000`，点击右上角 **「API 配置」** 选择供应商预设并填入 API Key，点「测试当前通道」通过后即可使用（也可复制 `.env.example` 为 `.env.local`）。

## 安全与架构特性

- 所有远程 API 轮询与提交端点均内置 **SSRF 白名单与源域校验** 及 **超时中断（`AbortSignal.timeout`）**，防止凭证泄露与请求悬挂。
- ComfyUI 工作流采用解析后递归值替换，杜绝多行提示词导致的 JSON 语法破坏。
- 所有项目、自定义技能、品牌套件与 API 配置均通过 Zustand 本地持久化存储在浏览器中，密钥不上传至第三方服务器。
