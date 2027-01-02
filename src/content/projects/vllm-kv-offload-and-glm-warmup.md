---
title: "vLLM 推理引擎分级 KV 卸载、冷启动门控与分离式渲染契约修复"
summary: "vllm-project/vllm (★100k) · PR #79155 (Merged, 08177c8), #79156, #79486 · 冷启动 Δ -6.77 s"
date: 2027-01-01
tags: ["vLLM", "KV Cache Offload", "CUDA", "Cold Start", "Scale-Out", "AI Infra"]
role: "上游推理引擎缺陷定位与回归补丁"
category: "独立项目"
highlight: true
stratumOrder: 1
code: "PATCH // vLLM"
metric: "vLLM #79155 Merged · #79156 · #79486"
spec: "目标仓库：vllm-project/vllm (HEAD 82a15d0) | 测试硬件：WSL2 Ubuntu 24.04 · RTX 5070 Ti Laptop GPU (12,227 MiB, sm_120) | 回归验证：221 项 KV Offload 单元回归 + 6 项独立子进程隔离启动单测通过"
links:
  - label: "GitHub PR #79155 (Merged) ↗"
    url: "https://github.com/vllm-project/vllm/pull/79155"
  - label: "GitHub PR #79156 (GLM Warmup Gate) ↗"
    url: "https://github.com/vllm-project/vllm/pull/79156"
  - label: "GitHub PR #79486 (Scale-Out Render) ↗"
    url: "https://github.com/vllm-project/vllm/pull/79486"
---

## 分级 KV 卸载 P2P 拉取死锁（PR #79155 · Merged）

在 `vLLM` 分级 KV Cache 卸载管理器（`TieringOffloadingManager`）中，当异步提升（inflight promotion）正在落地至主层（primary tier）的块同时被请求级提示（如 `cpu.invalidate`）标记为失效（`invalidated`）时，`lookup` 主路径能够拒绝失效块，但辅助判定函数 `_is_landing` 未检查主层当前驻留状态与 `invalidated` 标记。

该遗漏导致后续查询误判该块仍处于有效异步落地流程，持续挂起等待一个已被作废的传输任务，在分布式/P2P KV 拉取路径上引发流式请求阻塞直至超时。

### 处置与回归单测

在 `_is_landing` 中补齐主层块存在性与非失效守卫，确保失效块立即降级回源或触发重算。针对 `TieringOffloadingManager` 新增并发 `inflight + invalidate` 边界回归用例，全部 `221` 项 KV Offload 单元测试与上游 Buildkite `78/78` CI 均通过，已由核心维护者合入 `vLLM` 主干（Commit `08177c8`）。

## 非 GLM 模型冷启动无条件重型导入（PR #79156）

在本地 `WSL2 + RTX 5070 Ti (12,227 MiB)` 最小化 CUDA 环境启动 `Qwen/Qwen3-0.6B` 时观测到两项异常：

1. 若环境未安装可选第三方包 `cutlass`，`vllm serve` 在 `GPUWorker.kernel_warmup()` 阶段直接抛出 `ModuleNotFoundError` 并终止进程；
2. 安装可选依赖后，非 GLM 架构模型的冷启动耗时较基线增加 `6.77 s`（由 `31.37 s` 升至 `38.14 s`）。

### 根因定位

上游提交 `#77220` 在 `gpu_worker.kernel_warmup()` 中新增了对 `glm_loop_prefill_warmup()` 的无条件导入与调用。无论当前加载模型是否为 `GLM-5.4` 架构，均强制加载 `3,375` 行的 `GlmLoopAttention` 模块及其顶层 `cutlass` 依赖。对比同文件内的 `minimax_m3` 预热实现，后者已通过 `sys.modules` 驻留检查规避跨架构导入开销，而 `glm_loop` 路径遗漏了同一门控。

```diff
- from vllm.model_executor.layers.attention.glm_loop import glm_loop_prefill_warmup
- glm_loop_prefill_warmup()
+ glm_loop_mod = sys.modules.get("vllm.model_executor.layers.attention.glm_loop")
+ if glm_loop_mod is not None:
+     glm_loop_mod.glm_loop_prefill_warmup()
```

### 实测前后对比

| 对照项 | 修复前 (`HEAD 82a15d0`) | 修复后 (`PR #79156`) | 变化量 (`Δ`) |
| --- | --- | --- | --- |
| 最小环境（无 `cutlass`）启动 `Qwen3-0.6B` | `ModuleNotFoundError` 崩溃 | 正常启动并完成预热 | 消除非必要硬依赖 |
| `RTX 5070 Ti` 冷启动总耗时（`Qwen3-0.6B`） | `38.14 s` | `31.37 s` | `-6.77 s (-17.8%)` |
| 子进程模块隔离单测（`sys.modules` 污染检查） | 失败（强行载入 `glm_loop`） | `6 / 6` 通过 | 零跨架构模块驻留 |

## 分离式 `/v1/responses/render` 跨进程语法边界漏传修复（PR #79486）

在 Scale-Out 分离式前端路由 `/v1/responses/render`（`scale_out/render/serving.py`）中，定位并补齐上游 `#76083` 遗漏传递的 `reasoning_ended` 状态字段，消除 `Beam / Inkling` 结构化输出在跨进程渲染模式下将全消息语法掩码错误延后或错位的缺陷，使分离式渲染端点与 Python 单体 `/v1/responses` 及 Rust 前端契约严格对齐。
