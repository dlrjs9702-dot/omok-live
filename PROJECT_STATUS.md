# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.471 Rapier 1단계 ① 모델 모양 충돌 (결정 182 A, 스위치 꺼짐)

- `?physics=rapier`(또는 `PlazaDebug().physics('rapier')`)일 때만. 꺼짐 = 예전 원 그대로(결정 178).
- 모델 → 충돌 모양(`plaza-scene.js` physicsScan · `rapier-walk.js` addModel/removeModel): 장면의 멈춰 있는 메시(두 번 같은 자리, 뼈 · 스킨 아님, 세 번 움직이면 제외)마다, 가운데를 덮는 막는 원을 찾아 그 원 땅 위 몸 높이(0.3~1.7 m) 안 삼각형만 잘라 원 안(팔각형)으로 다시 자름 → 작으면 볼록 껍질, 크면 삼각형 그물. 그 원의 기둥은 뺌. 모델이 없어지거나 바뀌면 충돌체를 빼고 기둥을 되돌림. 모델은 원을 작게(얇은 · 속 빈 것, 문 틈) 만들 뿐 크게 만들지 않음 — 원이 아직 바깥 선.
- 몸: 발 기준 0.3~1.7 m 캡슐(발 높이 따라감 — 지붕 아래는 지나가고 가슴 높이는 막힘).
- 훑기: 0.2초마다 3 ms씩 나눠서(한 번에 다 하면 13 ms), 큰 묶음(나무 수천 그루)도 나눠서, 삼각형마다 근처 원만(2 m 칸). 켤 때는 한 번에 두 바퀴.
- 지도 점검(mapCheck): Rapier 켜짐이면 Rapier가 길을 판단(문 · 쪽문은 예전처럼 열린 것으로).
- 시험: 유닛 rapier-shapes-471(껍질 · 문 틈 · 지붕 높이 · 꺼진 원 · 모델 빠지면 기둥 복귀), dalmaru-walk에 Rapier 켬 단계(모든 문 · 명소 닿음, 박물관 16방향 안 뚫림), e2e 전체를 `PHYSICS=rapier`로 켤 수 있게(skin-support).

## v1.10.470 포인트 · 물건 공용 틀 1단계 (결정 193 A)

- Codex 검토 P1 74건을 유형별로 셈: 서버 꺼짐 중간 22 · 같은 요청 두 번 15 · 검증 빠짐 8 · 두 탭 5 · 차익 3 · 기타 21. 가장 많은 두 가지를 `lib/once-op.js` 하나로.
- 틀: 저장소의 한 번만 쓰이는 기록(settlement)만 씀(새 표 없음). 키 `op_start:` / `op:<종류>:<계정>:<요청 id>`(계정을 키에 — 남의 id로 내 답을 못 봄). 같은 id가 다시 오면 그때 답(`runOnce`) 또는 각자 있던 처리(`beginOp`). 시작만 있고 끝이 없는 10분 넘은 것은 켤 때와 10분마다 종류별 정리(`settlersFor`) — 실제 결과를 먼저 보고 안 된 것만 되돌림. 끝난 기록은 7일 뒤 지움. 저장소 두 곳에 `pendingOps` · `pruneOps`, Postgres는 부분 색인 `point_settlements_op_idx`.
- 붙인 곳(동작 그대로): 잡화점 오늘의 물건(횟수 잡고 → 사기 사이에 꺼지면, 산 기록이 없을 때만 횟수 돌려줌), 택시 타기(요금 · 표 · 재개는 원래 기록 그대로, 끝 기록만), 수조 넣기(요청 id 새로 — 없으면 예전대로) · 놓아주기.
- AGENTS.md: 포인트 · 가방 API가 바뀐 PR은 review.mjs + 두 탭 · 서버 꺼짐 · 같은 요청 3줄 뒤 ready.
- 시험: once-op 유닛(JSON · Postgres 둘 다 — 같은 id 두 번 · 다른 계정 같은 id · 끝 기록 직전 꺼짐(산 것 유지 / 안 산 것 돌려줌) · 7일 지움 · 색인 사용).

## v1.10.469 이용 수 세기 (결정 194 A) + CI 작업 20개 (결정 198 A)

- `lib/usage-count.js`: 기능별 하루 「몇 명 · 몇 번」을 메모리에만 세고, 하루 한 번 `[client]` 줄 다음에 `[usage] {day, version, features: {기능: {people, times}}}`(Render 로그). 사람은 한 번만 세려고 그날 메모리에만 두고(계정 키, 로그인은 주소), 줄에는 합계만. DB 없음, 서버 재시작 때 그날 것은 잃음(괜찮음).
- 세는 곳: 경로 표(`ROUTES`, 응답이 400 아래로 끝날 때) — 택시 · 탐방선 · 열차 타기, 낚시 끝 · 곤충 잡기, 주식 주문 · 은행, 벼룩시장 올림 · 삼, 로그인(아이디 · 기기 · 입장 파일), 게임관(카드 · 퍼즐 · 반응 · 지뢰). 코드 안 — 메신저(대화 · 이모티콘 · 사진), 자전거 탈 때, 잿빛 원정 입장(자리마다), 판 게임 끝(`game.<종류>`, AI 판은 `.ai`, 한 판 한 번), 두 세계 영웅전 판 끝, 밝은 테마(화면이 하루 한 번 `kind: usage` — 허용 목록만).
- CI: PC 13조각 → 11(표로 약 25분씩, 폰 4조각과 같음) — 조각 16 + 문 4 = 20(GitHub 무료 동시 20). #622는 22개라 chromium-13이 27분 줄 서서 56분. 필수 검사 이름(문 4개)은 그대로.
- 시험: usage-count 유닛(합계 · 줄에 사람 없음 · 경로 · 붙은 곳).
