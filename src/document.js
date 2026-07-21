import { excerpt, normalizeSource, parseMarkdownBlocks, stripMarkdown } from "./markdown.js";

export const SAMPLE_SOURCE = `# 把散乱笔记，变成一篇真正好读的网页

NoteReader 将 Markdown、纯文本与旧 HTML 统一整理成清晰的网页文章。原文始终保留，AI 只负责重新组织表达与选择版式。

## 为什么需要它

- **不再手调样式**：内容与视觉模板分离，换主题不必重写文章。
- **保持内容完整**：每个原文块都有引用编号，AI 遗漏内容会融合回相关章节。
- **可以继续修改**：生成后输入“更简洁”“改成教程结构”等要求即可迭代。

> [!IMPORTANT] 内容保真
> AI 可以中度润色和重组，但不应删除事实、结论、步骤、限制条件与引用。

## 三步完成

1. 导入 .md、.txt、.html，或直接粘贴一段笔记。
2. 先看本地快速排版，再按需调用 DeepSeek 或火山方舟。
3. 选择模板、检查预览，继续修改并导出单文件 HTML。

## 适合什么内容

| 内容类型 | 推荐结构 | 版式重点 |
| --- | --- | --- |
| 读书笔记 | 文章 | 导读、引文、重点面板 |
| 操作教程 | 步骤 | 编号流程、代码、FAQ |
| 产品介绍 | 落地页 | Hero、卡片、行动信息 |

## 常见问题

### API Key 会上传到哪里？

密钥只保存在当前浏览器会话中，请求会从扩展页面直接发往你选择的模型服务商。

### 没有 API Key 能使用吗？

可以。本地快速排版、模板切换、HTML 导出与图片嵌入都不需要 AI。`;

const ALLOWED_LAYOUTS = new Set(["text", "split", "cards", "steps", "quote", "faq"]);
const MAX_SECTIONS = 30;
const MAX_ITEMS = 24;

function clampString(value, max = 12000) {
  if (Array.isArray(value)) value = value.join("\n\n");
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value).replace(/\u0000/g, "").slice(0, max).trim();
}

function uniqueKnownRefs(value, knownRefs) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(String).filter((ref) => knownRefs.has(ref)))];
}

function slug(value, fallback = "section") {
  const normalized = stripMarkdown(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return normalized || fallback;
}

function fileStem(fileName = "") {
  return String(fileName).replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "").trim();
}

function parseMediaBlock(block) {
  const video = block.raw.match(/^\s*!video\[([^\]]*)\]\((\S+?)(?:\s+["']([^"']*)["'])?\)\s*$/i);
  if (video) {
    return { type: "video", alt: video[1] || "视频", src: video[2], caption: video[3] || video[1] || "" };
  }
  const image = block.raw.match(/^\s*!\[([^\]]*)\]\((\S+?)(?:\s+["']([^"']*)["'])?\)\s*$/);
  if (image) {
    return { type: "image", alt: image[1] || "图片", src: image[2], caption: image[3] || "" };
  }
  return null;
}

function collectMedia(blocks) {
  const media = [];
  for (const block of blocks) {
    const parsed = parseMediaBlock(block);
    if (!parsed) continue;
    media.push({
      id: `m${String(media.length + 1).padStart(3, "0")}`,
      sourceRef: block.id,
      ...parsed
    });
  }
  return media;
}

function parseListItems(raw = "") {
  const items = [];
  for (const line of raw.split("\n")) {
    const match = line.match(/^\s*(?:[-+*]|\d+[.)])\s+(.*)$/);
    if (match) {
      items.push(match[1].replace(/^\[([ xX])\]\s+/, ""));
    } else if (items.length && line.trim()) {
      items[items.length - 1] += `\n${line.trim()}`;
    }
  }
  return items;
}

function itemParts(raw, index, kind) {
  const strongTitle = raw.match(/^\*\*([^*]+)\*\*\s*[：:]?\s*([\s\S]*)$/);
  if (strongTitle) {
    return { title: strongTitle[1], content: strongTitle[2] || strongTitle[1] };
  }
  const colonIndex = raw.search(/[：:]/);
  if (colonIndex > 0 && colonIndex < 42) {
    return { title: stripMarkdown(raw.slice(0, colonIndex)), content: raw.slice(colonIndex + 1).trim() || raw };
  }
  if (kind === "steps") {
    return { title: `步骤 ${index + 1}`, content: raw };
  }
  const plain = stripMarkdown(raw);
  return { title: plain.length > 28 ? `${plain.slice(0, 28)}…` : plain, content: raw };
}

function buildFaqItems(blocks) {
  const items = [];
  let current = null;
  for (const block of blocks) {
    if (block.kind === "heading" && (block.level || 0) >= 3) {
      if (current) items.push(current);
      current = { title: block.text || "问题", contentParts: [], sourceRefs: [block.id] };
      continue;
    }
    if (current) {
      current.contentParts.push(block.raw);
      current.sourceRefs.push(block.id);
    }
  }
  if (current) items.push(current);
  if (items.length) {
    return items.map((item) => ({ title: item.title, content: item.contentParts.join("\n\n"), sourceRefs: item.sourceRefs }));
  }

  const list = blocks.find((block) => block.kind === "list");
  if (!list) return [];
  return parseListItems(list.raw).map((raw, index) => {
    const parts = itemParts(raw, index, "faq");
    return { ...parts, sourceRefs: [list.id] };
  });
}

function buildSection(group, index, structure, media) {
  const title = group.title || `内容 ${index + 1}`;
  const sourceRefs = [...new Set([
    ...(group.headingBlock ? [group.headingBlock.id] : []),
    ...group.blocks.map((block) => block.id)
  ])];
  const sectionMedia = media.filter((item) => sourceRefs.includes(item.sourceRef));
  const contentBlocks = group.blocks.filter((block) => !["image", "video"].includes(block.kind));
  const orderedList = contentBlocks.find((block) => block.kind === "list" && block.ordered);
  const anyList = contentBlocks.find((block) => block.kind === "list" && parseListItems(block.raw).length >= 3);
  const isFaq = /faq|常见问题|问答|questions?/i.test(title);
  let layout = "text";
  let items = [];
  let consumedList = null;

  if (isFaq) {
    layout = "faq";
    items = buildFaqItems(contentBlocks);
  } else if (orderedList && (structure === "auto" || structure === "guide")) {
    layout = "steps";
    consumedList = orderedList;
    items = parseListItems(orderedList.raw).map((raw, itemIndex) => ({
      ...itemParts(raw, itemIndex, "steps"),
      sourceRefs: [orderedList.id]
    }));
  } else if (anyList && (structure === "auto" || structure === "landing")) {
    layout = "cards";
    consumedList = anyList;
    items = parseListItems(anyList.raw).map((raw, itemIndex) => ({
      ...itemParts(raw, itemIndex, "cards"),
      sourceRefs: [anyList.id]
    }));
  } else if (sectionMedia.length && contentBlocks.length) {
    layout = "split";
  } else if (contentBlocks.length > 0 && contentBlocks.every((block) => block.kind === "quote")) {
    layout = "quote";
  }

  const content = contentBlocks
    .filter((block) => block !== consumedList && !(layout === "faq" && block.kind === "heading" && (block.level || 0) >= 3))
    .filter((block) => !(layout === "faq" && items.some((item) => item.sourceRefs.includes(block.id))))
    .map((block) => block.raw)
    .join("\n\n");

  return {
    id: slug(title, `section-${index + 1}`),
    kicker: String(index + 1).padStart(2, "0"),
    title,
    layout,
    content,
    items,
    sourceRefs,
    mediaRefs: sectionMedia.map((item) => item.id)
  };
}

export function createArticleDocument(source, options = {}) {
  const normalized = normalizeSource(source);
  const blocks = parseMarkdownBlocks(normalized);
  const media = collectMedia(blocks);
  const titleBlock = blocks.find((block) => block.kind === "heading" && block.level === 1);
  const firstProse = blocks.find((block) => block.kind === "paragraph" && block.text);
  const title = titleBlock?.text || fileStem(options.fileName) || excerpt(firstProse?.text || normalized, 56) || "未命名页面";
  const subtitle = excerpt(firstProse?.raw || normalized, 220);
  const firstList = blocks.find((block) => block.kind === "list");
  const heroBullets = firstList ? parseListItems(firstList.raw).slice(0, 3).map((item) => excerpt(item, 72)) : [];
  const heroSourceRefs = titleBlock ? [titleBlock.id] : [];
  const groups = [];
  let current = { title: "导读", headingBlock: null, blocks: [] };

  const flush = () => {
    if (current.headingBlock || current.blocks.length) groups.push(current);
  };

  for (const block of blocks) {
    if (block === titleBlock) continue;
    if (block.kind === "heading" && block.level === 2) {
      flush();
      current = { title: block.text, headingBlock: block, blocks: [] };
      continue;
    }
    current.blocks.push(block);
  }
  flush();

  if (!groups.length && normalized.trim()) {
    current = { title: "正文", headingBlock: null, blocks };
    groups.push(current);
  }

  const sections = groups.map((group, index) => buildSection(group, index, options.structure || "auto", media));
  const document = {
    schemaVersion: 1,
    title,
    kicker: "",
    subtitle,
    heroBullets,
    heroSourceRefs,
    heroMediaRef: null,
    sections,
    media,
    footerNote: "由 NoteReader 整理 · 内容以原始笔记为准"
  };

  return { document, blocks };
}

function normalizeItem(rawItem, knownRefs, index) {
  const item = rawItem && typeof rawItem === "object" ? rawItem : { content: rawItem };
  return {
    title: clampString(item.title || `条目 ${index + 1}`, 160),
    content: clampString(item.content || item.body || item.answer || "", 5000),
    sourceRefs: uniqueKnownRefs(item.sourceRefs, knownRefs)
  };
}

function allDocumentRefs(document) {
  const refs = new Set(document.heroSourceRefs || []);
  for (const section of document.sections || []) {
    for (const ref of section.sourceRefs || []) refs.add(ref);
    for (const item of section.items || []) {
      for (const ref of item.sourceRefs || []) refs.add(ref);
    }
  }
  return refs;
}

function allDocumentMediaRefs(document) {
  const refs = new Set(document.heroMediaRef ? [document.heroMediaRef] : []);
  for (const section of document.sections || []) {
    for (const ref of section.mediaRefs || []) refs.add(ref);
  }
  return refs;
}

function documentEvidenceText(document) {
  const parts = [document.title, document.kicker, document.subtitle, ...(document.heroBullets || [])];
  for (const section of document.sections || []) {
    parts.push(section.title, section.kicker, section.content);
    for (const item of section.items || []) parts.push(item.title, item.content);
  }
  return stripMarkdown(parts.filter(Boolean).join("\n")).toLowerCase();
}

function compactEvidence(value) {
  return stripMarkdown(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function evidenceTokens(value) {
  const plain = stripMarkdown(value).toLowerCase();
  const tokens = new Set();
  for (const run of plain.match(/[\p{Script=Han}]+/gu) || []) {
    if (run.length === 1) tokens.add(run);
    for (let index = 0; index < run.length - 1; index += 1) tokens.add(run.slice(index, index + 2));
  }
  for (const word of plain.match(/[a-z][a-z0-9._-]{1,}|\d+(?:[.,]\d+)*(?:%|％)?/gi) || []) {
    tokens.add(word.replace(/,/g, ""));
  }
  return tokens;
}

function hasContentEvidence(block, outputText) {
  const sourceText = stripMarkdown(block.raw || block.text || "");
  const sourceCompact = compactEvidence(sourceText);
  const outputCompact = compactEvidence(outputText);
  if (!sourceCompact) return true;
  if (outputCompact.includes(sourceCompact)) return true;

  const numericTokens = (sourceText.match(/\d+(?:[.,]\d+)*(?:%|％)?/g) || []).map((token) => token.replace(/,/g, ""));
  const outputNumbers = new Set((outputText.match(/\d+(?:[.,]\d+)*(?:%|％)?/g) || []).map((token) => token.replace(/,/g, "")));
  if (numericTokens.some((token) => !outputNumbers.has(token))) return false;

  const tokens = evidenceTokens(sourceText);
  const outputTokens = evidenceTokens(outputText);
  if (!tokens.size) return sourceCompact.length <= 5;
  let matches = 0;
  for (const token of tokens) if (outputTokens.has(token)) matches += 1;
  const ratio = matches / tokens.size;
  const threshold = block.kind === "code" ? 0.55 : block.kind === "heading" ? 0.22 : 0.1;
  const minimumMatches = tokens.size <= 4 ? 1 : 2;
  return matches >= minimumMatches && ratio >= threshold;
}

function missingDocumentBlocks(document, eligibleBlocks, media) {
  const claimedRefs = allDocumentRefs(document);
  const placedMediaRefs = allDocumentMediaRefs(document);
  const outputText = documentEvidenceText(document);
  return eligibleBlocks.filter((block) => {
    if (["image", "video"].includes(block.kind)) {
      const mediaItem = media.find((item) => item.sourceRef === block.id);
      return !mediaItem || !placedMediaRefs.has(mediaItem.id);
    }
    if (block.kind === "heading" && claimedRefs.has(block.id)) return false;
    return !claimedRefs.has(block.id) || !hasContentEvidence(block, outputText);
  });
}

function sectionRefSet(section) {
  return new Set([
    ...(section.sourceRefs || []),
    ...(section.items || []).flatMap((item) => item.sourceRefs || [])
  ]);
}

function appendSourceMarkdown(target, block) {
  const raw = String(block.raw || block.text || "").trim();
  if (!raw) return;
  target.content = [String(target.content || "").trim(), raw].filter(Boolean).join("\n\n");
}

function findIntegrationTarget(document, fallback, block, sourceOrder) {
  for (const section of document.sections) {
    for (const item of section.items || []) {
      if ((item.sourceRefs || []).includes(block.id)) return { section, item };
    }
    if ((section.sourceRefs || []).includes(block.id)) return { section, item: null };
  }

  const fallbackSection = (fallback?.sections || []).find((section) => (section.sourceRefs || []).includes(block.id));
  if (fallbackSection) {
    const fallbackRefs = new Set(fallbackSection.sourceRefs || []);
    let best = null;
    let bestScore = 0;
    for (const section of document.sections) {
      const score = [...sectionRefSet(section)].filter((ref) => fallbackRefs.has(ref)).length;
      if (score > bestScore) {
        best = section;
        bestScore = score;
      }
    }
    if (best) return { section: best, item: null };
  }

  const blockIndex = sourceOrder.get(block.id) ?? Number.MAX_SAFE_INTEGER;
  let nearest = null;
  let nearestDistance = Number.MAX_SAFE_INTEGER;
  for (const section of document.sections) {
    const positions = [...sectionRefSet(section)].map((ref) => sourceOrder.get(ref)).filter(Number.isFinite);
    if (!positions.length) continue;
    const distance = Math.min(...positions.map((position) => Math.abs(position - blockIndex)));
    if (distance < nearestDistance) {
      nearest = section;
      nearestDistance = distance;
    }
  }
  return { section: nearest || document.sections.at(-1), item: null };
}

function integrateMissingBlocks(document, missing, context) {
  const sourceOrder = new Map((context.sourceBlocks || []).map((block, index) => [block.id, index]));
  const media = context.fallbackDocument?.media || [];
  let integrated = 0;
  for (const block of missing) {
    const target = findIntegrationTarget(document, context.fallbackDocument, block, sourceOrder);
    if (!target.section) continue;
    if (["image", "video"].includes(block.kind)) {
      const mediaItem = media.find((item) => item.sourceRef === block.id);
      if (!mediaItem) continue;
      target.section.mediaRefs = [...new Set([...(target.section.mediaRefs || []), mediaItem.id])];
      target.section.sourceRefs = [...new Set([...(target.section.sourceRefs || []), block.id])];
      integrated += 1;
      continue;
    }
    const contentTarget = target.item || target.section;
    appendSourceMarkdown(contentTarget, block);
    contentTarget.sourceRefs = [...new Set([...(contentTarget.sourceRefs || []), block.id])];
    if (target.item) target.section.sourceRefs = [...new Set([...(target.section.sourceRefs || []), block.id])];
    if (target.section.layout === "quote" && block.kind !== "quote") target.section.layout = "text";
    integrated += 1;
  }
  return integrated;
}

export function normalizeAiDocument(payload, context) {
  const sourceBlocks = context.sourceBlocks || [];
  const fallback = context.fallbackDocument;
  const media = fallback?.media || [];
  const knownRefs = new Set(sourceBlocks.map((block) => block.id));
  const knownMedia = new Set(media.map((item) => item.id));
  const root = payload?.document && typeof payload.document === "object" ? payload.document : payload;
  if (!root || typeof root !== "object") throw new Error("模型没有返回有效的页面 JSON。");

  const rawSections = Array.isArray(root.sections)
    ? root.sections.filter((section) => section?.id !== "source-completion" && !section?.autoCompleted).slice(0, MAX_SECTIONS)
    : [];
  if (!rawSections.length) throw new Error("模型返回的页面没有 sections。");
  const requestedKicker = clampString(root.kicker || fallback?.kicker || "", 120);
  const safeKicker = /^(?:AI HTML PREVIEW|CONTENT GUARD|结构化内容|安全静态预览|单文件 HTML)$/i.test(requestedKicker.trim()) ? "" : requestedKicker;

  const usedIds = new Set();
  const sections = rawSections.map((rawSection, index) => {
    const section = rawSection && typeof rawSection === "object" ? rawSection : {};
    const title = clampString(section.title || `内容 ${index + 1}`, 200);
    let id = slug(section.id || title, `section-${index + 1}`);
    while (usedIds.has(id)) id = `${id}-${index + 1}`;
    usedIds.add(id);
    return {
      id,
      kicker: clampString(section.kicker || String(index + 1).padStart(2, "0"), 80),
      title,
      layout: ALLOWED_LAYOUTS.has(section.layout) ? section.layout : "text",
      content: clampString(section.content || section.body || "", 24000),
      items: (Array.isArray(section.items) ? section.items : []).slice(0, MAX_ITEMS).map((item, itemIndex) => normalizeItem(item, knownRefs, itemIndex)),
      sourceRefs: uniqueKnownRefs(section.sourceRefs, knownRefs),
      mediaRefs: [...new Set((Array.isArray(section.mediaRefs) ? section.mediaRefs : []).map(String).filter((ref) => knownMedia.has(ref)))]
    };
  });

  const document = {
    schemaVersion: 1,
    title: clampString(root.title || fallback?.title || "未命名页面", 240),
    kicker: safeKicker,
    subtitle: clampString(root.subtitle || root.summary || fallback?.subtitle || "", 1200),
    heroBullets: (Array.isArray(root.heroBullets) ? root.heroBullets : []).slice(0, 5).map((item) => clampString(item, 280)).filter(Boolean),
    heroSourceRefs: uniqueKnownRefs(root.heroSourceRefs, knownRefs),
    heroMediaRef: knownMedia.has(String(root.heroMediaRef || "")) ? String(root.heroMediaRef) : null,
    sections,
    media,
    footerNote: clampString(root.footerNote || fallback?.footerNote || "由 NoteReader 整理", 360)
  };

  const titleBlock = sourceBlocks.find((block) => block.kind === "heading" && block.level === 1);
  if (titleBlock && !document.heroSourceRefs.includes(titleBlock.id)) document.heroSourceRefs.push(titleBlock.id);

  const eligibleBlocks = sourceBlocks.filter((block) => block.kind !== "rule");
  const modelMissing = missingDocumentBlocks(document, eligibleBlocks, media);
  const modelPercent = eligibleBlocks.length ? Math.round(((eligibleBlocks.length - modelMissing.length) / eligibleBlocks.length) * 100) : 100;
  const integrated = integrateMissingBlocks(document, modelMissing, { ...context, sourceBlocks });
  const remaining = missingDocumentBlocks(document, eligibleBlocks, media);
  const reportedPercent = eligibleBlocks.length ? Math.round(((eligibleBlocks.length - remaining.length) / eligibleBlocks.length) * 100) : 100;

  return {
    document,
    coverage: {
      total: eligibleBlocks.length,
      mapped: eligibleBlocks.length - remaining.length,
      reportedPercent,
      modelPercent,
      integrated,
      missing: remaining.length,
      complete: remaining.length === 0
    }
  };
}

function parseJsonObject(value) {
  let parsed = JSON.parse(value);
  if (typeof parsed === "string" && /^[\s\uFEFF]*\{/.test(parsed)) parsed = JSON.parse(parsed);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("JSON 顶层必须是对象。");
  return parsed;
}

function removeTrailingJsonCommas(value) {
  let output = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (inString) {
      output += character;
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      output += character;
      continue;
    }
    if (character === ",") {
      let cursor = index + 1;
      while (/\s/.test(value[cursor] || "")) cursor += 1;
      if (["}", "]"].includes(value[cursor])) continue;
    }
    output += character;
  }
  return output;
}

function findBalancedJsonObject(value) {
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === "{") {
      if (depth === 0) start = index;
      depth += 1;
    } else if (character === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0) return value.slice(start, index + 1);
    }
  }
  return "";
}

export function extractJsonPayload(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  let text = String(value || "").replace(/^\uFEFF/, "").trim();
  if (text.length > 5_000_000) throw new Error("模型响应过大，已停止 JSON 解析。");
  text = text
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "")
    .replace(/<analysis\b[^>]*>[\s\S]*?<\/analysis>/gi, "")
    .trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  const attempts = [candidate];
  const balanced = findBalancedJsonObject(candidate);
  if (balanced && balanced !== candidate) attempts.push(balanced);
  for (const attempt of attempts) {
    try {
      return parseJsonObject(attempt);
    } catch {
      try {
        return parseJsonObject(removeTrailingJsonCommas(attempt));
      } catch {
        // Try the next conservative candidate.
      }
    }
  }
  throw new Error("模型响应不是可解析的 JSON（页面 JSON）；请换用指令模型或开启结构化输出。");
}

export function serializeBlocksForPrompt(blocks) {
  return blocks
    .map((block) => {
      const raw = block.raw
        .replace(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+/gi, "data:[本地图片已嵌入]")
        .replace(/data:video\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+/gi, "data:[本地视频已嵌入]");
      return `[${block.id}|${block.kind}${block.level ? `|h${block.level}` : ""}]\n${raw}`;
    })
    .join("\n\n");
}

export function normalizeCitationLabel(value = "", fallback = "来源") {
  const parts = String(value)
    .replace(/[\uE000-\uF8FF\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/([^\s])\+(\d+)/g, "$1 +$2")
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const labelIndex = parts.findIndex((part) => !/^\+\d+$/.test(part));
  const label = labelIndex >= 0 ? parts[labelIndex] : fallback;
  const count = parts.slice(Math.max(0, labelIndex + 1)).find((part) => /^\+\d+$/.test(part)) || "";
  return `${label}${count ? ` ${count}` : ""}`.trim() || fallback;
}

export function normalizeCapturedHref(value = "") {
  try {
    const parsed = new URL(String(value));
    if (parsed.searchParams.get("utm_source")?.toLowerCase() === "chatgpt.com") {
      parsed.searchParams.delete("utm_source");
    }
    return parsed.href;
  } catch {
    return String(value || "");
  }
}

function markdownText(value = "") {
  return String(value)
    .replace(/[\uE000-\uF8FF\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/([\\`*_[\]<>])/g, "\\$1");
}

function normalizeCitationPills(root) {
  root.querySelectorAll('[data-testid="webpage-citation-pill"]').forEach((pill) => {
    const anchor = pill.querySelector("a[href]");
    const href = normalizeCapturedHref(anchor?.getAttribute("href") || "");
    const visibleRow = anchor ? [...anchor.querySelectorAll("[style]")].find((node) => {
      const style = node.getAttribute("style") || "";
      return /(?:^|;)\s*opacity\s*:\s*1(?:\s*;|\s*$)/i.test(style) && (node.textContent || "").trim();
    }) : null;
    let fallback = "来源";
    try { fallback = new URL(href).hostname.replace(/^www\./, ""); } catch { fallback = "来源"; }
    const label = normalizeCitationLabel(visibleRow?.textContent || pill.textContent || "", fallback);
    const replacement = document.createElement(href ? "a" : "span");
    if (href) replacement.setAttribute("href", href);
    replacement.setAttribute("data-noteweave-citation", "true");
    replacement.textContent = label;
    pill.replaceWith(replacement);
  });
}

function normalizeLatex(value = "") {
  return String(value).trim()
    .replace(/^\$\$|\$\$$/g, "")
    .replace(/^\\\[|\\\]$/g, "")
    .replace(/^\\\(|\\\)$/g, "")
    .trim();
}

function normalizeMathElements(root) {
  const replaceFormula = (node, latex, display) => {
    const normalized = normalizeLatex(latex);
    if (!normalized) return;
    const formula = document.createElement("noteweave-math");
    formula.setAttribute("data-latex", normalized);
    formula.setAttribute("data-display", display ? "block" : "inline");
    node.replaceWith(formula);
  };

  root.querySelectorAll("[data-math]").forEach((node) => {
    if (node.closest("noteweave-math")) return;
    const marker = `${node.tagName} ${node.getAttribute("class") || ""}`.toLowerCase();
    replaceFormula(node, node.getAttribute("data-math") || "", /math-(?:block|display)/.test(marker) || node.tagName.toLowerCase() === "div");
  });
  root.querySelectorAll(".katex-display").forEach((node) => {
    const latex = node.querySelector("annotation")?.textContent || "";
    replaceFormula(node, latex, true);
  });
  root.querySelectorAll(".katex").forEach((node) => {
    const latex = node.querySelector("annotation")?.textContent || "";
    replaceFormula(node, latex, false);
  });
  root.querySelectorAll("math").forEach((node) => {
    const latex = node.querySelector("annotation")?.textContent || node.textContent || "";
    replaceFormula(node, latex, node.getAttribute("display") === "block");
  });
}

function inlineFromNode(node) {
  if (node.nodeType === Node.TEXT_NODE) return markdownText(node.nodeValue || "");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const element = node;
  const tag = element.tagName.toLowerCase();
  const children = () => [...element.childNodes].map(inlineFromNode).join("");
  if (tag === "br") return "\n";
  if (tag === "strong" || tag === "b") return `**${children()}**`;
  if (tag === "em" || tag === "i") return `*${children()}*`;
  if (tag === "code") return `\`${element.textContent || ""}\``;
  if (tag === "del" || tag === "s") return `~~${children()}~~`;
  if (tag === "noteweave-math") {
    const latex = element.getAttribute("data-latex") || "";
    return element.getAttribute("data-display") === "block" ? `\n\n\`\`\`math\n${latex}\n\`\`\`\n\n` : `\\(${latex}\\)`;
  }
  if (tag === "a") {
    const linkedImage = [...element.children].find((child) => child.tagName?.toLowerCase() === "img");
    if (linkedImage && !(element.textContent || "").trim()) return inlineFromNode(linkedImage);
    const href = normalizeCapturedHref(element.getAttribute("href") || "");
    return href ? `[${children() || markdownText(href)}](${href})` : children();
  }
  if (tag === "img") {
    const src = element.getAttribute("src") || "";
    const alt = markdownText(element.getAttribute("alt") || "图片");
    const title = element.getAttribute("title");
    return src ? `![${alt}](${src}${title ? ` "${markdownText(title)}"` : ""})` : alt;
  }
  return children();
}

function blockFromNode(node, depth = 0) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = markdownText(node.nodeValue || "").trim();
    return text ? `${text}\n\n` : "";
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const element = node;
  const tag = element.tagName.toLowerCase();
  if (/^h[1-6]$/.test(tag)) return `${"#".repeat(Number(tag[1]))} ${inlineFromNode(element).trim()}\n\n`;
  if (tag === "p") return `${inlineFromNode(element).trim()}\n\n`;
  if (tag === "hr") return "---\n\n";
  if (tag === "noteweave-math") {
    const latex = element.getAttribute("data-latex") || "";
    return element.getAttribute("data-display") === "block" ? `\`\`\`math\n${latex}\n\`\`\`\n\n` : `\\(${latex}\\)\n\n`;
  }
  if (tag === "pre") {
    const code = element.textContent || "";
    return `\`\`\`\n${code.replace(/\n+$/, "")}\n\`\`\`\n\n`;
  }
  if (tag === "blockquote") {
    return `${(element.textContent || "").split("\n").map((line) => `> ${markdownText(line)}`).join("\n")}\n\n`;
  }
  if (tag === "ul" || tag === "ol") {
    const ordered = tag === "ol";
    const items = [...element.children].filter((child) => child.tagName.toLowerCase() === "li");
    return `${items.map((item, index) => `${"  ".repeat(depth)}${ordered ? `${index + 1}.` : "-"} ${inlineFromNode(item).trim()}`).join("\n")}\n\n`;
  }
  if (tag === "table") {
    const rows = [...element.querySelectorAll("tr")].map((row) => [...row.children].map((cell) => inlineFromNode(cell).trim().replace(/\|/g, "\\|")));
    if (!rows.length) return "";
    const width = Math.max(...rows.map((row) => row.length));
    const header = rows[0];
    const divider = Array.from({ length: width }, () => "---");
    return `${[header, divider, ...rows.slice(1)].map((row) => `| ${Array.from({ length: width }, (_item, index) => row[index] || "").join(" | ")} |`).join("\n")}\n\n`;
  }
  if (tag === "figure") {
    const image = element.querySelector("img");
    const caption = element.querySelector("figcaption")?.textContent?.trim() || "";
    if (image) {
      const src = image.getAttribute("src") || "";
      const alt = image.getAttribute("alt") || caption || "图片";
      return src ? `![${markdownText(alt)}](${src}${caption ? ` "${markdownText(caption)}"` : ""})\n\n` : "";
    }
  }
  if (tag === "img") return `${inlineFromNode(element)}\n\n`;
  if (tag === "video") {
    const src = element.getAttribute("src") || element.querySelector("source")?.getAttribute("src") || "";
    const label = element.getAttribute("title") || "视频";
    return src ? `!video[${markdownText(label)}](${src})\n\n` : "";
  }
  return [...element.childNodes].map((child) => blockFromNode(child, depth + 1)).join("");
}

export function htmlToMarkdown(html) {
  if (typeof document === "undefined") throw new Error("当前环境不支持 HTML 导入。");
  const source = String(html || "");
  const template = document.createElement("template");
  template.innerHTML = source;
  const fragment = template.content;
  const parsedTitle = fragment.querySelector("title")?.textContent?.trim() || source.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1]?.replace(/<[^>]+>/g, "").trim() || "";
  normalizeMathElements(fragment);
  normalizeCitationPills(fragment);
  fragment.querySelectorAll("script,style,noscript,template,iframe,object,embed,form,base,meta,svg,math,title").forEach((node) => node.remove());
  fragment.querySelectorAll("*").forEach((element) => {
    for (const attribute of [...element.attributes]) {
      if (/^on/i.test(attribute.name)) element.removeAttribute(attribute.name);
    }
  });
  const body = fragment.querySelector("body") || fragment;
  let markdown = [...body.childNodes].map((node) => blockFromNode(node)).join("").replace(/\n{3,}/g, "\n\n").trim();
  if (!/^#\s+/m.test(markdown) && parsedTitle) markdown = `# ${markdownText(parsedTitle)}\n\n${markdown}`;
  return markdown;
}
