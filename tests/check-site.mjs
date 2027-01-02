import { existsSync, readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const requiredPaths = [
  "astro.config.mjs",
  "src/content.config.ts",
  "src/layouts/BaseLayout.astro",
  "src/scripts/red-reality-runtime.js",
  "src/components/BenchmarkMatrix.astro",
  "src/components/SedimentVault.astro",
  "src/components/ProjectCard.astro",
  "src/components/PostRow.astro",
  "src/components/Seo.astro",
  "src/components/README.md",
  "src/data/benchmarks/rtx5070ti-12g.json",
  "src/data/hub-pulse.json",
  "scripts/sync-from-hub.mjs",
  "src/pages/index.astro",
  "src/pages/404.astro",
  "src/pages/archive/index.astro",
  "src/pages/benchmarks/index.astro",
  "src/pages/benchmarks/[slug].astro",
  "src/pages/courses/index.astro",
  "src/pages/rss.xml.js",
  "src/pages/sitemap.xml.js",
  "src/pages/projects/index.astro",
  "src/pages/interview/index.astro",
  "src/pages/blog/index.astro",
  "src/pages/research/index.astro",
  "src/pages/about.astro",
  "src/content/projects/vllm-kv-offload-and-glm-warmup.md",
  "src/content/projects/basalt-blackwell-responses-and-pool.md",
  "src/content/projects/sglang-mooncake-pd-disaggregation.md",
  "src/content/projects/aidc-uccl-3fs-rdma-storage.md",
  "src/content/projects/opencbam-multi-origin-protocol.md",
  "src/content/projects/industrial-feo-prediction.md",
  "src/content/projects/lcfc-nl2sql-intelligent-query.md",
  "src/content/projects/ai-pr-review-assistant.md",
  "src/content/projects/echogrid-minigame.md",
  "src/content/projects/marketing-agent-workbench.md",
  "src/content/projects/ccf-origin-uni-2026.md",
  "src/content/projects/yahaha-agent-arcade.md",
  "src/content/projects/match3-interview-demo.md",
  "src/content/projects/t3-agent-rubric-delivery.md",
  "src/content/projects/lumina-visual-assistant.md",
  "src/content/projects/course-archive-digital-logic.md",
  "src/content/blog/single-writer-agent-kb-and-stop-rules.md",
  "src/content/blog/junior-spring-exam-review-workflow.md",
  "src/content/blog/yolo-fd-local-reproduction-research.md",
  "src/content/blog/kaiwu-sweeper-ppo-agent-retrospective.md",
  "src/content/blog/project-retrospective-template.md",
  "src/content/blog/codex-autoresearch-windows-skill.md",
  "docs/usage-manual.md",
  "docs/folder-to-article-workflow.md",
  "docs/agent-hosting-playbook.md",
  "scripts/content-from-folder-core.mjs",
  "scripts/content-from-folder.mjs",
  "scripts/benchmark-12g.mjs",
  "scripts/export-xhs-cards.mjs",
  "scripts/deploy-pages.mjs",
  "tests/content-from-folder.test.mjs",
  "AGENTS.md",
  "public/favicon.svg",
  "public/.nojekyll",
  "public/og-image.svg",
  "public/robots.txt",
  "public/resume-placeholder.pdf",
  "public/resume.pdf",
  "public/assets/img_game_common/goal_suitcase.png",
  "public/assets/img_game_common/goal_nor_red.png",
  "public/demos/match3-interview-demo/index.html",
  "public/demos/match3-interview-demo/match3-demo.mp4",
  "public/demos/marketing-agent-architecture/index.html",
  "public/demos/marketing-agent-architecture/architecture.css",
  "public/demos/marketing-agent-architecture/architecture.js"
];

for (const path of requiredPaths) {
  assert.ok(existsSync(path), `${path} should exist`);
}

/* 1. Red-Reality Layout, Self-Hosted F2 Fonts, No External Google Fonts CDN, & Privacy Desensitization */
const layout = readFileSync("src/layouts/BaseLayout.astro", "utf8");
assert.match(layout, /import "@fontsource\/ibm-plex-sans\/300\.css";/);
assert.match(layout, /import "@fontsource\/ibm-plex-mono\/400\.css";/);
assert.match(layout, /ClientRouter/);
assert.match(layout, /import "\.\.\/styles\/global\.css";/);
assert.match(layout, /import Seo from "\.\.\/components\/Seo\.astro";/);
assert.match(layout, /<Seo/);
assert.match(layout, /id="void-canvas"/);
assert.match(layout, /id="audio-btn"/);
assert.match(layout, /intro-pending/);
assert.match(layout, /class="icon-unmuted"/);
assert.match(layout, /class="icon-muted"/);
assert.match(layout, /实时动态/);
assert.match(layout, /开源与系统/);
assert.match(layout, /技术栈/);
assert.match(layout, /实验与文章/);
assert.match(layout, /履历/);
assert.doesNotMatch(layout, /fonts\.googleapis\.com/);
assert.doesNotMatch(layout, /15527787296/);
assert.doesNotMatch(layout, /2023302111391@whu\.edu\.cn/);

const seo = readFileSync("src/components/Seo.astro", "utf8");
assert.match(seo, /og:title/);
assert.match(seo, /twitter:card/);
assert.match(seo, /canonical/);

const home = readFileSync("src/pages/index.astro", "utf8");
const about = readFileSync("src/pages/about.astro", "utf8");
assert.match(home, /class="chapter-rail"/);
assert.match(home, /id="threshold"/);
assert.match(home, /id="pulse"/);
assert.match(home, /id="upstream"/);
assert.match(home, /id="systems"/);
assert.match(home, /id="stack"/);
assert.match(home, /id="writing"/);
assert.match(home, /id="trajectory"/);
assert.match(home, /data-pr-ledger/);
assert.match(home, /data-stack-console/);
assert.match(home, /data-grazing/);
assert.match(home, /\/faust\//);
assert.doesNotMatch(home, /偏爱谱系/);
assert.doesNotMatch(home, /15527787296/);
assert.doesNotMatch(home, /2023302111391@whu\.edu\.cn/);
/* Strict Double-Blind Review Anonymity Guard */
assert.doesNotMatch(home, /IYYFfFZd89/);
assert.doesNotMatch(home, /Beyond the Judge/);
assert.doesNotMatch(home, /eebf758d/);
assert.doesNotMatch(home, /papers-2027/);
assert.doesNotMatch(about, /15527787296/);
assert.doesNotMatch(about, /2023302111391@whu\.edu\.cn/);

const runtime = readFileSync("src/scripts/red-reality-runtime.js", "utf8");
assert.match(runtime, /foleyBus/);
assert.match(runtime, /latchClick/);
assert.match(runtime, /CHAPTER_OPTICS/);
assert.match(runtime, /wireStackTopology/);
assert.match(runtime, /scheduleGrazingUpdate/);
assert.match(runtime, /bootRedReality/);

const css = readFileSync("src/styles/global.css", "utf8");
assert.match(css, /\.top-nav/);
assert.match(css, /\.chapter-rail/);
assert.match(css, /\.grazing-card/);
assert.match(css, /\.stack-console/);
assert.match(css, /\.bench-table/);
assert.match(css, /\.sed-grid/);
assert.match(css, /font-variant-numeric:\s*tabular-nums/);
assert.match(css, /@media \(max-width: 820px\)/);

/* 2. Structured 12GB Benchmark Data Contract */
const benchJson = JSON.parse(readFileSync("src/data/benchmarks/rtx5070ti-12g.json", "utf8"));
assert.equal(benchJson.platform.vramTotalMiB, 12227);
assert.ok(Array.isArray(benchJson.entries) && benchJson.entries.length >= 6);
for (const entry of benchJson.entries) {
  assert.ok(entry.slug && entry.modelId && entry.launchCmd);
  assert.ok(entry.peakVramMiB > 0 && entry.peakVramMiB <= 12227);
}

/* 3. Content Schema & Flagship Clinical Records */
const contentConfig = readFileSync("src/content.config.ts", "utf8");
assert.match(contentConfig, /glob\(\{ pattern: "\*\*\/\*\.\{md,mdx\}"/);
assert.match(contentConfig, /课程归档/);
assert.match(contentConfig, /面试项目/);
assert.match(contentConfig, /stratumOrder/);

const vllmRecord = readFileSync("src/content/projects/vllm-kv-offload-and-glm-warmup.md", "utf8");
assert.match(vllmRecord, /79155/);
assert.match(vllmRecord, /79156/);
assert.match(vllmRecord, /31\.37 s/);

const cbamRecord = readFileSync("src/content/projects/opencbam-multi-origin-protocol.md", "utf8");
assert.match(cbamRecord, /agentic-web/);
assert.match(cbamRecord, /opencbam-studio\.vercel\.app/);
assert.match(cbamRecord, /377/);
assert.match(cbamRecord, /0 B/);

const hubPulse = JSON.parse(readFileSync("src/data/hub-pulse.json", "utf8"));
assert.ok(hubPulse.headlineStats.mergedCount >= 3);
assert.ok(Array.isArray(hubPulse.prs) && hubPulse.prs.length >= 10);
assert.doesNotMatch(JSON.stringify(hubPulse), /IYYFfFZd89|Beyond the Judge|eebf758d|papers-2027/);

const singleWriterReport = readFileSync("src/content/blog/single-writer-agent-kb-and-stop-rules.md", "utf8");
assert.match(singleWriterReport, /kb\.py/);
assert.match(singleWriterReport, /00_收件箱\/笔记\.md/);

/* 4. Existing Historical Content & Standalone Demo Integrity Checks */
const interviewPage = readFileSync("src/pages/interview/index.astro", "utf8");
assert.match(interviewPage, /面试项目/);
assert.match(interviewPage, /不公开/);

const yahahaProject = readFileSync("src/content/projects/yahaha-agent-arcade.md", "utf8");
assert.match(yahahaProject, /YAHAHA Agent Arcade/);
assert.match(yahahaProject, /creator prompt -> Agent task/);
assert.match(yahahaProject, /category: "面试项目"/);

const match3Project = readFileSync("src/content/projects/match3-interview-demo.md", "utf8");
assert.match(match3Project, /\u91cd\u5e86\u76ca\u4e4b\u8da3\u4e09\u6d88\u5173\u5361 Demo/);
assert.match(match3Project, /category: "\u9762\u8bd5\u9879\u76ee"/);
assert.match(match3Project, /PixiJS/);
assert.match(match3Project, /Suitcases/);
assert.match(match3Project, /\/demos\/match3-interview-demo\//);
assert.match(match3Project, /match3-demo\.mp4/);
assert.match(match3Project, /Level 3 \u00b7 Hard Cases/);
assert.match(match3Project, /\u4e0d\u516c\u5f00\u9762\u8bd5\u65b9\u539f\u59cb\u9898\u9762/);

const rubricProject = readFileSync("src/content/projects/t3-agent-rubric-delivery.md", "utf8");
assert.match(rubricProject, /T3-Agent Rubric/);
assert.match(rubricProject, /答案合同化/);
assert.match(rubricProject, /不公开对方面试平台地址/);

const reviewWorkflowPost = readFileSync("src/content/blog/junior-spring-exam-review-workflow.md", "utf8");
assert.match(reviewWorkflowPost, /从聊天式复习到可追踪复习工作流/);
assert.match(reviewWorkflowPost, /category: "项目复盘"/);
assert.match(reviewWorkflowPost, /junior-spring-exam-review/);

const lcfcProject = readFileSync("src/content/projects/lcfc-nl2sql-intelligent-query.md", "utf8");
assert.match(lcfcProject, /LCFC NL2SQL/);
assert.match(lcfcProject, /结果待公布/);
assert.match(lcfcProject, /不公开未发布分数/);

const aiPrProject = readFileSync("src/content/projects/ai-pr-review-assistant.md", "utf8");
assert.match(aiPrProject, /AI PR Review Assistant/);
assert.match(aiPrProject, /SARIF/);
assert.match(aiPrProject, /结果尚未公布/);

const echoGridProject = readFileSync("src/content/projects/echogrid-minigame.md", "utf8");
assert.match(echoGridProject, /EchoGrid/);
assert.match(echoGridProject, /结果待公布/);

const marketingProject = readFileSync("src/content/projects/marketing-agent-workbench.md", "utf8");
assert.match(marketingProject, /商贸大模型营销智能体/);
assert.match(marketingProject, /不公开原始需求文档/);
assert.match(marketingProject, /\/demos\/marketing-agent-architecture\//);
assert.match(marketingProject, /不接入本地 `127\.0\.0\.1:8765` 后端服务/);

const marketingArchitectureDemo = readFileSync(
  "public/demos/marketing-agent-architecture/index.html",
  "utf8"
);
assert.match(marketingArchitectureDemo, /营销智能体架构演示/);
assert.match(marketingArchitectureDemo, /href="\.\/architecture\.css"/);
assert.match(marketingArchitectureDemo, /src="\.\/architecture\.js"/);
assert.match(marketingArchitectureDemo, /\/projects\/marketing-agent-workbench\//);
assert.doesNotMatch(marketingArchitectureDemo, /href="\/architecture\.css"/);
assert.doesNotMatch(marketingArchitectureDemo, /src="\/architecture\.js"/);

const match3Demo = readFileSync("public/demos/match3-interview-demo/index.html", "utf8");
assert.match(match3Demo, /Match-3 Demo/);
assert.match(match3Demo, /src="\.\/assets\//);
assert.match(match3Demo, /href="\.\/assets\//);
assert.doesNotMatch(match3Demo, /src="\/assets\//);
assert.doesNotMatch(match3Demo, /href="\/assets\//);

const match3DemoBundleName = readdirSync("public/demos/match3-interview-demo/assets").find(
  (entry) => entry.startsWith("index-") && entry.endsWith(".js")
);
assert.ok(match3DemoBundleName, "match3 demo JS bundle should exist");
const match3DemoBundle = readFileSync(
  `public/demos/match3-interview-demo/assets/${match3DemoBundleName}`,
  "utf8"
);
assert.match(match3DemoBundle, /assets\/img_game_common\/goal_suitcase\.png/);
assert.doesNotMatch(match3DemoBundle, /"\/assets\/img_game_common/);

const ccfProject = readFileSync("src/content/projects/ccf-origin-uni-2026.md", "utf8");
assert.match(ccfProject, /三等奖/);
assert.match(ccfProject, /非主导/);

const yoloPost = readFileSync("src/content/blog/yolo-fd-local-reproduction-research.md", "utf8");
assert.match(yoloPost, /本地复现和实验链路完整/);
assert.match(yoloPost, /mAP50-95/);
assert.match(yoloPost, /ONNX Runtime/);
assert.match(yoloPost, /论文材料完整/);

const kaiwuPost = readFileSync("src/content/blog/kaiwu-sweeper-ppo-agent-retrospective.md", "utf8");
assert.match(kaiwuPost, /完整跑通/);
assert.match(kaiwuPost, /GRUSentry/);
assert.match(kaiwuPost, /verify_guardrails/);
assert.match(kaiwuPost, /920 分/);

const robots = readFileSync("public/robots.txt", "utf8");
assert.match(robots, /Sitemap:/);

const deployScript = readFileSync("scripts/deploy-pages.mjs", "utf8");
assert.match(deployScript, /worktree/);
assert.match(deployScript, /main/);

const autoresearchPost = readFileSync("src/content/blog/codex-autoresearch-windows-skill.md", "utf8");
assert.match(autoresearchPost, /codex-autoresearch-windows-skill/);
assert.match(autoresearchPost, /Windows-friendly/);

const usageManual = readFileSync("docs/usage-manual.md", "utf8");
assert.match(usageManual, /C:\\coding\\ai-portfolio/);
assert.match(usageManual, /src\/components/);
assert.match(usageManual, /npm run deploy/);

const folderWorkflow = readFileSync("docs/folder-to-article-workflow.md", "utf8");
assert.match(folderWorkflow, /npm run content:from-folder/);
assert.match(folderWorkflow, /课程归档/);
assert.match(folderWorkflow, /yourskenny\.top/);

const agentInstructions = readFileSync("AGENTS.md", "utf8");
assert.match(agentInstructions, /folder-to-article workflow/);
assert.match(agentInstructions, /npm run deploy/);
assert.match(agentInstructions, /bench:harvest/);
assert.match(agentInstructions, /xhs:cards/);
