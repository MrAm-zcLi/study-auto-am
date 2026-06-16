# 知识库索引构建手册（kb-index-builder）

本手册描述 `kb-index.json` 的完整 schema、构建流程、更新策略和失败处理。是 `daydayup-am` 概念族归集能力的"基础设施"。

---

## 一、kb-index.json 完整 Schema

```json
{
  "_schema": "3.1",
  "knowledge_base_id": "7471379125380831",
  "kb_files_signature": "sha256:abc123...",

  "primary_source_identification": {
    "session_id": "2026-06-14-1855",
    "user_query": "会计金融工具",
    "anchor_a_subject": "会计",
    "anchor_b_topic": "金融工具",
    "scoring_model_version": "v3.1",
    "candidates": [
      {
        "rank": 1,
        "file_id": "pdf_xxx",
        "file_name": "26年-综合《打好基础·恒重篇》-（试卷一）-会计篇--背诵清单.pdf",
        "total_score": 94.5,
        "score_breakdown": {
          "title_semantic": 90,
          "concept_co_occurrence": 100,
          "content_relevance": 95,
          "file_structure": 95
        },
        "selected": true,
        "selection_reason": "标题含'会计篇'锚定学科A+introduction含'金融负债和权益工具'锚定专题B+文件结构标识'恒重篇·背诵清单'"
      },
      {
        "rank": 2,
        "file_id": "pdf_yyy",
        "file_name": "100记_04_试卷一模块4_复核财务信息审计项目.pdf",
        "total_score": 54.5,
        "selected": false,
        "rejected_reason": "R1 学科一致性失败 — 主资料学科为审计，'金融工具'在审计视角下被引用"
      }
    ],
    "resolved_at": "2026-06-14T18:55:00+08:00",
    "ttl_scope": "current_push_session"
  },

  "primary_sources_registry": {
    "pdf_xxx": {
      "file_name": "26年-综合《打好基础·恒重篇》-（试卷一）-会计篇--背诵清单.pdf",
      "structure_schema": {
        "type": "cpa_topic_based",
        "level_1_label": "专题",
        "level_2_label": "考点",
        "level_1_count_estimated": 30,
        "level_2_avg_count": 5,
        "detection_confidence": 0.88,
        "detected_at": "2026-06-14T18:15:00+08:00"
      },
      "identified_topics": [
        {
          "topic_id": "topic_11",
          "topic_label": "专题十一",
          "topic_name": "基础资产",
          "subtopic_keywords": ["研发支出", "固定资产", "无形资产", "存货", "投资性房地产", "非货币性资产交换"],
          "anchor_position": "P12-P28",
          "introduction_excerpt": "本专题涵盖企业持有主要资产的会计处理..."
        }
      ]
    }
  },

  "concept_clusters": {
    "cluster_会计基础资产": {
      "user_utterance": "会计基础资产",
      "primary_source_id": "pdf_xxx",
      "primary_source_topic_id": "topic_11",
      "subtopic_keywords": ["研发支出", "固定资产", "无形资产", "存货", "投资性房地产", "非货币性资产交换"],
      "cross_file_hits": [
        {
          "file_id": "pdf_yyy",
          "file_name": "26年-综合《打好基础·恒重篇》-审计篇-背诵清单.pdf",
          "matched_subtopics": ["固定资产"],
          "relevance_score": 0.65,
          "expansion_passed_rules": ["R1", "R2", "R3"]
        }
      ],
      "expansion_rejections": [
        {
          "file_id": "pdf_zzz",
          "file_name": "...",
          "reason": "R2_not_anchored",
          "reason_detail": "命中的'商誉减值'无法映射回主资料'基础资产'专题"
        }
      ],
      "fallback_used": false,
      "last_resolved_at": "2026-06-14T18:15:00+08:00",
      "resolution_session": "2026-06-14-1815"
    }
  },

  "topic_overrides": {
    "会计基础资产": {
      "include_subtopics": [],
      "exclude_subtopics": ["非货币性资产交换"],
      "cluster_snapshot_id": "cluster_会计基础资产",
      "last_modified": "2026-06-14T18:20:00+08:00"
    }
  },

  "failed_identification_log": [
    {
      "file_id": "pdf_aaa",
      "file_name": "...",
      "failed_at": "2026-06-13T...",
      "reason": "no_toc_found",
      "fallback_mode": "file_local_subheading_only",
      "consecutive_failure_count": 1
    }
  ],

  "unindexable_files": [],

  "structure_detection_config": {
    "confidence_threshold": 0.6,
    "max_consecutive_failures": 2,
    "retry_interval_days": 7
  },

  "expansion_config": {
    "max_expansion_depth": 2,
    "rules": {
      "R1_subject_consistency": true,
      "R2_primary_structure_anchoring": true,
      "R3_depth_limit": 2
    }
  },

  "build_history": {
    "last_full_build": "2026-06-14T18:15:00+08:00",
    "last_incremental_update": "2026-06-14T18:15:00+08:00",
    "build_count": 1,
    "update_count": 0
  }
}
```

---

## 二、构建流程

### 2.1 首次全量构建（kb-index.json 不存在时触发）

1. `get_knowledge_list(knowledge_base_id, limit=200)` 拉全量文件
2. 计算 `kb_files_signature` = sha256(按 file_id 排序后拼接)
3. 对**每个文件**执行"轻量结构探测"（fetch 前 500 字，识别骨架类型）
4. 对每个文件写 `primary_sources_registry[file_id]`（含 structure_schema 和 identified_topics）
5. 写 `build_history.last_full_build = now()`
6. 写 `structure_detection_config` 和 `expansion_config` 默认值

### 2.2 增量更新（每次推送流程中触发）

仅在以下情况执行：
- 检测到新增文件（KB 文件列表 vs 上次签名）
- 检测到文件 mtime 变化（ima 返回的 update_ts 字段）
- 用户显式说"重建索引"或"刷新"

增量更新流程：
1. 拉取最新 KB 文件列表
2. 计算新 `kb_files_signature`
3. 对比旧签名：
   - 新增文件 → 走 2.1 第 3-4 步（只处理新文件）
   - 删除文件 → 从 `primary_sources_registry` 移除
   - 变更文件 → 重新做轻量结构探测
4. 对所有 `concept_clusters.cluster_snapshot` 中 `kb_files_signature` 与新签名不一致的 → 标记 `pending_re_resolution: true`
5. 推送流程遇到 `pending_re_resolution` 的 cluster → 触发 3.3 步"询问用户"

---

## 三、主资料打分模型（v3.1 固化）

**核心思想**：用四维加权打分替代单维度字符串匹配，避免"introduction 命中就选"的错误。

### 3.0.1 双锚定过滤（前置门）

```
对每个候选文件：
  A_命中 = (标题 含 学科关键词) OR (introduction 含 学科关键词)
  B_命中 = (introduction 含 用户表述关键词) OR (introduction 含 近义词)
  if not (A_命中 AND B_命中): 淘汰
```

### 3.0.2 四维打分

```
总分 = 标题语义分 × 0.40
     + 概念共现分 × 0.35
     + 内容相关性分 × 0.15
     + 文件结构分 × 0.10
```

| 维度 | 计算细则 |
|------|---------|
| **标题语义分** | 含学科关键词=90；含学科+品牌（"恒重""背诵清单"）=95；仅边角相关=50-70 |
| **概念共现分** | 学科A+专题B 共现=100；仅专题词=60-80；仅边角词=30-50 |
| **内容相关性分** | 专题级内容=90-95；表格中提及=50-70；索引/目录=20-40 |
| **文件结构分** | "恒重篇·背诵清单"=95；"彩云"/"定心丸"/"100记"=70；普通=50 |

### 3.0.3 置信度分流

```
最高分 > 70:    直接用，记录证据链
最高分 40-70:   展示 Top 3 候选让用户确认
最高分 < 40:    询问用户"请明确指出主资料是哪个文件"
```

### 3.0.4 为什么不写死、为什么不惯性

- 用户的"知识点范围名称"每次可能是不同语境下的
- **不写死**到 config；不写 default_primary_source
- **不惯性**：每次推送都重新 `search_knowledge` + 重新打分；哪怕同一用户连续说"会计·金融工具"两次，**也必须重新打分**（防止主资料漂移导致归集污染）
- 临时主资料写进 `kb-index.json`（带 `session_id` 和 ttl），**仅本轮推送流程内有效**

### 3.1 骨架类型分类

| 类型 | 触发模式 | 适配资料 |
|------|---------|---------|
| `cpa_topic_based` | 含"专题X"（X 为中文数字或阿拉伯数字，1-50） | CPA 恒重篇、冲刺背诵版 |
| `recitation_list` | 含"第X章"+"知识点"模式 | 各种背诵清单 |
| `cai_yun` | 含"彩云笔记"或"彩云" | 彩云笔记系列 |
| `ding_xin_wan` | 含"定心丸" | 定心丸系列 |
| `mixed` | 同时含 2 种以上模式 | 综合类资料 |
| `unstructured` | 无任何模式 | 散文式资料 |

### 3.2 识别置信度计算

```
confidence = (命中的模式数 × 0.2) + (能解释全文比例 × 0.5) + (子主题抽取成功率 × 0.3)
```

- `≥ 0.6` → 识别成功
- `0.3-0.6` → 识别部分成功，仅本文件内归集
- `< 0.3` → 识别失败，启用失败兜底

### 3.3 子主题关键词抽取规则

| 骨架类型 | 抽取方法 |
|---------|---------|
| `cpa_topic_based` | 抓"专题X"作为 topic，下方 H2/H3 标题作为 subtopic_keywords |
| `recitation_list` | 抓"第X章"作为 topic，"考点Y"作为 subtopic |
| `cai_yun` | 抓"考点X"作为 subtopic，按出现顺序归组 |
| `ding_xin_wan` | 抓题号（如"题1""题2"）对应的考点名 |
| `mixed` | 按出现频次最高的骨架类型处理 |
| `unstructured` | 仅取最近 5 个 H2/H3 标题 |

抽取后做关键词归一化（去"会计""审计"等学科前缀、去"考点""专题"等结构词）。

---

## 四、概念族归集算法（含三规则蔓延校验）

```
function concept_cluster_resolution(user_utterance, kb_index):
    # Step 1: 检查复用
    snapshot = kb_index.topic_overrides[user_utterance]
    if snapshot and snapshot.cluster_snapshot:
        if snapshot.cluster_snapshot.kb_files_signature == current_kb_signature:
            return snapshot.cluster_snapshot.cluster  # 直接复用
    
    # Step 2: 主资料按需识别
    primary_source = identify_primary_source(user_utterance)
    primary_topic = anchor_to_primary_source_topic(user_utterance, primary_source)
    
    if not primary_source.structure_schema or primary_source.structure_schema.confidence < 0.3:
        return fallback_mode(primary_source)  # 失败兜底
    
    # Step 3: 抽出子主题关键词
    subtopic_keywords = primary_topic.subtopic_keywords
    
    # Step 4: 跨文件扩展（带三规则校验）
    cross_file_hits = []
    expansion_rejections = []
    for file in other_files_in_kb:
        if file.id == primary_source.id: continue
        candidates = search_with_keywords(file, subtopic_keywords)
        for candidate in candidates:
            # R1 学科一致性
            if not subject_consistent(candidate, user_utterance):
                expansion_rejections.append({file, "R1_subject_inconsistent"})
                continue
            # R2 主资料元结构校验
            if not can_anchor_to_primary(candidate, primary_source):
                expansion_rejections.append({file, "R2_not_anchored"})
                continue
            # R3 深度限制
            sub_hits = expand_subtopics(candidate, depth=1)
            for sub in sub_hits:
                if not subject_consistent(sub, user_utterance):
                    continue
                if not can_anchor_to_primary(sub, primary_source):
                    continue
                cross_file_hits.append({file, sub, depth=1})
    
    # Step 5: 写回 kb-index.json
    cluster = {
        user_utterance,
        primary_source_id,
        primary_topic,
        subtopic_keywords,
        cross_file_hits,
        expansion_rejections,
        fallback_used: false,
        kb_files_signature: current_kb_signature,
        last_resolved_at: now()
    }
    save_cluster(cluster)
    return cluster
```

---

## 五、失败兜底（F1-F5 规则）

### F1 失败不静默
元结构识别失败必须显式告知用户，**绝不"假装成功"**。

### F2 失败不蔓延
失败模式下：
- 跨文件搜索**完全禁用**
- 子主题仅从主资料文件内 H2/H3 抽取
- 推送报告里**明确写"本次未做跨文件归集"**

### F3 失败可恢复
失败状态可被以下事件触发重试：
- 用户说"重建索引"
- 主资料文件 mtime 变化
- 主资料 OCR 状态从 `MEDIA_PARSE_ERROR` 变为 `MEDIA_PARSE_SUCCESS`
- KB 新增资料
- 距离上次失败超过 7 天

### F4 失败可手动覆盖
用户明确说"忽略结构识别失败，强行扩展" → 才允许开启跨文件搜索。
但 R1 学科一致性仍生效（无 R2 主资料骨架可校验时退化为"学科兜底"）。

### F5 失败有上限
同一文件连续失败 ≥ `structure_detection_config.max_consecutive_failures`（默认 2）→
- 加入 `unindexable_files` 列表
- 不再参与自动主资料识别
- 用户说"重建索引"时可手动解除标记

---

## 六、调用时机总览

| 时机 | 触发动作 | 范围 |
|------|---------|------|
| 首次配置知识库 | 全量构建 kb-index.json | 全量 |
| 用户说"重建索引""刷新" | 全量重建 | 全量 |
| KB 文件列表有变（推送时自动检测） | 增量更新 | 仅变化文件 |
| 文件 mtime 变化 | 增量更新 | 仅该文件 |
| OCR 状态变化 | 重试结构识别 | 仅该文件 |
| 推送中遇到未索引文件 | 增量补 | 仅该文件 |
| 距上次失败 ≥ 7 天 | 自动重试 | 仅失败文件 |

---

## 七、性能与限制

- 单次 `get_knowledge_list` limit=200（超过分页）
- `fetch_media_content` 仅取前 3000 字用于结构识别
- 跨文件搜索每次最多 20 个候选文件
- 链式扩展深度 ≤ 2
- 索引文件大小预计 < 500KB（KB 内 50-100 文件时）

---

## 八、与 automation-prompt.md 的关系

| 自动化步骤 | 本手册对应章节 |
|----------|--------------|
| 第3步 | 2.1 / 2.2 构建流程 |
| 第3.3步 | 一、kb_files_signature 计算 |
| 第3.4步 | 三、主资料元结构识别 |
| 第3.5步 | 三、识别方法 |
| 第3.6步 | 四、概念族归集算法 |
| 第3.7步 | 一、schema 写回 |

---

## 九、维护建议

- 每次推送结束后检查 `failed_identification_log` 长度，> 5 时提示用户考虑"重建索引"
- `unindexable_files` 长度 > KB 文件总数的 20% 时告警
- `cluster_snapshot` 与当前 KB 签名不匹配率 > 30% 时建议全量重建
