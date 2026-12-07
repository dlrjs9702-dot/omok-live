# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.477 작은 정리 (결정 224)

- 게임관: 준비 중 게임(랜드킹 · 잿빛 원정)은 목록 · 분류 수에서 뺌(목록 자료 `soon`은 그대로 — 열 때 지움). 랜드킹 업적 4개 숨김(`lib/achievements.js` GAMES에서 뺌, 전체 74 → 70). 팬데믹은 그대로.
- 주민 대사: MOODS를 28명 모두로(`island-cast.js` — 10~27번의 비 · 무지개 · 별 · 대회 · 겨울 대사가 적혀 있었는데 안 쓰였음). SEASON 표: 크리스마스 인사 18명(10~27), 새해 인사 28명(`newyear` — 서버가 연말 카운트다운 축제 동안 보냄), 콩이의 할로윈 인사(`halloween` — 할로윈 장식 동안). 콩이의 평소 대사 · 첫인사 · 부탁 · 근무 대사는 할로윈 말 없이.
- 문구: 시스템 문구(sendError · showToast) 상위 30개 해요체(결정 B, 표와 남은 것: notes `docs/haeyo-rest-477.md`). 윷놀이 2~4인, 스파이더 1·2·4무늬, 설정 효과음 「게임방·게임관」.

## v1.10.476 되살리기 도구 고침 (결정 222 · 223 리허설)

- `tools/backup/restore.js`: 대상 DB의 칸 타입을 먼저 읽고(`information_schema.columns`), `lib/db-backup.js`의 `restorePlan`으로 넣을 것을 정함.
  - json · jsonb 칸은 값이 글자여도 늘 `JSON.stringify`(글자 값을 그대로 넣어 island_world에서 'invalid input syntax for type json'이 났음).
  - 백업에는 있는데 대상 DB에 없는 표: 줄이 0개면 건너뜀(운영 DB에 남은 빈 tax_auto), 줄이 있으면 표 이름 · 줄 수를 말하고 멈춤.
  - (네온 두 번째 읽기) bytea 칸(메신저 사진 · 프로필)은 백업에 { type: 'Buffer', data }로 남음 → 바이트로 되돌림. NOT NULL json 칸(island_world.value)의 JSON null은 SQL NULL이 아니라 JSON null로.
- 시험: `test/db-backup.test.js` 476 — 빈 표 건너뜀 · 줄 있는 표 멈춤 · json 칸 글자 값 · text 칸 그대로.

## v1.10.475 곤충 시험 고리 · Codex 461~470 고침

- 곤충 시험: `PlazaDebug().holdInsects(true)` — 화면 곤충의 시계를 멈춤(서버 고리 `/api/test/insects/hold`와 짝). CI의 느린 화면에서 겨눈 뒤 휘두르기 전에 곤충이 부채꼴 밖으로 돌아 나가던 흔들림(473 · 474 CI). 서버는 곤충 자리(b.x, b.z)로 판정해서 화면만 멈춰도 됨.
- Codex 461~470 검토(`gamecenter-notes/docs/codex-review-461-470.md`) 중 평소 경로로 생기는 것만 고침:
  - b-1 잡화점: 답을 못 받은 같은 주문(물건 · 수량 · 오늘의 물건)은 같은 requestId로 다시 보냄. 성공이나 4xx 뒤에 새 ID.
  - a-1 수조: 가방 자리를 기다리는 넣기가 있으면 다른 넣기는 bagFull로 거절(기다리는 기록을 덮지 않음).
  - a-4 오늘의 물건: `storetoday`가 이미 더 늦은 날이면 그 요청은 TODAY_CHANGED(자정 전 요청이 새날 기록을 덮던 것).
  - a-11: 이미 결제된 요청(`island_buy:<계정>:<요청>`)은 오늘 한도를 잡지 않고 저장된 결과만.
  - a-3: 465 전에 받은 별 장식(`star-tier-*`)은 trophyClaims에 없어서 벼룩시장에 맡기면 다시 생김 → 맡길 때 trophyClaims에 기록. 이미 팔린 것은 추적 불가(465 뒤 다시 받은 것은 기록돼 한 번뿐).
  - a-16 첫날 안내 「물고기 잡기」: 도감(잡을 때만 씀)으로만 판정, 가방의 받은 물고기는 안 셈.
  - a-17 재료 상자 그만두기: 들어가는 만큼만 돌려줌(오징어 3마리에 빈칸 2 → 2마리, 1마리는 제 길이로 상자에).
  - a-18 이용 수: 로그인은 로그인한 계정으로 셈(`res.usageWho`), 같은 학교 네트워크 두 사람이 한 명으로 세지던 것.
  - b-2 섬 배치 요청 10초 제한(본문까지) → 다음 시도. b-3 로딩 카드는 세션별로 다시 받음.
  - b-5 나머지 파일 받기는 로딩 덮개가 걷힌 뒤. b-7 워커가 탭 보임 신호를 놓치지 않음(fillSeen). b-11 AbortSignal.any 없는 브라우저도 페이지 취소가 워커에 전달, 취소된 요청은 다시 시도 안 함.
  - b-8 경주 시계: 1초까지의 프레임 간격은 실제 시간(전엔 0.25초 넘으면 엔진의 0.05초). b-9 로딩 「입장」의 매끄러운 10프레임은 모델 · 그림이 다 들어온 뒤부터 셈. b-12 밝은 테마 이용 날짜는 서버가 받은 뒤 저장.
- 안 고친 것: a-2(465 배포 순간 요청, 지난 일), a-5~a-10 · a-12~a-15(저장 실패나 서버 멈춤이 요청 사이에 겹쳐야만 생김 — 평소 경로로는 재현 안 됨), b-4(461 P2-15 결정대로 규칙 배치로 입장), b-6(실패한 미리 받기는 그 장소에 갈 때 받음, 오프라인만 영향), b-10(폰 메모리 측정이 필요).
