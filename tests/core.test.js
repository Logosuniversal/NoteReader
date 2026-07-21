import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeSource,
  parseMarkdownBlocks,
  renderLatexMath,
  renderInline,
  renderMarkdown,
  safeUrl,
  stripOpaqueAiCitations
} from "../src/markdown.js";
import {
  createArticleDocument,
  extractJsonPayload,
  normalizeCapturedHref,
  normalizeCitationLabel,
  normalizeAiDocument,
  serializeBlocksForPrompt
} from "../src/document.js";
import {
  buildAiPrompts,
  buildProviderRequest,
  discoverLocalModels,
  normalizeLocalBaseUrl,
  requestAiPage,
  resolveProviderEndpoint
} from "../src/ai.js";
import { THEMES, renderArticle } from "../src/templates.js";
import { NOTION_COVERS } from "../src/notion-covers.generated.js";
import { mergePreferences } from "../src/storage.js";
import { DEFAULT_THEME } from "../src/theme-config.js";
import { captureFullConversation, compactConversationTitle, providerForPage } from "../src/page-capture.js";
import fs from "node:fs";

test("Markdown parser normalizes input and assigns stable, typed blocks", () => {
  const source = [
    "# 标题\r",
    "\r",
    "第一行\r",
    "第二行\r",
    "\r",
    "> [!TIP] 提示\r",
    "> 保留重点\r",
    "\r",
    "1. 第一步\r",
    "2. 第二步\r",
    "\r",
    "| A | B |\r",
    "| --- | :---: |\r",
    "| 1 | 2 |\r",
    "\r",
    "```js\r",
    "<script>alert(1)</script>\r",
    "```\r",
    "\r",
    "![示意图](https://example.com/a.png)\r",
    "\r",
    "!video[演示](https://example.com/a.mp4)\r",
    "\u0000"
  ].join("\n");

  const normalized = normalizeSource(source);
  assert.equal(normalized.includes("\r"), false);
  assert.equal(normalized.includes("\u0000"), false);

  const blocks = parseMarkdownBlocks(source);
  assert.deepEqual(blocks.map((block) => block.kind), [
    "heading",
    "paragraph",
    "quote",
    "list",
    "table",
    "code",
    "image",
    "video"
  ]);
  assert.deepEqual(blocks.map((block) => block.id), [
    "b001",
    "b002",
    "b003",
    "b004",
    "b005",
    "b006",
    "b007",
    "b008"
  ]);
  assert.equal(blocks[0].level, 1);
  assert.equal(blocks[1].raw, "第一行\n第二行");
  assert.equal(blocks[3].ordered, true);
  assert.equal(blocks[5].language, "js");
});

test("Markdown renderer emits semantic HTML while escaping active content", () => {
  const inline = renderInline(
    "**粗体**、`<b>代码</b>`、<script>alert(1)</script>、[安全](https://example.com/docs) 与 [危险](javascript:alert(1))"
  );

  assert.match(inline, /<strong>粗体<\/strong>/);
  assert.match(inline, /<code>&lt;b&gt;代码&lt;\/b&gt;<\/code>/);
  assert.match(inline, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(inline, /<a href="https:\/\/example\.com\/docs"/);
  assert.match(inline, /target="_blank"/);
  assert.doesNotMatch(inline, /href="javascript:/i);
  assert.doesNotMatch(inline, /<script[\s>]/i);

  const rendered = renderMarkdown(`> [!WARNING] 注意事项
> 不要省略限制

- [x] 已完成
- [ ] 待处理

| 字段 | 值 |
| --- | --- |
| A | **B** |

\`\`\`html
<img src=x onerror=alert(1)>
\`\`\`

![远程图片](https://example.com/cover.png)`, { allowRemoteMedia: false });

  assert.match(rendered, /<aside class="callout callout-warning">/);
  assert.match(rendered, /class="task-check is-done"/);
  assert.match(rendered, /<table>/);
  assert.match(rendered, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(rendered, /图片已隐藏/);
  assert.doesNotMatch(rendered, /<img src=x onerror=/);
});

test("linked images in rich tables render as a two-column media gallery", () => {
  const source = [
    "| [![pentagram preview](https://cdn.example.com/pentagram.webp)](https://cdn.example.com/pentagram.webp) | ![vignelli preview](https://cdn.example.com/vignelli.webp) |",
    "| --- | --- |",
    "| 字体主导的作品集 | 公共信息海报 |"
  ].join("\n");
  const html = renderMarkdown(source, { allowRemoteMedia: true });
  assert.match(html, /class="table-wrap media-table-wrap"/);
  assert.match(html, /class="media-table"/);
  assert.match(html, /class="linked-image"/);
  assert.match(html, /<img src="https:\/\/cdn\.example\.com\/pentagram\.webp"/);
  assert.doesNotMatch(html, /\u0001|\u0002/);
});

test("LaTeX formulas render as safe native MathML", () => {
  const display = renderMarkdown(["```math", String.raw`\varepsilon_{chem}^{eff} = -0.1\% \times \frac{F_{N,max}}{RF_z}`, "```"].join("\n"));
  assert.match(display, /class="math-display"/);
  assert.match(display, /<math[^>]+display="block"/);
  assert.match(display, /<msubsup>/);
  assert.match(display, /<mfrac>/);
  assert.match(display, /<mo>×<\/mo>/);
  assert.doesNotMatch(display, /<script/i);

  const inline = renderLatexMath(String.raw`F_{N,max}\;\text{实验法向力}`, false);
  assert.match(inline, /class="math-inline"/);
  assert.match(inline, /<msub>/);
  assert.match(inline, /<mtext>实验法向力<\/mtext>/);
});

test("Deep Research display math delimiters render as MathML blocks", () => {
  const source = String.raw`快速筛选：

\[
\text{接触角} + \text{AFM粗糙度/局部adhesion} + \text{90° peel}
\]

\[
G_{\mathrm{app}} \approx \frac{P}{b}
\]`;
  const blocks = parseMarkdownBlocks(source);
  assert.deepEqual(blocks.map((block) => block.kind), ["paragraph", "math", "math"]);

  const html = renderMarkdown(source);
  assert.equal((html.match(/class="math-display"/g) || []).length, 2);
  assert.match(html, /<mtext>接触角<\/mtext>/);
  assert.match(html, /<mfrac>/);
  assert.match(html, /<mo>≈<\/mo>/);
  assert.doesNotMatch(html, /<p>\[|<br>\]|class="math-source"/);
});

test("opaque AI citation tokens are removed while resolvable references stay linked", () => {
  const source = "结论。\uE200filecite\uE202turn0file0\uE201 证据。\uE200cite\uE202turn29academia1\uE202turn30search0\uE201";
  assert.equal(stripOpaqueAiCitations(source), "结论。 证据。");

  const html = renderMarkdown(`${source}\n\nDOI: **10.1038/s41598-018-24889-9**；arXiv: **2011.11445**；[原始来源](https://example.com/paper)`);
  assert.doesNotMatch(html, /filecite|turn\d+|[\uE200-\uE202]/u);
  assert.match(html, /href="https:\/\/doi\.org\/10\.1038\/s41598-018-24889-9"/);
  assert.match(html, /href="https:\/\/arxiv\.org\/abs\/2011\.11445"/);
  assert.match(html, /href="https:\/\/example\.com\/paper"/);
});

test("safeUrl only allows the preview's explicit URL policy", () => {
  assert.equal(safeUrl("https://example.com/a b"), "https://example.com/a%20b");
  assert.equal(safeUrl("mailto:editor@example.com"), "mailto:editor@example.com");
  assert.equal(safeUrl("#faq"), "#faq");

  for (const unsafe of [
    "javascript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "http://example.com/insecure",
    "file:///etc/passwd"
  ]) {
    assert.equal(safeUrl(unsafe), "", unsafe);
  }
  assert.equal(
    safeUrl("//example.com/protocol-relative"),
    "https://example.com/protocol-relative"
  );

  assert.equal(
    safeUrl("https://cdn.example.com/cover.webp", { media: true, allowRemoteMedia: false }),
    ""
  );
  assert.equal(
    safeUrl("https://cdn.example.com/cover.webp", { media: true, allowRemoteMedia: true }),
    "https://cdn.example.com/cover.webp"
  );
  assert.equal(
    safeUrl("data:image/png;base64,QU JD\nRA==", { media: true }),
    "data:image/png;base64,QUJDRA=="
  );
  assert.equal(safeUrl("data:image/svg+xml;base64,PHN2Zz4=", { media: true }), "");
});

test("local document generation derives article structure, references, and media", () => {
  const source = `# 页面标题

这是用于 Hero 的导语，不应在本地整理时丢失。

## 三个优势

- **快速**：无需手调样式
- **完整**：保留原文核心内容
- **可迭代**：可以继续修改

## 使用步骤

1. 导入笔记
2. 生成页面
3. 导出 HTML

## 常见问题

### 会删除原文吗？

不会，生成后会进行逐块内容核验。

### 可以离线使用吗？

本地排版可以离线使用。

## 图文说明

下面是上下文说明。

![界面预览](data:image/png;base64,QUJDRA== "预览图")`;

  const { document, blocks } = createArticleDocument(source, { structure: "auto" });
  const byTitle = new Map(document.sections.map((section) => [section.title, section]));

  assert.equal(document.title, "页面标题");
  assert.match(document.subtitle, /Hero 的导语/);
  assert.deepEqual(document.heroSourceRefs, ["b001"]);
  assert.equal(document.heroBullets.length, 3);
  assert.equal(byTitle.get("三个优势").layout, "cards");
  assert.equal(byTitle.get("三个优势").items.length, 3);
  assert.equal(byTitle.get("使用步骤").layout, "steps");
  assert.equal(byTitle.get("使用步骤").items[0].title, "步骤 1");
  assert.equal(byTitle.get("常见问题").layout, "faq");
  assert.deepEqual(byTitle.get("常见问题").items.map((item) => item.title), [
    "会删除原文吗？",
    "可以离线使用吗？"
  ]);
  assert.equal(byTitle.get("图文说明").layout, "split");
  assert.equal(document.media.length, 1);
  assert.equal(document.media[0].sourceRef, blocks.at(-1).id);
  assert.deepEqual(byTitle.get("图文说明").mediaRefs, [document.media[0].id]);

  const represented = new Set([
    ...document.heroSourceRefs,
    ...document.sections.flatMap((section) => section.sourceRefs)
  ]);
  assert.deepEqual(
    blocks.filter((block) => block.kind !== "rule").map((block) => block.id).filter((id) => !represented.has(id)),
    []
  );
});

test("AI document normalization filters references and integrates omitted source blocks", () => {
  const local = createArticleDocument(`# 原题

必须保留的首段。

## 操作

1. 第一步
2. 第二步

![原图](data:image/png;base64,QUJDRA==)`);
  const payload = {
    document: {
      title: "AI 整理版",
      kicker: "AI HTML PREVIEW",
      heroSourceRefs: ["unknown"],
      heroMediaRef: "invented-media",
      media: [{ id: "injected", src: "https://attacker.invalid/x.png" }],
      sections: [
        {
          id: "same-id",
          title: "已整理内容",
          layout: "script",
          content: "必须保留的首段。",
          sourceRefs: ["b002", "unknown"],
          mediaRefs: ["m001", "invented-media"]
        },
        {
          id: "same-id",
          title: "另一个章节",
          layout: "cards",
          items: [{ title: "操作", answer: "标题被映射", sourceRefs: ["b003", "unknown"] }]
        },
        {
          id: "source-completion",
          title: "旧版附录",
          layout: "text",
          content: "这段旧版附录必须在迁移时删除。",
          sourceRefs: [],
          autoCompleted: true
        }
      ]
    }
  };

  const result = normalizeAiDocument(payload, {
    sourceBlocks: local.blocks,
    fallbackDocument: local.document
  });

  assert.equal(result.document.schemaVersion, 1);
  assert.equal(result.document.kicker, "");
  assert.equal(result.document.sections[0].layout, "text");
  assert.equal(result.document.sections[1].id, "same-id-2");
  assert.deepEqual(result.document.sections[0].sourceRefs, ["b002"]);
  assert.deepEqual(result.document.sections[0].mediaRefs, ["m001"]);
  assert.deepEqual(result.document.sections[1].items[0].sourceRefs, ["b003"]);
  assert.equal(result.document.sections[1].items[0].content, "标题被映射");
  assert.deepEqual(result.document.heroSourceRefs, ["b001"]);
  assert.equal(result.document.heroMediaRef, null);
  assert.deepEqual(result.document.media, local.document.media);

  assert.equal(result.coverage.total, 5);
  assert.equal(result.coverage.modelPercent, 80);
  assert.equal(result.coverage.reportedPercent, 100);
  assert.equal(result.coverage.integrated, 1);
  assert.equal(result.coverage.missing, 0);
  assert.equal(result.coverage.complete, true);
  assert.equal(result.document.sections.some((section) => section.id === "source-completion"), false);
  assert.match(JSON.stringify(result.document.sections), /1\. 第一步/);

});

test("claimed sourceRefs without textual evidence are integrated into the article", () => {
  const local = createArticleDocument(`# 原始标题

关键结论：上线日期是 2026-08-01，预算为 480 万元。

## 风险限制

不得省略合规审查与回滚方案。`);
  const allRefs = local.blocks.map((block) => block.id);
  const result = normalizeAiDocument({
    title: "完全不同的页面",
    subtitle: "无关导语，不包含原文中的事实。",
    heroSourceRefs: allRefs,
    sections: [{
      title: "无关章节",
      layout: "text",
      content: "这里讨论天气和旅行，没有原文事实。",
      sourceRefs: allRefs
    }]
  }, {
    sourceBlocks: local.blocks,
    fallbackDocument: local.document
  });

  assert.ok(result.coverage.modelPercent < 100);
  assert.equal(result.coverage.reportedPercent, 100);
  assert.ok(result.coverage.integrated >= 2);
  assert.equal(result.document.sections.some((section) => section.id === "source-completion"), false);
  const renderedContent = JSON.stringify(result.document.sections);
  assert.match(renderedContent, /2026-08-01/);
  assert.match(renderedContent, /480 万元/);
  assert.match(renderedContent, /合规审查/);
});

test("card, step, and FAQ layouts retain section media", () => {
  for (const layout of ["cards", "steps", "faq"]) {
    const html = renderArticle({
      title: "媒体测试",
      heroBullets: [],
      sections: [{
        id: layout,
        title: layout,
        layout,
        content: "章节说明",
        items: [{ title: "条目", content: "条目内容" }],
        mediaRefs: ["m001"]
      }],
      media: [{ id: "m001", type: "image", src: "data:image/png;base64,QUJDRA==", alt: "保留图片" }]
    }, { allowRemoteMedia: false });
    assert.match(html, /data:image\/png;base64,QUJDRA==/, layout);
    assert.match(html, /保留图片/, layout);
  }
});

test("wide tables and quote panels render with readable layout classes", () => {
  const html = renderArticle({
    title: "版式保护",
    heroBullets: [],
    sections: [
      {
        id: "comparison",
        title: "厂商对比",
        layout: "cards",
        content: "",
        items: [
          { title: "完整表格", content: "| 厂商 | 方向 |\n| --- | --- |\n| A | 空间计算 |" },
          { title: "结论", content: "保持正常宽度。" }
        ],
        mediaRefs: []
      },
      {
        id: "quote",
        title: "用户反馈",
        layout: "quote",
        content: "> 深色面板里的文字必须可读。",
        items: [],
        mediaRefs: []
      }
    ],
    media: []
  }, { theme: "aurora" });
  assert.match(html, /card-grid cards-2 has-wide/);
  assert.match(html, /content-card is-wide/);
  assert.match(html, /quote-panel blockquote[^}]+var\(--hero-ink\)/);
  assert.doesNotMatch(html, /guard-badge|原文补全/);
  assert.match(html, /class="hero hero-single"/);
  assert.doesNotMatch(html, /结构化内容|安全静态预览|单文件 HTML|AI HTML PREVIEW/);
});

test("Markdown backslash escapes and escaped table pipes remain literal", () => {
  const inline = renderInline("\\*不是斜体\\* 与 \\[不是链接\\]");
  assert.match(inline, /\*不是斜体\*/);
  assert.match(inline, /\[不是链接\]/);
  assert.doesNotMatch(inline, /<em>|<a /);

  const table = renderMarkdown(`| 名称 | 说明 |
| --- | --- |
| A \\| B | 两个名字 |`);
  assert.match(table, /<td>A \| B<\/td>/);
  assert.equal((table.match(/<td>/g) || []).length, 2);
});

test("AI JSON extraction accepts common wrappers and rejects malformed responses", () => {
  const object = { title: "原对象" };
  assert.equal(extractJsonPayload(object), object);
  assert.deepEqual(extractJsonPayload("```json\n{\"title\":\"围栏\"}\n```"), { title: "围栏" });
  assert.deepEqual(extractJsonPayload("这里是结果： {\"document\":{\"sections\":[]}} 谢谢"), {
    document: { sections: [] }
  });
  assert.throws(() => extractJsonPayload("not-json"), /不是可解析的 JSON/);
});

test("small-model JSON repair stays conservative", () => {
  assert.deepEqual(
    extractJsonPayload('<think>先分析一下</think>\n```json\n{"title":"本地模型",}\n```'),
    { title: "本地模型" }
  );
  assert.deepEqual(
    extractJsonPayload(JSON.stringify('{"title":"双重编码"}')),
    { title: "双重编码" }
  );
  assert.deepEqual(
    extractJsonPayload('说明文字 {"title":"括号 { 在字符串中 }","sections":[]} 结束'),
    { title: "括号 { 在字符串中 }", sections: [] }
  );
  assert.throws(() => extractJsonPayload('{"title":"被截断"'), /不是可解析的 JSON/);
  assert.throws(() => extractJsonPayload("[]"), /不是可解析的 JSON/);
});

test("local base URLs are normalized and restricted to loopback", () => {
  assert.equal(normalizeLocalBaseUrl(" http://localhost:11434 "), "http://localhost:11434/v1");
  assert.equal(normalizeLocalBaseUrl("http://localhost:1234/v1/"), "http://localhost:1234/v1");
  assert.equal(normalizeLocalBaseUrl("http://127.0.0.1:8080/v1/chat/completions"), "http://127.0.0.1:8080/v1");
  assert.equal(resolveProviderEndpoint("ollama", "http://localhost:11434/v1"), "http://localhost:11434/v1/chat/completions");

  for (const unsafe of [
    "https://localhost:11434/v1",
    "http://localhost.evil.test:11434/v1",
    "http://192.168.1.5:11434/v1",
    "http://0.0.0.0:11434/v1",
    "http://user:pass@localhost:11434/v1",
    "http://localhost:11434/v1?target=evil",
    "file:///tmp/model"
  ]) {
    assert.throws(() => normalizeLocalBaseUrl(unsafe), /本地|地址|回环|允许|包含/);
  }
});

test("provider requests adapt JSON schema envelopes and optional local auth", () => {
  const sourceBlocks = parseMarkdownBlocks("# 标题\n\n保留正文。");
  const common = { sourceBlocks, media: [], model: "notes-7b", structure: "auto", theme: "aurora" };
  const ollama = buildProviderRequest({
    ...common,
    provider: "ollama",
    baseUrl: "http://localhost:11434/v1",
    apiKey: ""
  });
  assert.equal(ollama.endpoint, "http://localhost:11434/v1/chat/completions");
  assert.equal(ollama.headers.Authorization, undefined);
  assert.equal(ollama.body.temperature, 0);
  assert.equal(ollama.body.max_tokens, 8192);
  assert.equal(ollama.body.response_format.type, "json_schema");
  assert.equal(ollama.body.response_format.json_schema.name, "noteweave_page");
  assert.match(ollama.body.messages[0].content, /输出结构已由 response_format 约束/);
  assert.doesNotMatch(ollama.body.messages[0].content, /JSON 结构：/);

  const llama = buildProviderRequest({
    ...common,
    provider: "llamacpp",
    baseUrl: "http://127.0.0.1:8080/v1",
    apiKey: "TEST_API_TOKEN"
  });
  assert.equal(llama.headers.Authorization, "Bearer TEST_API_TOKEN");
  assert.equal(llama.body.response_format.type, "json_schema");
  assert.equal(llama.body.response_format.json_schema, undefined);
  assert.equal(llama.body.response_format.schema.type, "object");

  const localVision = buildProviderRequest({
    ...common,
    provider: "local",
    baseUrl: "http://localhost:9000/v1",
    sendImages: true,
    media: [
      { type: "image", src: "https://example.com/remote.png" },
      { type: "image", src: "data:image/png;base64,QUJDRA==" }
    ]
  });
  assert.equal(localVision.visionCount, 1);
  assert.doesNotMatch(JSON.stringify(localVision.body), /example\.com\/remote/);
  assert.match(JSON.stringify(localVision.body), /data:image\/png;base64/);
});

test("local completion retries once without response_format when schema is rejected as text", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const calls = [];
  globalThis.fetch = async (_url, options) => {
    calls.push(JSON.parse(options.body));
    if (calls.length === 1) {
      return new Response("unsupported response_format parameter", { status: 400 });
    }
    return new Response(JSON.stringify({
      model: "notes-7b",
      choices: [{ message: { content: '{"title":"回退成功"}' } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const result = await requestAiPage({
    provider: "ollama",
    baseUrl: "http://localhost:11434/v1",
    apiKey: "",
    model: "notes-7b",
    sourceBlocks: parseMarkdownBlocks("# 标题\n\n正文。"),
    media: [],
    structure: "auto",
    theme: "aurora"
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].response_format.type, "json_schema");
  assert.equal(calls[1].response_format, undefined);
  assert.equal(calls[1].model, calls[0].model);
  assert.deepEqual(result.payload, { title: "回退成功" });
  assert.equal(result.formatFallback, true);
});

test("local completion does not retry unrelated client errors", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("unsupported model architecture", { status: 400 });
  };

  await assert.rejects(() => requestAiPage({
    provider: "local",
    baseUrl: "http://localhost:9000/v1",
    apiKey: "",
    model: "missing-7b",
    sourceBlocks: parseMarkdownBlocks("# 标题"),
    media: [],
    structure: "auto",
    theme: "aurora"
  }), /unsupported model architecture/);
  assert.equal(calls, 1);
});

test("local model discovery normalizes OpenAI-compatible model lists", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let observed;
  globalThis.fetch = async (url, options) => {
    observed = { url: String(url), options };
    return new Response(JSON.stringify({
      data: [
        { id: "qwen-7b", object: "model", meta: { n_params: 7_000_000_000 } },
        { id: "qwen-7b", object: "model" },
        { id: "embed-small", type: "embedding" },
        { id: "text-embedding-nomic-embed-text-v1.5", object: "model" },
        { id: "gemma-4b", object: "model" }
      ]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const models = await discoverLocalModels({
    provider: "lmstudio",
    baseUrl: "http://localhost:1234/v1",
    apiKey: "TEST_LOCAL_TOKEN"
  });
  assert.equal(observed.url, "http://localhost:1234/v1/models");
  assert.equal(observed.options.method, "GET");
  assert.equal(observed.options.headers.Authorization, "Bearer TEST_LOCAL_TOKEN");
  assert.deepEqual(models.map((model) => model.id), ["qwen-7b", "gemma-4b"]);
  assert.match(models[0].label, /7\.0B/);
  assert.equal(models[0].recommendedSize, true);
});

test("manifest grants only narrow optional loopback access", () => {
  const manifest = JSON.parse(fs.readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  assert.ok(manifest.optional_host_permissions.includes("http://localhost/*"));
  assert.ok(manifest.optional_host_permissions.includes("http://127.0.0.1/*"));
  assert.equal(manifest.optional_host_permissions.some((entry) => entry.includes("http://*")), false);
  assert.match(manifest.content_security_policy.extension_pages, /http:\/\/localhost:\*/);
  assert.match(manifest.content_security_policy.extension_pages, /http:\/\/127\.0\.0\.1:\*/);
  assert.ok(manifest.permissions.includes("activeTab"));
  assert.ok(manifest.permissions.includes("scripting"));
  assert.equal("host_permissions" in manifest, false);
  assert.equal("content_scripts" in manifest, false);
  assert.equal(manifest.background.type, "module");
});

test("AI page capture uses an exact HTTPS allowlist", () => {
  const supported = new Map([
    ["https://chatgpt.com/c/example", "chatgpt"],
    ["https://gemini.google.com/app/example", "gemini"],
    ["https://claude.ai/chat/example", "claude"],
    ["https://chat.qwen.ai/c/example", "qwen"],
    ["https://chat.deepseek.com/a/chat/s/example", "deepseek"]
  ]);
  for (const [url, id] of supported) assert.equal(providerForPage(url)?.id, id, url);
  for (const url of [
    "http://chatgpt.com/c/example",
    "https://evil-chatgpt.com/c/example",
    "https://example.com/?next=https://claude.ai",
    "chrome://extensions"
  ]) assert.equal(providerForPage(url), null, url);
});

test("complete-conversation capture remains available as the smart AI default", () => {
  assert.equal(typeof captureFullConversation, "function");
  const popup = fs.readFileSync(new URL("../popup.html", import.meta.url), "utf8");
  const popupScript = fs.readFileSync(new URL("../src/popup.js", import.meta.url), "utf8");
  assert.match(popup, /value="smart">智能选择：完整对话/);
  assert.match(popup, /value="conversation">完整对话/);
  assert.match(popupScript, /captureFullConversation/);
  assert.match(popupScript, /useConversation/);
});

test("page capture prefers canonical and lazy-loaded image sources", () => {
  const captureSource = fs.readFileSync(new URL("../src/page-capture.js", import.meta.url), "utf8");
  assert.match(captureSource, /data-canonical-src/);
  assert.match(captureSource, /data-src/);
  assert.match(captureSource, /data-original/);
});

test("long conversation titles become compact without changing short titles", () => {
  assert.equal(compactConversationTitle("短标题 - Gemini"), "短标题");
  const compact = compactConversationTitle("我想把这种复杂的本构，转化为简单的模量、热收缩随温度的变化。我们实在没有能力进行更多实验，还想继续讨论很多细节 - Gemini");
  assert.equal(compact, "把这种复杂的本构 · 转化为简单的模量、热收缩随温度的变化");
  assert.ok([...compact].length <= 42);
});

test("long hero titles switch to a compact single-column layout", () => {
  const html = renderArticle({
    title: "这是一个会占据很多行的超长首页标题，需要在完整保留标题文字的同时自动降低字号并使用整行宽度展示",
    subtitle: "摘要",
    heroBullets: ["要点一", "要点二"],
    sections: [],
    media: []
  }, { theme: "aurora" });
  assert.match(html, /class="hero hero-title-long hero-title-compact"/);
  assert.match(html, /\.hero\.hero-title-compact \.hero-visual \{ display: none; \}/);
});

test("all themes reuse compact conversation titles and keyword navigation", () => {
  const conversation = {
    title: "定时育儿提醒怎样在宝宝发育期间使用 Google Gemini 继续完成长期训练计划",
    subtitle: "You said",
    heroBullets: ["核心里程碑：宝宝现在应该能够抬起头部并转动", "训练内容：每天安排短时练习并记录变化"],
    media: [],
    sections: [
      { id: "question-1", title: "问题 1", content: "我想制定宝宝的日常训练计划，应该如何安排？", items: [] },
      { id: "answer-1", title: "回答 1", content: "### 训练频率\n每天安排短时练习，并根据宝宝状态调整。", items: [] }
    ]
  };

  for (const theme of ["aurora", "editorial-news", "notion-pre-ai", "active-theory"]) {
    const html = renderArticle(conversation, { theme });
    assert.match(html, /<h1>Gemini<\/h1>/, `${theme} should not put the full question in the hero`);
    assert.match(html, /class="conversation-nav-item"[^>]*href="#question-1"/, `${theme} should expose keyword navigation`);
    assert.match(html, /class="conversation-nav-keyword">制定宝宝的日常训练计划/, `${theme} should use the question keyword`);
    assert.match(html, /<h2>问题 1<\/h2>/, `${theme} should preserve the original section heading`);
  }
});

test("cinematic conversation hero has an additional long-title safety layout", () => {
  const html = renderArticle({
    title: "这是一个没有服务商名称但仍然非常长的完整对话标题，需要保证沉浸剧场不会再次出现铺满整个屏幕的文字",
    heroBullets: [],
    media: [],
    sections: [{ id: "body", title: "正文", content: "完整回答内容", items: [] }]
  }, { theme: "active-theory" });
  assert.match(html, /class="cinema-hero cinema-title-long/);
  assert.match(html, /\.cinema-hero\.cinema-title-long h1/);
});

test("the retained design-recipe themes are integrated into every theme selector", () => {
  const expected = ["editorial-news", "notion-pre-ai", "active-theory"];
  assert.deepEqual(Object.keys(THEMES), ["aurora", ...expected]);
  for (const theme of expected) {
    assert.ok(renderArticle({ title: "主题测试", sections: [], media: [] }, { theme }).includes(`data-theme="${theme}"`));
  }
  const popupScript = fs.readFileSync(new URL("../src/popup.js", import.meta.url), "utf8");
  for (const theme of expected) assert.match(popupScript, new RegExp(theme));
  assert.doesNotMatch(popupScript, /["'](?:tufte-dataink|raycast|editorial|paper|midnight)["']/);
});

test("retired themes migrate to the default and cannot render", () => {
  const retiredThemes = ["tufte-dataink", "raycast", "editorial", "paper", "midnight"];
  for (const theme of retiredThemes) {
    assert.equal(mergePreferences({ theme }).theme, "notion-pre-ai");
    assert.match(renderArticle({ title: "旧主题", sections: [], media: [] }, { theme }), /data-theme="notion-pre-ai"/);
  }
  const gallery = fs.readFileSync(new URL("../theme-gallery-v0.html", import.meta.url), "utf8");
  assert.doesNotMatch(gallery, /["'](?:tufte-dataink|raycast|editorial|paper|midnight)["']/);
});

test("warm knowledge base is the shared default theme", () => {
  assert.equal(DEFAULT_THEME, "notion-pre-ai");
  assert.equal(mergePreferences().theme, DEFAULT_THEME);
  assert.match(renderArticle({ title: "默认主题", sections: [], media: [] }), /data-theme="notion-pre-ai"/);
  assert.match(buildAiPrompts({ sourceBlocks: [] }).user, /目标视觉模板：notion-pre-ai/);
  const popupScript = fs.readFileSync(new URL("../src/popup.js", import.meta.url), "utf8");
  const viewerScript = fs.readFileSync(new URL("../src/viewer.js", import.meta.url), "utf8");
  assert.match(popupScript, /selectedTheme = DEFAULT_THEME/);
  assert.match(viewerScript, /: DEFAULT_THEME/);
});

test("editorial theme renders a brand-neutral newspaper hierarchy", () => {
  const html = renderArticle({
    title: "一项标准如何改变团队协作",
    kicker: "专题报道",
    subtitle: "从原始笔记中提炼阅读顺序。",
    heroBullets: ["保留事实", "突出关键判断"],
    sections: [{ id: "story", title: "正文", content: "内容", layout: "prose", sourceRefs: [] }],
    media: []
  }, { theme: "editorial-news" });
  assert.match(html, /class="editorial-hero"/);
  assert.match(html, /class="editorial-quotation"/);
  assert.match(html, /class="editorial-feature"/);
  assert.doesNotMatch(html, /The Daily|New York Times|Michael Barbaro/);
});

test("cinematic theme respects reduced-motion preferences", () => {
  const html = renderArticle({ title: "风暴之前", sections: [], media: [], heroBullets: ["第一幕"] }, { theme: "active-theory" });
  assert.match(html, /class="cinema-hero"/);
  assert.match(html, /class="cinema-meta"/);
  assert.match(html, /class="cinema-points"/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /animation:\s*none/);
});

test("ChatGPT citation pills collapse hidden carousel labels into one clean link", () => {
  assert.equal(normalizeCitationLabel("\uE200OpenAI\n+2\nJules\n+2\uE201"), "OpenAI +2");
  assert.equal(normalizeCitationLabel("OpenAI+2"), "OpenAI +2");
  assert.equal(normalizeCitationLabel("Reuters\n+1"), "Reuters +1");
  assert.equal(
    normalizeCapturedHref("https://openai.com/index/introducing-codex/?utm_source=chatgpt.com&ref=notes#top"),
    "https://openai.com/index/introducing-codex/?ref=notes#top"
  );
  const captureSource = fs.readFileSync(new URL("../src/page-capture.js", import.meta.url), "utf8");
  assert.match(captureSource, /webpage-citation-pill/);
  assert.match(captureSource, /data-noteweave-citation/);
});

test("popup owns the action while background clears legacy side-panel behavior", () => {
  const manifest = JSON.parse(fs.readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  const background = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.match(background, /setPanelBehavior\(\{ openPanelOnActionClick: false \}\)/);
  assert.doesNotMatch(background, /chrome\.action\.onClicked\.addListener/);
  assert.doesNotMatch(background, /openPanelOnActionClick: true/);
});

test("popup and full-page viewer expose the render workflow", () => {
  const popup = fs.readFileSync(new URL("../popup.html", import.meta.url), "utf8");
  const popupScript = fs.readFileSync(new URL("../src/popup.js", import.meta.url), "utf8");
  const viewer = fs.readFileSync(new URL("../viewer.html", import.meta.url), "utf8");
  for (const id of ["captureMode", "templateGrid", "renderButton", "workspaceButton"]) {
    assert.match(popup, new RegExp(`id=["']${id}["']`));
  }
  assert.match(popupScript, /captureLatestAssistantAnswer/);
  assert.match(popupScript, /captureReadablePage/);
  assert.match(popupScript, /chrome\.tabs\.update/);
  assert.match(viewer, /id="themeSelect"/);
  assert.match(viewer, /id="backButton"/);
  assert.match(viewer, /sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"/);
  const viewerScript = fs.readFileSync(new URL("../src/viewer.js", import.meta.url), "utf8");
  assert.match(viewerScript, /scrollIntoView/);
  assert.match(viewerScript, /chrome\.tabs\.create/);
  assert.match(viewerScript, /rawHref\.startsWith\("#"\)/);
});

test("studio DOM contains every element bound or referenced by the app", () => {
  const html = fs.readFileSync(new URL("../studio.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  const idsBlock = app.match(/const ids = \[([\s\S]*?)\];/);
  assert.ok(idsBlock, "app element id registry is missing");
  const boundIds = [...idsBlock[1].matchAll(/"([A-Za-z][A-Za-z0-9_-]*)"/g)].map((match) => match[1]);
  const referencedIds = [...new Set([...app.matchAll(/\belement\.([A-Za-z][A-Za-z0-9_]*)/g)].map((match) => match[1]))];
  assert.deepEqual(referencedIds.filter((id) => !boundIds.includes(id)), []);
  assert.deepEqual(boundIds.filter((id) => !html.includes(`id="${id}"`)), []);
});

test("settings feedback and model choices stay inside the top-layer dialog", () => {
  const html = fs.readFileSync(new URL("../studio.html", import.meta.url), "utf8");
  const dialog = html.match(/<dialog\b[\s\S]*?<\/dialog>/)?.[0] || "";
  assert.match(dialog, /id="settingsToast"/);
  assert.match(dialog, /id="localModelOptions"[^>]*role="listbox"/);
  assert.doesNotMatch(dialog, /<datalist\b/);
});

test("legacy webpage-request preferences are discarded", () => {
  const preferences = mergePreferences({
    provider: "ollama",
    inputMode: "brief",
    unknownSetting: "discard-me",
    models: { ollama: "notes-7b", unknownProvider: "discard-me" }
  });
  assert.equal(preferences.provider, "ollama");
  assert.equal(preferences.models.ollama, "notes-7b");
  assert.equal("inputMode" in preferences, false);
  assert.equal("unknownSetting" in preferences, false);
  assert.equal("unknownProvider" in preferences.models, false);
});

test("runtime no longer exposes webpage-request mode", () => {
  for (const path of ["../studio.html", "../src/app.js", "../src/ai.js", "../src/storage.js", "../manifest.json"]) {
    const content = fs.readFileSync(new URL(path, import.meta.url), "utf8");
    assert.doesNotMatch(content, /\bbrief\b|网页需求|需求模式/);
  }
});

test("prompt serialization preserves block IDs but removes embedded binary payloads", () => {
  const blocks = parseMarkdownBlocks(`# 标题

![本地图](data:image/png;base64,QUJDREVGRw==)`);
  const serialized = serializeBlocksForPrompt(blocks);
  assert.match(serialized, /\[b001\|heading\|h1\]/);
  assert.match(serialized, /\[b002\|image\]/);
  assert.match(serialized, /data:\[本地图片已嵌入\]/);
  assert.doesNotMatch(serialized, /QUJDREVGRw/);

  const prompts = buildAiPrompts({
    structure: "landing",
    theme: "active-theory",
    instruction: "把操作流程改成更清晰的步骤文章",
    sourceBlocks: blocks,
    media: [
      { id: "m001", type: "image", sourceRef: "b002", alt: "本地图", src: "data:image/png;base64,QUJDREVGRw==" },
      { id: "m002", type: "image", sourceRef: "b002", alt: "远程图", src: "https://cdn.example.com/x.png" }
    ],
    currentDocument: {
      title: "当前版本",
      sections: [],
      media: [{ id: "embedded-media", src: "data:image/png;base64,VEVTVF9EQVRB" }]
    }
  });

  assert.match(prompts.system, /只返回 JSON 对象/);
  assert.match(prompts.system, /所有块都必须被实际使用并准确引用/);
  assert.match(prompts.system, /Markdown 表格必须完整保留/);
  assert.match(prompts.user, /把笔记整理成适合网页阅读的文章/);
  assert.match(prompts.user, /目标结构偏好：landing/);
  assert.match(prompts.user, /目标视觉模板：active-theory/);
  assert.match(prompts.user, /本轮修改要求：把操作流程改成更清晰的步骤文章/);
  assert.match(prompts.user, /\[m001\|image\|source:b002\] 本地图 · 本地嵌入资源/);
  assert.match(prompts.user, /https:\/\/cdn\.example\.com\/x\.png/);
  assert.match(prompts.user, /当前页面文档（在此基础上修改）/);
  assert.match(prompts.user, /当前版本/);
  assert.doesNotMatch(prompts.user, /QUJDREVGRw|VEVTVF9EQVRB/);
});

test("prompt builder enforces the single-request source size limit", () => {
  assert.throws(
    () => buildAiPrompts({
      sourceBlocks: [{ id: "b001", kind: "paragraph", raw: "字".repeat(65_001) }]
    }),
    /超过 AI 单次整理上限/
  );
});

test("notion knowledge-base theme keeps navigation chrome outside article content", () => {
  const html = renderArticle({
    title: "春季计划",
    kicker: "项目笔记",
    subtitle: "把一季工作放在同一页阅读。",
    heroBullets: ["保留原始要点"],
    heroSourceRefs: [],
    heroMediaRef: null,
    media: [],
    sections: [
      { id: "scope", title: "本季范围", kicker: "01", layout: "prose", content: "正文内容", sourceRefs: [] },
      { id: "tasks", title: "任务清单", kicker: "02", layout: "prose", content: "第二段正文", sourceRefs: [] }
    ]
  }, { theme: "notion-pre-ai" });

  assert.match(html, /class="knowledge-shell"/);
  assert.match(html, /class="kb-sidebar kb-chrome"/);
  assert.match(html, /<a href="#scope">本季范围<\/a>/);
  assert.match(html, /<div class="notion-cover" data-cover="generated-cover-0[1-8]\.svg">/);
  assert.match(html, /class="notion-random-cover"/);
  assert.match(html, /<div class="notion-summary">/);
  assert.match(html, /@media print \{ \.kb-topbar, \.kb-sidebar \{ display: none !important;/);
  assert.doesNotMatch(html, /Journal|Reading list|Experiments|Shared|Trash/);
});

test("notion conversation navigation adds compact keywords without changing section titles", () => {
  const html = renderArticle({
    title: "本地模型对话",
    heroBullets: [],
    media: [],
    sections: [
      {
        id: "question-1",
        title: "问题 1",
        kicker: "01",
        layout: "prose",
        content: "我想让 14B 以下的本地模型进行 AI 润色和预览。还有哪些配置需要注意？",
        items: [],
        sourceRefs: [],
        mediaRefs: []
      },
      {
        id: "answer-1",
        title: "回答 1",
        kicker: "02",
        layout: "prose",
        content: "### 保留原文并优化目录\n\n可以先限制输出结构，再生成静态 HTML。",
        items: [],
        sourceRefs: [],
        mediaRefs: []
      }
    ]
  }, { theme: "notion-pre-ai" });

  assert.match(html, /<a class="kb-nav-item" href="#question-1"[^>]*><span class="kb-nav-index">问题 1<\/span><span class="kb-nav-keyword">让 14B 以下的本地模型进行 AI 润色和预览<\/span><\/a>/);
  assert.match(html, /<a class="kb-nav-item" href="#answer-1"[^>]*><span class="kb-nav-index">回答 1<\/span><span class="kb-nav-keyword">保留原文并优化目录<\/span><\/a>/);
  assert.match(html, /<h2>问题 1<\/h2>/);
  assert.match(html, /<h2>回答 1<\/h2>/);
  assert.match(html, /-webkit-line-clamp: 2/);
});

test("notion built-in covers stay stable per document and remain single-file", () => {
  assert.equal(NOTION_COVERS.length, 8);
  for (const cover of NOTION_COVERS) {
    assert.match(cover.name, /^generated-cover-0[1-8]\.svg$/);
    assert.equal(cover.mime, "image/svg+xml");
    assert.match(cover.src, /^data:image\/svg\+xml,/);
  }

  const document = {
    title: "Stable cover",
    sections: [],
    media: [],
    heroBullets: []
  };
  const first = renderArticle(document, { theme: "notion-pre-ai" });
  const second = renderArticle(document, { theme: "notion-pre-ai" });
  const firstCover = first.match(/data-cover="([^"]+)"/)?.[1];
  const secondCover = second.match(/data-cover="([^"]+)"/)?.[1];

  assert.equal(firstCover, secondCover);
  assert.equal(NOTION_COVERS.filter((cover) => first.includes(cover.src)).length, 1);
  assert.doesNotMatch(first, /(?:file:\/\/\/|C:\\Users\\ASUS\\Downloads)/);
});

test("notion source hero media takes priority over a built-in random cover", () => {
  const sourceImage = "data:image/png;base64,QUJDRA==";
  const html = renderArticle({
    title: "Source cover",
    heroMediaRef: "m001",
    media: [{ id: "m001", type: "image", src: sourceImage, alt: "Source image" }],
    sections: [],
    heroBullets: []
  }, { theme: "notion-pre-ai" });

  assert.match(html, /data-cover="source-media"/);
  assert.match(html, /data:image\/png;base64,QUJDRA==/);
  assert.equal(NOTION_COVERS.filter((cover) => html.includes(cover.src)).length, 0);
});

test("non-notion themes do not receive the knowledge-base shell", () => {
  const html = renderArticle({ title: "普通文章", sections: [], media: [], heroBullets: [] }, { theme: "aurora" });
  assert.doesNotMatch(html, /class="knowledge-shell"/);
  assert.match(html, /class="hero hero-single"/);
});
