# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.443 Codex 433~440 검토 P1 6건 (결정 104 A, notes docs/codex-review-433-440.md)

- #1 택시 승차권(433 고친 곳): 요금 결제나 승차권 쓰기 저장이 잠깐 실패하면 `503 TAXI_RETRY` — 화면은 그때 요청 ID를 지우지 않아 같은 ID로 다시 타면 요금 한 번(결제 · 승차권 모두 그 ID로 한 번).
- #2 수조 넣기: 가방에서는 빠졌는데 수조 저장 전에 멈춘 넣기를 10분 뒤에 다시 보내면 성공만 하고 물고기가 없던 것 → 433이 운영에 나간 뒤(`TANK_DONE_SINCE` 2026-11-28 12:00)의 넣기는 늦게라도 마저 넣음(그 전 것만 예전처럼 끝난 것으로).
- #3 수조 완료 표시: 계정을 넣은 열쇠 `home_tank_done:<계정>:<claim>`(옛 열쇠는 같은 계정 것만), 다시 보낼 때 처음 가방에서 뺀 어종과 다르면 `TANK_RETRY_KIND`(가방 쓰기 기록이 어종을 돌려줌 — JSON · PostgreSQL).
- #4 버리기 되돌리기(434 고친 곳): 되돌릴 자리 = 같은 칸 묶음에서 그 계정이 버리기 창 안(60초)에 버린 것들의 버리기 전 칸 수 가운데 가장 큰 것 + 버리기로 실제로 못 비운 칸(`afterUsed`를 새로 기록 — 옛 두 마리 묶음). 12/10마리에서 두 탭이 한 마리씩 버리고 차례로 되돌려도 둘 다 됨(JSON · PostgreSQL).
- #5 호랑이 잡힘: 잡힘 ID를 48시간(미처리 재시도 24시간보다 길게, 최대 500개) 끝난 것으로 남기고, 미처리 목록에서 지우기가 실패하면 5번까지 다시.
- #7 통 구매: `to` 없이 온 요청(옛 화면)은 돈을 받지 않고 `STALE_BOX`(새로 고친 뒤 다시) — 응답이 끊긴 뒤 다음 단계까지 두 번 결제되던 것.
- 시험: 유닛 codex-p1-443(택시 저장 실패 → 같은 ID로 요금 한 번 · 수조 20분 뒤 넣기와 어종 다름 거절 · 두 탭 되돌리기 JSON · PostgreSQL · 호랑이 · 통), bag-grow(to 없는 구매 거절).

## v1.10.442 ④ L1 섬 배치 바탕 — 손댄 것 덧입히기 (결정 62 · 64)

- 자료: DB 세계 값 `layoutEdits` = `{ rev, moves: [{ key, x, z, yaw? }], removes: [key] }`. 열쇠는 「묶음:원래 x:원래 z」(0.01 m). 손댈 수 있는 묶음(결정 64 1 A): 나무 · 덤불 · 바위 · 통나무 · 꽃 · 야자 · 가로등 자리 — 풀포기는 잡초가 시작할 때 그것으로 세어져 아직 뺌.
- 덧입히기(dalmaru-island `setLayout`): 비어 있으면 `nature()`가 지금과 같은 것(부팅 캐시 그대로). 있으면 새 것을 만들어, 그것에서 만드는 모든 것(막는 원 · 열매 나무 · 주민 격자 목록)을 다시. 옮긴 것은 원래 자리를 `hx · hz`로 들고 있어 종류 · 모양이 그대로(나무 `treeKind` · 바위 `rockKind`). 열매 나무는 규칙의 선택을 그대로 옮겨 감(옮긴 나무만 따라가고 새로 고르지 않음 — 한 나무를 옮겨도 다른 곳 열매 나무가 바뀌지 않음). 못 찾는 열쇠는 주인 잃은 것(덧입히지 않고 셈).
- 서버 시작: DB가 준비된 뒤(`points`) 요청 전에 읽어 덧입히고, 주민 격자는 옮긴 둘레 4 m 칸만 다시(`IslandNpcs.regridAround` — 칸 판정을 `cellBad` · 물줄기 · 걸음값으로 나눔), `[layout] rev=… moved=… removed=… orphans=… cells=…` 한 줄. 화면은 `GET /api/island/layout-edits`를 섬을 만들기 바로 전에 같은 덧입히기.
- 시험: 유닛 layout-442(빈 값 같음 · 옮김 · 지움 · 주인 잃은 것 · 막는 원 따라감 · 둘레만 다시 만든 격자 = 전체 다시 · 서버가 DB 값을 읽어 화면에 줌), e2e dalmaru-walk · resident-roster · resident-greet.

## v1.10.441 ④ C1 · C2 — 막는 것 한 곳에서 · 쓸어 가며 검사 (결정 62 「5 B」)

- C1 막는 것 한 곳에서: 서버가 주민 · 이벤트 · 채집을 비키게 하는 원(자연물 · 마을 · 구조물, 8,096개)마다 화면에서도 막는지 e2e dalmaru-walk가 봄(`GET /api/test/island/solids`, 화면 `solidsAt(x, z, any)` — 지금 꺼져 있는 것(책수레)도 있는 것으로). 처음 돌리니 49개가 화면에 없었음: 48개는 화면이 땅에 놓지 않아(island.js `settled`) 그리지도 막지도 않는 통나무 — 공유 `natureSolids`도 같은 `settledSpot`으로(바위처럼), 1개는 꺼진 책수레.
- C2 쓸어 가며 검사(plaza-scene `tryMove`): 0.3 m 넘는 한 걸음(3 m 이하)은 0.3 m마다 밀어내기 — 주민 `move`와 같음. 빠른 자전거 · 느린 프레임의 긴 걸음이 목책 반 두께를 넘어가던 것.
- 시험: 유닛 collide-441(놓이지 않은 통나무는 서버 목록에 없음 · 모형 목책을 한 번 보기는 넘고 쓸어 가기는 못 넘음), e2e dalmaru-walk · bicycle · island-solids · climb.
- C3 내비메시 실험은 npm 내려받기 허락 뒤(코드 변경 없음).
