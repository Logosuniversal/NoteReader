import { DEFAULT_THEME } from "./theme-config.js";
import { THEMES, renderArticle } from "./templates.js";

const ACTIVE_RENDER_KEY = "noteweaveActivePageRenderV1";
const PENDING_CAPTURE_KEY = "noteweavePendingPageCaptureV1";
const elements = {
  backButton: document.getElementById("backButton"),
  pageTitle: document.getElementById("pageTitle"),
  pageMeta: document.getElementById("pageMeta"),
  themeSelect: document.getElementById("themeSelect"),
  editButton: document.getElementById("editButton"),
  exportButton: document.getElementById("exportButton"),
  viewerFrame: document.getElementById("viewerFrame"),
  viewerError: document.getElementById("viewerError")
};

let payload = null;
let renderedHtml = "";
let previewUrl = "";

function attachPreviewNavigation() {
  const previewDocument = elements.viewerFrame.contentDocument;
  if (!previewDocument) return;
  previewDocument.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link) return;
    const rawHref = link.getAttribute("href") || "";
    if (rawHref.startsWith("#")) {
      event.preventDefault();
      let targetId = rawHref.slice(1);
      try { targetId = decodeURIComponent(targetId); } catch { targetId = rawHref.slice(1); }
      const target = previewDocument.getElementById(targetId);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    let destination = "";
    try { destination = new URL(link.href).href; } catch { destination = ""; }
    if (/^https?:\/\//i.test(destination)) {
      event.preventDefault();
      chrome.tabs.create({ url: destination });
    }
  });
}

function render() {
  if (!payload?.document) return;
  renderedHtml = renderArticle(payload.document, { theme: payload.theme, allowRemoteMedia: true });
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(new Blob([renderedHtml], { type: "text/html" }));
  elements.viewerFrame.onload = attachPreviewNavigation;
  elements.viewerFrame.src = previewUrl;
  elements.pageTitle.textContent = payload.document.title || payload.capture?.title || "新版式阅读";
  elements.pageMeta.textContent = `${THEMES[payload.theme]?.label || "当前版式"} · 本地安全渲染`;
}

async function initialize() {
  const id = new URLSearchParams(location.search).get("id");
  const stored = await chrome.storage.session.get(ACTIVE_RENDER_KEY);
  payload = stored[ACTIVE_RENDER_KEY] || null;
  if (!payload || payload.id !== id) {
    elements.viewerFrame.hidden = true;
    elements.viewerError.hidden = false;
    return;
  }
  elements.themeSelect.replaceChildren(...Object.entries(THEMES).map(([value, theme]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = theme.label;
    return option;
  }));
  elements.themeSelect.value = THEMES[payload.theme] ? payload.theme : DEFAULT_THEME;
  payload.theme = elements.themeSelect.value;
  render();
}

elements.backButton.addEventListener("click", () => history.back());
elements.themeSelect.addEventListener("change", async () => {
  payload.theme = elements.themeSelect.value;
  await chrome.storage.session.set({ [ACTIVE_RENDER_KEY]: payload });
  render();
});
elements.editButton.addEventListener("click", async () => {
  const capture = { ...payload.capture, id: crypto.randomUUID(), markdown: payload.source, ok: true };
  await chrome.storage.session.set({ [PENDING_CAPTURE_KEY]: capture });
  location.href = chrome.runtime.getURL("studio.html?view=full");
});
elements.exportButton.addEventListener("click", () => {
  if (!renderedHtml) return;
  const url = URL.createObjectURL(new Blob([renderedHtml], { type: "text/html" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${String(payload.document.title || "page").replace(/[\\/:*?\"<>|]+/g, "-").slice(0, 80)}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

initialize().catch(() => {
  elements.viewerFrame.hidden = true;
  elements.viewerError.hidden = false;
});
