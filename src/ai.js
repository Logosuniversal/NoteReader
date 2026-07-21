import { extractJsonPayload, serializeBlocksForPrompt } from "./document.js";
import { DEFAULT_THEME } from "./theme-config.js";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export const PROVIDERS = {
  deepseek: {
    label: "DeepSeek",
    kind: "cloud",
    endpoint: "https://api.deepseek.com/chat/completions",
    permission: "https://api.deepseek.com/*",
    defaultModel: "deepseek-v4-flash",
    modelHint: "例如 deepseek-v4-flash",
    requiresApiKey: true,
    supportsVision: false,
    responseFormat: "json_object",
    timeoutMs: 120000,
    maxSourceChars: 65000,
    maxTokens: 12000
  },
  volcano: {
    label: "火山方舟",
    kind: "cloud",
    endpoint: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
    permission: "https://ark.cn-beijing.volces.com/*",
    defaultModel: "",
    modelHint: "填写模型 ID 或 ep-... 推理接入点",
    requiresApiKey: true,
    supportsVision: true,
    responseFormat: "prompt_only",
    timeoutMs: 120000,
    maxSourceChars: 65000,
    maxTokens: 12000
  },
  ollama: {
    label: "Ollama（本地）",
    kind: "local",
    defaultBaseUrl: "http://localhost:11434/v1",
    defaultModel: "",
    modelHint: "点击“读取模型”，或填写 Ollama 模型名",
    requiresApiKey: false,
    supportsVision: true,
    responseFormat: "openai_json_schema",
    timeoutMs: 300000,
    maxSourceChars: 32000,
    maxTokens: 8192
  },
  lmstudio: {
    label: "LM Studio（本地）",
    kind: "local",
    defaultBaseUrl: "http://localhost:1234/v1",
    defaultModel: "",
    modelHint: "点击“读取模型”，或填写 LM Studio model id",
    requiresApiKey: false,
    supportsVision: true,
    responseFormat: "openai_json_schema",
    timeoutMs: 300000,
    maxSourceChars: 32000,
    maxTokens: 8192
  },
  llamacpp: {
    label: "llama.cpp（本地）",
    kind: "local",
    defaultBaseUrl: "http://localhost:8080/v1",
    defaultModel: "",
    modelHint: "点击“读取模型”，或填写 llama-server --alias",
    requiresApiKey: false,
    supportsVision: true,
    responseFormat: "llamacpp_json_schema",
    timeoutMs: 300000,
    maxSourceChars: 32000,
    maxTokens: 8192
  },
  local: {
    label: "其他本地兼容服务",
    kind: "local",
    defaultBaseUrl: "http://localhost:11434/v1",
    defaultModel: "",
    modelHint: "填写本机 OpenAI-compatible model id",
    requiresApiKey: false,
    supportsVision: true,
    responseFormat: "json_object",
    timeoutMs: 300000,
    maxSourceChars: 32000,
    maxTokens: 8192
  }
};

const STRING_ARRAY_SCHEMA = { type: "array", items: { type: "string" } };
const PAGE_ITEM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: { type: "string" },
    content: { type: "string" },
    sourceRefs: STRING_ARRAY_SCHEMA
  },
  required: ["title", "content", "sourceRefs"]
};

export const PAGE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    schemaVersion: { type: "integer" },
    title: { type: "string" },
    kicker: { type: "string" },
    subtitle: { type: "string" },
    heroBullets: STRING_ARRAY_SCHEMA,
    heroSourceRefs: STRING_ARRAY_SCHEMA,
    heroMediaRef: { type: "string" },
    sections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          kicker: { type: "string" },
          title: { type: "string" },
          layout: { type: "string", enum: ["text", "split", "cards", "steps", "quote", "faq"] },
          content: { type: "string" },
          items: { type: "array", items: PAGE_ITEM_SCHEMA },
          sourceRefs: STRING_ARRAY_SCHEMA,
          mediaRefs: STRING_ARRAY_SCHEMA
        },
        required: ["id", "kicker", "title", "layout", "content", "items", "sourceRefs", "mediaRefs"]
      }
    },
    footerNote: { type: "string" }
  },
  required: ["schemaVersion", "title", "kicker", "subtitle", "heroBullets", "heroSourceRefs", "heroMediaRef", "sections", "footerNote"]
};

const SYSTEM_RULES = `你是资深中文网页编辑、信息架构师与事实保真审校员。你的任务不是生成可执行代码，而是返回一个严格的 JSON 页面文档，客户端会用可信模板生成 HTML。

硬性规则：
1. 可以中度润色、合并重复、调整顺序，但不得删除或篡改事实、结论、数字、限制、步骤、引用与核心观点；不得编造原文没有的信息。
2. 每个原文块都有 b001 形式的 ID。每个非媒体块的实质内容都必须出现在某个 content 或 item.content 中；仅把 ID 写进 sourceRefs 不算覆盖。所有块都必须被实际使用并准确引用。
3. 媒体只能使用媒体清单中的 m001 形式 ID，通过 heroMediaRef 或 section.mediaRefs 放置；不得编造 URL。
4. 只返回 JSON 对象，不要输出思考过程、Markdown 代码围栏、解释或 HTML。content 字段可使用安全 Markdown，禁止原始 HTML。
5. section.layout 只能是 text、split、cards、steps、quote、faq。默认使用 text；只有 2–4 个短而并列的要点才用 cards，真实操作顺序才用 steps，真实问答才用 faq，短引语才用 quote。
6. Markdown 表格必须完整保留在 section.content 中并使用 text 布局，禁止把表格塞进卡片条目。长段落、长列表、代码和多级标题也不得放进 cards。
7. 不要为每个章节机械使用同一种布局。优先保证正文连续、表格可读和信息完整，再考虑视觉变化。
8. 不要创建“原文补全”“遗漏内容”或类似附录；原文信息必须直接融合进对应正文章节。`;

const JSON_STRUCTURE_GUIDE = `JSON 结构：
{
  "schemaVersion": 1,
  "title": "页面标题",
  "kicker": "短眉题",
  "subtitle": "一段导语",
  "heroBullets": ["最多 5 条"],
  "heroSourceRefs": ["b001"],
  "heroMediaRef": "",
  "sections": [{
    "id": "section-id",
    "kicker": "01",
    "title": "章节标题",
    "layout": "text|split|cards|steps|quote|faq",
    "content": "Markdown 正文",
    "items": [{"title":"条目标题","content":"Markdown 内容","sourceRefs":["b002"]}],
    "sourceRefs": ["b002", "b003"],
    "mediaRefs": ["m001"]
  }],
  "footerNote": "简短页脚"
}`;

const COMPACT_SCHEMA_HINT = `输出结构已由 response_format 约束。顶层包含 title、kicker、subtitle、heroBullets、heroSourceRefs、heroMediaRef、sections、footerNote；每个 section 必须包含 id、kicker、title、layout、content、items、sourceRefs、mediaRefs。`;

function documentForPrompt(document) {
  if (!document) return null;
  const { media: _media, ...safeDocument } = document;
  return safeDocument;
}

function mediaManifest(media = [], { redactRemote = false } = {}) {
  if (!media.length) return "（无媒体）";
  return media.map((item) => {
    const embedded = /^data:/i.test(item.src || "");
    const location = embedded ? "本地嵌入资源" : redactRemote ? "外链媒体（未发送二进制）" : item.src;
    return `[${item.id}|${item.type}|source:${item.sourceRef}] ${item.alt || item.caption || "未命名"} · ${location}`;
  }).join("\n");
}

export function isLocalProvider(providerName) {
  return PROVIDERS[providerName]?.kind === "local";
}

export function normalizeLocalBaseUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("请填写本地 API Base URL。");
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("本地 API 地址不是有效的 URL。");
  }
  if (parsed.protocol !== "http:") throw new Error("本地模型首版只允许 http:// 回环地址。");
  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) throw new Error("本地模型只允许 localhost 或 127.0.0.1，不能连接局域网或公网地址。");
  if (parsed.username || parsed.password) throw new Error("本地 API 地址不能包含用户名或密码。");
  if (parsed.search || parsed.hash) throw new Error("本地 API 地址不能包含查询参数或片段。");
  if (parsed.port && Number(parsed.port) < 1) throw new Error("本地 API 端口无效。");

  let path = parsed.pathname.replace(/\/+$/, "");
  path = path.replace(/\/(?:chat\/completions|models)$/i, "");
  if (!path || path === "/") path = "/v1";
  parsed.pathname = path;
  return parsed.toString().replace(/\/$/, "");
}

export function getProviderBaseUrl(providerName, endpoints = {}) {
  const provider = PROVIDERS[providerName];
  if (!provider) throw new Error("未知的 AI 服务商。");
  if (provider.kind !== "local") return provider.endpoint.replace(/\/chat\/completions$/i, "");
  return normalizeLocalBaseUrl(endpoints?.[providerName] || provider.defaultBaseUrl);
}

export function resolveProviderEndpoint(providerName, baseUrl) {
  const provider = PROVIDERS[providerName];
  if (!provider) throw new Error("未知的 AI 服务商。");
  if (provider.kind !== "local") return provider.endpoint;
  return `${normalizeLocalBaseUrl(baseUrl || provider.defaultBaseUrl)}/chat/completions`;
}

export function buildAiPrompts(context) {
  const annotated = serializeBlocksForPrompt(context.sourceBlocks || []);
  const limit = Number(context.sourceCharLimit) || 65000;
  if (annotated.length > limit) {
    const localHint = context.localModel ? "本地小模型" : "AI";
    throw new Error(`当前笔记超过 ${localHint} 单次整理上限（约 ${limit.toLocaleString("zh-CN")} 字符）。请先拆分文档；本地预览与导出仍可正常使用。`);
  }
  const modeRule = "任务：把笔记整理成适合网页阅读的文章。逐块处理原文并把内容直接写入相关章节；允许中度润色和结构整理，但不能用摘要替代原文中的事实、细节、表格、步骤和限制。";
  const revision = context.currentDocument
    ? `\n当前页面文档（在此基础上修改）：\n${JSON.stringify(documentForPrompt(context.currentDocument))}`
    : "\n当前没有 AI 页面版本，请从原文创建。";
  const instruction = context.instruction?.trim()
    ? context.instruction.trim()
    : "请整理成层次清楚、适合网页阅读的文章。以连续正文为主，只在内容天然适合时使用卡片、步骤、引语或 FAQ；完整保留表格、事实细节、步骤、限制和结论。";
  const localRule = context.localModel
    ? "\n你正在本地小模型上运行：不要输出分析过程；先在内部规划，再一次性输出完整 JSON。"
    : "";

  const userPrompt = `${modeRule}${localRule}
目标结构偏好：${context.structure || "auto"}
目标视觉模板：${context.theme || DEFAULT_THEME}
本轮修改要求：${instruction}

原文块：
${annotated || "（空）"}

媒体清单：
${mediaManifest(context.media, { redactRemote: Boolean(context.localModel) })}
${revision}

请返回完整的新 JSON 页面文档。`;

  const formatGuide = context.schemaConstrained ? COMPACT_SCHEMA_HINT : JSON_STRUCTURE_GUIDE;
  return { system: `${SYSTEM_RULES}\n\n${formatGuide}`, user: userPrompt };
}

function permissionForProvider(providerName, baseUrl) {
  const provider = PROVIDERS[providerName];
  if (!provider) throw new Error("未知的 AI 服务商。");
  if (provider.kind !== "local") return provider.permission;
  const parsed = new URL(normalizeLocalBaseUrl(baseUrl || provider.defaultBaseUrl));
  return `${parsed.protocol}//${parsed.hostname}/*`;
}

export async function requestProviderPermission(providerName, baseUrl) {
  let origin;
  try {
    origin = permissionForProvider(providerName, baseUrl);
  } catch {
    return false;
  }
  if (!globalThis.chrome?.permissions?.request) return true;
  try {
    return Boolean(await chrome.permissions.request({ origins: [origin] }));
  } catch {
    return false;
  }
}

function collectVisionMedia(media = [], { localOnly = false } = {}) {
  const accepted = [];
  let dataLength = 0;
  for (const item of media) {
    if (item.type !== "image" || accepted.length >= 4) continue;
    const src = String(item.src || "");
    const localImage = /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(src);
    if (!localImage && (localOnly || !/^https:\/\//i.test(src))) continue;
    dataLength += src.length;
    if (dataLength > 6_000_000) break;
    accepted.push(src);
  }
  return accepted;
}

function responseFormatFor(provider) {
  if (provider.responseFormat === "openai_json_schema") {
    return { type: "json_schema", json_schema: { name: "noteweave_page", strict: true, schema: PAGE_JSON_SCHEMA } };
  }
  if (provider.responseFormat === "llamacpp_json_schema") {
    return { type: "json_schema", schema: PAGE_JSON_SCHEMA };
  }
  if (provider.responseFormat === "json_object") return { type: "json_object" };
  return null;
}

export function buildProviderRequest(context) {
  const provider = PROVIDERS[context.provider];
  if (!provider) throw new Error("未知的 AI 服务商。");
  const localModel = provider.kind === "local";
  const endpoint = resolveProviderEndpoint(context.provider, context.baseUrl);
  const prompts = buildAiPrompts({
    ...context,
    localModel,
    schemaConstrained: ["openai_json_schema", "llamacpp_json_schema"].includes(provider.responseFormat),
    sourceCharLimit: provider.maxSourceChars
  });
  const visionUrls = context.sendImages && provider.supportsVision
    ? collectVisionMedia(context.media, { localOnly: localModel })
    : [];
  const userContent = visionUrls.length
    ? [{ type: "text", text: prompts.user }, ...visionUrls.map((url) => ({ type: "image_url", image_url: { url } }))]
    : prompts.user;
  const body = {
    model: String(context.model || "").trim(),
    messages: [
      { role: "system", content: prompts.system },
      { role: "user", content: userContent }
    ],
    stream: false,
    temperature: localModel ? 0 : 0.35,
    max_tokens: provider.maxTokens
  };
  const responseFormat = responseFormatFor(provider);
  if (responseFormat) body.response_format = responseFormat;
  if (context.provider === "deepseek" && /^deepseek-v4/i.test(context.model)) body.thinking = { type: "disabled" };

  const headers = { "Content-Type": "application/json" };
  if (String(context.apiKey || "").trim()) headers.Authorization = `Bearer ${String(context.apiKey).trim()}`;
  return { endpoint, headers, body, provider, visionCount: visionUrls.length };
}

function responseContent(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((item) => item?.text || item?.content || "").join("");
  return "";
}

function parseResponseBody(text) {
  try {
    return JSON.parse(text);
  } catch {
    const message = String(text || "").trim();
    return message ? { message: message.slice(0, 5000) } : {};
  }
}

function makeAbortReason(message, name) {
  if (typeof DOMException !== "undefined") return new DOMException(message, name);
  const error = new Error(message);
  error.name = name;
  return error;
}

function modelParameterBillions(item, id) {
  if (Number(item?.meta?.n_params) > 0) return Number(item.meta.n_params) / 1e9;
  const source = String(item?.params_string || id || "");
  const match = source.match(/(?:^|[-_:])([0-9]+(?:\.[0-9]+)?)b(?:$|[-_:])/i);
  return match ? Number(match[1]) : null;
}

function shouldRetryWithoutSchema(response, data) {
  if (![400, 404, 422].includes(response.status)) return false;
  const message = String(data?.error?.message || data?.message || "");
  return /response.?format|json.?schema|(?:^|\W)schema(?:\W|$)|grammar/i.test(message);
}

async function fetchCompletion(request, controller, body) {
  const response = await fetch(request.endpoint, {
    method: "POST",
    headers: request.headers,
    body: JSON.stringify(body),
    signal: controller.signal,
    cache: "no-store",
    credentials: "omit",
    redirect: request.provider.kind === "local" ? "error" : "follow",
    referrerPolicy: "no-referrer"
  });
  const raw = await response.text();
  if (raw.length > 5_000_000) throw new Error(`${request.provider.label} 返回内容异常过大，已停止解析。`);
  return { response, data: parseResponseBody(raw) };
}

export async function discoverLocalModels(context) {
  const provider = PROVIDERS[context.provider];
  if (!provider || provider.kind !== "local") throw new Error("当前服务商不是本地模型服务。");
  const baseUrl = normalizeLocalBaseUrl(context.baseUrl || provider.defaultBaseUrl);
  const headers = { Accept: "application/json" };
  if (String(context.apiKey || "").trim()) headers.Authorization = `Bearer ${String(context.apiKey).trim()}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(makeAbortReason("本地模型检测超时", "TimeoutError")), 12000);
  const forwardAbort = () => controller.abort(context.signal?.reason || makeAbortReason("用户已取消", "AbortError"));
  context.signal?.addEventListener("abort", forwardAbort, { once: true });
  try {
    const response = await fetch(`${baseUrl}/models`, {
      method: "GET",
      headers,
      signal: controller.signal,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer"
    });
    const raw = await response.text();
    const data = parseResponseBody(raw);
    if (!response.ok) {
      const message = data?.error?.message || data?.message || `HTTP ${response.status}`;
      throw new Error(`${provider.label} 模型读取失败：${String(message).slice(0, 300)}`);
    }
    const source = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
    const seen = new Set();
    return source.flatMap((item) => {
      if (!item || typeof item !== "object" || item.type === "embedding") return [];
      const id = String(item.id || item.key || item.model || item.name || "").trim();
      if (!id || seen.has(id) || /(?:^|[-_/])(embed|embedding|rerank)(?:$|[-_/])/i.test(id)) return [];
      seen.add(id);
      const parameterBillions = modelParameterBillions(item, id);
      const params = item.params_string || (parameterBillions ? `${parameterBillions.toFixed(1)}B` : "");
      const quantization = item.quantization?.name || item.meta?.quantization || "";
      const details = [params, quantization].filter(Boolean).join(" · ");
      return [{
        id,
        label: details ? `${id}（${details}）` : id,
        parameterBillions,
        recommendedSize: parameterBillions != null ? parameterBillions <= 14 : null
      }];
    });
  } catch (error) {
    if (["AbortError", "TimeoutError"].includes(error?.name)) throw error;
    if (error instanceof TypeError) throw new Error(`无法连接 ${provider.label}。请确认本地服务已启动、地址正确，并允许 Chrome 扩展来源。`);
    throw error;
  } finally {
    clearTimeout(timeout);
    context.signal?.removeEventListener("abort", forwardAbort);
  }
}

export async function requestAiPage(context) {
  const provider = PROVIDERS[context.provider];
  if (!provider) throw new Error("未知的 AI 服务商。");
  if (provider.requiresApiKey && !context.apiKey?.trim()) throw new Error(`请先填写 ${provider.label} API Key。`);
  if (!context.model?.trim()) throw new Error(`请先填写 ${provider.label} 模型或推理接入点。`);

  const request = buildProviderRequest(context);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(makeAbortReason("AI 请求超时", "TimeoutError")), provider.timeoutMs);
  const forwardAbort = () => controller.abort(context.signal?.reason || makeAbortReason("用户已取消", "AbortError"));
  context.signal?.addEventListener("abort", forwardAbort, { once: true });

  try {
    let attempt = await fetchCompletion(request, controller, request.body);
    let formatFallback = false;
    if (!attempt.response.ok && provider.kind === "local" && request.body.response_format && shouldRetryWithoutSchema(attempt.response, attempt.data)) {
      const fallbackBody = { ...request.body };
      delete fallbackBody.response_format;
      attempt = await fetchCompletion(request, controller, fallbackBody);
      formatFallback = true;
    }
    if (!attempt.response.ok) {
      const message = attempt.data?.error?.message || attempt.data?.message || `HTTP ${attempt.response.status}`;
      throw new Error(`${provider.label} 请求失败：${String(message).slice(0, 500)}`);
    }
    const content = responseContent(attempt.data);
    if (!content) throw new Error(`${provider.label} 没有返回页面内容。`);
    return {
      payload: extractJsonPayload(content),
      usage: attempt.data?.usage || null,
      model: attempt.data?.model || context.model,
      visionCount: request.visionCount,
      formatFallback
    };
  } catch (error) {
    if (["AbortError", "TimeoutError"].includes(error?.name)) throw error;
    if (provider.kind === "local" && error instanceof TypeError) {
      throw new Error(`无法连接 ${provider.label}。请确认服务仅监听本机、Base URL 正确，并已允许 Chrome 扩展来源。`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    context.signal?.removeEventListener("abort", forwardAbort);
  }
}
