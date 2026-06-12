---
name: am-daydayup
description: 每日知识推送系统。从 ima 知识库自动抽取知识点，按可配置策略（随机、科目轮换、遗忘曲线、混合模式）每日推送到微信小程序。支持自然语言定制全部参数。触发词：每日推送、知识推送、每日学习、知识点推送、daydayup、天天向上、daily knowledge。
agent_created: true
---

# /am-daydayup — 每日知识推送

从 ima 知识库抽取知识点，按策略每日推送到 WorkBuddy 微信小程序。所有参数支持自然语言修改，无需手动编辑配置。

## 触发

```
「每天推送5条，用遗忘曲线」
「今天的推送改成只看会计和审计」
「手动触发一次」
「查看学习统计」
「会计的研发支出我已经会了，不用推了」
「从今天开始只推会计专题十一，加上专题十二」
```

## 配置流程（首次或切换知识库时）

1. 用 `mcp__ima-mcp__get_knowledge_base_list` 获取知识库列表
2. 让用户选择知识库，确认数量、时间、策略
3. 在 `.workbuddy/daily-knowledge/` 创建 `config.json`（模板：`assets/config-template.json`）
4. 用 `automation_update` 创建每日定时任务，scheduleType="recurring"，prompt 内容取自 `references/automation-prompt.md`
5. 告知用户：推送时间、需在微信小程序开启「产物回传到小程序」

## 日常自动化（定时触发，详见 references/automation-prompt.md）

读取 config → 读取 history → 从 ima 获取知识列表 → 按策略选取 → 获取详情 → 生成 HTML → deliver_attachments 推送 → 更新 history

## 手动触发

「手动触发」「现在推一次」→ 立即执行上述自动化流程

## 参数修改规则

所有参数通过自然语言修改，系统更新 config.json。关键映射：

| 指令 | 效果 |
|------|------|
| 「每天推N条」 | daily_count |
| 「换成XX模式」 | strategy.mode |
| 「只看/不要XX科目」 | subject_filters |
| 「改成XX点推送」 | schedule.time + 更新自动化 |
| 「用XX知识库」 | knowledge_base.id |

## 遗忘曲线确认（强制）

**当用户发推送配置指令且未提任何策略关键词时，必须先确认是否叠加遗忘曲线。**

策略关键词：遗忘曲线、艾宾浩斯、混合模式、科目轮换、随机。

确认话术：`已更新。要不要叠上遗忘曲线？按第1/2/4/7/15/30天自动安排复习。还是保持当前策略？`

跳过：用户已提策略关键词 / 指令仅涉及时间 / 手动触发或查询类 / 同轮刚拒绝过。

## 已掌握标记

```
「XX知识点我已经会了，不用推了」→ 匹配并标记 mastered，排除推送
「XX重新加入推送」→ 取消 mastered
```

匹配逻辑：模糊匹配 title 和 introduction 中的关键词。更新 history.items[].mastered 和 config.mastered_items。

## 动态范围

三种模式，config.scope_mode.mode 控制：

- **all**（默认）：全量
- **whitelist**：「只看会计基础资产和长投」→ 仅匹配 include_chapters
- **cumulative**：「从今天开始只推会计专题十一」→ 开启累加模式；「加上专题十二」「加审计专题四」→ 自动追加到 cumulative_increment，范围渐进增宽

## 推送渠道

HTML 报告 → `deliver_attachments` → WorkBuddy 微信小程序。用户需开启「产物回传到小程序」。

## 文件结构

```
.workbuddy/daily-knowledge/
├── config.json     # 所有参数，自然语言修改
├── history.json    # 学习记录、复习调度、已掌握标记
└── reports/        # 每日 HTML 报告
```

## 依赖

- ima-mcp 连接器（获取知识库内容）
- deliver_attachments（推送到微信小程序）
- automation_update（定时自动化）

## MCP 工具调用

工具调用前用 ToolSearch 加载定义，用 DeferExecuteTool 执行。所有日期使用 Asia/Shanghai 时区。
