# Fitness Tracker para Obsidian

**Idioma:** [English](README.md) | [Русский](README.ru.md) | [Español](README.es.md) | [简体中文](README.zh-CN.md)

> **Versión de desarrollo sin publicar.** Todavía no registra entrenamientos.

Fitness Tracker será un plugin local para crear programas Markdown, registrar cada sesión en su propio archivo y preparar paquetes para usar con cualquier IA externa, sin chat integrado ni API.

Está previsto incluir un editor de programas, dos botones de resultado, archivos independientes para el historial, compatibilidad con Bases e interfaz en cuatro idiomas. Estas funciones aún **no están implementadas**.

## Desarrollo

Consulta la [arquitectura](docs/architecture.md) y el [plan](docs/development-plan.md) (documentos técnicos en inglés). Para compilar: `npm ci && npm run validate && npm run typecheck && npm run lint && npm run build && npm test`.

No se publicará ninguna versión sin aprobación expresa. Los datos de salud serán opcionales y requerirán permiso por cada exportación a IA. Mantenedor: bratietokone. Licencia: [MIT](LICENSE).
