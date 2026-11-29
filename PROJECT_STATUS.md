# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.446 D 주민 · 동물 (notes docs/issue-plan-20261128.md 5, 결정 107 · 108)

- D1 빛나 둥둥(문제 기록 8c44250e): 에셋 151의 빛나 동작 파일 4개 안의 이름이 Dreamy 그대로(Idle_Photo.glb 안이 Idle_Dreamy, Run_Photo.glb 안이 Run)라 게임이 동작을 못 찾아 아무 동작 없이 미끄러졌음. 불러올 때 각 동작 파일을 요청한 이름으로 붙임(asset-loader). 다른 동작 파일은 이름이 모두 맞음.
- D3 호랑이 낮잠 바위(문제 기록 6b5d9592, 결정 108 A): 바위 1.8배(모델 · 충돌 원 · 대신 그리는 상자, tools/isle2-props.cjs ROCK_S). 낮잠 높이를 재서 1.53 m(1.8배 바위 위 우레 2.4배 Nap 자세의 가장 많이 파묻히는 점이 윗면에 닿게) — 예전 1.44는 1배 바위(필요 0.66)에서 0.78 m 떠 있었음. 바위에 닿으면 덮치기(Pounce)를 0.75배로 재생하며 날아가는 0.8초 동안 바위 위로(hopUp), 산책로 쪽을 보고 낮잠, 14시에 같은 식으로 뛰어내림(hopDown). 서버가 hop을 보내고 화면이 같은 곡선을 그림, 뛰는 동안 「어흥」 없음.
- D4 호랑이 엉덩이 등뼈(결정 18, 에셋 166 인계서): 가슴이 지나온 길을 0.15 m마다 적어 등 · 엉덩이 관절이 그 길 위에 오게 Hips · Spine · Chest · Tail1을 돌림(한도 12° · 15° · 30°, 걷기 · 살금 1 · 달리기 0.6 · 공격 · 누움 0). 믹서 앞뒤로 뼈를 되돌리고 저장해 쌓이지 않음.
- D2 빛나 카메라 목걸이는 결정 107 A로 에셋 주문 뒤 따로.
- 시험: 유닛 d-446(빛나 동작 이름 · 실제 호랑이 파일로 휘기: 가슴 제자리 · 엉덩이 길 쪽 · 쌓이지 않음), island-tigers(바위로 걸어가 hopUp → Nap 1.53 · 산책로 쪽 → 14시 hopDown → 열린 땅). e2e island-tigers · dalmaru-walk.

## v1.10.445 ④ A1 관리자 배치 ① — 섬 배치 도구 · 서버 검사 · 저장 · 기록 (결정 62 · 64)

- 관리자 섬 운영의 「섬 배치」(PC만, 폰에서는 숨김): 섬 모드에서 나무 · 덤불 · 바위 · 통나무 · 꽃 · 야자 · 가로등 자리를 골라 옮기기 · 돌리기(R) · 치우기(Delete), 하나씩 되돌리기, 저장(💾). 놓는 동안 걸어 다닐 수 있음. 놓은 자리는 고리로 표시.
- 놓는 규칙(`layoutMisfit`): 원래 자리는 됨. 대청마당 · 섬 밖 · 택시 길 · 걷는 길 · 건물 · 주민이 서는 자리는 이유와 함께 안 됨.
- 서버 `GET`/`POST /api/admin/layout`: 관리자만, 전부 아니면 하나도(걸린 것마다 이유, 422 LAYOUT_MISFIT), 그사이 다른 저장이 있으면 409 LAYOUT_STALE. DB 세계 값 `layoutEdits`에만 저장, 최근 200번은 `layoutLog`(DB만). 서버 로그는 숫자만 `[layout] saved rev moved removed`.
- 저장한 배치는 다음 서버 시작 때 모두에게(442 L1 덧입히기). 관리자 화면은 저장한 것을 바로 보여 주고, 아직 안 올라간 것은 알림.
- 시험: 유닛 layout-443(놓는 규칙 · 저장 · 화면), e2e admin-issue-log에 배치 흐름.

## v1.10.444 Codex 433~440 검토 P2 · P3 (결정 104 A, notes docs/codex-review-433-440.md)

- #8 점수 퍼즐: 기록 저장 뒤의 대회 · 내기 · 주간 순위가 한 번 실패해도 `run.saving`을 `finally`로 풀어 재시도가 「저장 중」에 갇히지 않음(그 판 ID로 저장된 점수에서 뒤처리를 다시).
- #9: 기록과 순위 조회 모두 그 판이 끝난 시각의 주(`climbWeekOf(endAt)`) — 일요일 23:59에 끝낸 판의 월요일 재시도가 새 주 순위에 오르지 않음.
- #10 버리기: 같은 요청을 다시 보내면(이미 처리) 지금 가방을 보고 빠른 칸 정리를 마저.
- #11 배: 나가는 배의 길이 비기 전에 들어오는 배가 부두 앞에 들어설 거면 출항을 기다림(지금 점유뿐 아니라 시간 구간).
- #13 다른 사람이 승선 걸음 중에 나가면 그 걸음 기록도 지움.
- #14 · #19 성능 재기: 잠긴 폰의 빈 표본은 빈 줄로 넘어가 화질을 되돌림, 15초 안에 그곳에 못 가면 「못 감」.
- #16 해안 난간: 길에서 먼 산책로 점을 한 번만 추림 — 난간은 그대로(1,012개, 같은 값), 섬 모듈 로딩 1,085 → 44 ms(이 PC).
- #17 파일 저장소: 곡괭이 살 때 열린 되돌리기 기록만 봄(전체 정산을 훑지 않음).
- P3: #6 · #15 `tools/perf-run.cjs`(포트에 다른 서버가 있으면 멈춤 · 자기 서버만 끔 · 게스트 입장 주소는 이 PC로), #18 시간 넘긴 가구 미리보기는 캐시하지 않음.
- 미룸: #12 승선 시작 거리(서버와 같은 부두 판정) — 배 e2e가 부하에서 3번 중 3번 흔들려(main 3번 중 1번) 부두 경유점과 함께 다음에.
- 시험: 유닛 codex-p2-444(퍼즐 순위 실패 뒤 재시도 · 배 출항 시간 · 파일 저장소 되돌리기 목록 · 화면 · 도구), e2e island-boat(부하 3/3) · island-bag.
