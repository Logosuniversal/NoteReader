import {
  PROVIDERS,
  discoverLocalModels,
  getProviderBaseUrl,
  isLocalProvider,
  normalizeLocalBaseUrl,
  requestAiPage,
  requestProviderPermission
} from "./ai.js";
import {
  SAMPLE_SOURCE,
  createArticleDocument,
  htmlToMarkdown,
  normalizeAiDocument
} from "./document.js";
import { excerpt } from "./markdown.js";
import { DEFAULT_THEME } from "./theme-config.js";
import {
  DEFAULT_PREFERENCES,
  clearDraft,
  consumePendingPageCapture,
  getSessionApiKey,
  initializeStorageAccess,
  loadDraft,
  loadPreferences,
  saveDraft,
  savePreferences,
  setSessionApiKey
} from "./storage.js";
import { THEMES, renderArticle } from "./templates.js";

const ids = [
  "documentTitle", "fileBadge", "newButton", "importButton", "fullScreenButton", "settingsButton", "fileInput",
  "compactSourceTab", "compactPreviewTab", "copyHtmlButton", "structureSelect", "charCount",
  "mediaCount", "sourceInput", "htmlOutput", "dropHint", "localRenderButton", "aiRenderButton", "providerActionLabel",
  "instructionInput", "continueButton", "revisionSelect", "coverageChip", "previewState", "themeSelect", "remoteMediaToggle",
  "exportButton", "previewStage", "previewFrame", "statusMessage", "saveState", "settingsDialog", "settingsProvider",
  "settingsEndpoint", "settingsModel", "modelHint", "settingsApiKey", "toggleKeyButton", "visionOption", "sendImagesToggle",
  "settingsPermissionState", "settingsCloseButton", "settingsCancelButton", "settingsSaveButton", "settingsForm", "toast",
  "settingsEndpointLabel", "settingsEndpointHint", "settingsApiKeyLabel", "discoverModelsButton", "localModelOptions",
  "visionOptionHint", "settingsPrivacyText", "settingsToast"
];
const element = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)]));
const editorArea = document.querySelector(".editor-area");
const editorTabs = [...document.querySelectorAll(".editor-tab")];
const deviceButtons = [...document.querySelectorAll(".device-button")];

const state = {
  preferences: { ...DEFAULT_PREFERENCES, models: { ...DEFAULT_PREFERENCES.models } },
  source: "",
  fileName: "",
  sourceType: "markdown",
  document: null,
  localDocument: null,
  blocks: [],
  media: [],
  html: "",
  documentMode: "local",
  coverage: null,
  revisions: [],
  activeRevisionId: "",
  liveState: null,
  aiModel: "",
  busy: false,
  abortController: null,
  activeGenerationId: null,
  modelDiscoveryId: null
};

let sourceTimer = null;
let saveTimer = null;
let sourceSaveTimer = null;
let toastTimer = null;
let dragDepth = 0;
let lastPageCaptureId = "";

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function sourceSignature(value = "") {
  const text = String(value);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${text.length}-${(hash >>> 0).toString(16)}`;
}

function snapshotDocument(documentValue) {
  if (!documentValue) return null;
  const snapshot = clone(documentValue);
  delete snapshot.media;
  return snapshot;
}

function hydrateDocument(snapshot) {
  if (!snapshot) return null;
  return { ...clone(snapshot), media: clone(state.media) };
}

function captureLiveState() {
  state.liveState = {
    document: clone(state.document),
    documentMode: state.documentMode,
    coverage: clone(state.coverage),
    aiModel: state.aiModel
  };
}

function localCoverage() {
  const total = state.blocks.filter((block) => block.kind !== "rule").length;
  return { total, mapped: total, reportedPercent: 100, modelPercent: 100, integrated: 0, missing: 0, complete: true, local: true };
}

function restoreProtectedAiDocument(snapshot) {
  return normalizeAiDocument(hydrateDocument(snapshot), {
    sourceBlocks: state.blocks,
    fallbackDocument: state.localDocument
  });
}

function formatSourceType(value) {
  const map = { markdown: "Markdown", text: "TXT", html: "HTML → MD" };
  return map[value] || "Markdown";
}

function showToast(message) {
  const target = element.settingsDialog?.open ? element.settingsToast : element.toast;
  element.toast.classList.remove("is-visible");
  element.settingsToast.classList.remove("is-visible");
  target.textContent = message;
  target.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => target.classList.remove("is-visible"), 3200);
}

function setStatus(message, tone = "neutral") {
  element.statusMessage.dataset.tone = tone;
  element.statusMessage.querySelector("strong").textContent = message;
}

function populateThemes() {
  element.themeSelect.replaceChildren(...Object.entries(THEMES).map(([value, theme]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = theme.label;
    option.title = theme.description;
    return option;
  }));
}

function updateSourceStats() {
  const plainLength = state.source.replace(/data:(?:image|video)\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+/gi, "[媒体]").length;
  element.charCount.textContent = `${plainLength.toLocaleString("zh-CN")} 字`;
  element.mediaCount.textContent = `${state.media.length} 媒体`;
  element.fileBadge.textContent = formatSourceType(state.sourceType);
}

function updateCoverage() {
  const coverage = state.coverage || localCoverage();
  const missing = Math.max(0, Number(coverage.missing) || 0);
  element.coverageChip.classList.toggle("has-warning", missing > 0);
  if (coverage.local) {
    element.coverageChip.textContent = `本地转换 · ${coverage.total} 块`;
  } else if (state.sourceType === "html" && coverage.local) {
    element.coverageChip.textContent = `HTML 解析完成`;
  } else if (missing) {
    element.coverageChip.textContent = `内容核验 ${coverage.reportedPercent}% · ${missing} 块需检查`;
  } else {
    element.coverageChip.textContent = `内容核验 ${coverage.reportedPercent}%`;
  }
}

function updateRevisionOptions() {
  const current = document.createElement("option");
  current.value = "";
  current.textContent = "当前实时版本";
  const options = [current];
  const currentSignature = sourceSignature(state.source);
  for (const revision of [...state.revisions].reverse().filter((item) => !item.sourceSignature || item.sourceSignature === currentSignature)) {
    const option = document.createElement("option");
    option.value = revision.id;
    const time = new Date(revision.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    option.textContent = `${time} · ${revision.label}`;
    options.push(option);
  }
  element.revisionSelect.replaceChildren(...options);
  element.revisionSelect.value = state.activeRevisionId;
}

function renderPreview({ persist = true } = {}) {
  if (!state.document) return;
  state.document.media = clone(state.media);
  state.html = renderArticle(state.document, {
    theme: state.preferences.theme,
    allowRemoteMedia: state.preferences.allowRemoteMedia
  });
  const blob = new Blob([state.html], { type: "text/html" });
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = URL.createObjectURL(blob);
  element.previewFrame.removeAttribute("srcdoc");
  element.previewFrame.src = state.previewUrl;
  element.previewFrame.onload = () => {
    const doc = element.previewFrame.contentDocument;
    if (!doc) return;
    doc.addEventListener("click", (e) => {
      const a = e.target.closest("a");
      if (a && a.getAttribute("href")?.startsWith("#")) {
        e.preventDefault();
        const targetId = a.getAttribute("href").slice(1);
        const target = doc.getElementById(targetId) || doc.getElementById(decodeURIComponent(targetId));
        if (target) target.scrollIntoView({ behavior: "smooth" });
      }
    });
  };
  element.htmlOutput.value = state.html;
  element.documentTitle.textContent = state.document.title || "未命名页面";
  const activeProvider = PROVIDERS[state.preferences.provider] || PROVIDERS.deepseek;
  element.previewState.textContent = state.documentMode === "ai"
    ? `${activeProvider.label} · ${state.aiModel || state.preferences.models[state.preferences.provider]}`
    : "本地安全渲染";
  updateSourceStats();
  updateCoverage();
  updateRevisionOptions();
  if (!state.activeRevisionId) captureLiveState();
  if (persist && !state.activeRevisionId) saveDraftSoon();
}

function rebuildLocal({ record = false, label = "本地快速排版" } = {}) {
  const result = createArticleDocument(state.source, {
    fileName: state.fileName,
    structure: state.preferences.structure
  });
  state.blocks = result.blocks;
  state.media = result.document.media || [];
  state.localDocument = clone(result.document);
  state.document = clone(result.document);
  state.documentMode = "local";
  state.aiModel = "";
  state.coverage = localCoverage();
  state.activeRevisionId = "";
  if (record) addRevision(label, "local");
  renderPreview();
}

function addRevision(label, kind = state.documentMode) {
  const id = globalThis.crypto?.randomUUID?.() || `revision-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  state.revisions.push({
    id,
    label: excerpt(label, 42),
    createdAt: Date.now(),
    kind,
    document: snapshotDocument(state.document),
    coverage: clone(state.coverage),
    aiModel: state.aiModel,
    sourceSignature: sourceSignature(state.source)
  });
  state.revisions = state.revisions.slice(-12);
  state.activeRevisionId = "";
}

function draftPayload() {
  const live = state.activeRevisionId && state.liveState ? state.liveState : {
    document: state.document,
    documentMode: state.documentMode,
    coverage: state.coverage,
    aiModel: state.aiModel
  };
  return {
    source: state.source,
    sourceSignature: sourceSignature(state.source),
    fileName: state.fileName,
    sourceType: state.sourceType,
    document: snapshotDocument(live.document),
    documentMode: live.documentMode,
    coverage: live.coverage,
    aiModel: live.aiModel,
    revisions: state.revisions,
    savedAt: Date.now()
  };
}

async function persistDraftNow() {
  try {
    await saveDraft(draftPayload());
    element.saveState.textContent = "草稿已保存";
  } catch (error) {
    element.saveState.textContent = "草稿未保存";
    showToast(error.message || "草稿保存失败");
  }
}

function saveDraftSoon() {
  clearTimeout(saveTimer);
  element.saveState.textContent = "等待保存…";
  saveTimer = setTimeout(persistDraftNow, 650);
}

function saveSourceSoon() {
  clearTimeout(sourceSaveTimer);
  sourceSaveTimer = setTimeout(persistDraftNow, 140);
}

async function persistPreferences() {
  try {
    state.preferences = await savePreferences(state.preferences);
  } catch {
    showToast("偏好设置保存失败");
  }
}

function activateEditorTab(tab) {
  editorArea.dataset.activeEditor = tab;
  for (const button of editorTabs) {
    const active = button.dataset.editorTab === tab;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  }
}

function setCompactTab(tab) {
  document.body.dataset.compactTab = tab;
  const sourceActive = tab === "source";
  element.compactSourceTab.classList.toggle("is-active", sourceActive);
  element.compactPreviewTab.classList.toggle("is-active", !sourceActive);
  element.compactSourceTab.setAttribute("aria-selected", String(sourceActive));
  element.compactPreviewTab.setAttribute("aria-selected", String(!sourceActive));
}

async function applyPageCapture(capture) {
  if (!capture || (capture.id && capture.id === lastPageCaptureId)) return;
  if (capture.id) lastPageCaptureId = capture.id;
  if (!capture.ok) {
    const message = capture.error || "没有识别到当前 AI 回答";
    setStatus(message, "error");
    showToast(message);
    return;
  }
  if (state.busy) {
    state.activeGenerationId = null;
    state.abortController?.abort();
  }
  let source = "";
  try {
    source = capture.markdown || (capture.html ? htmlToMarkdown(capture.html) : String(capture.text || "").trim());
  } catch {
    source = String(capture.text || "").trim();
  }
  if (!source) {
    setStatus("识别到了回答区域，但没有可导入的正文", "error");
    showToast("没有可导入的回答正文");
    return;
  }
  state.source = source;
  state.fileName = `${capture.providerLabel || "AI"} 当前回答.md`;
  state.sourceType = "markdown";
  state.revisions = [];
  element.sourceInput.value = source;
  element.sourceInput.setSelectionRange(source.length, source.length);
  rebuildLocal({ record: true, label: `导入 ${capture.providerLabel || "AI"} 当前回答` });
  setCompactTab("preview");
  await persistDraftNow();
  const suffix = capture.truncated ? "（回答过长，已按安全上限截取）" : "";
  setStatus(`已导入当前 ${capture.providerLabel || "AI"} 回答并完成本地排版${suffix}`, capture.truncated ? "neutral" : "success");
  showToast(`当前回答已导入并排版；需要改写措辞时再点 AI 润色`);
}

function listenForPageCapture() {
  if (!globalThis.chrome?.runtime?.onMessage) return;
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== "noteweave-page-capture") return;
    consumePendingPageCapture()
      .then((pending) => applyPageCapture(pending || message.capture))
      .catch(() => applyPageCapture(message.capture));
  });
}

function handleSourceInput() {
  if (state.busy) {
    state.activeGenerationId = null;
    state.abortController?.abort();
  }
  if (state.activeRevisionId && state.liveState) {
    state.document = clone(state.liveState.document);
    state.coverage = clone(state.liveState.coverage);
    state.aiModel = state.liveState.aiModel;
  }
  state.source = element.sourceInput.value;
  state.documentMode = "local";
  state.activeRevisionId = "";
  updateSourceStats();
  saveSourceSoon();
  setStatus("正在更新本地预览…", "busy");
  clearTimeout(sourceTimer);
  sourceTimer = setTimeout(() => {
    rebuildLocal();
    setStatus("本地预览已更新", "success");
  }, 320);
}

function setAiBusy(busy) {
  state.busy = busy;
  element.aiRenderButton.classList.toggle("is-busy", busy);
  element.aiRenderButton.querySelector("strong").textContent = busy ? "取消本次生成" : "AI 润色并预览";
  element.aiRenderButton.querySelector(".action-arrow").textContent = busy ? "×" : "→";
  element.continueButton.disabled = busy;
  element.localRenderButton.disabled = busy;
}

async function runAi(instruction = "") {
  if (state.busy) {
    state.activeGenerationId = null;
    state.abortController?.abort();
    setStatus("正在取消本次 AI 生成…", "neutral");
    return;
  }
  if (!state.source.trim()) {
    showToast("请先输入或导入笔记");
    element.sourceInput.focus();
    return;
  }

  const generationId = globalThis.crypto?.randomUUID?.() || `generation-${Date.now()}`;
  const requestSource = state.source;
  const requestSignature = sourceSignature(requestSource);
  const requestFileName = state.fileName;
  const requestPreferences = clone(state.preferences);
  const requestDocument = clone(state.document);
  const requestDocumentMode = state.documentMode;
  const providerName = requestPreferences.provider;
  const provider = PROVIDERS[providerName];
  let requestBaseUrl = null;
  try {
    requestBaseUrl = isLocalProvider(providerName) ? getProviderBaseUrl(providerName, requestPreferences.endpoints) : null;
  } catch (error) {
    setStatus(error.message || "本地模型地址无效", "error");
    showToast(error.message || "本地模型地址无效");
    return;
  }
  const requestModel = requestPreferences.models[providerName]?.trim() || "";
  const configurationStillCurrent = () => {
    if (state.preferences.provider !== providerName) return false;
    if ((state.preferences.models[providerName]?.trim() || "") !== requestModel) return false;
    if (!isLocalProvider(providerName)) return true;
    try {
      return getProviderBaseUrl(providerName, state.preferences.endpoints) === requestBaseUrl;
    } catch {
      return false;
    }
  };
  state.activeGenerationId = generationId;
  setAiBusy(true);
  setStatus(`正在申请 ${provider.label} 连接权限…`, "busy");

  try {
    const granted = await requestProviderPermission(providerName, requestBaseUrl);
    if (!granted) {
      setStatus(`未获得 ${provider.label} API 域名访问权限`, "error");
      showToast("需要允许对应 API 域名，扩展才能发送本次请求");
      return;
    }

    const apiKey = await getSessionApiKey(providerName);
    if ((provider.requiresApiKey && !apiKey) || !requestModel) {
      setStatus(`请先完成 ${provider.label} 设置`, "error");
      await openSettings();
      if (!requestModel) element.settingsModel.focus();
      else if (!apiKey) element.settingsApiKey.focus();
      return;
    }

    if (state.activeGenerationId !== generationId
      || sourceSignature(state.source) !== requestSignature
      || state.preferences.structure !== requestPreferences.structure
      || !configurationStillCurrent()) {
      setStatus("原文或结构已变化，已取消过期的 AI 请求", "neutral");
      return;
    }

    const requestLocal = createArticleDocument(requestSource, {
      fileName: requestFileName,
      structure: requestPreferences.structure
    });
    state.abortController = new AbortController();
    setStatus(`${provider.label} 正在整理结构与措辞…`, "busy");
    const result = await requestAiPage({
      provider: providerName,
      apiKey,
      model: requestModel,
      baseUrl: requestBaseUrl,
      sourceBlocks: requestLocal.blocks,
      media: requestLocal.document.media || [],
      currentDocument: (instruction.trim() || requestDocumentMode === "ai") ? requestDocument : null,
      instruction,
      structure: requestPreferences.structure,
      theme: requestPreferences.theme,
      sendImages: requestPreferences.sendImages,
      signal: state.abortController.signal
    });
    const contextStillCurrent = state.activeGenerationId === generationId
      && sourceSignature(state.source) === requestSignature
      && state.preferences.structure === requestPreferences.structure
      && configurationStillCurrent();
    if (!contextStillCurrent) {
      setStatus("原文或结构已变化，已丢弃过期的 AI 响应", "neutral");
      return;
    }
    const normalized = normalizeAiDocument(result.payload, {
      sourceBlocks: requestLocal.blocks,
      fallbackDocument: requestLocal.document
    });
    state.blocks = requestLocal.blocks;
    state.media = requestLocal.document.media || [];
    state.localDocument = requestLocal.document;
    state.document = normalized.document;
    state.documentMode = "ai";
    state.coverage = normalized.coverage;
    state.aiModel = result.model;
    state.activeRevisionId = "";
    addRevision(instruction.trim() ? `修改：${instruction.trim()}` : "AI 润色预览", "ai");
    element.instructionInput.value = "";
    renderPreview();
    const usage = result.usage?.total_tokens ? ` · ${Number(result.usage.total_tokens).toLocaleString("zh-CN")} tokens` : "";
    const vision = result.visionCount ? ` · 已解析 ${result.visionCount} 张图片` : "";
    const fallback = result.formatFallback ? " · 已降级为兼容 JSON 模式" : "";
    setStatus(`AI 页面已生成${usage}${vision}${fallback}`, "success");
    if (window.innerWidth <= 800) setCompactTab("preview");
  } catch (error) {
    if (error?.name === "AbortError") {
      setStatus("已取消本次 AI 生成", "neutral");
    } else if (error?.name === "TimeoutError") {
      setStatus("AI 请求超时，请稍后重试", "error");
      showToast(isLocalProvider(providerName) ? "本地模型生成超时，已自动取消" : "云端模型请求超时，已自动取消");
    } else {
      setStatus(error.message || "AI 生成失败", "error");
      showToast(error.message || "AI 生成失败");
    }
  } finally {
    if (state.activeGenerationId === generationId) state.activeGenerationId = null;
    setAiBusy(false);
    state.abortController = null;
  }
}

async function copyHtml() {
  try {
    await navigator.clipboard.writeText(state.html);
    showToast("HTML 已复制到剪贴板");
  } catch {
    activateEditorTab("html");
    element.htmlOutput.focus();
    element.htmlOutput.select();
    document.execCommand("copy");
    showToast("HTML 已复制");
  }
}

function safeFileName(value) {
  return (value || "noteweave-page").replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim().slice(0, 90) || "noteweave-page";
}

function exportHtml() {
  const blob = new Blob([state.html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${safeFileName(state.document?.title)}.html`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus("单文件 HTML 已导出", "success");
}

async function openSettings() {
  resetSecretVisibility();
  if (!element.settingsDialog.open) element.settingsDialog.showModal();
  element.settingsProvider.value = state.preferences.provider;
  await refreshSettingsForm(state.preferences.provider);
}

function resetSecretVisibility() {
  element.settingsApiKey.type = "password";
  element.toggleKeyButton.textContent = "显示";
}

function closeSettings() {
  state.modelDiscoveryId = null;
  element.settingsToast.classList.remove("is-visible");
  resetSecretVisibility();
  element.settingsDialog.close();
}

async function refreshSettingsForm(providerName) {
  const provider = PROVIDERS[providerName];
  const local = isLocalProvider(providerName);
  state.modelDiscoveryId = null;
  element.localModelOptions.replaceChildren();
  element.localModelOptions.hidden = true;
  element.settingsEndpoint.value = local
    ? (state.preferences.endpoints?.[providerName] || provider.defaultBaseUrl)
    : provider.endpoint;
  element.settingsEndpoint.readOnly = !local;
  element.settingsEndpointLabel.textContent = local ? "本地 API Base URL" : "固定 API 地址";
  const localHints = {
    ollama: "默认 11434；使用 /v1 OpenAI 兼容接口。连接失败时检查 OLLAMA_ORIGINS。",
    lmstudio: "默认 1234；开启 CORS、关闭 Serve on Local Network，并把 Context Length 设为至少 16K。",
    llamacpp: "默认 8080；推荐用 --host 127.0.0.1、--alias 与 --api-key 启动。",
    local: "仅允许 localhost / 127.0.0.1；根地址会自动补为 /v1。"
  };
  element.settingsEndpointHint.textContent = local ? localHints[providerName] : "地址由扩展固定，不能改为第三方代理。";
  element.discoverModelsButton.hidden = !local;
  element.discoverModelsButton.disabled = false;
  element.discoverModelsButton.textContent = "读取模型";
  element.settingsModel.value = state.preferences.models[providerName] || provider.defaultModel;
  element.settingsModel.placeholder = provider.modelHint;
  element.modelHint.textContent = provider.modelHint;
  element.settingsApiKeyLabel.textContent = local ? "API Token（可留空）" : "API Key";
  element.settingsApiKey.placeholder = local ? "可选：本地服务认证 Token" : "仅保存在 storage.session";
  const apiKey = await getSessionApiKey(providerName);
  if (element.settingsProvider.value !== providerName) return;
  element.settingsApiKey.value = apiKey;
  element.sendImagesToggle.checked = Boolean(state.preferences.sendImages);
  element.sendImagesToggle.disabled = !provider.supportsVision;
  element.visionOption.classList.toggle("is-disabled", !provider.supportsVision);
  element.visionOptionHint.textContent = local
    ? "仅把已嵌入的本地图片发送给本机模型；最多 4 张、总数据约 6 MB。"
    : "最多发送 4 张、总数据约 6 MB；关闭时模型只看到媒体名称与位置。";
  element.settingsPrivacyText.textContent = local
    ? "笔记只会发往所填的本机回环地址。请勿把服务监听到 0.0.0.0；本地网关是否继续转发云端取决于其自身配置。"
    : "笔记和已勾选图片会直接发往所选云端服务商。扩展不内置开发者密钥、不采集遥测，也不执行模型返回的代码。";
  element.settingsPermissionState.textContent = local
    ? "首次连接时 Chrome 会询问 localhost / 127.0.0.1 访问权限。"
    : "首次连接时 Chrome 会询问该 API 域名的访问权限。";
}

async function saveSettingsFromDialog() {
  const providerName = element.settingsProvider.value;
  const provider = PROVIDERS[providerName];
  const local = isLocalProvider(providerName);
  const model = element.settingsModel.value.trim() || provider.defaultModel;
  const apiKey = element.settingsApiKey.value.trim();
  if (!model) {
    showToast("请填写模型 ID 或推理接入点");
    element.settingsModel.focus();
    return;
  }
  if (provider.requiresApiKey && !apiKey) {
    showToast("请填写 API Key");
    element.settingsApiKey.focus();
    return;
  }

  let baseUrl = null;
  try {
    baseUrl = local ? normalizeLocalBaseUrl(element.settingsEndpoint.value) : null;
  } catch (error) {
    showToast(error.message || "本地 API 地址无效");
    element.settingsEndpoint.focus();
    return;
  }
  const permissionPromise = requestProviderPermission(providerName, baseUrl);
  if (state.busy) {
    state.activeGenerationId = null;
    state.abortController?.abort();
  }
  state.preferences.provider = providerName;
  state.preferences.models[providerName] = model;
  if (local) state.preferences.endpoints[providerName] = baseUrl;
  state.preferences.sendImages = provider.supportsVision && element.sendImagesToggle.checked;
  await Promise.all([setSessionApiKey(providerName, apiKey), persistPreferences()]);
  const granted = await permissionPromise;
  if (!granted) {
    element.settingsPermissionState.textContent = "未获得 API 域名权限；设置已保存，但暂时不能调用。";
    showToast("Chrome 未授予对应 API 域名权限");
    return;
  }
  element.providerActionLabel.textContent = provider.label;
  closeSettings();
  setStatus(`${provider.label} 设置已保存，可开始 AI 润色`, "success");
  showToast(local ? "本地模型设置已保存" : "AI 设置已保存；密钥仅限本次会话");
}

async function discoverModelsFromSettings() {
  const providerName = element.settingsProvider.value;
  if (!isLocalProvider(providerName)) return;
  let baseUrl;
  try {
    baseUrl = normalizeLocalBaseUrl(element.settingsEndpoint.value);
  } catch (error) {
    showToast(error.message || "本地 API 地址无效");
    element.settingsEndpoint.focus();
    return;
  }
  const discoveryId = globalThis.crypto?.randomUUID?.() || `models-${Date.now()}`;
  state.modelDiscoveryId = discoveryId;
  element.discoverModelsButton.disabled = true;
  element.discoverModelsButton.textContent = "检测中…";
  element.modelHint.textContent = "正在连接本地服务并读取 /v1/models…";
  const permissionPromise = requestProviderPermission(providerName, baseUrl);
  try {
    const granted = await permissionPromise;
    if (!granted) throw new Error("Chrome 未授予本地 API 访问权限。");
    const models = await discoverLocalModels({
      provider: providerName,
      baseUrl,
      apiKey: element.settingsApiKey.value.trim()
    });
    const endpointUnchanged = element.settingsProvider.value === providerName
      && normalizeLocalBaseUrl(element.settingsEndpoint.value) === baseUrl;
    if (state.modelDiscoveryId !== discoveryId || !endpointUnchanged) return;
    element.localModelOptions.replaceChildren(...models.map((model) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "model-option";
      option.dataset.modelId = model.id;
      if (Number.isFinite(model.parameterBillions)) option.dataset.parameterBillions = String(model.parameterBillions);
      option.setAttribute("role", "option");
      option.textContent = model.label;
      return option;
    }));
    element.localModelOptions.hidden = models.length === 0;
    if (models.length && !element.settingsModel.value.trim()) element.settingsModel.value = models[0].id;
    const compactModels = models.filter((model) => model.recommendedSize === true).length;
    element.modelHint.textContent = models.length
      ? `已发现 ${models.length} 个可用模型${compactModels ? `，其中 ${compactModels} 个识别为 14B 以下` : ""}；可直接输入或从建议中选择。`
      : "服务已连接，但 /v1/models 没有返回文本模型；仍可手动填写 model id。";
    setStatus(`${PROVIDERS[providerName].label} 已连接，发现 ${models.length} 个模型`, "success");
  } catch (error) {
    if (state.modelDiscoveryId === discoveryId) {
      element.modelHint.textContent = error.message || "本地模型读取失败";
      showToast(error.message || "本地模型读取失败");
    }
  } finally {
    if (state.modelDiscoveryId === discoveryId) {
      state.modelDiscoveryId = null;
      element.discoverModelsButton.disabled = false;
      element.discoverModelsButton.textContent = "读取模型";
    }
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error("图片读取失败"));
    reader.readAsDataURL(file);
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("图片压缩失败")), type, quality));
}

async function prepareImage(file) {
  if (!/^image\/(?:png|jpeg|webp|gif)$/i.test(file.type)) throw new Error(`不支持图片格式：${file.type || file.name}`);
  if (file.size > 10_000_000) throw new Error(`${file.name} 超过 10 MB，请先压缩。`);
  if (file.type === "image/gif") {
    if (file.size > 1_500_000) throw new Error("动图需小于 1.5 MB，避免草稿超过浏览器存储上限。");
    return { dataUrl: await fileToDataUrl(file), width: null, height: null };
  }
  const bitmap = await createImageBitmap(file);
  const maxSide = 1600;
  const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * ratio));
  const height = Math.max(1, Math.round(bitmap.height * ratio));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d", { alpha: true }).drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  let blob = await canvasToBlob(canvas, "image/webp", .84);
  if (blob.size > 1_600_000) blob = await canvasToBlob(canvas, "image/webp", .68);
  if (blob.size > 2_000_000) throw new Error(`${file.name} 压缩后仍超过 2 MB，请先缩小尺寸。`);
  return { dataUrl: await fileToDataUrl(blob), width, height };
}

function insertAtCursor(text) {
  const editor = element.sourceInput;
  const start = Number.isInteger(editor.selectionStart) ? editor.selectionStart : state.source.length;
  const end = Number.isInteger(editor.selectionEnd) ? editor.selectionEnd : start;
  const before = state.source.slice(0, start);
  const after = state.source.slice(end);
  const prefix = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
  const suffix = after && !after.startsWith("\n\n") ? (after.startsWith("\n") ? "\n" : "\n\n") : "";
  state.source = `${before}${prefix}${text}${suffix}${after}`;
  element.sourceInput.value = state.source;
  const cursor = before.length + prefix.length + text.length;
  editor.setSelectionRange(cursor, cursor);
}

async function addImageFile(file) {
  const currentImages = (state.source.match(/data:image\//gi) || []).length;
  if (currentImages >= 8) throw new Error("首版最多嵌入 8 张本地图片，请先导出或拆分文档。");
  const prepared = await prepareImage(file);
  const alt = file.name.replace(/\.[^.]+$/, "").replace(/[\[\]()\n\r]/g, " ").trim() || "图片";
  const dimensions = prepared.width ? ` "${prepared.width}×${prepared.height}"` : "";
  insertAtCursor(`![${alt}](${prepared.dataUrl}${dimensions})`);
}

async function handleFiles(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  if (state.busy) {
    state.activeGenerationId = null;
    state.abortController?.abort();
  }
  const documentFile = files.find((file) => /\.(?:md|markdown|txt|html?|htm)$/i.test(file.name));
  const imageFiles = files.filter((file) => /^image\/(?:png|jpeg|webp|gif)$/i.test(file.type));
  try {
    if (!documentFile && !imageFiles.length) throw new Error("仅支持 Markdown、TXT、HTML、PNG、JPEG、WebP 和 GIF。");
    if (documentFile) {
      if (documentFile.size > 5_000_000) throw new Error("文档超过 5 MB，请先拆分后再导入。");
      let source = await documentFile.text();
      const isHtml = /\.html?$/i.test(documentFile.name);
      if (isHtml) source = htmlToMarkdown(source);
      state.source = source;
      state.fileName = documentFile.name;
      state.sourceType = isHtml ? "html" : (/\.txt$/i.test(documentFile.name) ? "text" : "markdown");
      state.revisions = [];
      element.sourceInput.value = source;
      element.sourceInput.setSelectionRange(source.length, source.length);
    }
    for (const image of imageFiles) await addImageFile(image);
    rebuildLocal({ record: true, label: documentFile ? `导入 ${documentFile.name}` : `加入 ${imageFiles.length} 张图片` });
    await persistPreferences();
    setStatus(documentFile ? "文档已导入并完成本地转换" : "图片已嵌入页面", "success");
    showToast(documentFile ? `已导入 ${documentFile.name}` : `已嵌入 ${imageFiles.length} 张图片`);
  } catch (error) {
    setStatus(error.message || "文件导入失败", "error");
    showToast(error.message || "文件导入失败");
  } finally {
    element.fileInput.value = "";
  }
}

async function createBlankDocument() {
  if (state.source.trim() && !confirm("新建页面会清空当前编辑区；已保存的导出文件不会受影响。继续吗？")) return;
  if (state.busy) {
    state.activeGenerationId = null;
    state.abortController?.abort();
  }
  state.source = "";
  state.fileName = "";
  state.sourceType = "markdown";
  state.revisions = [];
  element.sourceInput.value = "";
  rebuildLocal();
  await clearDraft();
  await persistPreferences();
  element.sourceInput.focus();
  setStatus("已新建空白页面", "neutral");
}

function restoreRevision(id) {
  if (!id) {
    if (state.liveState) {
      state.document = clone(state.liveState.document);
      state.documentMode = state.liveState.documentMode;
      state.coverage = clone(state.liveState.coverage);
      state.aiModel = state.liveState.aiModel;
    }
    state.activeRevisionId = "";
    renderPreview({ persist: false });
    return;
  }
  const revision = state.revisions.find((item) => item.id === id);
  if (!revision) return;
  if (revision.sourceSignature && revision.sourceSignature !== sourceSignature(state.source)) {
    showToast("该版本属于另一份原文，无法在当前媒体映射下恢复");
    updateRevisionOptions();
    return;
  }
  state.activeRevisionId = id;
  if (revision.kind === "ai") {
    try {
      const restored = restoreProtectedAiDocument(revision.document);
      state.document = restored.document;
      state.coverage = restored.coverage;
    } catch {
      showToast("该旧版本无法通过原文完整性核验");
      state.activeRevisionId = "";
      updateRevisionOptions();
      return;
    }
  } else {
    state.document = hydrateDocument(revision.document);
    state.coverage = clone(revision.coverage) || localCoverage();
  }
  state.documentMode = revision.kind;
  state.aiModel = revision.aiModel || "";
  renderPreview({ persist: false });
  setStatus(`已恢复版本：${revision.label}`, "success");
}

function bindEvents() {
  element.newButton.addEventListener("click", createBlankDocument);
  element.importButton.addEventListener("click", () => element.fileInput.click());
  element.fileInput.addEventListener("change", () => handleFiles(element.fileInput.files));
  element.fullScreenButton.addEventListener("click", async () => {
    clearTimeout(saveTimer);
    clearTimeout(sourceSaveTimer);
    await persistDraftNow();
    const url = globalThis.chrome?.runtime?.getURL ? chrome.runtime.getURL("studio.html?view=full") : location.href;
    if (globalThis.chrome?.tabs?.create) {
      chrome.tabs.create({ url });
      if (!location.search.includes("view=full")) window.close();
    } else {
      window.open(url, "_blank", "noopener");
    }
  });
  element.settingsButton.addEventListener("click", openSettings);
  element.copyHtmlButton.addEventListener("click", copyHtml);
  element.exportButton.addEventListener("click", exportHtml);
  element.sourceInput.addEventListener("input", handleSourceInput);
  element.localRenderButton.addEventListener("click", () => {
    rebuildLocal({ record: true });
    setStatus("已按当前结构偏好完成本地排版", "success");
  });
  element.aiRenderButton.addEventListener("click", () => runAi());
  element.continueButton.addEventListener("click", () => {
    const instruction = element.instructionInput.value.trim();
    if (!instruction) {
      showToast("先写下这轮想修改什么");
      element.instructionInput.focus();
      return;
    }
    runAi(instruction);
  });
  element.instructionInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      element.continueButton.click();
    }
  });

  for (const button of editorTabs) button.addEventListener("click", () => activateEditorTab(button.dataset.editorTab));
  element.compactSourceTab.addEventListener("click", () => setCompactTab("source"));
  element.compactPreviewTab.addEventListener("click", () => setCompactTab("preview"));
  for (const button of deviceButtons) {
    button.addEventListener("click", () => {
      element.previewStage.dataset.device = button.dataset.device;
      for (const item of deviceButtons) {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-pressed", String(active));
      }
    });
  }

  element.themeSelect.addEventListener("change", async () => {
    state.preferences.theme = element.themeSelect.value;
    renderPreview();
    await persistPreferences();
  });
  element.remoteMediaToggle.addEventListener("change", async () => {
    state.preferences.allowRemoteMedia = element.remoteMediaToggle.checked;
    renderPreview();
    await persistPreferences();
    setStatus(element.remoteMediaToggle.checked ? "已允许加载 HTTPS 外链媒体" : "外链媒体已隐藏", "neutral");
  });

  element.structureSelect.addEventListener("change", async () => {
    state.preferences.structure = element.structureSelect.value;
    if (state.documentMode === "local") rebuildLocal();
    await persistPreferences();
  });
  element.revisionSelect.addEventListener("change", () => restoreRevision(element.revisionSelect.value));

  element.settingsCloseButton.addEventListener("click", closeSettings);
  element.settingsCancelButton.addEventListener("click", closeSettings);
  element.settingsProvider.addEventListener("change", () => refreshSettingsForm(element.settingsProvider.value));
  element.discoverModelsButton.addEventListener("click", discoverModelsFromSettings);
  element.localModelOptions.addEventListener("click", (event) => {
    const option = event.target.closest(".model-option");
    if (!option || !element.localModelOptions.contains(option)) return;
    element.settingsModel.value = option.dataset.modelId || "";
    element.localModelOptions.hidden = true;
    const parameterBillions = option.dataset.parameterBillions ? Number(option.dataset.parameterBillions) : Number.NaN;
    const sizeHint = Number.isFinite(parameterBillions)
      ? parameterBillions <= 14 ? ` · ${parameterBillions.toFixed(1)}B` : ` · ${parameterBillions.toFixed(1)}B，超过 14B 目标`
      : "";
    element.modelHint.textContent = `已选择 ${element.settingsModel.value}${sizeHint}`;
    element.settingsModel.focus();
  });
  element.settingsSaveButton.addEventListener("click", saveSettingsFromDialog);
  element.settingsForm.addEventListener("submit", (event) => {
    event.preventDefault();
    saveSettingsFromDialog();
  });
  element.settingsDialog.addEventListener("close", resetSecretVisibility);
  element.toggleKeyButton.addEventListener("click", () => {
    const reveal = element.settingsApiKey.type === "password";
    element.settingsApiKey.type = reveal ? "text" : "password";
    element.toggleKeyButton.textContent = reveal ? "隐藏" : "显示";
  });

  element.sourceInput.addEventListener("paste", async (event) => {
    const imageFiles = [...(event.clipboardData?.items || [])]
      .filter((item) => item.kind === "file" && /^image\//.test(item.type))
      .map((item) => item.getAsFile())
      .filter(Boolean);
    if (!imageFiles.length) return;
    event.preventDefault();
    await handleFiles(imageFiles);
  });

  editorArea.addEventListener("dragenter", (event) => {
    event.preventDefault();
    dragDepth += 1;
    editorArea.classList.add("is-dragging");
  });
  editorArea.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  });
  editorArea.addEventListener("dragleave", (event) => {
    event.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) editorArea.classList.remove("is-dragging");
  });
  editorArea.addEventListener("drop", async (event) => {
    event.preventDefault();
    dragDepth = 0;
    editorArea.classList.remove("is-dragging");
    await handleFiles(event.dataTransfer?.files || []);
  });
}

async function initialize() {
  populateThemes();
  await initializeStorageAccess();
  const [preferences, draft] = await Promise.all([loadPreferences(), loadDraft()]);
  state.preferences = preferences;
  if (!PROVIDERS[state.preferences.provider]) state.preferences.provider = "deepseek";
  await persistPreferences();
  state.source = typeof draft?.source === "string" ? draft.source : SAMPLE_SOURCE;
  state.fileName = draft?.fileName === "NoteReader 快速开始.md" ? "" : (draft?.fileName || "");
  state.sourceType = draft?.sourceType || "markdown";
  state.documentMode = draft?.documentMode || "local";
  state.coverage = draft?.coverage || null;
  state.aiModel = draft?.aiModel || "";
  const draftRevisions = Array.isArray(draft?.revisions) ? draft.revisions.slice(-12) : [];

  const local = createArticleDocument(state.source, {
    fileName: state.fileName,
    structure: state.preferences.structure
  });
  state.blocks = local.blocks;
  state.media = local.document.media || [];
  state.localDocument = local.document;
  if (draft?.document && draft.documentMode === "ai") {
    try {
      const restored = restoreProtectedAiDocument(draft.document);
      state.document = restored.document;
      state.coverage = restored.coverage;
    } catch {
      state.document = clone(local.document);
      state.documentMode = "local";
      state.coverage = localCoverage();
    }
  } else {
    state.document = clone(local.document);
    state.coverage = localCoverage();
  }
  state.revisions = draftRevisions.map((revision) => {
    if (revision?.kind !== "ai" || !revision.document || (revision.sourceSignature && revision.sourceSignature !== sourceSignature(state.source))) return revision;
    try {
      const restored = restoreProtectedAiDocument(revision.document);
      return { ...revision, document: snapshotDocument(restored.document), coverage: restored.coverage };
    } catch {
      return null;
    }
  }).filter(Boolean);

  element.sourceInput.value = state.source;

  element.structureSelect.value = state.preferences.structure;
  element.themeSelect.value = THEMES[state.preferences.theme] ? state.preferences.theme : DEFAULT_THEME;
  state.preferences.theme = element.themeSelect.value;
  element.remoteMediaToggle.checked = Boolean(state.preferences.allowRemoteMedia);
  element.providerActionLabel.textContent = PROVIDERS[state.preferences.provider]?.label || PROVIDERS.deepseek.label;
  bindEvents();
  renderPreview({ persist: false });
  setStatus(draft ? "已恢复上次草稿" : "示例已就绪，可直接体验", "success");
  listenForPageCapture();
  const pendingCapture = await consumePendingPageCapture();
  if (pendingCapture) await applyPageCapture(pendingCapture);
  if (location.search.includes("view=full")) {
    element.fullScreenButton.style.display = "none";
  }
  if (new URLSearchParams(location.search).get("settings") === "1") await openSettings();

  if (!draft) saveDraftSoon();
}

initialize().catch((error) => {
  setStatus(error.message || "工作台初始化失败", "error");
  showToast(error.message || "工作台初始化失败");
});
