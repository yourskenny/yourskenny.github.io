# Agent Instructions (`yourskenny.top` Autonomous Hosting Contract)

This repository powers `https://yourskenny.top` (and `https://yourskenny.github.io`) using an **SCP-3001 "Red Reality" × F2 Sterile Clinical** spatial architecture.

## 1. Visual & Architectural Freeze (`视觉封板铁律`)

- The core visual, WebGL central 640nm Red-Light engine, Dream-Pop tape soundscape, two-stage mechanical switch foley, and Z-Depth / Meridian layout (`src/styles/global.css`, `src/scripts/red-reality-runtime.js`, `src/layouts/BaseLayout.astro`) are **LOCKED**.
- Routine Agent runs MUST ONLY create or update data/content files (`src/data/benchmarks/rtx5070ti-12g.json`, `src/content/blog/*.md`, `src/content/projects/*.md`). Do NOT redesign CSS or shaders unless explicitly instructed by the user.
- Do NOT break or overwrite `/faust/` (`src/pages/faust/index.astro`, `scripts/faust-*.mjs`, `docs/faust-native.md`) or standalone demos in `public/demos/*`.

## 2. Verbal Tone & Privacy Redlines (`临床实验腔与保密红线`)

- **Tone**: All new entries MUST use a **strictly objective clinical/experimental observational tone** (`异常观测 / 实验约束 / 根因定位 / 处置结果 / 实测读数`). Zero literary metaphors, zero self-promotional resume fluff, zero childish cosplay tags.
- **Blacklist (NEVER publish)**:
  1. Employer (YOFC / 长飞光纤) non-public business details, internal BOMs, or proprietary specs;
  2. Undergraduate graduation thesis code/prose prior to June 2027 defense clearance;
  3. Double-blind peer-review manuscripts in `D:\coding\papers-2027`, paper titles, venue/workshop names, or OpenReview / ScholarOne submission IDs prior to unblinding;
  4. Personal phone numbers, student-ID emails, credentials, or private psychological notes from `C:\file\Obsidian\30_笔记\`.

## 3. Workflow A — Master-Hub & Live Upstream PR Sync (`主线协同与 PR 实时同步`)

To synchronize `https://yourskenny.top` with `C:\file\Obsidian\30_笔记\主线协同总账.md`, `D:\coding\oss-contrib-workspace\tracked_prs.json`, and live GitHub PR states:

1. Run `npm run hub:sync` (executes `scripts/sync-from-hub.mjs` to auto-discover new tracked PRs, query `gh api` for live `MERGED / OPEN` promotions, update `src/data/hub-pulse.json`, and enforce double-blind / PII redaction checks; pass `--dry-run` or `--offline` when needed).
2. When an important new upstream PR cluster or flagship milestone lands, author or update the corresponding clinical entry in `src/content/projects/*.md`.
3. Run `npm test` and `npm run build` to verify zero regressions before running `npm run deploy`.

## 4. Workflow B — Folder-to-Article & Obsidian `笔记.md` Sync (+ Xiaohongshu 3:4 Cards)

When the user asks to update, publish, or add website content from a local folder (or from new technical notes in `C:\file\Obsidian\00_收件箱\笔记.md`, which must ALWAYS be read-only and never modified), use the folder-to-article workflow in `docs/folder-to-article-workflow.md` and `docs/agent-hosting-playbook.md`:

1. Inspect the local source folder (or `C:\file\Obsidian\00_收件箱\笔记.md`) and current `git status`.
2. Run `npm run content:from-folder -- "<folder>"` when deriving from a code folder, or author a clean Markdown entry in `src/content/blog/` or `src/content/projects/` (entries dated `>= 2026-12-01` or carrying `stratumOrder` surface in the active core showcase; earlier 2026-H1 items and courses belong in `/archive/`).
3. Refine the Markdown into strict clinical prose before publishing.
4. Generate matching `1200×1600` (`3:4`) Xiaohongshu darkroom cards and copy draft via `npm run xhs:cards -- <slug>`.
5. Run `npm test` and `npm run build` to verify zero regressions.
6. Confirm with the user before pushing `source` and running `npm run deploy` to update `main`.

## 5. Workflow C — 12GB GPU Benchmark Harvester

To harvest real local `WSL2 + RTX 5070 Ti (12,227 MiB)` `vLLM` benchmarks into `/benchmarks/`:

1. Run `npm run bench:harvest -- --model <HF_OR_LOCAL_MODEL> --quant <QUANT> --max-len <TOKENS>` (use `--dry-run` to validate flags without launching GPU processes).
2. Run `npm test` and `npm run build` so `/benchmarks/` and `/benchmarks/<slug>/` regenerate cleanly.
3. Optionally run `npm run xhs:cards -- --benchmarks` to export an updated `3:4` Xiaohongshu benchmark comparison deck.
