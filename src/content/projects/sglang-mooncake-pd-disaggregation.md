---
title: "SGLang × Mooncake PD 分离推理 RDMA 在途 DMA 缓冲生命周期保护"
summary: "sgl-project/sglang (★40k) · PR #64105 · 退役并钉住超时 RNIC DMA 暂存缓冲与 Teardown 安全保护"
date: 2027-01-02
tags: ["SGLang", "Mooncake", "PD Disaggregation", "RDMA", "CUDA", "DMA Safety"]
role: "分离式推理 RDMA 内存注册与异常恢复补丁"
category: "独立项目"
highlight: true
stratumOrder: 3
code: "PATCH // SGLang"
metric: "SGLang #64105 · PD × RDMA"
spec: "目标仓库：sgl-project/sglang (★40k, Mooncake PD Disaggregation 子系统) | 关联规范：ADR #44186 (T_err ~5s RNIC QP 在途读窗口) | 验证：SM120 CUDA Stream 真机与 24 项 PD 角色切换单测全绿"
links:
  - label: "GitHub PR #64105 (SGLang) ↗"
    url: "https://github.com/sgl-project/sglang/pull/64105"
  - label: "关联 Mooncake PR #7114 ↗"
    url: "https://github.com/kvcache-ai/Mooncake/pull/7114"
---

## 故障根因：RDMA 超时返回后本地 RNIC 仍在读取的暂存缓冲被提前覆写与解注册

在 `SGLang` 基于 `Mooncake` 的 Prefill-Decode（PD）分离推理模块（`sglang/srt/disaggregation/mooncake/`）中，当同步传输 `batch_transfer_sync` 超时返回 `-1` 时，底层网卡（RNIC）队列对（QP）在 `T_err`（约 `5 秒`，参见 ADR `#44186`）窗口内仍可能持续通过 DMA 读取已注册的暂存显存/内存区域。

审计发现：同目录下的 `GatherScratchPool` 已实施异常缓冲退役钉住（Retire & Pin）机制，但负责投机草稿头打包传输的 `DraftHeadPacker` 遗漏了两道安全边界：

1. **在途 DMA 期间缓冲立即回池复用**：`DraftHeadPacker.send()` 在 `finally` 块中无条件将 `buffer` 归还至空闲队列 `_free`（即使 `transfer()` 返回非零错误或抛出传输异常），导致下一并发任务立即在同一 `cuda.Stream` 上覆写 `buffer.data`，与未结束的 RNIC DMA 读取发生静默数据撕裂；
2. **`MooncakeKVManager.teardown()` 无条件解注册与 GC 回收**：角色切换或销毁时未对 `_draft_head_packer` 执行 `abandon() / close()`，直接触发底层 `batch_deregister` 并将对象交由 GC 释放，使 PyTorch `CUDACachingAllocator` 提前回收仍挂载 RNIC 活跃读取的物理地址。

## 处置与验证

- 为 `MooncakeTransport` 补齐 `deregister` 状态码透传与仅移除跟踪键而不触发硬件解注册的 `untrack()` 接口；
- 在 `DraftHeadPacker` 中引入条件变量管控 `_idle / _in_use` 集合：传输失败时立即将涉事缓冲移入进程级 `_PINNED_BUFFERS` 钉住并按需惰性注册替补缓冲（防止 `_NUM_BUFFERS = 4` 耗尽死锁），同时在 `MooncakeKVManager.teardown()` 中按后台传输线程存活态分流调用 `abandon()` 或选择性 `close()`；
- 在 `SM120` CUDA 设备流与 `test_pd_role_switch.py`（`24` 项 PD 角色切换与无线程泄漏回归单测）上完整验证红转绿通过。
