# Fitness Tracker for Obsidian

**文档语言：** [English](README.md) | [Русский](README.ru.md) | [Español](README.es.md) | [简体中文](README.zh-CN.md)

> **`feature/mvp-v0.1` 分支中的未发布测试版。** 尚未由维护者在 Obsidian 中完成测试。请使用独立测试仓库。

Fitness Tracker 是本地训练记录插件。训练计划、动作卡片和每次训练结果分别保存在用户指定目录中的 Markdown 文件里，不内置 AI 聊天或 AI API。

## MVP 测试功能

- **训练：** 选择计划与训练日；显示必做和可选部分；两个方形按钮可一键标记完成或填写偏差。
- **计划：** 可编辑训练日、部分、动作和目标；修改时创建新版本。
- **历史：** 每次训练保存独立 Markdown，附带原计划快照；更改状态时保留手写备注。
- **进度：** 完成状态统计、可折叠日志以及可供 Obsidian Bases / Bases Chart Views 使用的 `.base` 表格。
- **动作卡片：** 可创建并编辑动作说明；插图尚未打包。
- **外部 AI：** 本地多语言 ZIP、Markdown 导入验证和确认；不自动连接外部服务。
- **AI 资料：** 六个可选字段；导出健康信息需每次单独同意。
- **语言：** English、Español、Русский、简体中文。技术键名和生成文件名始终用英文。

## 测试安装

在 [GitHub Actions](https://github.com/bratietokone/FitnessTracker4Obsidian/actions) 找到 `feature/mvp-v0.1` 的成功构建并下载 `fitness-tracker-test-build`。将其中的 `main.js`、`manifest.json`、`styles.css` 复制到 `<Vault>/.obsidian/plugins/fitness-tracker/`，然后重新加载社区插件并启用。

先从**计划**中新建训练，再到**训练**中记录结果；也可以在 **AI 交换**中导入 `program.md`。

## 限制

目前只能手动选择训练日；自动 2/2 日程、插图库和逐组数值记录尚未完成。点击完成不代表实际测量次数或重量。Bases Chart Views 需单独安装。

请查看[测试清单](docs/mvp-testing.md)。合并 PR 或发布前需要 CI 通过并由维护者本地验证。无自动发布，许可证尚未确定。
