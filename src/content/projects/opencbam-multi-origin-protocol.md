---
title: "OpenCBAM 跨源零信任多智能体碳核算协议实现"
summary: "Cognizant neuro-san-studio · PR #377 (Merged) · 三独立域名源协同 · 敏感商业字节外发 0 B"
date: 2026-12-25
tags: ["Multi-Agent", "Zero-Trust", "Cross-Origin", "Protocol", "Neuro-SAN"]
role: "跨源协议架构与沙箱隔离实现"
category: "竞赛项目"
highlight: true
stratumOrder: 3
code: "PROTOCOL // OpenCBAM"
metric: "Cognizant PR #377 (Merged) · 0 B Egress"
spec: "上游仓库：cognizant-ai-lab/neuro-san-studio · PR #377 (Merged) | 隔离拓扑：3 个独立域名源（采购端 / 因子核验端 / 报告签发端） | 隐私审计：API 密钥与采购单价外发字节 = 0 B"
links:
  - label: "neuro-san-studio PR #377 (Merged) ↗"
    url: "https://github.com/cognizant-ai-lab/neuro-san-studio/pull/377"
---

## 01 / 实验背景与零信任约束

在欧盟碳边境调节机制（CBAM）跨国供应链碳核算场景中，进口商、上游原材料供应商与第三方排放核验机构分属不同信任域。传统集中式多智能体编排要求各参与方将原始物料清单（BOM）、采购单价与模型凭据上传至同一中心服务器，违背商业机密隔离要求。

本实验构建运行于三个独立域名源（Cross-Origin）上的协同智能体网络，强制满足以下硬约束：

1. **凭证零共享**：各域智能体仅持有自身受限凭据，禁止跨源传输任何 API Key 或会话 Cookie；
2. **商业敏感字段零出域**：供应商原始采购单价、配比权重与客户名单全程驻留本地浏览器上下文，外发敏感字节数严格等于 `0 B`。

## 02 / 协议桥与核验机制

系统拆分为三个物理隔离的独立部署站点，彼此仅通过受严格 Schema 约束的跨源只读消息桥通信：

- **源 A（上游供应商本地核算台）**：在客户端本地读取非公开生产台账，完成局部工序碳强度聚合，仅向外输出脱敏后的工艺类别代码与核算摘要；
- **源 B（CBAM 法定默认因子与异常审计智能体）**：基于公开欧盟过渡期排放因子库对摘要进行上下界合理性校验（偏差超限触发补充质询，但不索取原始财务单价）；
- **源 C（合规申报单签发网关）**：汇总核验签名并导出符合规范的结构化 CBAM 通信报表，核心多智能体服务定义已作为独立案例合入 `cognizant-ai-lab/neuro-san-studio` 主干（`PR #377`）。

## 03 / 一致性与边界验证

通过三组独立自动化协议一致性测试脚本对线上三个跨源节点进行端到端黑盒抓包审计：在完整走通多轮质询与碳排放报告签发流程的同时，网络层抓包确认所有跨源负载中原始单价与私有密钥泄漏量为 `0 B`，三组云端验收套件全部 `PASS`。
