# Agent 持续托管与小红书联动手册 (`yourskenny.top`)

本文档定义如何利用日常开发沉淀与每周富余 Agent 配额，低注意力消耗地持续经营 `yourskenny.top` 并联动小红书图文产出。

## 一、双通道持续更新机制

### 通道 1：夜间零注意力算力实测流（`/benchmarks/`）
针对本机 `WSL2 Ubuntu 24.04 + RTX 5070 Ti (12,227 MiB, sm_120)` 环境，测试新发布的热门 `<16B` 开源模型在 `vLLM` 下的 `OOM` 显存临界点与流式工具调用合规率：

```powershell
# 1. 预检参数（不拉起 GPU 进程）
npm run bench:harvest -- --model Qwen/Qwen3-8B-AWQ --quant INT4-AWQ --max-len 32768 --dry-run

# 2. 真机采集并自动写入 src/data/benchmarks/rtx5070ti-12g.json
npm run bench:harvest -- --model /mnt/d/coding/models/Qwen3-0.6B --slug qwen3-0.6b-bf16 --quant BF16 --max-len 32768

# 3. 导出小红书 3:4 (1200x1600) 暗房对比图卡 + 文案草稿
npm run xhs:cards -- --benchmarks
```

每次更新 JSON 后，首页第 `02` 深度层测量台、`/benchmarks/` 总表以及对应的 `/benchmarks/<slug>/` 长尾 SEO 详情页会在构建时自动同步，无需手改任何 `.astro` 页面。

### 通道 2：工程实录与小红书同源一鱼两吃（`/blog/` & `/projects/`）
1. **素材唯一来源**：真实跑通的代码仓库（通过 `npm run content:from-folder -- "<目录>"` 初筛）或 `C:\file\Obsidian\00_收件箱\笔记.md` 中的一手排障笔记（只读提取，不改手账原文）。
2. **临床腔校对**：剔除一切比喻、形容词堆砌和简历套话，只保留“实验约束 / 异常现象 / 根因定位 / 实测读数”。
3. **一键生成小红书 `1200×1600` 套图**：
   ```powershell
   npm run xhs:cards -- single-writer-agent-kb-and-stop-rules
   ```
   产物输出至 `exports/xhs/<slug>/`（含无外链防限流的 `card-01.png .. card-0N.png` 与 `caption.md`）。

## 二、测试与上线校验

任何内容或基准数据变更后，必须依次通过：

```powershell
npm test
npm run build
```

确认无误且经本人同意后，提交 `source` 分支并执行 `npm run deploy` 发布至 `main` 分支（线上域名 `https://yourskenny.top`）。
