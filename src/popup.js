import { createArticleDocument, htmlToMarkdown } from "./document.js";
import { captureFullConversation, captureLatestAssistantAnswer, captureReadablePage, compactConversationTitle, providerForPage } from "./page-capture.js";
import { DEFAULT_THEME } from "./theme-config.js";
import { THEMES } from "./templates.js";

const ACTIVE_RENDER_KEY = "noteweaveActivePageRenderV1";
const elements = {
  siteLabel: document.getElementById("siteLabel"),
  captureMode: document.getElementById("captureMode"),
  modeHint: document.getElementById("modeHint"),
  templateGrid: document.getElementById("templateGrid"),
  renderButton: document.getElementById("renderButton"),
  statusMessage: document.getElementById("statusMessage"),
  workspaceButton: document.getElementById("workspaceButton"),
  settingsButton: document.getElementById("settingsButton")
};

let activeTab = null;
let provider = null;
let selectedTheme = DEFAULT_THEME;

function setStatus(message, tone = "neutral") {
  elements.statusMessage.textContent = message;
  elements.statusMessage.dataset.tone = tone;
}

function renderThemeOptions() {
  const swatches = {
    aurora: "#bfe965",
    "editorial-news": "#c9142f", "notion-pre-ai": "#3b6f68", "active-theory": "#d66e45"
  };
  elements.templateGrid.replaceChildren(...Object.entries(THEMES).map(([id, theme]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `template-option${id === selectedTheme ? " is-active" : ""}`;
    button.dataset.theme = id;
    button.style.setProperty("--swatch", swatches[id] || "#315f4c");
    const title = document.createElement("strong");
    title.textContent = theme.label;
    const description = document.createElement("small");
    description.textContent = theme.description;
    button.append(title, description);
    return button;
  }));
}

function updateModeHint() {
  const mode = elements.captureMode.value;
  if (mode === "conversation") elements.modeHint.textContent = "按页面顺序读取当前会话中全部问题和全部回答。";
  else if (mode === "answer") elements.modeHint.textContent = "只读取当前对话最后一条 AI 助手回答。";
  else if (mode === "page") elements.modeHint.textContent = "提取当前网页的主文章区域，过滤导航、表单和按钮。";
  else elements.modeHint.textContent = provider ? `已识别 ${provider.label}，将提取当前会话全部问答。` : "将自动提取当前网页主正文。";
}

async function initialize() {
  renderThemeOptions();
  [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  provider = providerForPage(activeTab?.url || "");
  let label = "当前页面";
  try { label = new URL(activeTab.url).hostname || activeTab.title || label; } catch { label = activeTab?.title || label; }
  elements.siteLabel.textContent = provider ? `${provider.label} · 完整对话` : label;
  updateModeHint();
}

async function renderCurrentPage() {
  if (!activeTab?.id) return setStatus("无法读取当前标签页。", "error");
  let protocol = "";
  try { protocol = new URL(activeTab.url).protocol; } catch { protocol = ""; }
  if (!/^https?:$/.test(protocol)) return setStatus("此页面受 Chrome 保护，不能直接渲染。", "error");
  const requestedMode = elements.captureMode.value;
  const useConversation = requestedMode === "conversation" || (requestedMode === "smart" && provider);
  const useAnswer = requestedMode === "answer";
  if ((useConversation || useAnswer) && !provider) return setStatus("当前不是已支持的 AI 对话页，请选择“当前网页主正文”。", "error");

  elements.renderButton.disabled = true;
  setStatus("正在提取正文并生成新版式…");
  try {
    const execution = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      func: useConversation ? captureFullConversation : useAnswer ? captureLatestAssistantAnswer : captureReadablePage,
      args: useConversation
        ? [provider.id, provider.label, compactConversationTitle(activeTab.title, `${provider.label} 完整对话`)]
        : useAnswer ? [provider.id, provider.label] : []
    });
    const capture = execution?.[0]?.result;
    if (!capture?.ok) throw new Error(capture?.error || "没有识别到可渲染的正文。");
    let source = capture.html ? htmlToMarkdown(capture.html) : String(capture.text || "").trim();
    if (!source) throw new Error("提取结果为空。");
    const local = createArticleDocument(source, { fileName: capture.title || activeTab.title || "当前页面", structure: "auto" });
    const id = crypto.randomUUID();
    const payload = {
      id,
      theme: selectedTheme,
      source,
      document: local.document,
      capture: { ...capture, markdown: source },
      originalUrl: activeTab.url,
      createdAt: Date.now()
    };
    await chrome.storage.session.set({ [ACTIVE_RENDER_KEY]: payload });
    await chrome.tabs.update(activeTab.id, { url: chrome.runtime.getURL(`viewer.html?id=${encodeURIComponent(id)}`) });
    window.close();
  } catch (error) {
    setStatus(error.message || "页面渲染失败，请刷新后重试。", "error");
    elements.renderButton.disabled = false;
  }
}

elements.templateGrid.addEventListener("click", (event) => {
  const option = event.target.closest(".template-option");
  if (!option) return;
  selectedTheme = option.dataset.theme;
  renderThemeOptions();
});
elements.captureMode.addEventListener("change", updateModeHint);
elements.renderButton.addEventListener("click", renderCurrentPage);
elements.workspaceButton.addEventListener("click", async () => {
  if (activeTab?.windowId) await chrome.sidePanel.open({ windowId: activeTab.windowId });
  window.close();
});
elements.settingsButton.addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("studio.html?view=full&settings=1") }));

initialize().catch(() => setStatus("无法初始化页面渲染器。", "error"));
