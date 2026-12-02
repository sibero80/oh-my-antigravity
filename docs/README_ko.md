# oh-my-antigravity (OmA)

[![Version](https://img.shields.io/badge/version-0.9.2--agy.2-0d8a83)](https://github.com/sibero80/oh-my-antigravity/releases/tag/v0.9.2-agy.2)
[![Checks](https://img.shields.io/github/actions/workflow/status/sibero80/oh-my-antigravity/version-check.yml?branch=agy-native&label=checks)](https://github.com/sibero80/oh-my-antigravity/actions/workflows/version-check.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](../LICENSE)

[English](../README.md) | **한국어** | [日本語](./README_ja.md) | [Français](./README_fr.md) | [中文](./README_zh.md) | [Español](./README_es.md)

Antigravity CLI(`agy`)의 네이티브 플러그인입니다. 세션을 역할 중심의 구조화된 엔지니어링 워크플로우로 바꿉니다. 14개 전문 에이전트, 56개 skills, 파일 기반 공유 상태, 명시적 승인 게이트, 검증으로 뒷받침되는 완료 판정을 제공합니다.

> [!NOTE]
> 이 문서는 번역된 요약입니다. 항상 최신이고 기준이 되는 문서는 [영문 README](../README.md)이며, 전체 명령어·hooks·마이그레이션·문제 해결 표도 그쪽에 있습니다.

이 저장소는 upstream **v0.9.2**를 기반으로 한 [oh-my-antigravity](https://github.com/Joonghyun-Lee-Frieren/oh-my-antigravity)의 fork입니다. upstream은 다른 설계의 v1.x 계열로 진행했고, 이 브랜치는 0.9.2의 워크플로우 계약을 유지합니다.

## 설치

**Antigravity CLI 1.5.21+** (`agy --version`)와 **Node.js 20+**가 필요합니다. learn hook은 Node에서 실행되며, 없으면 fail-open으로 동작해 알림만 사라집니다.

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity
```

향후 기본 브랜치 변경을 따라가지 않도록 브랜치를 고정하려면 tree URL을 사용하세요.

```bash
agy plugin install https://github.com/sibero80/oh-my-antigravity/tree/agy-native
```

로드 여부를 확인합니다.

```bash
agy plugin list
# - oma (enabled, 0.9.2-agy.2)
#     Components: 56 skills, 14 agents, 1 rule, 1 hook
```

이전에 Gemini CLI 확장을 가져왔다면 skills와 agents가 두 번 로드되지 않도록 먼저 제거하세요.

```bash
agy plugin uninstall oh-my-antigravity
```

세션을 열고 실행합니다.

```text
/oma-status
/oma-team-assemble "health 엔드포인트를 추가하고 테스트로 검증해줘"
```

팀 구성은 자율 실행 전에 승인 게이트에서 멈춥니다. 무인 배달이 필요하면 다음과 같이 실행합니다.

```text
/oma-goal "요청된 변경을 구현하고 테스트를 갱신한 뒤 수용 기준을 검증해줘"
```

업데이트는 설치 명령을 다시 실행하면 됩니다. `agy plugin list`에 `oma` 항목이 하나만 보여야 합니다. 비활성화·제거는 `agy plugin disable oma` / `agy plugin uninstall oma`로 합니다.

## 0.9.2-agy.2의 변경 사항

- **agy 네이티브 플러그인**: 루트의 `plugin.json`과 `hooks.json`으로 `agy plugin install`이 OmA를 일급 플러그인으로 로드합니다(56 skills, 14 agents, 1 hook, 1 rule).
- **명령은 skills**: `/oma:x`는 모두 `/oma-x`가 되었고, `protocols/oma/*.toml`에서 `npm run build:skills`로 생성됩니다. 빠지는 기능은 없습니다.
- **루트 컨텍스트가 아닌 규칙**: 항상 켜지는 컨텍스트는 `rules/oma-core.md`로 생성되어 agy의 규칙 예산 안에서 한 번만 로드됩니다.
- **네이티브 이벤트 기반 hooks**: learn-signal은 `PreInvocation`에서 비차단 메시지로 동작합니다. `BeforeModel` 라우터는 폐기되었습니다.
- **모델 ID가 아닌 tier**: 날짜가 붙은 모델 ID는 고정하지 않고, lane은 `pro` / `flash` / `inherit`을 사용합니다.

## 한눈에 보기

| 항목 | 요약 |
| --- | --- |
| 배달 방식 | Antigravity CLI 네이티브 플러그인(`plugin.json` + `hooks.json`), `gemini-extension.json`은 레거시 마커로 유지 |
| 핵심 구성 | `rules/`, `agents/`, `skills/`, `protocols/`, `context/`, `hooks/` |
| 주요 용도 | 계획 -> 실행 -> 리뷰 루프가 필요한 복잡한 구현 작업 |
| 제어 인터페이스 | `/oma-*` 슬래시 skill(마이그레이션된 45개 명령) + 11개 유지 skill(`oma-plan` 포함) + 네이티브 subagent 위임 |
| 모델 전략 | `/oma-model`은 조언만 수행합니다. `pro` tier는 네이티브 Orchestrator의 Planner 역할, `flash` tier는 Executor 역할을 뜻하며 실제 모델은 `/model`이 결정합니다 |

## 모델과 effort는 네이티브 기능

- 모델과 effort는 OmA가 아니라 네이티브 Orchestrator가 결정합니다. `/oma-model`과 `/oma-reasoning`은 OmA의 의도를 그 설정에 대응시키고 차이를 보고합니다.
- 유효한 effort 이름은 `low`, `medium`, `high`, `xhigh`, `max`입니다. 모든 모델이 모든 단계를 제공하지는 않습니다.
- `/effort`와 `--effort`로는 Orchestrator를 조정할 수 없습니다. 역할별로 `/model` 안에서 설정합니다.
- agy에는 에이전트별 effort가 없으므로 OmA의 teammate override는 런타임 설정이 아니라 자세(posture) 지시입니다.

## 명령 이름 변경

의도된 이름 변경은 `/oma:<name>` -> `/oma-<name>` 하나뿐입니다. agy의 skill은 슬래시로 호출하기 때문입니다. `.omg/`, `oma-*` 에이전트, `OMG_*` 환경 변수, `.omg/state/` 아래 상태 스키마는 바뀌지 않았습니다.

유지 skill의 이름도 그대로입니다: `/plan`, `/oma-plan`, `/execute`, `/prd`, `/ralplan`, `/research`, `/deep-dive`, `/blueprint`, `/ultragoal`, `/context-optimize`, `/learn`. `plan`과 `learn`은 agy 네이티브 명령이기도 하며, 맨 이름으로 입력하면 네이티브가 우선합니다. OmA 동작이 필요하면 `/oma-plan`, `/oma-learn`을 사용하세요.

## 문서

- [설치 가이드](./guide/installation.md)
- [컨텍스트 엔지니어링](./guide/context-engineering.md)
- [에이전트 팀 구성](./guide/agent-team-assembly.md)
- [메모리 관리](./guide/memory-management.md)
- [훅 엔지니어링](./guide/hook-engineering.md)
- [헤드리스 실행](./guide/headless.md)
- [agy 페이즈 0 조사 결과](./specs/agy-findings.md)
- [히스토리](./history.md)

## 라이선스

MIT
