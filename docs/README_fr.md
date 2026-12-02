# oh-my-antigravity (OmA)

[![Version](https://img.shields.io/badge/version-0.9.2--agy.1-0d8a83)](https://github.com/sibero80/oh-my-antigravity/releases/tag/v0.9.2-agy.1)
[![Checks](https://img.shields.io/github/actions/workflow/status/sibero80/oh-my-antigravity/version-check.yml?branch=agy-native&label=checks)](https://github.com/sibero80/oh-my-antigravity/actions/workflows/version-check.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](../LICENSE)

[English](../README.md) | [한국어](./README_ko.md) | [日本語](./README_ja.md) | **Français** | [中文](./README_zh.md) | [Español](./README_es.md)

Plugin natif pour Antigravity CLI (`agy`) qui transforme la session en un workflow d'ingénierie structuré et piloté par les rôles : 14 agents spécialistes, 56 skills, un état partagé en fichiers, une porte d'approbation explicite et une clôture adossée à la vérification.

> [!NOTE]
> Cette page est un résumé traduit. La référence faisant autorité et toujours à jour est le [README anglais](../README.md) : les tableaux complets de commandes, de hooks, de migration et de dépannage s'y trouvent.

C'est un fork de [oh-my-antigravity](https://github.com/Joonghyun-Lee-Frieren/oh-my-antigravity) basé sur la version upstream **v0.9.2**. Upstream est passé à la ligne v1.x avec une autre conception du workflow ; cette branche conserve le contrat 0.9.2.

## Installation

Nécessite **Antigravity CLI 1.5.21+** (`agy --version`) et **Node.js 20+** (le hook learn tourne sur Node ; sans lui le hook échoue en ouvert et seul le rappel est perdu).

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity
```

Pour épingler la branche et ne pas suivre un futur changement de branche par défaut, utilisez l'URL d'arborescence :

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity/tree/agy-native
```

Vérifiez le chargement :

```bash
agy plugin list
# - oma (enabled, 0.9.2-agy.1)
#     Components: 56 skills, 14 agents, 1 rule, 1 hook
```

Si vous aviez importé l'extension Gemini CLI, supprimez-la d'abord pour éviter un double chargement des skills et des agents :

```bash
agy plugin uninstall oh-my-antigravity
```

Ouvrez une session et lancez :

```text
/oma-status
/oma-team-assemble "Ajoute un endpoint de health et vérifie-le avec des tests"
```

L'assemblage d'équipe s'arrête à sa porte d'approbation avant toute exécution autonome. Pour une livraison sans supervision :

```text
/oma-goal "Implémente le changement demandé, mets à jour les tests et vérifie les critères d'acceptation"
```

Pour mettre à jour, relancez l'installation ; `agy plugin list` doit afficher une seule entrée `oma`. Désactivez ou retirez-le avec `agy plugin disable oma` / `agy plugin uninstall oma`.

## Nouveautés de 0.9.2-agy.1

- **Plugin agy natif** : `plugin.json` et `hooks.json` à la racine, donc `agy plugin install` charge OmA comme plugin de première classe (56 skills, 14 agents, 1 hook, 1 règle).
- **Les commandes sont des skills** : chaque `/oma:x` devient `/oma-x`, généré depuis `protocols/oma/*.toml` par `npm run build:skills`. Rien n'est perdu.
- **Des règles, pas un contexte racine** : le contexte toujours actif est généré dans `rules/oma-core.md` et chargé une seule fois, dans le budget de règles d'agy.
- **Hooks sur les événements natifs** : le learn-signal tourne sur `PreInvocation` avec un message non bloquant. Le routeur `BeforeModel` est retiré.
- **Des tiers, pas des IDs de modèle** : aucun ID de modèle n'est figé ; les lanes utilisent `pro` / `flash` / `inherit`.

## En bref

| Élément | Résumé |
| --- | --- |
| Modèle de livraison | Plugin natif Antigravity CLI (`plugin.json` + `hooks.json`) ; `gemini-extension.json` reste un marqueur hérité |
| Briques principales | `rules/`, `agents/`, `skills/`, `protocols/`, `context/`, `hooks/` |
| Cas d'usage | Tâches d'implémentation complexes nécessitant des boucles planifier -> exécuter -> relire |
| Surface de contrôle | Skills `/oma-*` (45 commandes migrées) + 11 skills conservées (dont `oma-plan`) + délégation native aux subagents |
| Stratégie de modèle | `/oma-model` ne fait que conseiller : le tier `pro` suggère le rôle Planner et `flash` le rôle Executor de l'Orchestrator natif ; le modèle réel est résolu par `/model` |

## Modèles et effort sont natifs

- Le modèle et l'effort appartiennent à l'Orchestrator natif, pas à OmA. `/oma-model` et `/oma-reasoning` projettent l'intention d'OmA sur ces réglages et signalent les écarts.
- Niveaux d'effort valides : `low`, `medium`, `high`, `xhigh`, `max`. Tous les modèles n'exposent pas tous les niveaux.
- `/effort` et `--effort` ne règlent pas l'Orchestrator : son effort se fixe par rôle dans `/model`.
- agy n'a pas d'effort par agent ; les overrides par coéquipier d'OmA décrivent donc une posture, pas un réglage runtime.

## Renommage des commandes

Le seul changement de nom volontaire est `/oma:<nom>` -> `/oma-<nom>`, car les skills agy s'invoquent avec une barre oblique. `.omg/`, les agents `oma-*`, les variables `OMG_*` et les schémas d'état sous `.omg/state/` ne changent pas.

Les skills conservées gardent leur nom : `/plan`, `/oma-plan`, `/execute`, `/prd`, `/ralplan`, `/research`, `/deep-dive`, `/blueprint`, `/ultragoal`, `/context-optimize`, `/learn`. `plan` et `learn` existent aussi comme commandes natives agy ; le natif l'emporte quand on tape le nom seul, donc utilisez `/oma-plan` et `/oma-learn` pour le comportement OmA.

## Documentation

- [Installation](./guide/installation.md)
- [Ingénierie du contexte](./guide/context-engineering.md)
- [Assemblage d'équipe d'agents](./guide/agent-team-assembly.md)
- [Gestion de la mémoire](./guide/memory-management.md)
- [Ingénierie des hooks](./guide/hook-engineering.md)
- [Exécution headless](./guide/headless.md)
- [Constats de la phase 0 agy](./specs/agy-findings.md)
- [Historique](./history.md)

## Licence

MIT
