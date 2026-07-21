export const PAGE_CAPTURE_PROVIDERS = Object.freeze({
  "chatgpt.com": { id: "chatgpt", label: "ChatGPT" },
  "www.chatgpt.com": { id: "chatgpt", label: "ChatGPT" },
  "chat.openai.com": { id: "chatgpt", label: "ChatGPT" },
  "gemini.google.com": { id: "gemini", label: "Gemini" },
  "claude.ai": { id: "claude", label: "Claude" },
  "chat.qwen.ai": { id: "qwen", label: "Qwen" },
  "chat.deepseek.com": { id: "deepseek", label: "DeepSeek" }
});

export function providerForPage(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    return PAGE_CAPTURE_PROVIDERS[parsed.hostname.toLowerCase()] || null;
  } catch {
    return null;
  }
}

export function compactConversationTitle(value, fallback = "AI 完整对话") {
  const clean = String(value || "")
    .replace(/\s*[-–—|·]\s*(ChatGPT|Gemini|Claude|Qwen|DeepSeek).*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return fallback;
  if ([...clean].length <= 42) return clean;

  const clauses = clean.split(/[，,。！？!?；;：:\n]+/).map((part) => part.trim()).filter(Boolean);
  let candidate = clauses.slice(0, 2).join(" · ") || clean;
  candidate = candidate.replace(/^(?:我想要?|我希望|我需要|请帮我|请问|帮我)\s*/u, "").trim() || clean;
  const characters = [...candidate];
  return characters.length > 42 ? `${characters.slice(0, 41).join("")}…` : candidate;
}

// Captures every currently loaded user/assistant turn in DOM order.
// This function is serialized by chrome.scripting.executeScript.
export function captureFullConversation(providerId, providerLabel, preferredTitle = "") {
  const selectors = {
    chatgpt: '[data-message-author-role="user"], [data-message-author-role="assistant"]',
    gemini: "user-query, model-response",
    claude: "[data-testid='user-message'], [data-testid='assistant-message']",
    qwen: "[data-role='user'], [data-role='assistant'], [data-message-role='user'], [data-message-role='assistant']",
    deepseek: "[data-role='user'], [data-role='assistant'], [data-message-role='user'], [data-message-role='assistant']"
  };
  const contentSelectors = {
    assistant: [".markdown.prose", ".markdown-main-panel", "[class*='standard-markdown']", "[class*='qwen-markdown']", ".ds-markdown", ".markdown-body", ".prose", "[class*='markdown']"],
    user: ["[class*='whitespace-pre-wrap']", "[class*='user-message']", "message-content", ".prose"]
  };
  const isVisible = (node) => {
    if (!(node instanceof Element)) return false;
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  };
  const roleFor = (node) => {
    const explicit = node.getAttribute("data-message-author-role") || node.getAttribute("data-role") || node.getAttribute("data-message-role") || "";
    if (explicit === "user" || explicit === "assistant") return explicit;
    const marker = `${node.tagName} ${node.getAttribute("data-testid") || ""} ${node.className || ""}`.toLowerCase();
    if (marker.includes("model-response") || marker.includes("assistant")) return "assistant";
    if (marker.includes("user-query") || marker.includes("user-message")) return "user";
    return "";
  };
  const escapeHtml = (value) => String(value || "").replace(/[&<>\"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[character]);
  const normalizeCitations = (root) => {
    root.querySelectorAll('[data-testid="webpage-citation-pill"]').forEach((pill) => {
      const anchor = pill.querySelector("a[href]");
      if (!anchor) return pill.remove();
      const visibleRow = [...anchor.querySelectorAll("[style]")].find((node) => {
        const style = node.getAttribute("style") || "";
        return /(?:^|;)\s*opacity\s*:\s*1(?:\s*;|\s*$)/i.test(style) && (node.textContent || "").trim();
      });
      const parts = String(visibleRow?.textContent || pill.textContent || "")
        .replace(/[\uE000-\uF8FF\u200B-\u200D\u2060\uFEFF]/g, "")
        .replace(/([^\s])\+(\d+)/g, "$1 +$2")
        .split(/\s+/).map((part) => part.trim()).filter(Boolean);
      const labelIndex = parts.findIndex((part) => !/^\+\d+$/.test(part));
      let label = labelIndex >= 0 ? parts[labelIndex] : "来源";
      const count = parts.slice(Math.max(0, labelIndex + 1)).find((part) => /^\+\d+$/.test(part));
      if (count) label += ` ${count}`;
      let href = anchor.getAttribute("href") || "";
      try {
        const parsed = new URL(href);
        if (parsed.searchParams.get("utm_source")?.toLowerCase() === "chatgpt.com") parsed.searchParams.delete("utm_source");
        href = parsed.href;
      } catch { href = ""; }
      const replacement = pill.ownerDocument.createElement(href ? "a" : "span");
      if (href) replacement.setAttribute("href", href);
      replacement.textContent = label;
      pill.replaceWith(replacement);
    });
  };
  const cleanClone = (source) => {
    const clone = source.cloneNode(true);
    normalizeCitations(clone);
    clone.querySelectorAll([
      "script", "style", "noscript", "template", "iframe", "object", "embed", "form", "base", "meta",
      "button", "input", "textarea", "select", "nav", "aside", "footer", "canvas", "svg",
      "[role='navigation']", "[role='dialog']", "[contenteditable='true']", "[aria-hidden='true']", "[hidden]", "[data-testid*='copy']"
    ].join(",")).forEach((node) => node.remove());
    clone.querySelectorAll("a[href]").forEach((link) => {
      try { link.setAttribute("href", link.href); } catch { /* retain original */ }
    });
    clone.querySelectorAll("img,video,source").forEach((media) => {
      const preferredSource = media.getAttribute("data-canonical-src") || media.getAttribute("data-src") || media.getAttribute("data-original") || media.getAttribute("src");
      try { if (preferredSource) media.setAttribute("src", new URL(preferredSource, location.href).href); } catch { /* retain original */ }
    });
    clone.querySelectorAll("*").forEach((node) => {
      for (const attribute of [...node.attributes]) {
        const name = attribute.name.toLowerCase();
        const isMathMetadata = name === "data-math" || (name === "class" && /(?:^|\s)(?:math-|katex)/.test(node.getAttribute("class") || ""));
        const keep = ["href", "src", "alt", "title", "colspan", "rowspan"].includes(name) || isMathMetadata;
        if (/^on/i.test(name) || !keep) node.removeAttribute(attribute.name);
      }
    });
    return clone;
  };

  const main = document.querySelector("main") || document;
  let messages = [...new Set([...main.querySelectorAll(selectors[providerId] || "[data-message-author-role], [data-role], [data-message-role]")])]
    .filter((node) => isVisible(node) && roleFor(node) && (node.innerText || "").trim().length >= 1);
  messages = messages.filter((node) => !messages.some((other) => other !== node && other.contains(node) && roleFor(other) === roleFor(node)));
  messages.sort((a, b) => a === b ? 0 : (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  if (!messages.length) return { ok: false, error: `没有识别到 ${providerLabel} 的完整对话。` };

  const title = String(preferredTitle || document.title || `${providerLabel} 对话`).replace(/\s*[-–—|·]\s*(ChatGPT|Gemini|Claude|Qwen|DeepSeek).*$/i, "").trim();
  const htmlParts = [`<h1>${escapeHtml(title || `${providerLabel} 对话`)}</h1>`];
  const textParts = [title || `${providerLabel} 对话`];
  let questionIndex = 0;
  let answerIndex = 0;
  let retained = 0;
  for (const message of messages) {
    const role = roleFor(message);
    let content = message;
    for (const selector of contentSelectors[role]) {
      const candidate = message.querySelector(selector);
      if (candidate && (candidate.innerText || "").trim()) {
        content = candidate;
        break;
      }
    }
    const clone = cleanClone(content);
    const text = (clone.innerText || clone.textContent || "").trim();
    if (!text) continue;
    const index = role === "user" ? ++questionIndex : ++answerIndex;
    const heading = role === "user" ? `问题 ${index}` : `回答 ${index}`;
    htmlParts.push(`<section data-conversation-role="${role}"><h2>${heading}</h2>${clone.innerHTML}</section>`);
    textParts.push(`${heading}\n${text}`);
    retained += 1;
  }
  if (!retained) return { ok: false, error: `识别到了 ${providerLabel} 对话，但没有可渲染的正文。` };
  const html = htmlParts.join("\n");
  const text = textParts.join("\n\n");
  return {
    ok: true,
    provider: providerId,
    providerLabel,
    captureMode: "conversation",
    messageCount: retained,
    questionCount: questionIndex,
    answerCount: answerIndex,
    title: title.slice(0, 120),
    html: html.length <= 3_000_000 ? html : "",
    text: text.slice(0, 400_000),
    truncated: text.length > 400_000 || html.length > 3_000_000,
    url: location.origin,
    capturedAt: Date.now()
  };
}

// This function is serialized by chrome.scripting.executeScript. Keep it self-contained.
export function captureLatestAssistantAnswer(providerId, providerLabel) {
  const configurations = {
    chatgpt: {
      containers: ['[data-message-author-role="assistant"]'],
      content: [".markdown.prose", ".markdown", "[class*='markdown']"]
    },
    gemini: {
      containers: ["model-response", "[data-test-id='response-content']", "[data-testid='response-content']"],
      content: [".markdown-main-panel", ".model-response-text", "message-content", "[class*='markdown']"]
    },
    claude: {
      containers: ["[data-testid='assistant-message']", "[data-is-streaming]", "[class*='assistant-message']", ".font-claude-response"],
      content: ["[class*='standard-markdown']", ".prose", "[class*='markdown']"]
    },
    qwen: {
      containers: ["[data-role='assistant']", "[data-message-role='assistant']", "[class*='assistant-message']"],
      content: ["[class*='qwen-markdown']", ".markdown-body", ".prose", "[class*='markdown']"]
    },
    deepseek: {
      containers: ["[data-role='assistant']", "[data-message-role='assistant']", "[class*='assistant-message']"],
      content: [".ds-markdown", ".markdown-body", ".prose", "[class*='markdown']"]
    }
  };

  const isVisible = (node) => {
    if (!(node instanceof Element)) return false;
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  };
  const unique = (items) => [...new Set(items)];
  const byDocumentOrder = (a, b) => {
    if (a === b) return 0;
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  };
  const query = (root, selectors) => unique(selectors.flatMap((selector) => {
    try {
      return [...root.querySelectorAll(selector)];
    } catch {
      return [];
    }
  })).filter((node) => isVisible(node) && (node.innerText || "").trim().length >= 2).sort(byDocumentOrder);

  const config = configurations[providerId] || { containers: [], content: [] };
  let containers = query(document, config.containers);
  let container = containers.at(-1) || null;

  if (!container) {
    const main = document.querySelector("main") || document;
    containers = query(main, [
      '[data-message-author-role="assistant"]',
      "model-response",
      "[data-role='assistant']",
      "[data-message-role='assistant']",
      "[class*='assistant-message']"
    ]);
    container = containers.at(-1) || null;
  }

  let content = container;
  if (container) {
    for (const selector of config.content) {
      const matches = query(container, [selector]);
      if (matches.length) {
        content = matches.at(-1);
        break;
      }
    }
  }

  if (!content) {
    const main = document.querySelector("main") || document;
    const candidates = query(main, [
      ".markdown.prose",
      ".markdown-body",
      ".markdown-main-panel",
      "[class*='standard-markdown']",
      "[class*='qwen-markdown']",
      ".ds-markdown"
    ]).filter((node) => (node.innerText || "").trim().length >= 20);
    content = candidates.at(-1) || null;
  }

  if (!content) {
    return { ok: false, error: `没有识别到 ${providerLabel} 的 AI 回答，请确认回答已经生成完成。` };
  }

  const clone = content.cloneNode(true);
  clone.querySelectorAll('[data-testid="webpage-citation-pill"]').forEach((pill) => {
    const anchor = pill.querySelector("a[href]");
    if (!anchor) return pill.remove();
    const visibleRow = [...anchor.querySelectorAll("[style]")].find((node) => {
      const style = node.getAttribute("style") || "";
      return /(?:^|;)\s*opacity\s*:\s*1(?:\s*;|\s*$)/i.test(style) && (node.textContent || "").trim();
    });
    const parts = String(visibleRow?.textContent || pill.textContent || "")
      .replace(/[\uE000-\uF8FF\u200B-\u200D\u2060\uFEFF]/g, "")
      .replace(/([^\s])\+(\d+)/g, "$1 +$2")
      .split(/\s+/).map((part) => part.trim()).filter(Boolean);
    const labelIndex = parts.findIndex((part) => !/^\+\d+$/.test(part));
    let label = labelIndex >= 0 ? parts[labelIndex] : "来源";
    const count = parts.slice(Math.max(0, labelIndex + 1)).find((part) => /^\+\d+$/.test(part));
    if (count) label += ` ${count}`;
    let href = anchor.getAttribute("href") || "";
    try {
      const parsed = new URL(href);
      if (parsed.searchParams.get("utm_source")?.toLowerCase() === "chatgpt.com") parsed.searchParams.delete("utm_source");
      href = parsed.href;
    } catch { href = ""; }
    const replacement = pill.ownerDocument.createElement(href ? "a" : "span");
    if (href) replacement.setAttribute("href", href);
    replacement.setAttribute("data-noteweave-citation", "true");
    replacement.textContent = label;
    pill.replaceWith(replacement);
  });
  clone.querySelectorAll([
    "script", "style", "noscript", "template", "iframe", "object", "embed", "form", "base", "meta",
    "button", "input", "textarea", "select", "nav", "canvas", "svg",
    "[contenteditable='true']", "[aria-hidden='true']", "[hidden]", "[data-testid*='copy']"
  ].join(",")).forEach((node) => node.remove());
  clone.querySelectorAll("a[href]").forEach((link) => {
    try { link.setAttribute("href", link.href); } catch { /* keep the original value */ }
  });
  clone.querySelectorAll("img,video,source").forEach((media) => {
    const preferredSource = media.getAttribute("data-canonical-src") || media.getAttribute("data-src") || media.getAttribute("data-original") || media.getAttribute("src");
    try { if (preferredSource) media.setAttribute("src", new URL(preferredSource, location.href).href); } catch { /* keep the original value */ }
  });
  clone.querySelectorAll("*").forEach((node) => {
    for (const attribute of [...node.attributes]) {
      const name = attribute.name.toLowerCase();
      const keepMathClass = name === "class" && /(?:^|\s)(?:math-|katex)/.test(node.getAttribute("class") || "");
      if (/^on/i.test(name) || ["style", "id", "tabindex"].includes(name) || (name === "class" && !keepMathClass)) {
        node.removeAttribute(attribute.name);
      }
    }
  });

  const text = (clone.innerText || clone.textContent || "").trim();
  if (!text) return { ok: false, error: "识别到了回答区域，但其中没有可导入的文本。" };
  const html = clone.innerHTML.trim();
  const title = String(document.title || providerLabel).replace(/\s*[-–—|·]\s*(ChatGPT|Gemini|Claude|Qwen|DeepSeek).*$/i, "").trim();
  return {
    ok: true,
    provider: providerId,
    providerLabel,
    title: title.slice(0, 120),
    html: html.length <= 1_200_000 ? html : "",
    text: text.slice(0, 200_000),
    truncated: text.length > 200_000 || html.length > 1_200_000,
    url: location.origin,
    capturedAt: Date.now()
  };
}

// This function is also serialized by chrome.scripting.executeScript.
export function captureReadablePage() {
  const isVisible = (node) => {
    if (!(node instanceof Element)) return false;
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  };
  const candidates = [...new Set([
    ...document.querySelectorAll("article"),
    ...document.querySelectorAll("main"),
    ...document.querySelectorAll("[role='main']"),
    document.body
  ].filter(Boolean))].filter(isVisible);
  const score = (node) => {
    const textLength = (node.innerText || "").trim().length;
    const linkLength = [...node.querySelectorAll("a")].reduce((sum, link) => sum + (link.innerText || "").trim().length, 0);
    const controls = node.querySelectorAll("button,input,textarea,select,nav,[role='navigation']").length;
    const semanticBonus = node.matches("article") ? 1600 : node.matches("main,[role='main']") ? 900 : 0;
    return textLength - linkLength * 1.2 - controls * 80 + semanticBonus;
  };
  const content = candidates.sort((a, b) => score(b) - score(a))[0];
  if (!content || (content.innerText || "").trim().length < 20) {
    return { ok: false, error: "没有识别到足够的网页正文。" };
  }
  const clone = content.cloneNode(true);
  clone.querySelectorAll('[data-testid="webpage-citation-pill"]').forEach((pill) => {
    const anchor = pill.querySelector("a[href]");
    if (!anchor) return pill.remove();
    const visibleRow = [...anchor.querySelectorAll("[style]")].find((node) => {
      const style = node.getAttribute("style") || "";
      return /(?:^|;)\s*opacity\s*:\s*1(?:\s*;|\s*$)/i.test(style) && (node.textContent || "").trim();
    });
    const parts = String(visibleRow?.textContent || pill.textContent || "")
      .replace(/[\uE000-\uF8FF\u200B-\u200D\u2060\uFEFF]/g, "")
      .replace(/([^\s])\+(\d+)/g, "$1 +$2")
      .split(/\s+/).map((part) => part.trim()).filter(Boolean);
    const labelIndex = parts.findIndex((part) => !/^\+\d+$/.test(part));
    let label = labelIndex >= 0 ? parts[labelIndex] : "来源";
    const count = parts.slice(Math.max(0, labelIndex + 1)).find((part) => /^\+\d+$/.test(part));
    if (count) label += ` ${count}`;
    let href = anchor.getAttribute("href") || "";
    try {
      const parsed = new URL(href);
      if (parsed.searchParams.get("utm_source")?.toLowerCase() === "chatgpt.com") parsed.searchParams.delete("utm_source");
      href = parsed.href;
    } catch { href = ""; }
    const replacement = pill.ownerDocument.createElement(href ? "a" : "span");
    if (href) replacement.setAttribute("href", href);
    replacement.setAttribute("data-noteweave-citation", "true");
    replacement.textContent = label;
    pill.replaceWith(replacement);
  });
  clone.querySelectorAll([
    "script", "style", "noscript", "template", "iframe", "object", "embed", "form", "base", "meta",
    "button", "input", "textarea", "select", "nav", "aside", "footer", "canvas", "svg",
    "[role='navigation']", "[role='dialog']", "[contenteditable='true']", "[aria-hidden='true']", "[hidden]"
  ].join(",")).forEach((node) => node.remove());
  clone.querySelectorAll("a[href]").forEach((link) => {
    try { link.setAttribute("href", link.href); } catch { /* keep the original value */ }
  });
  clone.querySelectorAll("img,video,source").forEach((media) => {
    const preferredSource = media.getAttribute("data-canonical-src") || media.getAttribute("data-src") || media.getAttribute("data-original") || media.getAttribute("src");
    try { if (preferredSource) media.setAttribute("src", new URL(preferredSource, location.href).href); } catch { /* keep the original value */ }
  });
  clone.querySelectorAll("*").forEach((node) => {
    for (const attribute of [...node.attributes]) {
      const name = attribute.name.toLowerCase();
      const isMathMetadata = name === "data-math" || (name === "class" && /(?:^|\s)(?:math-|katex)/.test(node.getAttribute("class") || ""));
      const keep = ["href", "src", "alt", "title", "colspan", "rowspan"].includes(name) || isMathMetadata;
      if (/^on/i.test(name) || !keep) node.removeAttribute(attribute.name);
    }
  });
  const text = (clone.innerText || clone.textContent || "").trim();
  const html = clone.innerHTML.trim();
  return {
    ok: Boolean(text),
    provider: "page",
    providerLabel: "当前网页",
    title: String(document.title || "当前网页").trim().slice(0, 160),
    html: html.length <= 1_500_000 ? html : "",
    text: text.slice(0, 240_000),
    truncated: text.length > 240_000 || html.length > 1_500_000,
    url: location.href,
    capturedAt: Date.now()
  };
}
