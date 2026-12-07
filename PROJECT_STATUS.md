# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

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

## v1.10.474 Rapier 켜기 (결정 205 · 206)

- 모두에게 Rapier 켬: `rapier-walk.js` RAPIER_ON = true. 끄는 스위치는 그대로(주소 `?physics=circles`, 관리자 · 시험 `PHYSICS=circles`) — 되돌릴 때 씀.
- 켤 때 모양 두 바퀴를 8 ms씩 나눠 함(한 번에 하면 화면이 2초 멈춤). 로딩 화면 「땅 · 충돌 준비」는 이 일이 끝난 뒤 끝남(onAt). 켜는 중에 다시 켜라 하면 끝날 때 답함(전엔 '꺼짐'으로 답함).
- 고친 것 (켜고 e2e 돌리다 찾음):
  - 두 모양 사이 구석에 대고 걸으면 몇 cm씩 왔다 갔다 → 요청한 걸음의 1/5도 못 가면 멈춤(오를 수 있는 비탈은 예외).
  - 속 빈 모델(관공서 고화질 LOD가 없을 때 남는 모델) 안의 원은 모양이 없어 앞면 틈으로 들어감 → 자기 모양이 원 한가운데를 덮지 못하면 그 원의 옛 기둥을 남김.
  - 사람 원에 1 cm 밀려도 '새로 놓임'으로 보아 기대던 벽을 통과 → 1 m 넘게 옮겨졌을 때만 놓인 것으로 봄.
  - 태그 목록(setTagged) 원도 다른 원처럼: 모델이 대신하면 기둥을 빼고, 모델이 사라지면 기둥을 되돌림.
  - 투명하게 흐려진 건물(카메라 앞)은 이미 만든 모양을 그대로 둠.
  - 창이 닫힌 뒤의 포커스: close 이벤트가 한 박자 늦게 와서, 그 사이 Enter로 연 채팅의 포커스를 빼앗아 닫았음 → 아무도 포커스를 안 가졌을 때만 섬으로. 사진 모드를 나갈 때 셔터 버튼이 숨으면 섬으로 포커스(I 가방이 안 열렸음).
- 시험: CI는 PC · 폰 모두 Rapier 켠 채로(skin-support `PHYSICS`, 기본 rapier). island-view-modes LOADTIME이 켜짐과 「땅 · 충돌 준비」 ≥ onAt 확인. 유닛 rapier-walk-464(구석 멈춤, 속 빈 모델 기둥). 광장 충돌 시험은 걸음을 각 화면 프레임마다 잼(Rapier로 읽기가 느려져 100 ms 간격이 0.3 s가 됨).
- 폰(S21+) 낮음 · 높음 6곳: fps 57.8~59.8로 원 방식과 같음. JS 힙 원 276 MB → Rapier 343 MB(+67 MB; 473 측정 +161 MB는 모양을 한 번에 다 만든 값).
