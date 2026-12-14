# Fitness Tracker for Obsidian

**语言：** [English](README.md) | [Русский](README.ru.md) | [Español](README.es.md) | [简体中文](README.zh-CN.md)

> **开发分支中的未发布 MVP。** main 分支仍为初始框架。

Fitness Tracker 支持本地 Markdown 训练计划、通过两个按钮记录训练结果、为每次训练保存独立的 Markdown 文件，以及为任何外部 AI 生成资料包；不内置聊天或 AI API。

MVP 已包含训练计划编辑、训练结果记录、日历周期、基础历史记录和外部 AI 交换。详细指标和 Bases 集成仍待开发。请在独立测试仓库中验证构建。

## 开发

请参阅 [架构](docs/architecture.md) 和 [开发计划](docs/development-plan.md)（英文技术文档）。构建命令：`npm ci && npm run validate && npm run typecheck && npm run lint && npm run build && npm test`。

发布必须另行批准。健康信息是可选内容，每次 AI 导出都需要单独同意。维护者：bratietokone。许可证：[MIT](LICENSE)。
