# Fitness Tracker para Obsidian

**Idioma:** [English](README.md) | [Русский](README.ru.md) | [Español](README.es.md) | [简体中文](README.zh-CN.md)

> **MVP de prueba sin publicar en `feature/mvp-v0.1`.** Pendiente de pruebas reales en Obsidian. Utiliza una bóveda de pruebas.

Fitness Tracker es un plugin local de entrenamiento para Obsidian. Los programas, las fichas de ejercicios y los resultados de cada sesión se guardan en archivos Markdown dentro de carpetas elegidas por el usuario. No se conecta a ninguna API ni chat de IA.

## Funciones del MVP

- **Entrenamientos:** programa y día seleccionables; bloques obligatorios y opcionales; dos botones cuadrados para completar el plan con un clic o explicar cambios.
- **Programas:** editor de días, bloques, ejercicios y objetivos. Las modificaciones crean revisiones nuevas.
- **Historial:** un archivo Markdown por sesión, con copia del plan original; se preservan los comentarios manuales.
- **Progreso:** estadísticas por estado, diario desplegable y tabla `.base` para Obsidian Bases / Bases Chart Views.
- **Ejercicios:** fichas editables; las ilustraciones se añadirán más adelante.
- **IA externa:** paquetes ZIP localizados, importación de Markdown con validación y confirmación. Ninguna conexión automática.
- **Contexto para IA:** seis campos opcionales y consentimiento independiente para cada exportación de salud.
- **Idiomas:** English, Español, Русский, 简体中文. Claves y nombres de archivo siempre en inglés.

## Instalación de pruebas

Descarga `fitness-tracker-test-build` de un [GitHub Actions](https://github.com/bratietokone/FitnessTracker4Obsidian/actions) exitoso de `feature/mvp-v0.1`. Copia `main.js`, `manifest.json` y `styles.css` en `<Vault>/.obsidian/plugins/fitness-tracker/`. Recarga los plugins de comunidad y activa Fitness Tracker.

Primero crea un programa en **Programas**; luego regístralo en **Entrenamientos**. También puedes importar un `program.md` desde **Trabajo con IA**.

## Limitaciones

La selección de días es manual, sin calendario 2/2 automático. No se incluyen imágenes terminadas ni mediciones por serie. Una marca de completado no equivale a una medición de repeticiones o peso. Bases Chart Views es opcional y se instala por separado.

Consulta la [lista de pruebas](docs/mvp-testing.md). El mantenedor debe verificar la compilación localmente antes de combinar el PR o aprobar una publicación. Sin versiones automáticas; licencia pendiente.
