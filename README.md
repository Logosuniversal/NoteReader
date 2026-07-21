# NoteReader · AI HTML Preview

NoteReader 是一个无需构建即可加载的 Chrome Manifest V3 扩展。它把 Markdown、TXT 或旧 HTML 笔记转换成更适合阅读的单文件 HTML，并支持实时预览、AI 润色、自然语言继续修改、模板切换和版本回退。

## 已实现

- 点击扩展图标先弹出版式面板，可选择“青柠编辑部、报刊编辑部、温暖知识库、沉浸剧场”和渲染范围。
- 在 ChatGPT、Gemini、Claude、Qwen、DeepSeek 中默认提取当前会话里已经加载的全部问题和回答，并按“问题 1 / 回答 1”顺序排版；也可改为只提取最后一条回答。普通网页可提取主正文。
- ChatGPT 聚合来源胶囊会规范化为单个干净链接，例如屏幕上的“OpenAI +2”不会再混入隐藏的轮播来源或图标字符。
- 全页阅读器会接管导航：顶部目录在预览内平滑滚动，正文 HTTPS 链接在新标签页打开；预览内容仍禁止运行脚本。
- Gemini 的 `data-math`、ChatGPT/KaTeX 的 LaTeX/MathML 会转换为浏览器原生 MathML，保留行内/行间公式、分数、根号、上下标、希腊字母和 `text` 注释；不依赖远程公式脚本。
- Chrome Side Panel 工作台，并可在新标签页打开完整双栏界面。
- 输入或导入 `.md`、`.markdown`、`.txt`、`.html`、`.htm`。
- 拖放/粘贴 PNG、JPEG、WebP、GIF；常规图片会在本地压缩后以 Data URL 嵌入。
- 本地即时转换，不依赖 API：标题、正文、表格、代码、引用、Callout、列表和媒体。
- 四套内置单文件模板：青柠编辑部、报刊编辑部、温暖知识库、沉浸剧场；首次使用默认选择温暖知识库。
- DeepSeek、火山方舟，以及 Ollama、LM Studio、llama.cpp、本机 OpenAI 兼容服务适配器。
- 本地服务模型列表读取、14B 及以下参数规模提示、可选本地 Token、视觉输入和结构化输出降级。
- AI 输出受约束的 Page JSON，再由扩展内置模板生成 HTML；不会执行模型返回的代码。
- 原文块 `sourceRefs`、关键文本与数字联合核验。模型没有充分覆盖的原文会融合进最相关的现有章节，不再生成单独的补全附录。
- Hero、粘性导航、卡片、步骤、重点面板、FAQ、图片和直链视频布局。
- “继续修改”输入框、最近 12 个页面版本、桌面/平板/手机预览。
- 一键复制或导出带内联 CSS 的独立 HTML 文件。

## 本地安装

1. 打开 `chrome://extensions`。
2. 开启右上角“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择本项目目录。
5. 固定 NoteReader 图标。点击图标，在弹窗中选择内容范围和版式，再点击“渲染当前页面”。

“智能选择”会在 `chatgpt.com`、`gemini.google.com`、`claude.ai`、`chat.qwen.ai`、`chat.deepseek.com` 提取当前会话全部已加载问答，在其他 HTTP/HTTPS 页面提取主正文。弹窗仍提供“完整对话”“最后一条 AI 回答”和“当前网页主正文”三个明确选项。全页阅读模式顶部可继续切换版式、导出 HTML 或进入高级工作台；点击“返回原页面”或浏览器后退即可恢复。

升级到 `0.5.1` 后必须在 `chrome://extensions` 点击一次“重新加载”，Chrome 才会载入完整对话和公式渲染修复。本地排版不会调用模型；需要改写措辞或重组内容时，点击阅读页顶部的“高级编辑 / AI 润色”。

主界面会先载入一篇示例笔记，不配置 API 也可以体验本地转换、模板切换和导出。

## 配置 AI

点击右上角设置：

- DeepSeek：默认使用当前官方文档推荐的 `deepseek-v4-flash`，也可以填写账号可用的其他模型名。端点固定为 `https://api.deepseek.com/chat/completions`。
- 火山方舟：填写可调用的模型 ID 或 `ep-...` 推理接入点。端点固定为 `https://ark.cn-beijing.volces.com/api/v3/chat/completions`。
- Ollama：默认连接 `http://localhost:11434/v1`。
- LM Studio：默认连接 `http://localhost:1234/v1`。
- llama.cpp：默认连接 `http://localhost:8080/v1`。
- “其他本地兼容服务”可填写自定义端口或路径，但只接受 `http://localhost` 与 `http://127.0.0.1`，不接受局域网或公网地址。
- 点击“读取模型”可从本地服务的 `/v1/models` 读取模型；能够从元数据或名称识别参数量时，会标出 14B 及以下模型。
- 云端 API Key 与可选的本地 Token 只写入 `chrome.storage.session`，不会写进项目文件或持久化草稿。
- 首次连接模型时，Chrome 会单独请求对应 API 域名权限。网页导入使用 `activeTab` 与 `scripting`：只有用户主动点击扩展并确认渲染后，才临时读取所选范围（完整对话、最后一条回答或网页主正文）；扩展没有 `<all_urls>`、常驻内容脚本或后台网页监控。
- 支持视觉的模型可选接收最多 4 张文章图片；本地请求只发送已经嵌入笔记的 Data URL，不替模型下载远程图片。

云模型接口可能产生服务商侧费用。本地模型单次原文输入上限为 3.2 万字符、输出上限为 8192 token、超时为 5 分钟；云模型单次原文输入上限约为 6.5 万字符。完整安装与排障说明见 [LOCAL_MODELS.md](LOCAL_MODELS.md)。

## 安全设计

```text
输入文件 / 编辑内容
        ↓
本地 Markdown 规范化 + 原文块编号
        ↓
AI 仅返回受约束 Page JSON（可选）
        ↓
字段、引用和媒体 ID 校验 + 原文遗漏补全
        ↓
可信内置模板生成静态 HTML
        ↓
无 allow 权限的 iframe sandbox + 页面内 CSP
```

- 导入 HTML 时会去掉脚本、样式、表单、iframe、object、SVG、事件属性等可执行或高风险内容，并转成受控 Markdown。
- 预览 iframe 使用空 `sandbox`，不开放 `allow-scripts` 或 `allow-same-origin`。
- 生成页 CSP 禁止脚本、网络请求、子框架、表单与 base URL。
- 外链媒体默认关闭；开启后也只允许 HTTPS 图片/直链视频。
- 所有 AI 文本都按 Markdown 渲染并转义原始 HTML。
- 本地 AI 连接只允许回环地址；扩展不会扫描局域网，也不会自动启动、下载或安装模型。

完整说明见 [PRIVACY.md](PRIVACY.md)。

## 开发与检查

项目没有运行时依赖，也没有远程托管代码。

```powershell
node --test
node --check src/app.js
```

若 Windows PowerShell 阻止 `npm.ps1`，可使用：

```powershell
npm.cmd test
npm.cmd run check
```

## 目录

```text
manifest.json          MV3 权限、Side Panel 与 CSP
background.js          清理旧版图标点击行为
popup.html / popup.css 版式选择弹窗
viewer.html / viewer.css 全页新版式阅读器
studio.html            工作台结构
styles.css             扩展工作台 UI
src/markdown.js        安全 Markdown 子集与块解析
src/document.js        Page Schema、本地组织、覆盖检查、HTML 导入
src/templates.js       四套静态 HTML 模板与渲染器
src/ai.js              云端/本地模型适配、模型发现与结构化输出
src/storage.js         草稿、偏好和会话密钥
src/app.js             交互、文件/图片、版本与导出
src/popup.js           当前页提取、版式选择与阅读页跳转
src/page-capture.js    AI 回答和普通网页正文提取
src/viewer.js          全页预览、换肤、返回、导出与高级编辑
tests/                 Node 内置测试
LOCAL_MODELS.md        本地模型安装、连接、安全与排障
THIRD_PARTY_NOTICES.md 第三方版权、来源与许可证文本
RELEASE_CHECKLIST.md   GitHub 公开发布前检查清单
SECURITY.md            漏洞与密钥泄露报告规则
```

## 当前边界

- 首版不执行任意自定义 HTML/CSS/JavaScript；这是有意设置的安全边界。
- HTML 导入以内容保真为目标，不保留原页面 CSS 和复杂交互。
- 远程 YouTube/Bilibili iframe 不会嵌入；直链 MP4/WebM 可以按设置显示。
- 本地图片随 Markdown 以 Data URL 保存。草稿总量接近 Chrome 本地存储上限时会停止自动保存，但当前页面仍可导出。
- 块引用、文本相似度和数字核验能发现多数明显遗漏，但不能数学上证明润色后的语义完全等价；导出前仍建议人工核对事实性内容。
- “14B 及以下”标记依赖服务元数据或模型名，无法识别时不会猜测；它是选型提示，不代表模型一定有足够上下文或可靠遵循 Page JSON。

## 许可证与第三方归属

本项目面向 Chrome MV3 重新设计并模块化实现。页面结构、模板组件组织和部分相关实现受到 MIT 许可项目 [Beautiful HTML Preview for Obsidian](https://github.com/Andrewshilexiaoxi/obsidian-beautiful-html-preview) 启发；上游版权声明、审计版本和完整许可文本见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。本仓库未包含上游截图等视觉资源。

本项目自有代码采用 [MIT License](LICENSE)。来自或改编自第三方项目的部分仍按各自许可证与版权声明执行；详情见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。发布前请执行 [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md)。

## 技术参考

- [Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- [Chrome 扩展权限](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions)
- [Chrome 跨域请求](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)
- [DeepSeek API 文档](https://api-docs.deepseek.com/)
- [火山方舟 Chat Completions](https://api.volcengine.com/api-docs/view?action=ChatCompletions&serviceCode=ark&version=2024-01-01)
- [Ollama OpenAI 兼容接口](https://docs.ollama.com/api/openai-compatibility)
- [LM Studio OpenAI 兼容服务](https://lmstudio.ai/docs/developer/openai-compat)
- [llama.cpp HTTP Server](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)
