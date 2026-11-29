# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.448 달무리 사목 ② AI (결정 114 A) · 우레 바위 내리기

- 게임방 「상대: AI」에 달무리 사목(app.js 방 만들기 AI 고르기, room-ai GAMES, 워커 THINK, server applyMove 6번째 인자로 밀기). 한판마당 AI 화면은 없음 — 게임관 'ai' 분류에도 안 넣음(윷놀이와 같음).
- AI는 lib/games/orbit4.js 안(aiPick): 게임 자체 applyMove로 두어 보므로 규칙과 어긋날 수 없음. 쉬움: 이기는 수 → 바로 지지 않는 수 중 무작위. 보통: 2수. 어려움: 4수 알파베타, 한 수 0.9초 상한(초반 3수 · 중반부터 4수, 평균 0.57초).
- AI 대 AI(일회용 스크립트): 보통 1,000판 선공 369 · 후공 330 · 무 301, 쉬움 1,000판 345 · 219 · 436, 어려움 100판 39 · 18 · 43. 선공 승률 36.9% · 34.5% · 39%(결정 59 기준 60% 아래). 승부만 선공 비율 52.8% · 61.2% · 68.4%(어려움은 57판).
- 우레 바위(총괄): 1.8배 바위 밑 테두리가 내리막 쪽에서 최대 0.85 m 떠 있어(High · Low 꼭짓점으로 잼) 0.9 m 내림(isle2-props ROCK[3], island.js 그리기 · island-tigers 낮잠 높이 1.53 → 0.63 · 뛰어오르기 끝 높이 같이).
- 시험: 유닛 orbit4-ai(세 수준 끝까지 · 모든 수 규칙 통과 · 밀기 · 이기는 수 · 쉬움이 바로 지는 수 피함 · 어려움 1초 안), room-ai-server(달무리 AI 방에서 AI가 먼저 두고 받아 둠, 포인트 없음), island-tigers(낮잠 0.63).

## v1.10.447 D2 빛나 카메라 목걸이 (문제 기록 16615fe1, 결정 107 · 109 · 110 A, 에셋 184 인계서)

- 빛나 2벌(off · work)과 Low를 에셋 184 파일로 바꿈: 21번째 뼈 Camera에 카메라가 붙어 가슴에 걸림(glb-budget extraJoints). 찍기 동작 Photo_Shoot(2.6초, 찰칵 1.45초) 추가.
- 결정 110 A: 빛나는 다시 Dreamy 걸음(두 손 자유). 에셋 151의 *_Photo 동작 4개는 안 쓰여서 뺌.
- 화면(plaza-scene): 낮 · 비 아닐 때 서 있으면 가끔(절반) 카메라를 들어 찍음. 사진 부탁을 들어주면 기뻐 뛰는 대신 한 장 찍어 줌. 시험용 residentShoot.
- 446 Codex #601 ①~④ 시험: 프리셋이 고르는 모든 동작의 파일 안 이름, 호랑이 4파일(High · Low, 우레 · 안개)로 휘기 · 건너뛴 자리 이어 붙이지 않음, 뛰어오르기 덮치기 서버 시각.
- 시험: 유닛 d2-447 · d-446 · glb-budget · resident-motion-presets.

## v1.10.446 D 주민 · 동물 (notes docs/issue-plan-20261128.md 5, 결정 107 · 108)

- D1 빛나 둥둥(문제 기록 8c44250e): 에셋 151의 빛나 동작 파일 4개 안의 이름이 Dreamy 그대로(Idle_Photo.glb 안이 Idle_Dreamy, Run_Photo.glb 안이 Run)라 게임이 동작을 못 찾아 아무 동작 없이 미끄러졌음. 불러올 때 각 동작 파일을 요청한 이름으로 붙임(asset-loader). 다른 동작 파일은 이름이 모두 맞음.
- D3 호랑이 낮잠 바위(문제 기록 6b5d9592, 결정 108 A): 바위 1.8배(모델 · 충돌 원 · 대신 그리는 상자, tools/isle2-props.cjs ROCK_S). 낮잠 높이를 재서 1.53 m(1.8배 바위 위 우레 2.4배 Nap 자세의 가장 많이 파묻히는 점이 윗면에 닿게) — 예전 1.44는 1배 바위(필요 0.66)에서 0.78 m 떠 있었음. 바위에 닿으면 덮치기(Pounce)를 0.75배로 재생하며 날아가는 0.8초 동안 바위 위로(hopUp), 산책로 쪽을 보고 낮잠, 14시에 같은 식으로 뛰어내림(hopDown). 서버가 hop을 보내고 화면이 같은 곡선을 그림, 뛰는 동안 「어흥」 없음.
- D4 호랑이 엉덩이 등뼈(결정 18, 에셋 166 인계서): 가슴이 지나온 길을 0.15 m마다 적어 등 · 엉덩이 관절이 그 길 위에 오게 Hips · Spine · Chest · Tail1을 돌림(한도 12° · 15° · 30°, 걷기 · 살금 1 · 달리기 0.6 · 공격 · 누움 0). 믹서 앞뒤로 뼈를 되돌리고 저장해 쌓이지 않음.
- D2 빛나 카메라 목걸이는 결정 107 A로 에셋 주문 뒤 따로.
- 시험: 유닛 d-446(빛나 동작 이름 · 실제 호랑이 파일로 휘기: 가슴 제자리 · 엉덩이 길 쪽 · 쌓이지 않음), island-tigers(바위로 걸어가 hopUp → Nap 1.53 · 산책로 쪽 → 14시 hopDown → 열린 땅). e2e island-tigers · dalmaru-walk.
