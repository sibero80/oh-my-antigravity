# oh-my-antigravity (OmA)

[![Version](https://img.shields.io/badge/version-0.9.2--agy.2-0d8a83)](https://github.com/sibero80/oh-my-antigravity/releases/tag/v0.9.2-agy.2)
[![Checks](https://img.shields.io/github/actions/workflow/status/sibero80/oh-my-antigravity/version-check.yml?branch=agy-native&label=checks)](https://github.com/sibero80/oh-my-antigravity/actions/workflows/version-check.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](../LICENSE)

[English](../README.md) | [한국어](./README_ko.md) | [日本語](./README_ja.md) | [Français](./README_fr.md) | [中文](./README_zh.md) | **Español**

Complemento nativo de Antigravity CLI (`agy`) que convierte la sesión en un flujo de ingeniería estructurado y orientado por roles: 14 agentes especialistas, 56 skills, estado compartido en archivos, una puerta de aprobación explícita y cierre respaldado por verificación.

> [!NOTE]
> Esta página es un resumen traducido. La referencia autoritativa y siempre actualizada es el [README en inglés](../README.md): allí están las tablas completas de comandos, hooks, migración y solución de problemas.

Este es un fork de [oh-my-antigravity](https://github.com/Joonghyun-Lee-Frieren/oh-my-antigravity) basado en la versión upstream **v0.9.2**. Upstream avanzó a la línea v1.x con otro diseño de workflow; esta rama conserva el contrato de 0.9.2.

## Instalación

Requiere **Antigravity CLI 1.5.21+** (`agy --version`) y **Node.js 20+** (el hook de learn corre sobre Node; sin él el hook falla en abierto y solo se pierde el aviso).

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity
```

Para fijar la rama y no seguir un futuro cambio de rama por defecto, usa la URL de árbol:

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity/tree/agy-native
```

Confirma que se cargó:

```bash
agy plugin list
# - oma (enabled, 0.9.2-agy.2)
#     Components: 56 skills, 14 agents, 1 rule, 1 hook
```

Si antes importaste la extensión de Gemini CLI, elimínala primero para que skills y agentes no se carguen dos veces:

```bash
agy plugin uninstall oh-my-antigravity
```

Abre una sesión y ejecuta:

```text
/oma-status
/oma-team-assemble "Añade un endpoint de health y verifícalo con tests"
```

El ensamblado de equipo se detiene en su puerta de aprobación antes de cualquier ejecución autónoma. Para entrega sin supervisión:

```text
/oma-goal "Implementa el cambio pedido, actualiza los tests y verifica los criterios de aceptación"
```

Para actualizar, vuelve a ejecutar la instalación; `agy plugin list` debe mostrar una sola entrada `oma`. Desactívalo o elimínalo con `agy plugin disable oma` / `agy plugin uninstall oma`.

## Novedades de 0.9.2-agy.2

- **Plugin nativo de agy**: `plugin.json` y `hooks.json` en la raíz, así que `agy plugin install` carga OmA como plugin de primera clase (56 skills, 14 agentes, 1 hook, 1 regla).
- **Los comandos son skills**: cada `/oma:x` pasó a `/oma-x`, generado desde `protocols/oma/*.toml` por `npm run build:skills`. No se pierde nada.
- **Reglas, no contexto raíz**: el contexto siempre activo se genera en `rules/oma-core.md` y se carga una vez, dentro del presupuesto de reglas de agy.
- **Hooks sobre eventos nativos**: el learn-signal corre en `PreInvocation` con un mensaje no bloqueante. El router `BeforeModel` queda retirado.
- **Tiers, no IDs de modelo**: ningún ID de modelo está fijado; los lanes usan `pro` / `flash` / `inherit`.

## De un vistazo

| Elemento | Resumen |
| --- | --- |
| Modelo de entrega | Plugin nativo de Antigravity CLI (`plugin.json` + `hooks.json`); `gemini-extension.json` queda como marcador legado |
| Bloques principales | `rules/`, `agents/`, `skills/`, `protocols/`, `context/`, `hooks/` |
| Caso de uso | Tareas de implementación complejas que necesitan bucles planificar -> ejecutar -> revisar |
| Superficie de control | Skills con prefijo `/oma-*` (45 comandos migrados) + 11 skills retenidas (incluye `oma-plan`) + delegación nativa a subagentes |
| Estrategia de modelo | `/oma-model` solo aconseja: el tier `pro` sugiere el rol Planner y `flash` el rol Executor del Orchestrator nativo; el modelo real lo resuelve `/model` |

## Modelos y esfuerzo son nativos

- El modelo y el esfuerzo los decide el Orchestrator nativo, no OmA. `/oma-model` y `/oma-reasoning` mapean la intención de OmA sobre esos ajustes y reportan desviaciones.
- Niveles de esfuerzo válidos: `low`, `medium`, `high`, `xhigh`, `max`. No todos los modelos exponen todos.
- `/effort` y `--effort` no ajustan el Orchestrator: su esfuerzo se fija por rol dentro de `/model`.
- agy no tiene esfuerzo por agente, así que los overrides por teammate de OmA son postura declarada, no configuración de runtime.

## Renombrado de comandos

El único cambio intencional de nombre es `/oma:<nombre>` -> `/oma-<nombre>`, porque las skills de agy se invocan con barra. `.omg/`, los agentes `oma-*`, las variables `OMG_*` y los esquemas de estado bajo `.omg/state/` no cambian.

Las skills retenidas conservan su nombre: `/plan`, `/oma-plan`, `/execute`, `/prd`, `/ralplan`, `/research`, `/deep-dive`, `/blueprint`, `/ultragoal`, `/context-optimize`, `/learn`. `plan` y `learn` también existen como comandos nativos de agy; el nativo gana al escribirlos solos, así que usa `/oma-plan` y `/oma-learn` cuando quieras el comportamiento de OmA.

## Documentación

- [Instalación](./guide/installation.md)
- [Ingeniería de contexto](./guide/context-engineering.md)
- [Ensamblaje de equipo de agentes](./guide/agent-team-assembly.md)
- [Gestión de memoria](./guide/memory-management.md)
- [Ingeniería de hooks](./guide/hook-engineering.md)
- [Ejecución headless](./guide/headless.md)
- [Hallazgos de la fase 0 de agy](./specs/agy-findings.md)
- [Historial](./history.md)

## Licencia

MIT
