#!/usr/bin/env node
/**
 * Red-Reality 3:4 (1200x1600) Xiaohongshu Clinical Card & Copy Exporter
 * Usage:
 *   npm run xhs:cards -- vllm-kv-offload-and-glm-warmup
 *   npm run xhs:cards -- single-writer-agent-kb-and-stop-rules
 *   npm run xhs:cards -- --benchmarks
 *   npm run xhs:cards -- <slug> --no-png
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function findEdgeBinary() {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
  ];
  return candidates.find((p) => existsSync(p)) || null;
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripUrls(str = "") {
  return String(str).replace(/https?:\/\/\S+/g, "").trim();
}

function parseFrontmatterAndSections(mdText) {
  const fmMatch = mdText.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  const fmRaw = fmMatch ? fmMatch[1] : "";
  const body = fmMatch ? fmMatch[2] : mdText;

  const getField = (key) => {
    const m = fmRaw.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
    return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
  };

  const sections = [];
  const parts = body.split(/^##\s+/m).filter((s) => s.trim());
  for (const part of parts) {
    const lines = part.split(/\r?\n/);
    const heading = lines.shift().trim();
    const cleanLines = lines
      .join("\n")
      .replace(/```[\s\S]*?```/g, (code) => {
        const inner = code.replace(/^```\w*\r?\n?|```$/g, "").trim();
        return `\n[CODE_BLOCK]${inner.slice(0, 340)}[/CODE_BLOCK]\n`;
      })
      .trim();
    sections.push({ heading, content: cleanLines });
  }

  return {
    title: getField("title"),
    summary: getField("summary") || getField("description"),
    code: getField("code") || "CLINICAL RECORD",
    metric: getField("metric") || getField("date"),
    spec: getField("spec"),
    sections
  };
}

function cardDocumentHTML({ index, total, code, metric, bodyHTML, isCover = false }) {
  const pageTag = `${String(index).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
  const lightX = isCover ? 600 : 1020;
  const lightY = isCover ? 430 : 140;
  const lightR = isCover ? 420 : 210;

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 1600px;
    overflow: hidden;
    background: #010102;
    color: #EAEAEF;
    font-family: "IBM Plex Sans", "Noto Sans SC Light", "Noto Sans SC", "Microsoft YaHei UI", sans-serif;
    font-weight: 300;
    -webkit-font-smoothing: antialiased;
    font-variant-numeric: tabular-nums;
  }
  .frame {
    position: relative;
    width: 1200px;
    height: 1600px;
    padding: 86px 96px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .red-svg {
    position: absolute;
    inset: 0;
    width: 1200px;
    height: 1600px;
    pointer-events: none;
    z-index: 0;
  }
  .top-row, .bot-row {
    position: relative;
    z-index: 2;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-family: "IBM Plex Mono", "Cascadia Mono", Consolas, monospace;
    font-size: 21px;
    letter-spacing: 0.14em;
    color: rgba(188, 190, 198, 0.46);
  }
  .code-accent { color: rgba(226, 62, 58, 0.90); }
  .mid {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 34px;
    margin: auto 0;
  }
  .cover-wrap {
    margin-top: 430px;
    text-align: center;
    align-items: center;
  }
  .kicker {
    font-family: "IBM Plex Mono", "Cascadia Mono", Consolas, monospace;
    font-size: 22px;
    letter-spacing: 0.16em;
    color: rgba(226, 62, 58, 0.88);
  }
  h1 {
    font-size: 56px;
    font-weight: 300;
    line-height: 1.38;
    letter-spacing: 0.03em;
    color: #F2F2F7;
    max-width: 960px;
  }
  h2 {
    font-family: "IBM Plex Mono", "Cascadia Mono", Consolas, monospace;
    font-size: 26px;
    font-weight: 400;
    letter-spacing: 0.1em;
    color: rgba(228, 66, 62, 0.90);
    padding-bottom: 18px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .lead {
    font-size: 28px;
    line-height: 1.82;
    color: rgba(206, 208, 216, 0.72);
    max-width: 920px;
  }
  .spec-box {
    margin-top: 12px;
    padding: 26px 32px;
    border-left: 2px solid rgba(214, 44, 42, 0.72);
    background: rgba(255, 255, 255, 0.022);
    font-family: "IBM Plex Mono", "Cascadia Mono", Consolas, monospace;
    font-size: 22px;
    line-height: 1.78;
    color: rgba(210, 212, 220, 0.82);
    text-align: left;
    width: 100%;
  }
  .para {
    font-size: 29px;
    line-height: 1.88;
    color: rgba(222, 224, 232, 0.88);
  }
  .code-blk {
    padding: 24px 28px;
    background: rgba(255, 255, 255, 0.028);
    border: 1px solid rgba(255, 255, 255, 0.08);
    font-family: "IBM Plex Mono", "Cascadia Mono", Consolas, monospace;
    font-size: 20px;
    line-height: 1.68;
    color: #EFEFF5;
    white-space: pre-wrap;
    word-break: break-all;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-family: "IBM Plex Mono", "Cascadia Mono", Consolas, monospace;
    font-size: 21px;
  }
  th, td {
    text-align: left;
    padding: 20px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  }
  th { color: rgba(196, 198, 206, 0.52); font-weight: 400; font-size: 19px; }
  .hi { color: #E8524E; }
</style>
</head>
<body>
  <div class="frame">
    <svg class="red-svg" viewBox="0 0 1200 1600" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="rg" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#FFE4DF" stop-opacity="1" />
          <stop offset="3.5%" stop-color="#FF201A" stop-opacity="0.96" />
          <stop offset="18%" stop-color="#8A070C" stop-opacity="0.34" />
          <stop offset="55%" stop-color="#220204" stop-opacity="0.10" />
          <stop offset="100%" stop-color="#010102" stop-opacity="0" />
        </radialGradient>
      </defs>
      <circle cx="${lightX}" cy="${lightY}" r="${lightR}" fill="url(#rg)" />
      <circle cx="${lightX}" cy="${lightY}" r="${isCover ? 5.5 : 3.5}" fill="#FFF2EF" />
    </svg>

    <div class="top-row">
      <span>YOURSKENNY // CLINICAL LOG</span>
      <span class="code-accent">${escapeHtml(code)}</span>
    </div>

    ${bodyHTML}

    <div class="bot-row">
      <span>${escapeHtml(metric)}</span>
      <span>${pageTag}</span>
    </div>
  </div>
</body>
</html>`;
}

function formatSectionContent(raw) {
  const blocks = raw
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, 4);

  return blocks
    .map((b) => {
      if (b.includes("[CODE_BLOCK]")) {
        const inner = b.replace("[CODE_BLOCK]", "").replace("[/CODE_BLOCK]", "").trim();
        return `<div class="code-blk">${escapeHtml(inner)}</div>`;
      }
      const cleaned = stripUrls(
        b
          .replace(/\*\*([^*]+)\*\*/g, "$1")
          .replace(/`([^`]+)`/g, "$1")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      );
      return `<p class="para">${escapeHtml(cleaned)}</p>`;
    })
    .join("\n");
}

function buildCardsForMarkdown(slug, mdPath) {
  const parsed = parseFrontmatterAndSections(readFileSync(mdPath, "utf8"));
  const slides = [];

  slides.push({
    isCover: true,
    bodyHTML: `
      <div class="mid cover-wrap">
        <div class="kicker">${escapeHtml(parsed.metric)}</div>
        <h1>${escapeHtml(parsed.title)}</h1>
        <p class="lead">${escapeHtml(stripUrls(parsed.summary))}</p>
        ${parsed.spec ? `<div class="spec-box">${escapeHtml(parsed.spec).replace(/\s*\|\s*/g, "<br/>")}</div>` : ""}
      </div>
    `
  });

  for (const sec of parsed.sections.slice(0, 4)) {
    slides.push({
      isCover: false,
      bodyHTML: `
        <div class="mid">
          <h2>${escapeHtml(sec.heading)}</h2>
          ${formatSectionContent(sec.content)}
        </div>
      `
    });
  }

  const caption = [
    `# 小红书发布草稿 (${slug})`,
    "",
    "## 备选标题（≤20字，克制实证风）",
    `1. ${parsed.title.slice(0, 19)}`,
    `2. 工程实录：${parsed.title.slice(0, 14)}`,
    `3. ${parsed.metric.slice(0, 18)} 实测记录`,
    "",
    "## 正文草稿（无外链、无二维码防限流）",
    stripUrls(parsed.summary),
    "",
    parsed.spec ? `实验基线：${parsed.spec}` : "",
    "",
    "完整定位过程与配置细节已整理在上方图卡中，欢迎同行交流复现边界。",
    "",
    "#AI工程 #vLLM #大模型推理 #智能体开发 #本地部署 #RTX5070Ti"
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  return {
    cards: slides.map((s, idx) =>
      cardDocumentHTML({
        index: idx + 1,
        total: slides.length,
        code: parsed.code,
        metric: parsed.metric,
        bodyHTML: s.bodyHTML,
        isCover: s.isCover
      })
    ),
    caption
  };
}

function buildCardsForBenchmarks() {
  const db = JSON.parse(readFileSync(resolve("src/data/benchmarks/rtx5070ti-12g.json"), "utf8"));
  const rowsHTML = db.entries
    .map(
      (e) => `
      <tr>
        <td>${escapeHtml(e.modelId.split("/").pop())}</td>
        <td>${escapeHtml(e.quant)}</td>
        <td>${e.peakVramMiB} MiB</td>
        <td>${e.maxModelLen}</td>
        <td class="hi">${e.throughputTokPerSec.toFixed(1)} tok/s</td>
        <td>${escapeHtml(e.schemaPassRate.split(" ")[0])}</td>
      </tr>`
    )
    .join("");

  const cards = [
    cardDocumentHTML({
      index: 1,
      total: 2,
      code: "BENCH-12G // RTX 5070 Ti",
      metric: "12,227 MiB BOUNDARY · vLLM 0.36",
      isCover: true,
      bodyHTML: `
        <div class="mid cover-wrap">
          <div class="kicker">WSL2 UBUNTU 24.04 · SM_120</div>
          <h1>12GB 显存物理边界与流式工具调用实测矩阵</h1>
          <p class="lead">针对消费级 12,227 MiB 显存上限，实测主流 8B–14B 量化模型在 vLLM 下的最大不爆显存上下文与 30 轮嵌套 JSON Schema 工具调用合规率。</p>
        </div>
      `
    }),
    cardDocumentHTML({
      index: 2,
      total: 2,
      code: "BENCH-12G // DATA TABLE",
      metric: `${db.entries.length} MODELS TESTED`,
      isCover: false,
      bodyHTML: `
        <div class="mid">
          <h2>01 / 12,227 MiB 临界实测读数</h2>
          <table>
            <thead>
              <tr>
                <th>MODEL</th>
                <th>QUANT</th>
                <th>PEAK</th>
                <th>MAX_LEN</th>
                <th>SPEED</th>
                <th>SCHEMA</th>
              </tr>
            </thead>
            <tbody>${rowsHTML}</tbody>
          </table>
          <div class="spec-box">临界点记录：Qwen3-14B-AWQ 在上下文上调至 14,336 时触发 KV Cache CUDA OOM，12,288 为单卡 12GB 物理稳定上界。</div>
        </div>
      `
    })
  ];

  const caption = [
    "# 小红书发布草稿 (12gb-benchmarks)",
    "",
    "## 备选标题",
    "1. 12G显存跑vLLM：8B到14B临界实测表",
    "2. RTX 5070 Ti 12G本地推理与工具调用实测",
    "",
    "## 正文草稿",
    `基于 ${db.platform.os} + ${db.platform.gpu} (12,227 MiB)，实测整理了 ${db.entries.length} 款开源权重在 ${db.platform.engine} 下的显存峰值、OOM 临界上下文与 30 轮流式 JSON Schema 工具调用通过率。`,
    "",
    "单卡 12G 下 Qwen3-8B-AWQ 可稳开 32K 上下文（94.2 tok/s），14B-AWQ 物理安全上界为 12,288。具体对比读数见图 2。",
    "",
    "#vLLM #本地大模型 #RTX5070Ti #12G显存 #AI工程 #智能体开发"
  ].join("\n");

  return { cards, caption };
}

function main() {
  const args = process.argv.slice(2);
  const renderPng = !args.includes("--no-png");
  const isBench = args.includes("--benchmarks");
  const slugArg = args.find((a) => !a.startsWith("--"));

  if (!isBench && !slugArg) {
    console.error("Usage: node scripts/export-xhs-cards.mjs <slug | --benchmarks> [--no-png]");
    process.exitCode = 1;
    return;
  }

  let slug = "12gb-benchmarks";
  let payload;

  if (isBench) {
    payload = buildCardsForBenchmarks();
  } else {
    slug = slugArg;
    const candidates = [
      resolve(`src/content/blog/${slug}.md`),
      resolve(`src/content/projects/${slug}.md`)
    ];
    const found = candidates.find((p) => existsSync(p));
    if (!found) {
      throw new Error(`Record not found in blog or projects: ${slug}`);
    }
    payload = buildCardsForMarkdown(slug, found);
  }

  const outDir = resolve("exports", "xhs", slug);
  mkdirSync(outDir, { recursive: true });

  const edgeBin = renderPng ? findEdgeBinary() : null;
  const writtenFiles = [];

  payload.cards.forEach((html, idx) => {
    const num = String(idx + 1).padStart(2, "0");
    const htmlPath = join(outDir, `card-${num}.html`);
    writeFileSync(htmlPath, html, "utf8");
    writtenFiles.push(htmlPath);

    if (edgeBin) {
      const pngPath = join(outDir, `card-${num}.png`);
      try {
        execFileSync(
          edgeBin,
          [
            "--headless",
            "--disable-gpu",
            "--hide-scrollbars",
            "--force-device-scale-factor=1",
            "--window-size=1200,1600",
            `--screenshot=${pngPath}`,
            pathToFileURL(htmlPath).toString()
          ],
          { stdio: "ignore", timeout: 20000 }
        );
        if (existsSync(pngPath)) writtenFiles.push(pngPath);
      } catch (err) {
        console.warn(`Headless PNG export warning on card-${num}: ${err.message}`);
      }
    }
  });

  const captionPath = join(outDir, "caption.md");
  writeFileSync(captionPath, `${payload.caption}\n`, "utf8");
  writtenFiles.push(captionPath);

  console.log(`Exported ${payload.cards.length} Red-Reality 3:4 cards to: ${outDir}`);
  writtenFiles.forEach((f) => console.log(`  - ${f}`));
}

main();
