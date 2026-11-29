# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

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

## v1.10.445 ④ A1 관리자 배치 ① — 섬 배치 도구 · 서버 검사 · 저장 · 기록 (결정 62 · 64)

- 관리자 섬 운영의 「섬 배치」(PC만, 폰에서는 숨김): 섬 모드에서 나무 · 덤불 · 바위 · 통나무 · 꽃 · 야자 · 가로등 자리를 골라 옮기기 · 돌리기(R) · 치우기(Delete), 하나씩 되돌리기, 저장(💾). 놓는 동안 걸어 다닐 수 있음. 놓은 자리는 고리로 표시.
- 놓는 규칙(`layoutMisfit`): 원래 자리는 됨. 대청마당 · 섬 밖 · 택시 길 · 걷는 길 · 건물 · 주민이 서는 자리는 이유와 함께 안 됨.
- 서버 `GET`/`POST /api/admin/layout`: 관리자만, 전부 아니면 하나도(걸린 것마다 이유, 422 LAYOUT_MISFIT), 그사이 다른 저장이 있으면 409 LAYOUT_STALE. DB 세계 값 `layoutEdits`에만 저장, 최근 200번은 `layoutLog`(DB만). 서버 로그는 숫자만 `[layout] saved rev moved removed`.
- 저장한 배치는 다음 서버 시작 때 모두에게(442 L1 덧입히기). 관리자 화면은 저장한 것을 바로 보여 주고, 아직 안 올라간 것은 알림.
- 시험: 유닛 layout-443(놓는 규칙 · 저장 · 화면), e2e admin-issue-log에 배치 흐름.
