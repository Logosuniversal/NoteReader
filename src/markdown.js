const HTML_ENTITIES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

const OPAQUE_AI_CITATION = /\uE200(?:filecite|cite)\uE202[^\uE201]*\uE201/gu;

export function stripOpaqueAiCitations(value = "") {
  return String(value)
    .replace(OPAQUE_AI_CITATION, "")
    .replace(/[\uE200-\uE202]/gu, "");
}

export function normalizeSource(value = "") {
  return stripOpaqueAiCitations(value).replace(/\r\n?/g, "\n").replace(/\u0000/g, "");
}

export function safeUrl(value, { media = false, allowRemoteMedia = true } = {}) {
  const url = String(value || "").trim().replace(/^<|>$/g, "");
  if (!url) return "";
  if (url.startsWith("#")) return media ? "" : url;
  if (media && /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(url)) {
    return url.replace(/\s/g, "");
  }
  if (media && /^data:video\/(?:mp4|webm);base64,[a-z0-9+/=\s]+$/i.test(url)) {
    return url.replace(/\s/g, "");
  }
  try {
    const parsed = new URL(url, "https://noteweave.invalid/");
    if (parsed.origin === "https://noteweave.invalid") return "";
    if (parsed.protocol === "https:") return media && !allowRemoteMedia ? "" : parsed.href;
    if (!media && parsed.protocol === "mailto:") return parsed.href;
  } catch {
    return "";
  }
  return "";
}

const LATEX_SYMBOLS = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ",
  iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", varpi: "ϖ", rho: "ρ", varrho: "ϱ", sigma: "σ",
  varsigma: "ς", tau: "τ", upsilon: "υ", phi: "φ", varphi: "ϕ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  times: "×", cdot: "⋅", pm: "±", mp: "∓", div: "÷", le: "≤", leq: "≤", ge: "≥", geq: "≥", neq: "≠", approx: "≈", sim: "∼",
  infty: "∞", partial: "∂", nabla: "∇", sum: "∑", prod: "∏", int: "∫", degree: "°", to: "→", rightarrow: "→", leftarrow: "←"
};

export function renderLatexMath(latex = "", display = false) {
  const input = String(latex || "").trim();
  if (!input) return "";
  let position = 0;

  const readRawGroup = () => {
    if (input[position] !== "{") return "";
    position += 1;
    const start = position;
    let depth = 1;
    while (position < input.length && depth > 0) {
      if (input[position] === "{") depth += 1;
      else if (input[position] === "}") depth -= 1;
      position += 1;
    }
    return input.slice(start, Math.max(start, position - 1));
  };
  const parseSequence = (stop = "") => {
    let output = "";
    while (position < input.length && (!stop || input[position] !== stop)) output += parseAtom();
    if (stop && input[position] === stop) position += 1;
    return output;
  };
  const parseGroup = () => {
    while (/\s/.test(input[position] || "")) position += 1;
    if (input[position] === "{") {
      position += 1;
      return `<mrow>${parseSequence("}")}</mrow>`;
    }
    return parseAtom(false);
  };
  const decorate = (base) => {
    let subscript = "";
    let superscript = "";
    while (position < input.length) {
      while (/\s/.test(input[position] || "")) position += 1;
      if (input[position] !== "_" && input[position] !== "^") break;
      const kind = input[position++];
      const value = parseGroup();
      if (kind === "_") subscript = value;
      else superscript = value;
    }
    if (subscript && superscript) return `<msubsup>${base}${subscript}${superscript}</msubsup>`;
    if (subscript) return `<msub>${base}${subscript}</msub>`;
    if (superscript) return `<msup>${base}${superscript}</msup>`;
    return base;
  };
  const parseCommand = () => {
    position += 1;
    const commandMatch = input.slice(position).match(/^[A-Za-z]+/);
    const command = commandMatch ? commandMatch[0] : (input[position] || "");
    position += command.length;
    if (command === "frac" || command === "dfrac" || command === "tfrac") return `<mfrac>${parseGroup()}${parseGroup()}</mfrac>`;
    if (command === "sqrt") return `<msqrt>${parseGroup()}</msqrt>`;
    if (["text", "textrm", "textnormal", "operatorname"].includes(command)) return `<mtext>${escapeHtml(readRawGroup())}</mtext>`;
    if (["mathrm", "mathbf", "mathit", "mathsf", "mathtt"].includes(command)) {
      const variants = { mathrm: "normal", mathbf: "bold", mathit: "italic", mathsf: "sans-serif", mathtt: "monospace" };
      return `<mstyle mathvariant="${variants[command]}">${parseGroup()}</mstyle>`;
    }
    if (["left", "right", "limits", "nolimits"].includes(command)) return "";
    if ([",", ";", ":", "!", "quad", "qquad"].includes(command)) return `<mspace width="${command === "qquad" ? "2em" : command === "quad" ? "1em" : ".25em"}"></mspace>`;
    if (command === "%") return "<mo>%</mo>";
    if (command === "_") return "<mo>_</mo>";
    if (command === "{") return "<mo>{</mo>";
    if (command === "}") return "<mo>}</mo>";
    if (LATEX_SYMBOLS[command]) return `<mo>${LATEX_SYMBOLS[command]}</mo>`;
    return command ? `<mi>${escapeHtml(command)}</mi>` : "";
  };
  const parseAtom = (withDecoration = true) => {
    if (position >= input.length) return "";
    const character = input[position];
    let base = "";
    if (/\s/.test(character)) {
      while (/\s/.test(input[position] || "")) position += 1;
      return "<mspace width=\".22em\"></mspace>";
    }
    if (character === "\\") base = parseCommand();
    else if (character === "{") {
      position += 1;
      base = `<mrow>${parseSequence("}")}</mrow>`;
    } else if (/[0-9.]/.test(character)) {
      const match = input.slice(position).match(/^[0-9]+(?:\.[0-9]+)?|^\.[0-9]+/);
      const value = match?.[0] || character;
      position += value.length;
      base = `<mn>${escapeHtml(value)}</mn>`;
    } else if (/[A-Za-z]/.test(character)) {
      const match = input.slice(position).match(/^[A-Za-z]+/);
      const value = match?.[0] || character;
      position += value.length;
      base = `<mi>${escapeHtml(value)}</mi>`;
    } else if (/[^\x00-\x7F]/.test(character) && !/[α-ωΑ-Ω∑∫∞≤≥≠≈×⋅±∂∇]/.test(character)) {
      const match = input.slice(position).match(/^[^\x00-\x7Fα-ωΑ-Ω∑∫∞≤≥≠≈×⋅±∂∇]+/);
      const value = match?.[0] || character;
      position += value.length;
      base = `<mtext>${escapeHtml(value)}</mtext>`;
    } else {
      position += 1;
      base = `<mo>${escapeHtml(character)}</mo>`;
    }
    return withDecoration && base ? decorate(base) : base;
  };

  try {
    const math = parseSequence();
    if (!math) throw new Error("empty math");
    const mode = display ? "block" : "inline";
    const className = display ? "math-display" : "math-inline";
    return `<span class="${className}" role="math" aria-label="${escapeHtml(input)}"><math xmlns="http://www.w3.org/1998/Math/MathML" display="${mode}"><mrow>${math}</mrow></math></span>`;
  } catch {
    return `<code class="math-source">${escapeHtml(input)}</code>`;
  }
}

function isTableDivider(line = "") {
  const cells = line.trim().replace(/^\||\|$/g, "").split("|");
  return cells.length > 0 && cells.every((cell) => /^\s*:?-{3,}:?\s*$/.test(cell));
}

function startsBlock(lines, index) {
  const line = lines[index] || "";
  if (!line.trim()) return true;
  if (/^\s*(```|~~~)/.test(line)) return true;
  if (/^\s*(?:\\\[|\$\$)\s*$/.test(line)) return true;
  if (/^\s{0,3}#{1,6}\s+/.test(line)) return true;
  if (/^\s{0,3}(?:[-*_]\s*){3,}$/.test(line)) return true;
  if (/^\s*>/.test(line)) return true;
  if (/^\s*(?:[-+*]|\d+[.)])\s+/.test(line)) return true;
  if (/^\s*!video\[[^\]]*\]\([^)]*\)\s*$/i.test(line)) return true;
  if (/^\s*!\[[^\]]*\]\([^)]*\)\s*$/.test(line)) return true;
  if (line.includes("|") && isTableDivider(lines[index + 1] || "")) return true;
  return false;
}

export function parseMarkdownBlocks(source = "") {
  const lines = normalizeSource(source).split("\n");
  const blocks = [];
  let index = 0;

  const push = (kind, raw, extra = {}) => {
    if (!raw.trim() && kind !== "rule") return;
    blocks.push({
      id: `b${String(blocks.length + 1).padStart(3, "0")}`,
      kind,
      raw,
      text: stripMarkdown(raw),
      ...extra
    });
  };

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const displayMath = line.match(/^\s*(\\\[|\$\$)\s*$/);
    if (displayMath) {
      const closing = displayMath[1] === "$$" ? /^\s*\$\$\s*$/ : /^\s*\\\]\s*$/;
      const collected = [];
      const opening = displayMath[1];
      index += 1;
      while (index < lines.length && !closing.test(lines[index])) {
        collected.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const latex = collected.join("\n");
      const closingMarker = opening === "$$" ? "$$" : "\\]";
      push("math", `${opening}\n${latex}\n${closingMarker}`, { display: true, latex });
      continue;
    }

    const fence = line.match(/^\s*(```|~~~)\s*([^\s]*)\s*$/);
    if (fence) {
      const marker = fence[1];
      const language = fence[2] || "";
      const collected = [line];
      index += 1;
      while (index < lines.length) {
        collected.push(lines[index]);
        const closed = new RegExp(`^\\s*${marker.replace(/([~`])/g, "\\$1")}\\s*$`).test(lines[index]);
        index += 1;
        if (closed) break;
      }
      push("code", collected.join("\n"), { language });
      continue;
    }

    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      push("heading", line, { level: heading[1].length, text: stripMarkdown(heading[2]) });
      index += 1;
      continue;
    }

    if (/^\s{0,3}(?:[-*_]\s*){3,}$/.test(line)) {
      push("rule", line);
      index += 1;
      continue;
    }

    if (line.includes("|") && isTableDivider(lines[index + 1] || "")) {
      const collected = [line, lines[index + 1]];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        collected.push(lines[index]);
        index += 1;
      }
      push("table", collected.join("\n"));
      continue;
    }

    if (/^\s*>/.test(line)) {
      const collected = [];
      while (index < lines.length && (/^\s*>/.test(lines[index]) || !lines[index].trim())) {
        collected.push(lines[index]);
        index += 1;
        if (!lines[index - 1].trim() && !/^\s*>/.test(lines[index] || "")) break;
      }
      push("quote", collected.join("\n"));
      continue;
    }

    if (/^\s*(?:[-+*]|\d+[.)])\s+/.test(line)) {
      const collected = [];
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      while (index < lines.length) {
        const candidate = lines[index];
        if (!candidate.trim()) {
          if (/^\s{2,}\S/.test(lines[index + 1] || "")) {
            collected.push(candidate);
            index += 1;
            continue;
          }
          break;
        }
        if (/^\s*(?:[-+*]|\d+[.)])\s+/.test(candidate) || /^\s{2,}\S/.test(candidate)) {
          collected.push(candidate);
          index += 1;
          continue;
        }
        break;
      }
      push("list", collected.join("\n"), { ordered });
      continue;
    }

    if (/^\s*!video\[[^\]]*\]\([^)]*\)\s*$/i.test(line)) {
      push("video", line);
      index += 1;
      continue;
    }

    if (/^\s*!\[[^\]]*\]\([^)]*\)\s*$/.test(line)) {
      push("image", line);
      index += 1;
      continue;
    }

    const collected = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !startsBlock(lines, index)) {
      collected.push(lines[index]);
      index += 1;
    }
    push("paragraph", collected.join("\n"));
  }

  return blocks;
}

function protectInline(raw, regex, renderer, replacements) {
  return raw.replace(regex, (...args) => {
    const token = `\u0001${replacements.length}\u0002`;
    replacements.push(renderer(...args));
    return token;
  });
}

export function renderInline(value = "", options = {}) {
  const replacements = [];
  let output = String(value);

  output = protectInline(
    output,
    /\\\((.+?)\\\)/g,
    (_match, latex) => renderLatexMath(latex, false),
    replacements
  );
  output = protectInline(
    output,
    /\\([\\`*_[\]<>|])/g,
    (_match, character) => escapeHtml(character),
    replacements
  );
  output = protectInline(output, /`([^`\n]+)`/g, (_match, code) => `<code>${escapeHtml(code)}</code>`, replacements);
  output = protectInline(
    output,
    /\[!\[([^\]]*)\]\((\S+?)(?:\s+["']([^"']*)["'])?\)\]\((\S+?)(?:\s+["']([^"']*)["'])?\)/g,
    (_match, alt, rawImageUrl, imageTitle, rawLinkUrl, linkTitle) => {
      const imageUrl = safeUrl(rawImageUrl, { media: true, allowRemoteMedia: options.allowRemoteMedia });
      const linkUrl = safeUrl(rawLinkUrl, { media: false });
      if (!imageUrl) return `<span class="media-unavailable">图片已隐藏 · ${escapeHtml(alt || imageTitle || "外链图片")}</span>`;
      const image = `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(alt)}" title="${escapeHtml(imageTitle || "")}" loading="lazy" decoding="async">`;
      return linkUrl ? `<a class="linked-image" href="${escapeHtml(linkUrl)}" title="${escapeHtml(linkTitle || "")}" target="_blank" rel="noopener noreferrer">${image}</a>` : image;
    },
    replacements
  );
  output = protectInline(
    output,
    /!video\[([^\]]*)\]\((\S+?)(?:\s+["']([^"']*)["'])?\)/gi,
    (_match, caption, rawUrl, title) => {
      const url = safeUrl(rawUrl, { media: true, allowRemoteMedia: options.allowRemoteMedia });
      if (!url) return `<span class="media-unavailable">视频已隐藏 · ${escapeHtml(caption || title || "外链媒体")}</span>`;
      return `<video controls preload="metadata" title="${escapeHtml(title || caption)}"><source src="${escapeHtml(url)}"></video>`;
    },
    replacements
  );
  output = protectInline(
    output,
    /!\[([^\]]*)\]\((\S+?)(?:\s+["']([^"']*)["'])?\)/g,
    (_match, alt, rawUrl, title) => {
      const url = safeUrl(rawUrl, { media: true, allowRemoteMedia: options.allowRemoteMedia });
      if (!url) return `<span class="media-unavailable">图片已隐藏 · ${escapeHtml(alt || title || "外链图片")}</span>`;
      return `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" title="${escapeHtml(title || "")}" loading="lazy" decoding="async">`;
    },
    replacements
  );
  output = protectInline(
    output,
    /\[([^\]]+)\]\((\S+?)(?:\s+["']([^"']*)["'])?\)/g,
    (_match, label, rawUrl, title) => {
      const url = safeUrl(rawUrl, { media: false });
      if (!url) return escapeHtml(label);
      return `<a href="${escapeHtml(url)}" title="${escapeHtml(title || "")}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
    },
    replacements
  );

  output = protectInline(
    output,
    /(?<![A-Za-z0-9/])(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)/gi,
    (_match, doi) => {
      const url = safeUrl(`https://doi.org/${doi}`, { media: false });
      return `<a class="citation-link doi-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(doi)}</a>`;
    },
    replacements
  );

  output = protectInline(
    output,
    /(arXiv\s*:?\s*)(\*\*)?(\d{4}\.\d{4,5}(?:v\d+)?)(\*\*)?/gi,
    (_match, prefix, openingStrong, id, closingStrong) => {
      const url = safeUrl(`https://arxiv.org/abs/${id}`, { media: false });
      const link = `<a class="citation-link arxiv-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(id)}</a>`;
      const strong = openingStrong && closingStrong ? `<strong>${link}</strong>` : link;
      return `${escapeHtml(prefix)}${strong}`;
    },
    replacements
  );

  output = protectInline(
    output,
    /(?:^|\n)\[\^?(\d+)\]:\s+/g,
    (match, id) => {
      const prefix = match.startsWith("\n") ? "\n" : "";
      return `${prefix}<span id="ref-${id}" class="footnote-marker" style="color:var(--accent-strong);font-weight:600;">[${id}] </span>`;
    },
    replacements
  );

  output = protectInline(
    output,
    /\[\^?(\d+)\](?!\:)/g,
    (_match, id) => `<a href="#ref-${id}" class="footnote-ref" style="text-decoration:none;margin:0 2px;"><sup>[${id}]</sup></a>`,
    replacements
  );

  output = protectInline(
    output,
    /(https?:\/\/[^\s<"']+)/g,
    (match) => {
      let urlStr = match;
      let suffix = "";
      const trailingMatch = urlStr.match(/[.,:;!?)]+$/);
      if (trailingMatch) {
        suffix = trailingMatch[0];
        urlStr = urlStr.slice(0, -suffix.length);
      }
      const url = safeUrl(urlStr, { media: false });
      if (!url) return escapeHtml(match);
      return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>${escapeHtml(suffix)}`;
    },
    replacements
  );

  output = escapeHtml(output)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_\n]+)__/g, "<strong>$1</strong>")
    .replace(/~~([^~\n]+)~~/g, "<del>$1</del>")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(^|[^_])_([^_\n]+)_(?!_)/g, "$1<em>$2</em>");

  output = output.replace(/\u0001(\d+)\u0002/g, (_match, tokenIndex) => replacements[Number(tokenIndex)] || "");
  return output;
}

function renderList(raw, options) {
  const lines = raw.split("\n").filter((line) => line.trim());
  const ordered = lines.some((line) => /^\s*\d+[.)]\s+/.test(line));
  const tag = ordered ? "ol" : "ul";
  const items = [];
  for (const line of lines) {
    const match = line.match(/^\s*(?:[-+*]|\d+[.)])\s+(.*)$/);
    if (match) {
      const task = match[1].match(/^\[([ xX])\]\s+(.*)$/);
      items.push(
        task
          ? `<li class="task-item"><span class="task-check${task[1].toLowerCase() === "x" ? " is-done" : ""}" aria-hidden="true"></span>${renderInline(task[2], options)}</li>`
          : `<li>${renderInline(match[1], options)}</li>`
      );
    } else if (items.length) {
      items[items.length - 1] = items[items.length - 1].replace(/<\/li>$/, `<br>${renderInline(line.trim(), options)}</li>`);
    }
  }
  return `<${tag}>${items.join("")}</${tag}>`;
}

function splitTableRow(line) {
  let value = line.trim();
  if (value.startsWith("|")) value = value.slice(1);
  if (value.endsWith("|") && !value.endsWith("\\|")) value = value.slice(0, -1);
  const cells = [];
  let current = "";
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === "\\" && value[index + 1] === "|") {
      current += "\\|";
      index += 1;
      continue;
    }
    if (value[index] === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += value[index];
  }
  cells.push(current.trim());
  return cells;
}

function renderTable(raw, options) {
  const rows = raw.split("\n");
  const headers = splitTableRow(rows[0] || "");
  const bodyRows = rows.slice(2).map(splitTableRow);
  const hasMedia = /!?\[?[^\]]*\]?\([^)]*\.(?:avif|gif|jpe?g|png|webp)(?:\?[^)]*)?\)/i.test(raw);
  return `<div class="table-wrap${hasMedia ? " media-table-wrap" : ""}"><table${hasMedia ? ' class="media-table"' : ""}><thead><tr>${headers.map((cell) => `<th>${renderInline(cell, options)}</th>`).join("")}</tr></thead><tbody>${bodyRows
    .map((row) => `<tr>${headers.map((_header, index) => `<td>${renderInline(row[index] || "", options)}</td>`).join("")}</tr>`)
    .join("")}</tbody></table></div>`;
}

function renderBlock(block, options) {
  switch (block.kind) {
    case "heading": {
      const level = Math.min(6, Math.max(2, block.level || 2));
      return `<h${level}>${renderInline(block.raw.replace(/^\s*#{1,6}\s+/, "").replace(/\s*#*\s*$/, ""), options)}</h${level}>`;
    }
    case "code": {
      const lines = block.raw.split("\n");
      const code = lines.slice(1, lines.length > 1 && /^\s*(```|~~~)\s*$/.test(lines.at(-1)) ? -1 : undefined).join("\n");
      if (String(block.language || "").toLowerCase() === "math") return renderLatexMath(code, true);
      return `<pre><code data-language="${escapeHtml(block.language || "text")}">${escapeHtml(code)}</code></pre>`;
    }
    case "math":
      return renderLatexMath(block.latex || block.raw, true);
    case "quote": {
      const content = block.raw.split("\n").map((line) => line.replace(/^\s*>\s?/, "")).join("\n");
      const callout = content.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)\n?([\s\S]*)$/i);
      if (callout) {
        const tone = callout[1].toLowerCase();
        const label = callout[2] || ({ note: "提示", tip: "建议", important: "重点", warning: "注意", caution: "谨慎" }[tone]);
        return `<aside class="callout callout-${tone}"><div class="callout-label">${escapeHtml(label)}</div>${renderMarkdown(callout[3] || "", options)}</aside>`;
      }
      return `<blockquote>${renderMarkdown(content, options)}</blockquote>`;
    }
    case "list":
      return renderList(block.raw, options);
    case "table":
      return renderTable(block.raw, options);
    case "rule":
      return "<hr>";
    case "image":
    case "video":
      return `<figure>${renderInline(block.raw, options)}</figure>`;
    case "paragraph":
    default:
      return `<p>${renderInline(block.raw, options).replace(/\n/g, "<br>")}</p>`;
  }
}

export function renderMarkdown(source = "", options = {}) {
  return parseMarkdownBlocks(source).map((block) => renderBlock(block, options)).join("\n");
}

export function stripMarkdown(value = "") {
  return normalizeSource(value)
    .replace(/```[\s\S]*?```/g, (match) => match.replace(/^```[^\n]*\n?|```$/g, ""))
    .replace(/~~~[\s\S]*?~~~/g, (match) => match.replace(/^~~~[^\n]*\n?|~~~$/g, ""))
    .replace(/!video\[([^\]]*)\]\([^)]*\)/gi, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*(?:[-+*]|\d+[.)])\s+/gm, "")
    .replace(/\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/gi, "")
    .replace(/[*_~`|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function excerpt(value = "", maxLength = 150) {
  const text = stripMarkdown(value);
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1)).trim()}…`;
}
