---
name: dudu-kaoshibao-am
description: >-
  从考试宝(kaoshibao.com)在线考试页面批量提取全部题目到Excel。
  处理字体反爬：逐题点击截图+OCR识别题目文字，DOM提取选项答案。
  输出5列Excel：序号、题目、选项、答案、解析。
  触发词：kaoshibao, 考试宝, 题库提取, 题目下载, 刷题导出, 真题提取, exam extraction.
license: MIT
metadata:
  author: WorkBuddy Agent
  version: 1.2.0
  created: 2026-06-12
  last_reviewed: 2026-06-13
  review_interval_days: 180
  agent_created: true
---

# /am-dudu-kaoshibao — 考试宝题库提取器

## 输出格式

5列Excel：**序号 | 题目 | 选项 | 答案 | 解析**

- 选项列：所有选项合并在一个单元格，换行分隔，如 `A.xxx\nB.xxx\nC.xxx\nD.xxx`
- 答案列：仅正确答案字母，如 `A`
- 解析列：AI解析内容

## 工作流程

1. **启动浏览器**：用 Playwright 启动可见 Chrome，打开目标页面
2. **等用户登录**：用户手动登录 → 开启背题模式 → 关闭答对自动下一题 → 告知"登录好了"
3. **逐题提取**：点击下一题 → 截图题目区域 → DOM提取选项和答案 → 保存原始数据到 JSON
4. **OCR + 导出**：OCR识别题目截图 → 清洗文本 → 组合数据 → 生成5列Excel

## 关键注意事项

- **题目用OCR，选项/答案用DOM** — 考试宝题目有自定义字体反爬，HTML中文字是乱码，必须截图+OCR；选项和答案不受影响，直接DOM提取
- **不要尝试用代码破解字体反爬** — 试过都失败，截图OCR是唯一可靠方案
- **背题模式必须开** — 否则答案不会显示在页面上
- **答对自动下一题必须关** — 否则脚本无法控制翻页
- **启动前先杀掉所有 chrome.exe** — 否则 Playwright 无法启动新实例（会挂到已有进程上导致卡死）
- **每题约1秒** — 245题约4-5分钟
