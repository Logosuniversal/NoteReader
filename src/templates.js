/*
 * Template/component organization is informed in part by the MIT-licensed
 * Beautiful HTML Preview for Obsidian project. See ../THIRD_PARTY_NOTICES.md.
 */

import { escapeHtml, renderMarkdown, safeUrl } from "./markdown.js";
import { NOTION_COVERS } from "./notion-covers.generated.js";
import { DEFAULT_THEME } from "./theme-config.js";

const notionCoverAssignments = new WeakMap();

function randomCoverIndex(length) {
  if (globalThis.crypto?.getRandomValues) {
    const randomValue = new Uint32Array(1);
    globalThis.crypto.getRandomValues(randomValue);
    return randomValue[0] % length;
  }
  return Math.floor(Math.random() * length);
}

function assignedNotionCover(document) {
  if (!NOTION_COVERS.length) return null;
  if (!document || typeof document !== "object") return NOTION_COVERS[0];

  const assigned = notionCoverAssignments.get(document);
  if (assigned) return assigned;

  const cover = NOTION_COVERS[randomCoverIndex(NOTION_COVERS.length)];
  notionCoverAssignments.set(document, cover);
  return cover;
}

export const THEMES = {
  aurora: {
    label: "青柠编辑部",
    description: "清爽、现代，适合产品笔记与知识文章",
    tokens: {
      background: "#eef2e9",
      paper: "#fbfcf8",
      ink: "#18362d",
      muted: "#68776f",
      accent: "#c9f36b",
      accentStrong: "#2c6a50",
      line: "#d7dfd6",
      soft: "#e7eee6",
      hero: "#173c31",
      heroInk: "#f7ffed",
      shadow: "rgba(21, 55, 44, .12)",
      serif: "ui-serif, 'Noto Serif SC', 'Songti SC', Georgia, serif",
      sans: "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    }
  },
  "editorial-news": {
    label: "报刊编辑部",
    description: "黑白报刊、专题导读与克制的编辑红",
    tokens: {
      background: "#ffffff", paper: "#ffffff", ink: "#111111", muted: "#676767",
      accent: "#c9142f", accentStrong: "#b20f28", line: "#cfcfcb", soft: "#f4f4f2",
      hero: "#ffffff", heroInk: "#111111", shadow: "transparent",
      serif: "Georgia, 'Noto Serif SC', 'Songti SC', STSong, serif",
      sans: "'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    }
  },
  "notion-pre-ai": {
    label: "温暖知识库",
    description: "米白块式页面，适合日常笔记与知识整理",
    tokens: {
      background: "#ffffff", paper: "#ffffff", ink: "#37352f", muted: "#787774",
      accent: "#e4f4f1", accentStrong: "#3b6f68", line: "#e9e9e7", soft: "#f7f6f3",
      hero: "#f7f6f3", heroInk: "#37352f", shadow: "rgba(15,15,15,.05)",
      serif: "Georgia, 'Noto Serif SC', 'Songti SC', STSong, serif",
      sans: "'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    }
  },
  "active-theory": {
    label: "沉浸剧场",
    description: "青橙光场、电影字幕与超大比例标题",
    tokens: {
      background: "#071c20", paper: "#102a2d", ink: "#f7f3e8", muted: "#b6c4bd",
      accent: "#ffe34d", accentStrong: "#ffd92f", line: "rgba(247,243,232,.18)", soft: "rgba(247,243,232,.08)",
      hero: "#087f89", heroInk: "#fffdf5", shadow: "rgba(0,0,0,.44)",
      serif: "'Arial Narrow', 'Bahnschrift Condensed', 'Segoe UI', 'PingFang SC', sans-serif",
      sans: "'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
    }
  }
};

function themeVariantCss(themeName) {
  const variants = {
    "editorial-news": `
      body { background: #fff; font-family: var(--serif); }
      .page-shell { width: min(1160px, calc(100% - 32px)); margin-top: 8px; }
      .editorial-hero { padding: 0; border-top: 2px solid var(--ink); border-bottom: 2px solid var(--ink); }
      .editorial-topline { display: flex; justify-content: space-between; gap: 24px; padding: 13px 0 12px; border-bottom: 1px solid var(--ink); color: var(--muted); font: 700 .68rem/1.2 var(--sans); letter-spacing: .16em; text-transform: uppercase; }
      .editorial-quotation { max-width: 890px; margin: 0 auto; padding: clamp(46px, 8vw, 92px) 24px; text-align: center; }
      .editorial-quotation h1 { margin: 0; color: var(--ink); font: italic 500 clamp(2.25rem, 5vw, 4.9rem)/1.08 var(--serif); letter-spacing: -.035em; text-wrap: balance; }
      .editorial-quotation h1::before { content: "“"; color: var(--accent); }
      .editorial-quotation h1::after { content: "”"; color: var(--accent); }
      .editorial-deck { max-width: 680px; margin: 24px auto 0; color: var(--muted); font: 700 .72rem/1.6 var(--sans); letter-spacing: .09em; text-transform: uppercase; }
      .editorial-feature { display: grid; grid-template-columns: minmax(220px, .72fr) minmax(0, 2.28fr); gap: 34px; margin: 0 0 52px; padding: 34px; background: var(--soft); }
      .editorial-feature-media { min-height: 230px; overflow: hidden; background: linear-gradient(135deg, #d20c2f 0%, #9f001e 42%, #1a070b 100%); }
      .editorial-feature-media .media-card { height: 100%; border: 0; }
      .editorial-feature-media img, .editorial-feature-media video { width: 100%; height: 100%; aspect-ratio: auto; object-fit: cover; filter: saturate(.82) contrast(1.06); }
      .editorial-feature-media figcaption { display: none; }
      .editorial-feature-copy { align-self: center; }
      .editorial-feature-label { margin-bottom: 10px; color: var(--accent-strong); font: 800 .7rem/1.2 var(--sans); letter-spacing: .16em; text-transform: uppercase; }
      .editorial-feature-copy .hero-points li { grid-template-columns: 30px 1fr; border-color: #d5d5d1; color: var(--ink); font-family: var(--serif); font-size: 1.06rem; }
      .editorial-feature-copy .hero-points li::before { color: var(--accent-strong); font-family: var(--sans); }
      .toc { position: static; margin: 0; padding: 10px 0; border: 0; border-bottom: 2px solid var(--ink); border-radius: 0; background: transparent; box-shadow: none; backdrop-filter: none; }
      .toc-brand { padding-left: 0; font-family: var(--sans); letter-spacing: .08em; text-transform: uppercase; }
      .toc a { border-radius: 0; font-family: var(--sans); }
      .toc .conversation-nav-item { display: inline-flex; align-items: baseline; gap: 6px; max-width: 210px; }
      .conversation-nav-role { color: var(--accent-strong); font-size: .64rem; font-weight: 800; white-space: nowrap; }
      .conversation-nav-keyword { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .toc a:hover, .toc a:focus-visible { background: transparent; color: var(--accent-strong); text-decoration: underline; outline: none; }
      main { gap: 0; }
      .article-section { padding: 48px 0; border: 0; border-bottom: 1px solid var(--ink); border-radius: 0; box-shadow: none; }
      .article-section::after { top: 42px; right: 0; color: #ececea; font-family: var(--serif); }
      .section-kicker { color: var(--accent-strong); font-family: var(--sans); }
      .section-head h2 { max-width: 760px; font-size: clamp(2rem, 3.9vw, 3.75rem); font-weight: 700; }
      .prose { max-width: 760px; font-family: var(--serif); font-size: 1.07rem; line-height: 1.74; }
      .card-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 54px; border-top: 1px solid var(--ink); }
      .content-card { padding: 24px 0; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; background: transparent; }
      .content-card h3 { font-size: 1.2rem; }
      .media-card, .callout, .quote-panel, .table-wrap, .media-table th, .media-table td { border-radius: 0; box-shadow: none; }
      blockquote { max-width: 920px; margin-inline: auto; padding: 32px 0; border: 0; border-block: 1px solid var(--ink); font-size: clamp(1.45rem, 2.7vw, 2.35rem); font-style: italic; text-align: center; }
      .quote-panel { max-width: none; padding: 0; border-block: 1px solid var(--ink); background: transparent; color: var(--ink); }
      .quote-panel::before { display: none; }
      .quote-panel .prose, .quote-panel .prose p, .quote-panel blockquote, .quote-panel blockquote p, .quote-panel .prose strong { color: var(--ink) !important; }
      .page-footer { padding-inline: 0; }
      @media (max-width: 760px) {
        .editorial-topline span:last-child { display: none; }
        .editorial-quotation { padding: 42px 6px; }
        .editorial-quotation h1 { font-size: clamp(2rem, 10vw, 3.35rem); }
        .editorial-feature { grid-template-columns: 1fr; gap: 20px; padding: 18px; }
        .editorial-feature-media { min-height: 170px; }
        .card-grid { grid-template-columns: 1fr; }
        .article-section { padding: 38px 0; }
      }
    `,
    "notion-pre-ai": `
      body { background: #fafaf8; font-size: 16px; }
      .knowledge-shell { min-height: 100vh; display: grid; grid-template: 48px 1fr / 250px minmax(0, 1fr); }
      .kb-topbar { position: sticky; z-index: 12; top: 0; grid-column: 1 / -1; display: grid; grid-template-columns: 250px 1fr auto; align-items: center; height: 48px; padding: 0 16px; border-bottom: 1px solid #e8e7e3; background: rgba(255,255,255,.94); backdrop-filter: blur(14px); font: 500 .82rem/1 var(--sans); color: var(--muted); }
      .kb-topbar-brand { color: var(--ink); font-weight: 720; letter-spacing: -.02em; }
      .kb-topbar-path { overflow: hidden; padding-inline: 18px; text-align: center; text-overflow: ellipsis; white-space: nowrap; }
      .kb-topbar-status { padding: 6px 9px; border: 1px solid var(--line); border-radius: 5px; background: #fff; color: var(--ink); }
      .kb-sidebar { position: sticky; top: 48px; height: calc(100vh - 48px); overflow-y: auto; padding: 24px 10px; border-right: 1px solid #e8e7e3; background: #f5f4f1; font-family: var(--sans); }
      .kb-sidebar-label { margin: 0 8px 9px; color: #9a9892; font-size: .7rem; letter-spacing: .08em; text-transform: uppercase; }
      .kb-space { display: flex; align-items: center; gap: 9px; margin-bottom: 22px; padding: 7px 9px; color: var(--ink); font-weight: 680; }
      .kb-space-mark { width: 22px; height: 22px; display: grid; place-items: center; border-radius: 5px; background: #dcebe4; color: #315d52; font-size: .68rem; }
      .kb-sidebar a { display: block; overflow: hidden; margin: 2px 0; padding: 7px 10px 7px 28px; border-radius: 5px; color: #5f5d58; font-size: .84rem; text-decoration: none; text-overflow: ellipsis; white-space: nowrap; }
      .kb-sidebar .kb-nav-item { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 7px; align-items: start; padding: 8px 9px; white-space: normal; }
      .kb-nav-index { padding-top: 2px; color: #96938d; font-size: .68rem; font-variant-numeric: tabular-nums; line-height: 1.35; white-space: nowrap; }
      .kb-nav-keyword { display: -webkit-box; overflow: hidden; color: #56544f; font-size: .79rem; font-weight: 560; line-height: 1.42; text-overflow: ellipsis; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
      .kb-sidebar .kb-nav-item:hover .kb-nav-index, .kb-sidebar .kb-nav-item:focus-visible .kb-nav-index { color: #5f5d58; }
      .kb-sidebar a:first-of-type { background: #e8e7e3; color: var(--ink); }
      .kb-sidebar a:hover, .kb-sidebar a:focus-visible { background: #e8e7e3; color: var(--ink); outline: none; }
      .page-shell.kb-page { grid-column: 2; width: min(980px, calc(100% - 48px)); margin: 0 auto; padding: 0 0 56px; }
      .hero.notion-hero { min-height: 0; display: block; overflow: visible; padding: 0 72px 34px; border: 0; border-radius: 0; background: transparent; box-shadow: none; }
      .hero.notion-hero::before { display: none; }
      .notion-cover { height: 214px; overflow: hidden; margin: 0 -72px; background: linear-gradient(110deg, #f5ead0 0%, #e3f2e9 52%, #f2e5ee 100%); }
      .notion-cover:empty::after { content: ""; display: block; width: 100%; height: 100%; background: radial-gradient(circle at 72% 26%, rgba(255,255,255,.56), transparent 31%), linear-gradient(110deg, transparent, rgba(255,255,255,.18)); }
      .notion-cover img, .notion-cover video { width: 100%; height: 100%; object-fit: cover; }
      .notion-cover .notion-random-cover { display: block; object-position: center; }
      .notion-page-icon { width: 66px; height: 66px; display: grid; place-items: center; margin-top: -32px; border: 5px solid #fff; border-radius: 14px; background: #dcebe4; color: #315d52; box-shadow: 0 1px 2px rgba(15,15,15,.08); font: 760 1.1rem/1 var(--sans); }
      .notion-hero .hero-copy { margin-top: 14px; }
      .notion-hero .kicker { margin-bottom: 9px; color: #8b8984; }
      .hero.notion-hero h1 { max-width: 820px; margin: 0; color: var(--ink); font-size: clamp(2.65rem, 5vw, 4.7rem); font-weight: 520; line-height: 1.02; letter-spacing: -.045em; }
      .notion-hero .hero-subtitle { max-width: 720px; margin-top: 18px; color: #5f5d58; font-family: var(--sans); font-size: 1.04rem; line-height: 1.65; }
      .notion-properties { display: grid; grid-template-columns: 84px 1fr; gap: 7px 18px; max-width: 560px; margin-top: 24px; color: #5f5d58; font: .85rem/1.45 var(--sans); }
      .notion-property-label { color: #96938d; }
      .notion-property-value span { display: inline-block; padding: 2px 7px; border-radius: 4px; background: #e3f1ec; color: #315d52; }
      .notion-summary { max-width: 720px; margin-top: 26px; padding: 15px 18px; border-radius: 5px; background: #e4f2ef; }
      .notion-summary .hero-points { color: var(--ink); }
      .notion-summary .hero-points li { grid-template-columns: 22px 1fr; padding: 7px 0; border-color: rgba(55,53,47,.10); color: var(--ink); }
      .notion-summary .hero-points li::before { color: #52786e; }
      .toc { display: none; }
      .kb-page main { display: block; padding: 0 72px; }
      .article-section { overflow: visible; padding: 34px 0; border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; box-shadow: none; scroll-margin-top: 64px; }
      .article-section::after { display: none; }
      .section-head { margin-bottom: 22px; }
      .section-kicker { margin-bottom: 7px; color: #96938d; font: 600 .7rem/1.2 var(--sans); letter-spacing: .08em; }
      .section-head h2 { font-size: clamp(1.55rem, 2.7vw, 2.3rem); font-weight: 600; letter-spacing: -.028em; }
      .prose { max-width: 720px; font-family: var(--sans); line-height: 1.72; }
      .prose p { color: #45433e; }
      .prose h3, .prose h4 { font-family: var(--serif); }
      .content-card { border: 0; border-radius: 5px; background: var(--soft); box-shadow: none; transition: background 160ms ease-out; }
      .content-card:hover { background: #f0efeb; }
      .callout { border: 0; border-radius: 5px; background: #e4f2ef; box-shadow: none; }
      .quote-panel, blockquote { border-radius: 0; box-shadow: none; }
      .media-card, .table-wrap { border-radius: 5px; box-shadow: none; }
      .page-footer { margin: 34px 72px 0; padding-top: 20px; border-top: 1px solid var(--line); }
      @media (max-width: 820px) {
        .knowledge-shell { display: block; }
        .kb-topbar, .kb-sidebar { display: none; }
        .page-shell.kb-page { width: 100%; }
        .hero.notion-hero { padding-inline: 24px; }
        .notion-cover { height: 150px; margin-inline: -24px; }
        .notion-page-icon { width: 58px; height: 58px; margin-top: -28px; }
        .hero.notion-hero h1 { font-size: clamp(2.35rem, 12vw, 3.65rem); }
        .kb-page main { padding-inline: 24px; }
        .page-footer { margin-inline: 24px; }
      }
      @media print { .kb-topbar, .kb-sidebar { display: none !important; } .knowledge-shell { display: block; } .page-shell.kb-page { width: 100%; } }
    `,
    "active-theory": `
      body { background: #071c20; }
      .page-shell { width: min(1500px, calc(100% - 20px)); margin-top: 10px; }
      .cinema-hero { position: relative; isolation: isolate; min-height: min(92vh, 920px); display: grid; place-items: center; overflow: hidden; padding: clamp(26px, 5vw, 72px); border: 1px solid rgba(255,255,255,.18); border-radius: 0; background: linear-gradient(105deg, #087f89 0%, #2d9689 33%, #c58b53 67%, #d66e45 100%); color: var(--hero-ink); box-shadow: 0 34px 100px var(--shadow); }
      .cinema-hero::before { content: ""; position: absolute; z-index: 1; inset: 0; background: radial-gradient(circle at 50% 51%, transparent 0 19%, rgba(255,255,255,.12) 19.15% 19.3%, transparent 19.45% 29%, rgba(255,255,255,.09) 29.15% 29.3%, transparent 29.45%), linear-gradient(90deg, rgba(0,0,0,.08), transparent 24% 76%, rgba(0,0,0,.12)); mix-blend-mode: screen; pointer-events: none; }
      .cinema-hero::after { content: ""; position: absolute; z-index: 4; inset: 0; opacity: .18; background-image: repeating-linear-gradient(0deg, rgba(255,255,255,.12) 0 1px, transparent 1px 3px); pointer-events: none; }
      .cinema-media { position: absolute; z-index: 0; inset: 0; margin: 0; border: 0; border-radius: 0; background: transparent; }
      .cinema-media img, .cinema-media video { width: 100%; height: 100%; object-fit: cover; filter: saturate(.72) contrast(1.05); mix-blend-mode: soft-light; }
      .cinema-media figcaption { display: none; }
      .cinema-meta { position: absolute; z-index: 3; top: 34px; left: 34px; right: 34px; display: flex; justify-content: space-between; gap: 24px; color: rgba(255,253,245,.76); font: 700 .68rem/1.25 ui-monospace, SFMono-Regular, Consolas, monospace; letter-spacing: .18em; text-transform: uppercase; }
      .cinema-hero .hero-copy { position: relative; z-index: 2; width: min(1080px, 92%); text-align: center; }
      .cinema-hero .kicker { justify-content: center; margin-bottom: 30px; color: var(--accent); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
      .cinema-hero .kicker::before { width: 18px; background: var(--accent); }
      .cinema-hero h1 { max-width: none; margin: 0 auto; color: #fffdf5; font-family: var(--serif); font-size: clamp(4.6rem, 12vw, 12.5rem); font-stretch: condensed; font-weight: 900; line-height: .76; letter-spacing: -.072em; text-align: center; text-transform: uppercase; text-wrap: balance; }
      .cinema-hero.cinema-title-long h1 { font-size: clamp(3rem, 7vw, 7.5rem); line-height: .86; letter-spacing: -.055em; overflow-wrap: anywhere; }
      .cinema-hero.cinema-title-very-long h1 { font-size: clamp(2.35rem, 5vw, 5.2rem); line-height: .94; }
      .cinema-hero .hero-subtitle { max-width: 760px; margin: 38px auto 0; color: rgba(255,253,245,.75); font: 500 clamp(.92rem, 1.5vw, 1.12rem)/1.65 var(--sans); }
      .cinema-points { width: min(880px, 100%); margin: 38px auto 0; }
      .cinema-points .hero-points { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-block: 1px solid rgba(255,255,255,.25); }
      .cinema-points .hero-points li { display: block; padding: 14px 16px; border: 0; border-right: 1px solid rgba(255,255,255,.22); color: rgba(255,253,245,.88); font: 650 .78rem/1.45 ui-monospace, SFMono-Regular, Consolas, monospace; letter-spacing: .04em; text-align: center; }
      .cinema-points .hero-points li:last-child { border-right: 0; }
      .cinema-points .hero-points li::before { display: block; margin-bottom: 6px; color: var(--accent); }
      .toc { top: 10px; margin-block: 10px; border-color: rgba(255,255,255,.16); border-radius: 0; background: rgba(7,28,32,.74); box-shadow: none; }
      .toc .conversation-nav-item { display: inline-flex; align-items: baseline; gap: 6px; max-width: 220px; }
      .conversation-nav-role { color: var(--accent); font: 700 .62rem/1 ui-monospace, SFMono-Regular, Consolas, monospace; white-space: nowrap; }
      .conversation-nav-keyword { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .toc a:hover, .toc a:focus-visible { background: var(--soft); color: var(--accent); outline: none; }
      main { gap: 10px; }
      .article-section { min-height: 52vh; display: grid; align-content: center; padding-block: clamp(64px, 9vw, 128px); border-color: rgba(255,255,255,.16); border-radius: 0; background: linear-gradient(135deg, rgba(16,42,45,.96), rgba(7,28,32,.98)); box-shadow: none; }
      .article-section::after { color: rgba(255,227,77,.08); font-family: var(--serif); }
      .section-head h2 { max-width: 900px; font-family: var(--serif); font-size: clamp(2.8rem, 6vw, 6.7rem); font-weight: 900; line-height: .88; text-transform: uppercase; }
      .section-kicker, .card-number { color: var(--accent); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
      .prose { font-size: 1rem; }
      .content-card, .media-card, .quote-panel, .table-wrap, .media-table th, .media-table td { border-radius: 0; }
      .content-card { background: rgba(255,255,255,.055); }
      .quote-panel { max-width: none; border: 1px solid rgba(255,255,255,.18); background: linear-gradient(115deg, rgba(8,127,137,.52), rgba(214,110,69,.46)); }
      .article-section, .cinema-hero { animation: cinematic-rise 700ms cubic-bezier(.22,.8,.25,1) both; }
      @keyframes cinematic-rise { from { opacity: 0; transform: translateY(22px) scale(.992); } to { opacity: 1; transform: translateY(0) scale(1); } }
      @media (max-width: 760px) {
        .cinema-hero { min-height: 78vh; padding: 82px 22px 34px; }
        .cinema-meta { top: 22px; left: 22px; right: 22px; }
        .cinema-meta span:nth-child(2) { display: none; }
        .cinema-hero .hero-copy { width: 100%; }
        .cinema-hero h1 { font-size: clamp(3.35rem, 15vw, 5.8rem); line-height: .84; letter-spacing: -.055em; overflow-wrap: anywhere; }
        .cinema-points .hero-points { grid-template-columns: 1fr; }
        .cinema-points .hero-points li { border-right: 0; border-bottom: 1px solid rgba(255,255,255,.2); }
        .cinema-points .hero-points li:last-child { border-bottom: 0; }
        .article-section { min-height: 0; }
      }
      @media (prefers-reduced-motion: reduce) { .article-section, .cinema-hero { animation: none; } }
    `
  };
  return variants[themeName] || "";
}

function themeCss(themeName) {
  const theme = THEMES[themeName] || THEMES[DEFAULT_THEME];
  const t = theme.tokens;
  return `
    :root {
      color-scheme: ${themeName === "active-theory" ? "dark" : "light"};
      --bg: ${t.background};
      --paper: ${t.paper};
      --ink: ${t.ink};
      --muted: ${t.muted};
      --accent: ${t.accent};
      --accent-strong: ${t.accentStrong};
      --line: ${t.line};
      --soft: ${t.soft};
      --hero: ${t.hero};
      --hero-ink: ${t.heroInk};
      --shadow: ${t.shadow};
      --serif: ${t.serif};
      --sans: ${t.sans};
    }
  `;
}

const BASE_CSS = `
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; background: var(--bg); }
  body {
    margin: 0;
    min-width: 280px;
    background:
      radial-gradient(circle at 7% 4%, color-mix(in srgb, var(--accent) 28%, transparent), transparent 28rem),
      var(--bg);
    color: var(--ink);
    font: 16px/1.82 var(--sans);
    -webkit-font-smoothing: antialiased;
  }
  a { color: var(--accent-strong); text-decoration-thickness: .08em; text-underline-offset: .18em; }
  img, video { display: block; width: 100%; max-width: 100%; }
  button, input, textarea { font: inherit; }
  .page-shell { width: min(1180px, calc(100% - 32px)); margin: 28px auto 64px; }
  .hero {
    position: relative;
    overflow: hidden;
    min-height: 460px;
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(260px, .75fr);
    gap: clamp(28px, 5vw, 72px);
    align-items: end;
    padding: clamp(30px, 5.5vw, 68px);
    border-radius: 34px 34px 14px 14px;
    background: var(--hero);
    color: var(--hero-ink);
    box-shadow: 0 28px 70px var(--shadow);
  }
  .hero::before {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    background:
      linear-gradient(120deg, transparent 45%, color-mix(in srgb, var(--accent) 15%, transparent)),
      repeating-linear-gradient(90deg, transparent 0 72px, color-mix(in srgb, var(--hero-ink) 6%, transparent) 72px 73px);
  }
  .hero-copy, .hero-visual { position: relative; z-index: 1; }
  .hero.hero-single { min-height: 360px; grid-template-columns: minmax(0, 1fr); align-items: center; }
  .hero.hero-single .hero-copy { max-width: 920px; }
  .hero.hero-title-long {
    min-height: auto;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
  }
  .hero.hero-title-long .hero-copy { max-width: 100%; }
  .hero.hero-title-long h1 {
    max-width: 100%;
    font-size: clamp(2.15rem, 4.4vw, 4rem);
    line-height: 1.08;
    letter-spacing: -.035em;
    overflow-wrap: anywhere;
  }
  .hero.hero-title-very-long h1 {
    font-size: clamp(1.8rem, 3.35vw, 3rem);
    line-height: 1.12;
  }
  .hero.hero-title-compact .hero-visual { display: none; }
  .kicker, .section-kicker {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 18px;
    font: 700 .72rem/1.2 var(--sans);
    letter-spacing: .16em;
    text-transform: uppercase;
  }
  .kicker::before { content: ""; width: 32px; height: 2px; background: var(--accent); }
  .hero h1 {
    max-width: 850px;
    margin: 0;
    font: 720 clamp(2.45rem, 5.6vw, 5.25rem)/1.02 var(--serif);
    letter-spacing: -.05em;
    text-wrap: balance;
  }
  .hero-subtitle {
    max-width: 720px;
    margin: 28px 0 0;
    color: color-mix(in srgb, var(--hero-ink) 78%, transparent);
    font-size: clamp(1rem, 1.7vw, 1.22rem);
    line-height: 1.75;
  }
  .hero-visual {
    align-self: stretch;
    min-height: 330px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 22px;
    padding: 24px;
    border: 1px solid color-mix(in srgb, var(--hero-ink) 18%, transparent);
    border-radius: 24px;
    background: color-mix(in srgb, var(--hero-ink) 7%, transparent);
    backdrop-filter: blur(10px);
  }
  .hero-mark {
    width: 74px;
    height: 74px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--accent);
    color: var(--hero);
    font: 800 1.3rem/1 var(--sans);
  }
  .hero-points { list-style: none; margin: 0; padding: 0; counter-reset: hero-point; }
  .hero-points li {
    display: grid;
    grid-template-columns: 26px 1fr;
    gap: 11px;
    padding: 13px 0;
    border-top: 1px solid color-mix(in srgb, var(--hero-ink) 16%, transparent);
    color: color-mix(in srgb, var(--hero-ink) 86%, transparent);
    font-size: .91rem;
    line-height: 1.5;
  }
  .hero-points li::before { counter-increment: hero-point; content: counter(hero-point, decimal-leading-zero); color: var(--accent); font-size: .72rem; padding-top: 3px; }
  .hero-media { overflow: hidden; margin: -24px -24px 0; border-radius: 22px 22px 8px 8px; }
  .hero-media img, .hero-media video { aspect-ratio: 4 / 3; object-fit: cover; }
  .toc {
    position: sticky;
    z-index: 5;
    top: 14px;
    display: flex;
    align-items: center;
    gap: 8px;
    overflow-x: auto;
    margin: 14px 0;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: color-mix(in srgb, var(--paper) 88%, transparent);
    box-shadow: 0 12px 38px var(--shadow);
    backdrop-filter: blur(16px);
    scrollbar-width: none;
  }
  .toc::-webkit-scrollbar { display: none; }
  .toc-brand { flex: 0 0 auto; padding: 7px 12px; font-weight: 850; letter-spacing: -.03em; }
  .toc a {
    flex: 0 0 auto;
    padding: 7px 12px;
    border-radius: 9px;
    color: var(--muted);
    font-size: .82rem;
    text-decoration: none;
  }
  .toc .conversation-nav-item { display: inline-flex; align-items: baseline; gap: 6px; max-width: min(260px, 54vw); }
  .conversation-nav-role { color: var(--accent-strong); font-size: .67rem; font-weight: 750; white-space: nowrap; }
  .conversation-nav-keyword { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .toc a:hover { background: var(--soft); color: var(--ink); }
  main { display: grid; gap: 14px; }
  .article-section {
    position: relative;
    overflow: hidden;
    padding: clamp(28px, 4.6vw, 56px);
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--paper);
    box-shadow: 0 18px 50px var(--shadow);
    scroll-margin-top: 84px;
  }
  .article-section::after {
    content: attr(data-index);
    position: absolute;
    right: 24px;
    top: 18px;
    color: color-mix(in srgb, var(--muted) 12%, transparent);
    font: 800 clamp(4rem, 10vw, 8rem)/1 var(--serif);
    pointer-events: none;
  }
  .section-head { position: relative; z-index: 1; max-width: 860px; margin: 0 0 28px; }
  .section-kicker { margin-bottom: 11px; color: var(--accent-strong); }
  .section-head h2 { margin: 0; font: 700 clamp(1.8rem, 3.25vw, 3.25rem)/1.1 var(--serif); letter-spacing: -.035em; text-wrap: balance; }
  .prose { position: relative; z-index: 1; max-width: 820px; }
  .prose.has-table { max-width: none; }
  .prose > :first-child { margin-top: 0; }
  .prose > :last-child { margin-bottom: 0; }
  .prose p { margin: 0 0 1.3em; color: color-mix(in srgb, var(--ink) 88%, var(--muted)); }
  .prose h2, .prose h3, .prose h4, .prose h5, .prose h6 { margin: 1.8em 0 .7em; font-family: var(--serif); line-height: 1.2; letter-spacing: -.02em; }
  .prose h3 { font-size: 1.55rem; }
  .prose h4 { font-size: 1.2rem; }
  .prose ul, .prose ol { padding-left: 1.35em; }
  .prose li { margin: .55em 0; padding-left: .25em; }
  .prose li::marker { color: var(--accent-strong); font-weight: 800; }
  .prose strong { color: var(--ink); }
  .prose code {
    padding: .14em .4em;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--soft);
    font: .88em/1.5 ui-monospace, SFMono-Regular, Consolas, monospace;
  }
  .prose pre {
    overflow: auto;
    margin: 1.7em 0;
    padding: 22px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--hero) 96%, #000);
    color: var(--hero-ink);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hero-ink) 8%, transparent);
  }
  .prose pre code { padding: 0; border: 0; background: transparent; color: inherit; }
  .math-inline { display: inline-flex; max-width: 100%; vertical-align: -.18em; }
  .math-display {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    margin: 1.5em 0;
    padding: .9em 1.1em;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: color-mix(in srgb, var(--soft) 58%, var(--paper));
    text-align: center;
  }
  .math-inline math { font-size: 1.02em; }
  .math-display math { min-width: max-content; margin: 0 auto; font-size: 1.22em; }
  .math-source { white-space: pre-wrap; overflow-wrap: anywhere; }
  blockquote {
    margin: 1.8em 0;
    padding: 10px 0 10px 28px;
    border-left: 4px solid var(--accent-strong);
    color: var(--ink);
    font: 1.18rem/1.8 var(--serif);
  }
  blockquote p { color: inherit !important; }
  .callout {
    margin: 1.8em 0;
    padding: 22px 24px;
    border: 1px solid color-mix(in srgb, var(--accent-strong) 30%, var(--line));
    border-radius: 14px;
    background: color-mix(in srgb, var(--accent) 18%, var(--paper));
  }
  .callout-label { margin-bottom: 7px; color: var(--accent-strong); font-size: .78rem; font-weight: 850; letter-spacing: .08em; text-transform: uppercase; }
  .callout > :last-child { margin-bottom: 0; }
  hr { height: 1px; margin: 2.5em 0; border: 0; background: var(--line); }
  .table-wrap { overflow-x: auto; margin: 1.8em 0; border: 1px solid var(--line); border-radius: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: .9rem; }
  th, td { min-width: 120px; padding: 13px 15px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
  th { background: var(--soft); color: var(--ink); font-size: .76rem; letter-spacing: .04em; text-transform: uppercase; }
  tr:last-child td { border-bottom: 0; }
  .media-table-wrap { border: 0; background: transparent; }
  .media-table { table-layout: fixed; border-collapse: separate; border-spacing: 12px; }
  .media-table th, .media-table td {
    min-width: 260px;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--paper);
    color: var(--ink);
    font-size: .88rem;
    font-weight: 400;
    letter-spacing: 0;
    line-height: 1.65;
    text-align: center;
    text-transform: none;
    vertical-align: top;
  }
  .media-table img {
    width: 100%;
    aspect-ratio: 2 / 1;
    margin: 0 0 12px;
    border-radius: 9px;
    object-fit: cover;
    background: var(--soft);
  }
  .media-table .linked-image { display: block; text-decoration: none; }
  .task-item { list-style: none; margin-left: -1.35em !important; }
  .task-check { display: inline-block; width: 15px; height: 15px; margin: 0 9px -2px 0; border: 1.5px solid var(--muted); border-radius: 4px; }
  .task-check.is-done { border-color: var(--accent-strong); background: var(--accent-strong); box-shadow: inset 0 0 0 3px var(--paper); }
  .card-grid { position: relative; z-index: 1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; align-items: start; }
  .card-grid.cards-1 { grid-template-columns: 1fr; }
  .card-grid.cards-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .card-grid.cards-4:not(.has-wide) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .content-card {
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 24px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--soft);
  }
  .content-card.is-wide { grid-column: 1 / -1; }
  .content-card.is-wide .prose { max-width: none; }
  .card-number { margin-bottom: 18px; color: var(--accent-strong); font-size: .72rem; font-weight: 850; letter-spacing: .12em; }
  .content-card h3 { margin: 0 0 12px; font: 700 1.28rem/1.25 var(--serif); letter-spacing: -.02em; }
  .content-card .prose { font-size: .9rem; line-height: 1.7; }
  .steps { position: relative; z-index: 1; max-width: 880px; }
  .step { display: grid; grid-template-columns: 74px 1fr; gap: 24px; padding: 0 0 34px; }
  .step:last-child { padding-bottom: 0; }
  .step-number {
    position: relative;
    z-index: 1;
    width: 58px;
    height: 58px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--accent);
    color: color-mix(in srgb, var(--ink) 90%, #000);
    font-weight: 900;
  }
  .step:not(:last-child) .step-number::after { content: ""; position: absolute; z-index: -1; top: 58px; left: 28px; width: 1px; height: calc(100% + 10px); background: var(--line); }
  .step-copy { padding: 8px 0 0; }
  .step-copy h3 { margin: 0 0 8px; font: 700 1.35rem/1.25 var(--serif); }
  .split-layout { position: relative; z-index: 1; display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(260px, .9fr); gap: clamp(30px, 6vw, 74px); align-items: start; }
  .media-stack { display: grid; gap: 12px; }
  figure { margin: 1.6em 0; }
  .media-card {
    overflow: hidden;
    margin: 0;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--soft);
  }
  .media-card img, .media-card video { aspect-ratio: 4 / 3; object-fit: cover; background: var(--soft); }
  figcaption { padding: 12px 15px; color: var(--muted); font-size: .8rem; line-height: 1.5; }
  .media-unavailable, .media-placeholder {
    min-height: 180px;
    display: grid;
    place-items: center;
    padding: 28px;
    border: 1px dashed var(--line);
    border-radius: 12px;
    background: var(--soft);
    color: var(--muted);
    text-align: center;
  }
  .quote-panel {
    position: relative;
    z-index: 1;
    max-width: 900px;
    padding: clamp(26px, 5vw, 60px);
    border-radius: 20px;
    background: var(--hero);
    color: var(--hero-ink);
  }
  .quote-panel::before { content: "“"; display: block; height: 54px; color: var(--accent); font: 800 5rem/1 var(--serif); }
  .quote-panel .prose, .quote-panel .prose p, .quote-panel blockquote, .quote-panel blockquote p, .quote-panel .prose strong { color: var(--hero-ink) !important; }
  .quote-panel blockquote { margin: 0; border-left-color: var(--accent); }
  .faq-list { position: relative; z-index: 1; max-width: 900px; border-top: 1px solid var(--line); }
  .faq-item { border-bottom: 1px solid var(--line); }
  .faq-item summary { cursor: pointer; list-style: none; display: grid; grid-template-columns: 1fr 32px; gap: 16px; padding: 21px 0; font: 700 1.08rem/1.45 var(--serif); }
  .faq-item summary::-webkit-details-marker { display: none; }
  .faq-item summary::after { content: "+"; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--soft); color: var(--accent-strong); font: 500 1.25rem/1 var(--sans); }
  .faq-item[open] summary::after { content: "−"; }
  .faq-answer { padding: 0 48px 20px 0; }
  .page-footer { display: flex; justify-content: space-between; gap: 22px; padding: 28px 8px 0; color: var(--muted); font-size: .78rem; }
  .page-footer strong { color: var(--ink); }
  @media (max-width: 860px) {
    .page-shell { width: min(100% - 18px, 1180px); margin-top: 9px; }
    .hero { min-height: auto; grid-template-columns: 1fr; padding: 36px 25px; border-radius: 22px 22px 12px 12px; }
    .hero h1 { font-size: clamp(2.3rem, 11vw, 3.9rem); }
    .hero-visual { min-height: 250px; }
    .article-section { padding: 36px 24px; }
    .card-grid { grid-template-columns: 1fr; }
    .content-card { min-height: 190px; }
    .split-layout { grid-template-columns: 1fr; }
    .page-footer { flex-direction: column; }
  }
  @media print {
    body { background: #fff; }
    .page-shell { width: 100%; margin: 0; }
    .toc { display: none; }
    .hero, .article-section { break-inside: avoid; box-shadow: none; }
  }
`;

function renderMedia(media, options = {}, extraClass = "") {
  if (!media) return "";
  const url = safeUrl(media.src, { media: true, allowRemoteMedia: options.allowRemoteMedia });
  const label = media.caption || media.alt || (media.type === "video" ? "视频" : "图片");
  if (!url) {
    return `<figure class="media-card ${extraClass}"><div class="media-placeholder">外链媒体未加载<br>${escapeHtml(label)}</div>${label ? `<figcaption>${escapeHtml(label)}</figcaption>` : ""}</figure>`;
  }
  const body = media.type === "video"
    ? `<video controls preload="metadata"><source src="${escapeHtml(url)}"></video>`
    : `<img src="${escapeHtml(url)}" alt="${escapeHtml(media.alt || "")}" loading="lazy" decoding="async">`;
  return `<figure class="media-card ${extraClass}">${body}${label ? `<figcaption>${escapeHtml(label)}</figcaption>` : ""}</figure>`;
}

function renderMediaStack(refs, mediaMap, options) {
  const items = (refs || []).map((ref) => mediaMap.get(ref)).filter(Boolean);
  if (!items.length) return "";
  return `<div class="media-stack">${items.map((item) => renderMedia(item, options)).join("")}</div>`;
}

function hasMarkdownTable(value) {
  return /^\s*\|.+\|\s*$/m.test(String(value || "")) && /^\s*\|\s*:?-{3,}/m.test(String(value || ""));
}

function renderItems(section, options) {
  const items = section.items || [];
  if (section.layout === "cards") {
    const hasWide = items.some((item) => hasMarkdownTable(item.content));
    return `<div class="card-grid cards-${Math.min(items.length, 6)}${hasWide ? " has-wide" : ""}">${items.map((item, index) => {
      const wide = hasMarkdownTable(item.content);
      return `<article class="content-card${wide ? " is-wide" : ""}"><div class="card-number">${String(index + 1).padStart(2, "0")}</div><h3>${escapeHtml(item.title)}</h3><div class="prose${wide ? " has-table" : ""}">${renderMarkdown(item.content, options)}</div></article>`;
    }).join("")}</div>`;
  }
  if (section.layout === "steps") {
    return `<div class="steps">${items.map((item, index) => `<article class="step"><div class="step-number">${String(index + 1).padStart(2, "0")}</div><div class="step-copy"><h3>${escapeHtml(item.title)}</h3><div class="prose">${renderMarkdown(item.content, options)}</div></div></article>`).join("")}</div>`;
  }
  if (section.layout === "faq") {
    return `<div class="faq-list">${items.map((item, index) => `<details class="faq-item"${index === 0 ? " open" : ""}><summary>${escapeHtml(item.title)}</summary><div class="faq-answer prose">${renderMarkdown(item.content, options)}</div></details>`).join("")}</div>`;
  }
  return "";
}

function renderSection(section, index, mediaMap, options) {
  const content = section.content ? `<div class="prose${hasMarkdownTable(section.content) ? " has-table" : ""}">${renderMarkdown(section.content, options)}</div>` : "";
  const media = renderMediaStack(section.mediaRefs, mediaMap, options);
  let body = content;
  if (["cards", "steps", "faq"].includes(section.layout)) {
    const items = renderItems(section, options);
    body = `${content}${items}${media}`;
  } else if (section.layout === "split") {
    body = `<div class="split-layout">${content || "<div></div>"}${media || "<div></div>"}</div>`;
  } else if (section.layout === "quote") {
    body = `<div class="quote-panel"><div class="prose">${renderMarkdown(section.content, options)}</div></div>${media}`;
  } else {
    body = `${content}${media}`;
  }

  return `<section class="article-section layout-${escapeHtml(section.layout || "text")}" id="${escapeHtml(section.id)}" data-index="${String(index + 1).padStart(2, "0")}">
    <header class="section-head">
      <div class="section-kicker">${escapeHtml(section.kicker || String(index + 1).padStart(2, "0"))}</div>
      <h2>${escapeHtml(section.title || `内容 ${index + 1}`)}</h2>
    </header>
    ${body}
  </section>`;
}

function navigationPlainText(value) {
  return String(value || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, " $1 ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, " $1 ")
    .replace(/<[^>]*>/g, " ")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^(?:>|[-+*]|\d+[.)])\s+/gm, "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[`*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function compactNavigationKeyword(value, role) {
  let text = navigationPlainText(value)
    .split(/[。！？!?；;]+/u)[0]
    .trim();
  text = text.replace(role === "问题"
    ? /^(?:请问|我想(?:要)?|我希望|我需要|能不能|是否可以|可以帮我|帮我)\s*/u
    : /^(?:可以|当然可以|是的|好的|没问题|简而言之|简单来说|结论是)\s*[，,:：。！!]?\s*/u, "");
  const characters = [...text];
  return characters.length > 24 ? `${characters.slice(0, 23).join("")}…` : text;
}

function knowledgeNavigationLink(section) {
  const title = String(section?.title || "").trim();
  const conversation = /^(问题|回答)\s*(\d+)$/u.exec(title);
  const href = `#${escapeHtml(section?.id || "")}`;
  if (!conversation) return `<a href="${href}">${escapeHtml(title)}</a>`;

  const [, role, number] = conversation;
  const content = String(section?.content || "");
  const headings = [...content.matchAll(/^#{1,6}\s+(.+)$/gm)].map((match) => match[1]);
  const firstParagraph = content.split(/\n\s*\n/).map((part) => part.trim()).find(Boolean) || "";
  const itemTitles = (Array.isArray(section?.items) ? section.items : []).map((item) => item?.title || "");
  const candidates = role === "回答"
    ? [...headings, ...itemTitles, firstParagraph]
    : [firstParagraph, ...headings, ...itemTitles];
  const keyword = candidates.map((candidate) => compactNavigationKeyword(candidate, role)).find((candidate) => candidate.length >= 2) || title;
  const accessibleLabel = `${title}：${keyword}`;
  return `<a class="kb-nav-item" href="${href}" title="${escapeHtml(accessibleLabel)}" aria-label="${escapeHtml(accessibleLabel)}"><span class="kb-nav-index">${escapeHtml(`${role} ${number}`)}</span><span class="kb-nav-keyword">${escapeHtml(keyword)}</span></a>`;
}

function conversationNavigationMeta(section) {
  const title = String(section?.title || "").trim();
  const conversation = /^(\u95ee\u9898|\u56de\u7b54)\s*(\d+)$/u.exec(title);
  if (!conversation) return null;
  const [, role, number] = conversation;
  const content = String(section?.content || "");
  const headings = [...content.matchAll(/^#{1,6}\s+(.+)$/gm)].map((match) => match[1]);
  const itemTitles = (section?.items || []).map((item) => item?.title || item?.body || "");
  const firstParagraph = content.split(/\n\s*\n/)[0] || content;
  const candidates = role === "\u56de\u7b54" ? [...headings, ...itemTitles, firstParagraph] : [firstParagraph, ...headings, ...itemTitles];
  const keyword = candidates.map((candidate) => compactNavigationKeyword(candidate, role)).find((candidate) => candidate.length >= 2) || title;
  return { title, role, number, keyword };
}

function articleNavigationLink(section) {
  const href = `#${escapeHtml(section?.id || "")}`;
  const meta = conversationNavigationMeta(section);
  if (!meta) return `<a href="${href}">${escapeHtml(section?.title || "")}</a>`;
  const accessibleLabel = `${meta.title}\uff1a${meta.keyword}`;
  return `<a class="conversation-nav-item" href="${href}" title="${escapeHtml(accessibleLabel)}" aria-label="${escapeHtml(accessibleLabel)}"><span class="conversation-nav-role">${escapeHtml(`${meta.role} ${meta.number}`)}</span><span class="conversation-nav-keyword">${escapeHtml(meta.keyword)}</span></a>`;
}

function conversationHeroTitle(document, sections) {
  const original = String(document?.title || "").replace(/\s+/g, " ").trim();
  const isConversation = sections.some((section) => conversationNavigationMeta(section));
  if (!isConversation || [...original].length <= 32) return original || "Untitled";
  const providerMatch = [original, document?.kicker, document?.subtitle].filter(Boolean).join(" ").match(/\b(ChatGPT|Gemini|Claude|Qwen|DeepSeek)\b/i);
  if (providerMatch) {
    const provider = providerMatch[1].toLowerCase();
    return ({ chatgpt: "ChatGPT", gemini: "Gemini", claude: "Claude", qwen: "Qwen", deepseek: "DeepSeek" })[provider];
  }
  const firstQuestion = sections.find((section) => /^\u95ee\u9898\s*\d+$/u.test(String(section?.title || "").trim()));
  const compact = firstQuestion ? conversationNavigationMeta(firstQuestion)?.keyword : "";
  return compact || [...original].slice(0, 28).join("");
}

export function renderArticle(document, options = {}) {
  const themeName = THEMES[options.theme] ? options.theme : DEFAULT_THEME;
  const allowRemoteMedia = Boolean(options.allowRemoteMedia);
  const renderOptions = { allowRemoteMedia };
  const sections = Array.isArray(document?.sections) ? document.sections : [];
  const mediaMap = new Map((document?.media || []).map((item) => [item.id, item]));
  const heroMedia = document?.heroMediaRef ? mediaMap.get(document.heroMediaRef) : null;
  const isConversation = sections.some((section) => conversationNavigationMeta(section));
  const displayTitle = conversationHeroTitle(document, sections);
  const heroPoints = (document?.heroBullets || []).filter(Boolean).map((point) => isConversation ? compactNavigationKeyword(point, "\u56de\u7b54") : point).slice(0, 3);
  const previewCsp = `default-src 'none'; script-src 'none'; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; style-src 'unsafe-inline'; img-src data: blob:${allowRemoteMedia ? " https:" : ""}; media-src data: blob:${allowRemoteMedia ? " https:" : ""}; font-src data:;`;
  const navigation = sections.map(articleNavigationLink).join("");
  const knowledgeNavigation = sections.map(knowledgeNavigationLink).join("");
  const hasHeroVisual = Boolean(heroMedia || heroPoints.length);
  const titleLength = [...displayTitle].length;
  const heroClasses = [
    "hero",
    hasHeroVisual ? "" : "hero-single",
    titleLength > 42 ? "hero-title-long" : "",
    titleLength > 84 ? "hero-title-very-long" : "",
    titleLength > 42 && !heroMedia ? "hero-title-compact" : ""
  ].filter(Boolean).join(" ");
  const pointsList = heroPoints.length ? `<ul class="hero-points">${heroPoints.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}</ul>` : "";
  const heroVisual = heroMedia
    ? `<div class="hero-visual"><div class="hero-media">${renderMedia(heroMedia, renderOptions, "hero-media-card")}</div>${pointsList}</div>`
    : heroPoints.length ? `<div class="hero-visual"><div class="hero-mark">NW</div>${pointsList}</div>` : "";
  const isKnowledgeBase = themeName === "notion-pre-ai";
  const isEditorialNews = themeName === "editorial-news";
  const isCinema = themeName === "active-theory";
  const notionCover = isKnowledgeBase && !heroMedia ? assignedNotionCover(document) : null;
  const editorialHero = isEditorialNews ? `
    <header class="editorial-hero">
      <div class="editorial-topline">
        <span>${escapeHtml(document?.kicker || "NOTEWEAVE JOURNAL")}</span>
        <span>${sections.length} SECTIONS</span>
      </div>
      <div class="editorial-quotation">
        <h1>${escapeHtml(displayTitle)}</h1>
        ${document?.subtitle ? `<p class="editorial-deck">${escapeHtml(document.subtitle)}</p>` : ""}
      </div>
      ${heroMedia || heroPoints.length ? `<div class="editorial-feature">
        <div class="editorial-feature-media">${heroMedia ? renderMedia(heroMedia, renderOptions, "editorial-feature-image") : ""}</div>
        <div class="editorial-feature-copy">
          <div class="editorial-feature-label">${escapeHtml(document?.kicker || "文章要点")}</div>
          ${pointsList}
        </div>
      </div>` : ""}
    </header>` : "";
  const cinemaHero = isCinema ? `
    <header class="cinema-hero${titleLength > 30 ? " cinema-title-long" : ""}${titleLength > 54 ? " cinema-title-very-long" : ""}">
      ${heroMedia ? renderMedia(heroMedia, renderOptions, "cinema-media") : ""}
      <div class="cinema-meta"><span>${escapeHtml(document?.kicker || "SCENE 01")}</span><span>${sections.length} SCENES</span></div>
      <div class="hero-copy">
        ${document?.kicker ? `<div class="kicker">${escapeHtml(document.kicker)}</div>` : ""}
        <h1>${escapeHtml(displayTitle)}</h1>
        ${document?.subtitle ? `<p class="hero-subtitle">${escapeHtml(document.subtitle)}</p>` : ""}
        ${pointsList ? `<div class="cinema-points">${pointsList}</div>` : ""}
      </div>
    </header>` : "";
  const notionHero = isKnowledgeBase ? `
    <header class="hero notion-hero">
      <div class="notion-cover" data-cover="${escapeHtml(heroMedia ? "source-media" : notionCover?.name || "fallback")}">${heroMedia
        ? renderMedia(heroMedia, renderOptions, "notion-cover-media")
        : notionCover ? `<img class="notion-random-cover" src="${escapeHtml(notionCover.src)}" alt="" aria-hidden="true">` : ""}</div>
      <div class="notion-page-icon" aria-hidden="true">NW</div>
      <div class="hero-copy">
        ${document?.kicker ? `<div class="kicker">${escapeHtml(document.kicker)}</div>` : ""}
        <h1>${escapeHtml(displayTitle)}</h1>
        ${document?.subtitle ? `<p class="hero-subtitle">${escapeHtml(document.subtitle)}</p>` : ""}
        <div class="notion-properties" aria-label="页面属性">
          <div class="notion-property-label">类型</div><div class="notion-property-value"><span>${escapeHtml(document?.kicker || "知识笔记")}</span></div>
          <div class="notion-property-label">章节</div><div class="notion-property-value">${sections.length} 节</div>
          <div class="notion-property-label">预览</div><div class="notion-property-value">本地静态页面</div>
        </div>
        ${pointsList ? `<div class="notion-summary">${pointsList}</div>` : ""}
      </div>
    </header>` : "";
  const standardHero = !isKnowledgeBase && !isEditorialNews && !isCinema ? `
    <header class="${heroClasses}">
      <div class="hero-copy">
        ${document?.kicker ? `<div class="kicker">${escapeHtml(document.kicker)}</div>` : ""}
        <h1>${escapeHtml(displayTitle)}</h1>
        ${document?.subtitle ? `<p class="hero-subtitle">${escapeHtml(document.subtitle)}</p>` : ""}
      </div>
      ${heroVisual}
    </header>` : "";
  const shellOpen = isKnowledgeBase ? `
  <div class="knowledge-shell">
    <header class="kb-topbar kb-chrome">
      <div class="kb-topbar-brand">NoteReader</div>
      <div class="kb-topbar-path">知识库 · ${escapeHtml(document?.title || "未命名页面")}</div>
      <div class="kb-topbar-status">静态预览</div>
    </header>
    <aside class="kb-sidebar kb-chrome" aria-label="页面目录">
      <div class="kb-space"><span class="kb-space-mark">NW</span><span>我的知识库</span></div>
      <div class="kb-sidebar-label">本页目录</div>
      ${knowledgeNavigation}
    </aside>
    <div class="page-shell kb-page">` : `
  <div class="page-shell">`;
  const shellClose = isKnowledgeBase ? `</div></div>` : `</div>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta http-equiv="Content-Security-Policy" content="${escapeHtml(previewCsp)}">
  <title>${escapeHtml(document?.title || "NoteReader 页面")}</title>
  <style>${themeCss(themeName)}${BASE_CSS}${themeVariantCss(themeName)}</style>
</head>
<body data-generated-by="NoteReader" data-theme="${escapeHtml(themeName)}">
  ${shellOpen}
    ${notionHero || editorialHero || cinemaHero || standardHero}
    <nav class="toc" aria-label="文章导航"><div class="toc-brand">NoteReader</div>${navigation}</nav>
    <main>${sections.map((section, index) => renderSection(section, index, mediaMap, renderOptions)).join("\n")}</main>
    <footer class="page-footer"><span>${escapeHtml(document?.footerNote || "由 NoteReader 整理")}</span><strong>${escapeHtml(THEMES[themeName].label)}</strong></footer>
  ${shellClose}
</body>
</html>`;
}
