---
title: "AIDC 智算网络与存储底座修复：UCCL 800G RoCE 满队列回滚与 DeepSeek 3FS 拓扑放置校验"
summary: "uccl-project/uccl (OSDI'26) PR #1297 · deepseek-ai/3FS (★13.1k) PR #594 · RDMA 多路径喷洒与双上行交换机存储放置"
date: 2027-01-02
tags: ["AIDC", "RDMA", "RoCE", "UCCL", "DeepSeek 3FS", "C++20", "Leaf-Spine"]
role: "AIDC 通信库与全闪存分布式文件系统缺陷定位与补丁"
category: "独立项目"
highlight: true
stratumOrder: 4
code: "PATCH // AIDC RDMA"
metric: "UCCL #1297 · DeepSeek 3FS #594"
spec: "目标仓库：uccl-project/uccl (UC Berkeley SkyLab OSDI'26) & deepseek-ai/3FS (★13.1k) | 语言栈：C++17/C++20 + Python | 核心场景：800G RoCE 多路径拥塞控制 & 双上行 Leaf-Spine 纠删码放置"
links:
  - label: "UCCL PR #1297 (EQDS RDMA) ↗"
    url: "https://github.com/uccl-project/uccl/pull/1297"
  - label: "DeepSeek 3FS PR #594 (Dual-Uplink) ↗"
    url: "https://github.com/deepseek-ai/3FS/pull/594"
---

## UCCL 800G RoCE 多路径喷洒 EQDS 拥塞控制满队列原子回滚（PR #1297）

在 UC Berkeley SkyLab 面向 800G AIDC 网络的多路径喷洒 GPU 通信库 `UCCL` 中，当所有数据路径 QP 发送队列均满（`ibv_post_send()` 跨全部 `port_entropy_` 路径返回 `ENOMEM`，`post_chunk(wr_ex)` 返回 `false`）时：发送端驱动路径 `senderCC_tx_message()` 能够回滚序号并交由引擎下一轮重试，但接收端驱动路径 `RDMAContext::receiverCC_tx_message()`（EQDS）在已扣减信用（`EventOnChunkSize`）、递减 `backlog_bytes_`、更新 `last_sent_pull_target_` 并递增 `pcb.snd_nxt` 后直接执行 `UCCL_CHECK(post_chunk(wr_ex))`，引发进程 `SIGABRT` 崩溃及信用/`wr_ex` 泄漏。

补丁在扣减前通过 `eqds->save_tx_credit()` 保存信用与拉取目标快照，在 `!post_chunk(wr_ex)` 时完整恢复 EQDS 信用、`backlog_bytes_`、`snd_nxt` 与 `wr_ex` 缓冲并返回 `false` 挂回待发队列；新增多路径故障切换与全满重试保序 C++ 单测验证通过。

## DeepSeek 3FS 双上行 Leaf 交换机拓扑 BIBD 数据放置校验修复（PR #594）

在 `deepseek-ai/3FS`（Fire-Flyer File System）面向 AIDC 双上行 Leaf-Spine 光互连拓扑的非对称 BIBD + 禁忌搜索（Tabu Search）数据放置器中定位并修复三项验证与输出缺陷：

1. **单主机重复纠删码（EC）分片与负交换机 ID 漏检**：C++ 与 Python 双端 `verify()` 仅校验了行列长度而未检查单节点所分配 EC 组 ID 的唯一性，且未拦截未初始化的 `-1` 交换机索引回绕（`leaf_names[-1]`）；
2. **非 `leaf*` 命名的空拓扑静默 `0` 组通过**：当输入拓扑使用 `Leaf0 / tor0` 等前缀导致匹配机器数为 `0` 时，求解器满足 `0 % group_size == 0` 并直接输出 `Verification: OK (all 0 groups)` 退出码 `0`；现改为在 C++ 与 Python 解析层快速失败报错；
3. **大规模集群（`G >= 30` 子组）HTML 可视化崩溃**：修正 `v_spacing` 硬下界 `0.035` 违反 Plotly `1 / (rows - 1)` 约束抛 `ValueError` 的问题。
