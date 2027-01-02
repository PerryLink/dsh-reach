<div align="center">

# dsh-reach

**DeepSeek Harness용 멀티채널 IM 승인 및 원격 제어 브리지: 모든 워크스페이스의 승인/질문 카드를 메신저로 미러링하고 채팅에서 즉시 응답**

현재 버전 `v0.3.1` · `Frozen` · `DSH >=0.2.0-0 <0.5.0-0` · `Node ^22.19.0 || ^24.22.3 || >=26.13.1` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · **한국어** · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

> **유지보수 상태(Frozen)**: `2026-10-05`부터 신규 기능 추가가 동결되었으며 호환성 및 실제 버그 수정만 제공합니다(`0.4.1-alpha.1` 정렬 완료). 신규 구축 시 통합 후속인 `dsh-phone-inbox`를 참고하세요.

<!-- automd:compat -->
> 호환성: DSH `>=0.4.0-rc.1 <0.5.0-0`(`0.4.1-alpha.1` PTC 기본 모드 정렬) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 최근 검증 `dsh-v0.4.1-alpha.1` (2026-12-29)
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm 누적 다운로드: **12,927** (2026-09-03 ~ 2026-12-21, npm 공식 집계)
<!-- /automd:npm-downloads -->

## 배경과 포지셔닝

자리를 비운 사이 DSH 세션이 승인 카드나 질문 카드에서 멈추면 작업이 중단됩니다. `dsh-reach`는 모든 워크스페이스의 `approval/request`와 `user-questions/request`를 감지해 안정적인 `#token` 및 `P{n}` 번호로 WeChat iLink, Telegram, Feishu 및 `0.3.0` 통합 어댑터(Slack/Discord/WeCom/DingTalk)에 미러링하고, 채팅에서 `1`/`2` 또는 `/rp`, `/rq`로 바로 응답할 수 있게 합니다.

- **크로스 세션 의사결정 미러링**: GUI와 IM 간 최초 응답 우선 규칙을 유지하며 일괄 응답(`P1=1 P2=2`, `P1=Q1=2`)과 선택적 의사결정 코드 `authCode`(`:<code>`)를 지원합니다.
- **Fail-Closed 페어링 & 무차별 대입 잠금**: 기본적으로 아무도 승인되지 않으며, `allowFrom`이 비어 있을 때 로그/설정 페이지의 일회용 페어링 코드를 전송해야만 소유자로 등록됩니다(`crypto.timingSafeEqual` 상수 시간 비교 및 5회 실패 / 5분 잠금).
- **세션 콘솔 & 오픈 푸시 서비스**: `/status`, `/silent`, `/tasks`, `/enter`, `/stop` 명령어, `reach_send` 도구, `ctx.reachChannels` 레지스트리 및 선택적 루프백 전용 `POST /reach/api/push` 라우트를 제공합니다.

## 아키텍처와 데이터 흐름

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-reach-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-reach-flow-v5-light.svg">
  <img alt="dsh-reach 멀티채널 IM 승인 브리지 아키텍처" src="docs/assets/dsh-reach-flow-v5-light.svg" width="100%">
</picture>

1. **호스트 이벤트 미러링**: 비간섭 `ctx.on()`(모두 `next()` 위임)으로 승인·질문 이벤트를 수신해 `#token`과 `P{n}` 카드로 포맷합니다.
2. **인증 및 속도 제어**: 모든 인바운드 메시지에서 `allowFrom` 또는 페어링 상태(잠금 포함)와 선택적 `authCode`를 검증하며 아웃바운드는 `maxQueue`, `sendBudget`, `windowSec`, `digestSec`로 제어합니다.
3. **네이티브 회신 및 제어**: 파싱된 응답을 네이티브 pending waterfall에 반영하고 채팅 명령으로 대상 세션을 제어하며, **Settings → Plugins → IM Bridge**에서 QR 재스캔과 로그아웃을 관리합니다.

## 3분 빠른 시작

### 1. 플러그인 설치

```bash
dsh plugin --profile web add dsh-reach
```

설치 후 `cordis.patch.yml` 반영을 위해 DSH를 재시작하세요.

### 2. 채널 페어링

**Settings → Plugins → IM Bridge**에서 QR 스캔 또는 채널 토큰을 설정하고, 로그/설정 페이지의 일회용 페어링 코드를 봇에게 전송해 계정을 연결합니다.

### 3. 채팅 응답으로 검증

승인/질문 카드가 도착하면 채팅에서 아래와 같이 응답해 반영 여부를 확인합니다:

```text
1
P1=1 P2=2
/rp
/rq
```

## 명령어 및 기능 목록

| 인터페이스 | 유형 | 설명 |
| :--- | :--- | :--- |
| `1` / `2` / `P1=1` | 카드 응답 | 대기 중인 승인·질문 카드 승인/거부/답변(일괄 번호 지원) |
| `/rp` / `/rq` | 채팅 명령어 | 대기 중인 모든 승인 카드 / 질문 카드 일괄 거부 |
| `/status` / `/tasks` / `/history` | 채팅 명령어 | 브리지 상태, 백그라운드 작업 및 최근 세션 기록 확인 |
| `/silent` / `/notify` / `/enter` / `/stop` | 채팅 명령어 | 무음 모드 전환, 대상 세션 진입 또는 실행 중지 |
| `reach_send` | 도구 | 능동 텍스트 알림 전송(경로 검증된 `filePath` 텍스트 첨부만 지원, 파일 업로드 없음) |
| `POST /reach/api/push` | HTTP 라우트 | `pushToken` 설정 시에만 활성(루프백 전용 + Bearer 토큰 + 64 KiB 제한) |
| **Settings → Plugins → IM Bridge** | Web UI | 채널 상태, 대기 카운터, 스위치, 허용 목록 및 QR 재스캔/로그아웃 |

## 설정

16개 프로필 키는 모두 Schemastery로 검증됩니다(잘못된 값은 로드 시 즉시 오류 발생):

| 키 | 기본값 | 설명 |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | 모든 워크스페이스/세션의 승인·질문 카드 푸시 마스터 스위치 |
| `notifyTaskEvents` | `false` | 백그라운드 작업 완료/오류 알림 전송 여부 |
| `cardTimeoutSec` | `1800` | 의사결정 카드 소프트 타임아웃(초, `0`은 무한 대기) |
| `approvalOnTimeout` | `delegate` | 타임아웃 시 정책: `delegate`(GUI 위임) / `reject` / `wait` |
| `textChunkLimit` | `4000` | 긴 응답 메시지 분할 기준 문자 수 |
| `silent` | `false` | 단계별 스트리밍 없이 최종 응답만 전송 |
| `cwd` | `""` | IM에서 새 세션 생성 시 기본 작업 디렉터리(빈 값이면 호스트 cwd) |
| `baseUrl` | iLink 기본값 | WeChat iLink 게이트웨이 URL(`cdnBaseUrl` / `botType`과 함께 사용) |
| `allowFrom` | `[]` | 발신자 허용 목록(영속 목록과 병합, 비어 있으면 페어링 코드 필수) |
| `queueMode` | `queue` | 세션이 바쁠 때 전달 모드: `queue` 또는 `steer` |
| `maxQueue` | `50` | 아웃바운드 큐 상한(`sendBudget` / `windowSec`와 연동) |
| `denyUnauthorized` | `false` | 미인가 발신자 무음 무시(`true`) 또는 안내 응답(`false`) |
| `authCode` | `""` | 선택적 의사결정 코드(설정 시 모든 응답 끝에 `:<code>` 필수) |
| `digestSec` | `300` | 요약 묶음 윈도우(초, `0`이면 비활성화) |
| `pushToken` | `""` | `POST /reach/api/push`용 Bearer 토큰(비어 있으면 HTTP 라우트 비활성) |
| `telegramToken` | `""` | Telegram 채널 Bot 토큰 |

## 보안 경계 및 개발 검증

- **그룹 채팅 신원 및 루프백 제한**: Telegram, Feishu, QQ, DingTalk, WeCom에서는 `sender`가 채팅/그룹 ID이므로 그룹을 허용하거나 페어링하면 모든 구성원이 카드 승인 및 세션 제어 권한을 갖게 됩니다. 모든 구성원을 신뢰할 수 있는 채팅만 등록하세요. `POST /reach/api/push`는 기본 비활성이며 루프백과 Bearer 토큰만 허용합니다. 자세한 내용은 [SECURITY.md](SECURITY.md) 참고.
- **로컬 검증 및 라이선스**: `pnpm run check`로 lint, 단위 테스트, 11개 언어 README 동기화를 검증합니다. 아키텍처는 [ARCHITECTURE.md](ARCHITECTURE.md), 실측 기록은 [docs/LIVE-VERIFICATION.md](docs/LIVE-VERIFICATION.md) 참고. [Apache-2.0](LICENSE) 라이선스.
