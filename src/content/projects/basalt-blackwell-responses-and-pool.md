---
title: "Basalt 推理引擎多段工具回合归并与多副本池卸载修复"
summary: "jesdga95/basalt (★11.7k) · PR #5980 (Merged, ef2fb87, 25min 合入), #5993 · O(N) 归并降低拷贝量 132M → 66K · 3,929 项测试全绿"
date: 2027-01-02
tags: ["Basalt", "Blackwell", "Tool Calling", "Responses API", "Multi-Replica", "AI Infra"]
role: "推理服务端历史组装与多副本池生命周期缺陷修复"
category: "独立项目"
highlight: true
stratumOrder: 2
code: "PATCH // Basalt"
metric: "Basalt #5980 Merged · #5993"
spec: "目标仓库：jesdga95/basalt (★11.7k Blackwell 推理引擎) | 主干合入：PR #5980 (Commit ef2fb87, 提交至合入 25 分钟) | 回归测试：3,929 passed, 15,144 subtests 全绿"
links:
  - label: "GitHub PR #5980 (Merged) ↗"
    url: "https://github.com/jesdga95/basalt/pull/5980"
  - label: "GitHub PR #5993 (Pool Unload) ↗"
    url: "https://github.com/jesdga95/basalt/pull/5993"
---

## `/v1/responses` 多段并行工具调用回合切分与结果倒序修复（PR #5980 · Merged）

在 `Basalt` 的 `POST /v1/responses` 流式组装器中，每当事件流在 `reasoning`、`content` 与 `tool_call` 之间交替时，`Assembler` 会闭合当前条目，使单轮助手输出生成如 `[reasoning, function_call(c1), message("..."), function_call(c2)]` 或 `[function_call(c1), message("Checking...")]` 的复合序列。

当客户端在下一轮回放 `*response.output` 与工具返回值时，原 `input_messages()` 遇到中间的 `message` 或 `reasoning` 即错误开启第二条 `assistant` 消息，引发两类严重协议故障：

1. **全模型并行工具结果倒序错配**：`[c1]` 与 `[c2]` 被拆入两条相邻 `assistant` 消息，而 `_order_tool_results()` 仅按紧邻的 `messages[i - 1]` 排序后续输出，导致 `[OUT_A, OUT_B]` 被反转为 `[OUT_B, OUT_A]`（`c1` 收到 `c2` 的返回值）；
2. **`Gemma 4` 静默丢弃全部工具返回值**：当工具调用后紧跟提示文本时，`role: "tool"` 前一条消息不含 `tool_calls`，导致 `Gemma 4` 模板跳过整段工具输出。

### 处置与 $O(N)$ 单次归并优化

保持持有未应答 `tool_calls` 的 `open_turn` 处于开启态直至非助手消息、工具返回值或压缩边界显式闭合回合；响应维护者 `@giveen` 代码评审，将多段字符串拼接改为回合闭合时的单次 `join` 归并，使 `2,000` 分片极端场景下的内存拷贝量由 `132M` 降至 `66K`。全套 `3,929` 项服务端单测（`15,144` 子测试）一次全绿，提交后 `25` 分钟即获批准合入主干（`ef2fb87`）。

## 多副本池 `--idle-unload` 残留占用与驻留缓存泄漏修复（PR #5993）

针对多卡 `--replicas` 池化部署启用 `--idle-unload` 空闲自动卸载时的两处资源生命周期缺陷提交修复：清除全部副本卸载后仍残留在 `Router.active` 中的 `primary` 句柄（避免后续请求误驱逐其他健康共存模型），并联动驱逐 `ModelCache` 中已停靠的池副本以彻底释放主机内存。
