# NoteReader 本地模型指南

NoteReader 可连接 14B 及以下的本地指令模型进行笔记润色、结构整理、继续修改和 HTML 实时预览。扩展使用 OpenAI 兼容的 `/v1/models` 与 `/v1/chat/completions` 接口，不负责下载或启动模型。

## 快速连接

| 服务 | 默认地址 | 开始前需要做什么 |
| --- | --- | --- |
| Ollama | `http://localhost:11434/v1` | 启动 Ollama，准备一个支持 Chat 的模型，并允许该 Chrome 扩展发起跨域请求 |
| LM Studio | `http://localhost:1234/v1` | 加载模型、启动 Local Server、开启 CORS；保持局域网服务关闭 |
| llama.cpp | `http://localhost:8080/v1` | 使用 `llama-server` 加载 GGUF 模型并监听 `127.0.0.1` |
| 其他兼容服务 | 自定义 | 提供 `/v1/models` 与 `/v1/chat/completions`；地址必须是 HTTP 回环地址 |

在 NoteReader 中打开“设置”，选择本地服务，确认地址后点击“读取模型”，选择模型并保存。首次连接时 Chrome 会请求 `localhost` 或 `127.0.0.1` 的可选访问权限。

## Ollama

Ollama 的 OpenAI 兼容接口默认位于 `http://localhost:11434/v1`。浏览器扩展请求还需要配置允许来源；Ollama 官方提供 `OLLAMA_ORIGINS` 配置。开发阶段可以临时允许 `chrome-extension://*`，发布或长期使用时应改为实际扩展 ID 对应的精确来源，并重启 Ollama。

不要把 Ollama 绑定到 `0.0.0.0`，也不要为了绕过 CORS 把服务暴露到局域网。NoteReader 只接受 `localhost` 或 `127.0.0.1`。

- [Ollama OpenAI 兼容接口](https://docs.ollama.com/api/openai-compatibility)
- [Ollama FAQ：服务地址与允许来源](https://docs.ollama.com/faq)
- [Ollama 结构化输出](https://docs.ollama.com/capabilities/structured-outputs)

## LM Studio

在 LM Studio 的 Developer/Local Server 页面加载模型并启动服务，开启 CORS，保持 “Serve on Local Network” 关闭。默认端口通常为 `1234`。如果启用认证，把 Token 填入 NoteReader 的“API Token（可选）”；Token 只保存在浏览器会话中。

- [LM Studio 本地服务](https://lmstudio.ai/docs/developer/core/server)
- [LM Studio 服务设置与 CORS](https://lmstudio.ai/docs/developer/core/server/settings)
- [LM Studio 结构化输出](https://lmstudio.ai/docs/developer/openai-compat/structured-output)

## llama.cpp

下面是一个仅监听本机回环地址的示例；请替换模型路径、别名与 Token：

```powershell
llama-server -m C:\models\model.gguf --host 127.0.0.1 --port 8080 --alias notes-local --api-key YOUR_LOCAL_TOKEN --no-ui -c 16384
```

在 NoteReader 中选择 llama.cpp，模型填写 `notes-local`，Token 填写上面的本地 Token。不同版本或模型对 JSON Schema 的支持可能不同；NoteReader 会在服务明确拒绝 Schema 参数时自动降级为纯 JSON 提示，再做保守解析。

- [llama.cpp HTTP Server 文档](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)

## 14B 以下模型的适配策略

- 模型列表会优先读取服务返回的参数规模；缺少元数据时，再从模型名称中的 `7b`、`8b`、`14b` 等标记识别。无法识别时不会猜测。
- 建议选择 7B–14B 的指令微调模型，并尽量使用支持结构化输出或 JSON Schema 的版本。更小模型仍可尝试，但长文保真和复杂布局遵循能力通常更弱。
- 本地请求使用温度 `0`、受约束 Page JSON、最多 8192 输出 token、5 分钟超时，并限制原文为 3.2 万字符。
- 响应解析可处理 Markdown 代码围栏、`<think>`/`<analysis>` 包裹、双重编码 JSON 和尾随逗号；不会猜补截断内容或执行模型返回的 HTML/JavaScript。
- 润色结果仍经过字段、媒体 ID、原文引用、关键文本和数字核验。模型没有充分覆盖的原文会融合进最相关的现有章节，不会另建补全附录；事实性内容仍建议人工复核。
- 建议把本地服务的 Context Length 设为至少 16384；长笔记建议 32768。8192 上下文很容易让模型过度压缩正文，即使插件的 `max_tokens` 设置更高也不能突破服务端上下文上限。

## 视觉输入

开启“让模型理解文章图片”后，扩展最多发送 4 张已经嵌入笔记的 Data URL 图片。远程图片不会被扩展下载并转发。模型本身必须支持 OpenAI 风格的多模态消息；不支持时请关闭视觉选项。

## 安全边界

- 只允许 `http://localhost` 和 `http://127.0.0.1`，端口可自定义。
- 拒绝 HTTPS、本机名、局域网 IP、公网域名、URL 内凭据、查询参数和片段。
- 不自动扫描本机端口，不访问局域网，不安装模型，不启动后台服务。
- Local Server 若加载的是远程代理模型，请求仍可能离开设备；是否真正离线由本地服务和模型来源决定。
- 本地 Token 仅保存在 `chrome.storage.session`；地址和模型名保存在 `chrome.storage.local`。

## 常见问题

**读取模型失败或浏览器提示 Failed to fetch**

先确认服务已启动并监听默认端口，再检查 CORS。Ollama 需要允许扩展来源；LM Studio 需要开启 CORS。不要通过开放局域网监听来规避 CORS。

**模型能聊天，但 NoteReader 提示 JSON 无法解析**

优先换用支持 structured output/JSON Schema 的指令模型，增加上下文长度，并缩短原文。NoteReader 只做保守修复，不会把不完整的自由文本猜成页面数据。

**继续修改后遗漏原文**

NoteReader 会把未充分覆盖的原文融合进相关章节，并在工作台显示内容核验比例。对高精度内容可分段处理、提高 Context Length，或换用遵循指令更稳定的模型。
