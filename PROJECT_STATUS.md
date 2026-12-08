# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.482 실내 충돌 · 구치소 문 · 김우성 대화창 (문제 기록 1facb261 · b7d82baf · 1372eb2e)

- 원인: Rapier 모양 만들기는 섬 전체를 200 ms마다 3 ms씩 도는 느린 배경 훑기였고, 새 메시는 두 번째 바퀴에야 모양이 됐어요. 그래서 방에 막 들어간 뒤나 철창 문이 움직인 뒤 수십 초 동안 옛 모양(없는 의자, 닫힌 문짝)이 남았어요.
- 자리 바꿈(방 출입, 8 m 넘는 순간 이동, 택시 · 기차 · 배에서 내림, 로그인)마다 그 자리 모양을 프레임마다 8 ms씩 한 바퀴 만들고, 끝날 때까지 걷지 않아요(최대 8 s, 넘으면 `[충돌 준비 8초]` 오류 기록). 짧은 로딩 창은 0.3 s 뒤에도 안 끝났을 때만 떠요. `PlazaReady().shaped`.
- 방 안 고정 물건은 첫 바퀴에 바로 모양(집 방의 옮기는 가구는 제자리 확인 그대로). 배경 훑기는 할 일이 남았으면 매 프레임 3 ms.
- 문 근처 몸 줄임(DOOR_PLAYER_R 0.28)을 Rapier에도: 캡슐 두 개(넓은 것 0.45 · 좁은 것 0.28), 문 근처와 구치소 철창 문 근처에서 좁은 것.
- 철창 문이 움직이면 바로 다시 모양.
- 김우성 대화창은 로딩 화면이 걷힌 뒤 열림.
- 시험: dalmaru-walk에 풀린 뒤 철창 문 밖으로 걷기 · 관공서 대기 의자 앞에서 멈춤 · 방 9곳 모양 시간. PC(이 PC, 스탠드인) 119~306 ms, 다시 들어가기 142 ms.

## v1.10.481 던지고 맞히기 · 캡틴 방패 이야기 (결정 229 A · 총괄 481 A)

- 공통 부품 `public/plaza/throw-hit.js`(브라우저 · 서버): 던진 길(가슴 높이, 벽에 최대 3번 튕김, `KINDS.shield` 16 m/s · 28 m · 반지름 0.3) · `hits`(만난 순서, 몇 번 튕긴 뒤) · `check`(서버: 던진 사람 2.5 m 안에서 시작 · 길이 · 점 수만 — 벽은 화면 것, 서버 Rapier 때 더) · `castCircles`(Rapier 꺼짐 때). Rapier 벽은 `rapier-walk.js castWall`(수평 광선, 땅 타일 = 멈춤). `PlazaDebug().throwPath`.
- 능력 이야기 틀(`lib/island-quests.js`): `ability` · `transform` · `post`(의상실 카운터 = 그날 mall2 주인) 붙은 fixed 이야기, 포인트 없음(209 A), 받을 때 그 변신을 가졌는지(`NEED_TRANSFORM`). 새 단계: give `items`+`caught`(산 것 안 셈), `give_big`(크기 이상 중 가장 작은 것, `fish:<종>` 10번이면 10 % 낮춤 — 결정 211 ②), `tiger_chase`(호랑이가 25초 쫓다 포기 = island-tigers `giveup` 이벤트), `trial_hit`(밤 · 자리 반경 · 첫 튕김 뒤 구간에서 닿은 표적, 다른 표적 N개). 가방 `takeFromBag(..., minCm)`.
- 캡틴 아메리카 `cap_shield` 5단계: 주석 6 · 사파이어 1 → 황금 잉어 95cm↑/자치 120cm↑ → 두더지 보통 630점(`WHACK_NEED`, 총괄: 개인 최고 상위 30 %쯤) → 호랑이 25초 → 밤 초승역 앞 표적 3개. 끝나면 캡틴 변신 차림에서 「방패 던지기」(내 화면). `/api/island/quest/throw`.
- 화면: 표적 3개(시험 중), 방패가 길 따라 돌며 날아감, 「방패 던지기」는 다른 상호작용이 손 닿는 곳에 없을 때만(review.mjs).
- 시험: unit throw-hit-481(Rapier · 원 같은 벽, 이야기 전체), e2e dalmaru-walk(박물관에 던져 튕김) · station-quest(표적마다 튕겨 닿는 자리 · 곧장은 안 셈 · 승강기 문 그대로).
- 남은 것: 다른 사람 화면에 방패 보이기 · 나머지 변신 5종(482~).

## v1.10.479 섬 대회 인기 종목 · 혼자 격려금 (결정 228 B)

- 대회 종목(`lib/island-contest.js` KINDS · ORDER)에 사과 게임 · 총알 피하기 · 수박 만들기 · 질주 레이싱. 판정은 다른 종목과 같은 `lib/reflex.js` judge(사과 · 수박은 set 'scored' — 같은 reflex start/finish 길). 차례는 2026-12-10(날 66)부터 13종, 그 전 날은 9종 그대로(이미 안내한 종목이 안 바뀌게). 가락 말(`contest-lines.js`) · 대화 힌트 요령(`CONTEST_TIPS`)도 4종.
- 혼자 참가: 순위 · 동상 없이 격려금 = 참가상 1,000P(`claimEvent <대회 id>_prize`, 한 번). 결과 `solo`는 실제로 줬거나 이미 준 때만(다시 정산해도 유지). 천막 대사에 한 줄.
- 고침: 총알 피하기 · 레이싱 기록이 460부터 저장 안 됨(`SOLO_GAMES`에 없었음 — 판을 끝내면 TRY_LATER). 끝까지 해 보는 시험 추가.
- review.mjs 2건 · 네온 1건 반영. 시험의 쪽지 벤치 · 택시 표지 주민 충돌은 478에서.
