# Fitness Tracker for Obsidian

**语言：** [English](README.md) | [Русский](README.ru.md) | [Español](README.es.md) | [简体中文](README.zh-CN.md)

> **未发布的开发框架。** 目前尚不能记录训练。

Fitness Tracker 计划支持本地 Markdown 训练计划、通过两个按钮记录训练结果、为每次训练保存独立的 Markdown 文件，以及为任何外部 AI 生成资料包；不内置聊天或 AI API。

训练编辑器、历史记录、Bases 图表及四种语言支持均属于未来功能，**尚未实现**。

## 开发

请参阅 [架构](docs/architecture.md) 和 [开发计划](docs/development-plan.md)（英文技术文档）。构建命令：`npm ci && npm run validate && npm run typecheck && npm run lint && npm run build && npm test`。

发布必须另行批准。健康信息是可选内容，每次 AI 导出都需要单独同意。维护者：bratietokone。许可证：[MIT](LICENSE)。
