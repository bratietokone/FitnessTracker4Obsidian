# Fitness Tracker para Obsidian

**Idioma:** [English](README.md) | [Русский](README.ru.md) | [Español](README.es.md) | [简体中文](README.zh-CN.md)

> **MVP sin publicar en una rama de desarrollo.** La rama main contiene la estructura inicial.

Fitness Tracker es un plugin local para crear programas Markdown, registrar cada sesión en su propio archivo y preparar paquetes para usar con cualquier IA externa, sin chat integrado ni API.

El MVP incluye editor de programas, registro de resultados, ciclos de calendario, historial básico e intercambio con IA externa. Las métricas detalladas y la integración con Bases siguen pendientes. Prueba las compilaciones en una bóveda separada.

## Desarrollo

Consulta la [arquitectura](docs/architecture.md) y el [plan](docs/development-plan.md) (documentos técnicos en inglés). Para compilar: `npm ci && npm run validate && npm run typecheck && npm run lint && npm run build && npm test`.

No se publicará ninguna versión sin aprobación expresa. Los datos de salud serán opcionales y requerirán permiso por cada exportación a IA. Mantenedor: bratietokone. Licencia: [MIT](LICENSE).
