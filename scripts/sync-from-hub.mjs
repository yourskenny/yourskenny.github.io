#!/usr/bin/env node
/**
 * Master-Hub & OSS Live Sync Script (`npm run hub:sync`)
 * - Synchronizes `src/data/hub-pulse.json` with:
 *   1. `D:\coding\oss-contrib-workspace\tracked_prs.json` (auto-discovers newly added tracked PRs)
 *   2. Live GitHub PR state via `gh api` (auto-promotes OPEN -> MERGED and updates headline counts)
 *   3. `C:\file\Obsidian\30_笔记\主线协同总账.md` (reads hub sync date & enforces strict double-blind / PII redlines)
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const PULSE_PATH = resolve("src/data/hub-pulse.json");
const TRACKED_PRS_PATH = "D:\\coding\\oss-contrib-workspace\\tracked_prs.json";
const HUB_NOTE_PATH = "C:\\file\\Obsidian\\30_笔记\\主线协同总账.md";

const FORBIDDEN_PATTERNS = [
  /15527787296/,
  /2023302111391@whu\.edu\.cn/i,
  /IYYFfFZd89/i,
  /Beyond the Judge/i,
  /Mind the Post-<\/think>/i,
  /Gray-Degradation-Aware/i,
  /eebf758d/i,
  /papers-2027/i
];

const dryRun = process.argv.includes("--dry-run");
const offline = process.argv.includes("--offline");

function queryGhPr(repo, number) {
  try {
    const raw = execFileSync(
      "gh",
      ["api", `repos/${repo}/pulls/${number}`, "--jq", "{state: .state, merged: .merged, merge_commit_sha: .merge_commit_sha, title: .title, created_at: .created_at, merged_at: .merged_at, html_url: .html_url}"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    return JSON.parse(raw.trim());
  } catch {
    return null;
  }
}

const pulse = JSON.parse(readFileSync(PULSE_PATH, "utf8"));

/* 1. Discover any new PR added to D:\coding\oss-contrib-workspace\tracked_prs.json */
if (existsSync(TRACKED_PRS_PATH)) {
  const tracked = JSON.parse(readFileSync(TRACKED_PRS_PATH, "utf8"));
  for (const item of tracked) {
    const exists = pulse.prs.some((p) => p.repo === item.repo && Number(p.number) === Number(item.number));
    if (!exists) {
      pulse.prs.push({
        repo: item.repo,
        stars: "Upstream",
        number: Number(item.number),
        state: "OPEN",
        commit: "open",
        date: new Date().toISOString().slice(0, 10),
        subsystem: item.branch?.split("/")[0] || "Core",
        title: item.title,
        url: `https://github.com/${item.repo}/pull/${item.number}`,
        detailUrl: "/projects/"
      });
      console.log(`[hub:sync] Discovered new PR from oss-contrib-workspace: ${item.repo}#${item.number}`);
    }
  }
}

/* 2. Refresh live MERGED / OPEN statuses from GitHub API unless --offline */
if (!offline) {
  for (const pr of pulse.prs) {
    const info = queryGhPr(pr.repo, pr.number);
    if (!info) continue;
    if (info.merged) {
      pr.state = "MERGED";
      if (info.merge_commit_sha) pr.commit = info.merge_commit_sha.slice(0, 7);
      if (info.merged_at) pr.date = info.merged_at.slice(0, 10);
    } else if (info.state === "open") {
      pr.state = "OPEN";
    } else if (info.state === "closed" && !info.merged) {
      pr.state = "CLOSED";
    }
  }
}

/* Remove any closed-unmerged PRs from public showcase, sort MERGED first then newest */
pulse.prs = pulse.prs
  .filter((p) => p.state === "MERGED" || p.state === "OPEN")
  .sort((a, b) => {
    if (a.state !== b.state) return a.state === "MERGED" ? -1 : 1;
    return b.date.localeCompare(a.date) || b.number - a.number;
  });

const mergedCount = pulse.prs.filter((p) => p.state === "MERGED").length;
const openCount = pulse.prs.filter((p) => p.state === "OPEN").length;
const reposCovered = new Set(pulse.prs.map((p) => p.repo.toLowerCase())).size;

pulse.headlineStats = {
  mergedCount,
  openCount,
  totalPrs: pulse.prs.length,
  reposCovered
};

const ossTrack = pulse.activeTracks.find((t) => t.id === "track-oss");
if (ossTrack) {
  ossTrack.status = `${mergedCount} Merged · ${openCount} Open`;
}

if (existsSync(HUB_NOTE_PATH)) {
  const hubRaw = readFileSync(HUB_NOTE_PATH, "utf8");
  const m = hubRaw.match(/^updated:\s*(\d{4}-\d{2}-\d{2})/m);
  if (m) pulse.syncedAt = m[1];
} else {
  pulse.syncedAt = new Date().toISOString().slice(0, 10);
}

const serialized = JSON.stringify(pulse, null, 2) + "\n";

/* 3. Enforce strict Double-Blind & PII Redaction Gate */
for (const pat of FORBIDDEN_PATTERNS) {
  if (pat.test(serialized)) {
    console.error(`[hub:sync] BLOCKED: Forbidden PII or double-blind paper identifier matched ${pat}`);
    process.exit(1);
  }
}

if (dryRun) {
  console.log(`[hub:sync] Dry-run OK: ${mergedCount} MERGED, ${openCount} OPEN across ${reposCovered} repos (syncedAt=${pulse.syncedAt})`);
} else {
  writeFileSync(PULSE_PATH, serialized, "utf8");
  console.log(`[hub:sync] Updated ${PULSE_PATH}: ${mergedCount} MERGED, ${openCount} OPEN across ${reposCovered} repos.`);
}
