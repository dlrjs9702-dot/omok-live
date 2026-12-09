# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.486 보안 고침 (총괄 487 주문, 271 A로 먼저)

- 보안 고침 #1 #2 #3 #4 #5 #13 #14 #15 #16 #18 #22 #23 #29 #30 #41

## v1.10.485 471~481 Codex 검토 고침 (결정 258 A · 259 A · 260 C)

- 지시: notes docs/codex-review-471-481.md 표를 줄마다 확인해 맞는 것만 고치기. A2(대회 점수 기록 확인)는 결정 259 A로 따로, A8은 결정 260 C로 그대로.
- B1 잡화점: 요청 ID를 localStorage `gc.goodRequest`({key, id, who, at}, 하루)에 보관 — 응답을 잃고 새로고침해도 같은 주문은 같은 요청.
- B4 로딩 카드: 연 순번 · 계정이 지금과 같을 때만 그림.
- A1 대회: 순위표를 world `contestBoard:<id>`에 저장(`contestBoardFor`), 정산 · GET이 읽어 옴 — 재시작 뒤에도 혼자 격려금. 시험 훅 `/api/test/contest/clock` `forget: true`.
- A5 오늘의 물건: 재시도 요청의 구매가 실패하면 수량을 돌려줌(저장된 구매가 있을 때만 그대로).
- A9 호랑이: 추격 포기 실적은 쫓길 수 있고(안전지대 밖) 시야 안일 때만. A10 미니게임: 이야기 진행 저장 실패면 판을 끝내지 않음. A11 큰 물고기: `IslandItems.sizesOf`로 길이.
- B2 관리자 배치 조회 10초 제한. B5 나무 묶음 `fillRev` — 개수가 같아도 걷기 모양 다시 만듦(움직임으로 안 셈). B7 `?physics=circles` 주소 정리 뒤 남음. B9 레이싱 `resume()`에서 `lastNow = null`.
- 시험: island-contest-server(재시작 뒤 격려금), store-today-456, 이야기 47, 호랑이 11, reflex, e2e dalmaru-walk · fp 3 · 광장 충돌.

## v1.10.484 게임장 칸 정리 · 기록 다시 보내기 (결정 255 A, 256 A, 257 A)

- 지시: 게임장 칸을 놀이 방식대로 다시 나누기, 등반 도전을 게임장 카드로, 혼자 하는 게임 기록이 인터넷 끊김에 사라지지 않게.
- 게임장: `public/gamehall-catalog.js` 칸 = 전체 · 여럿이 · 혼자서 · 보드·전략 · 카드·파티 · 퍼즐 · 액션·순발력 · 카드놀이 · AI 대전. `inCategory`: 여럿이 = 방(room) 있는 게임, 혼자서 = 없는 게임, 나머지는 게임마다 cats. 새 카드 「등반 도전」(산 그림, `#0f766e` · `#134e4a`, launch 'climb' → 등반 창). DESIGN.md 색 표에 한 줄.
- 기록 보내기: `public/reflex/reflex.js` `sendWith` — 실패하면 1.2초 뒤 한 번 더, 그래도 안 되면 「다시 보내기」 버튼. 4xx(429 빼고)는 다시 안 보냄. 순발력 · 카드놀이 · 퍼즐에 씀. 못 보낸 퍼즐 기록은 퍼즐을 다시 열 때 보내고 토스트.
- `app.js api()`: fetch 자체가 실패하면 「인터넷 연결이 끊겼어요. 잠시 뒤 다시 해 주세요.」.
- 서버: `lib/reflex.js` `runMsOf` — 슬라이드 · 블록 퍼즐 · 수박은 한 판 3시간, 나머지는 그대로. 기록 못 받는 이유를 나눠 알림(서버 다시 켜짐 / 시간 지남). 혼자 게임 안내 문구 해요체.
- 시험: gamehall-catalog(칸 · AI · 카드놀이 · 등반), solo-records-484(새), e2e plaza(AI 칸 5개 · 칸 이동 · 등반 카드), e2e reflex(퍼즐 끊김 두 번 → 다시 보내기 + 토스트, 카드놀이 503 두 번 → 다시 보내기 → 최고 기록).

## v1.10.483 광장 크리스마스 · 트리 장식 · 오늘 알림 위 두 칸 (결정 242 A+, 246~248, assets 192)

- 지시: 광장 장식 6종 + 트리 장식 6종(500/1,000/2,000P, 하루 3개, 80자리, 단 사람 보임, 행사 끝까지, [economy] 한 줄). 장식 1.8배, 밤에 같은 색 은은한 빛, 별 빛남, 길 · 택시 길 · 기존 막힘 피하기(아치는 기둥 둘만). 「오늘 알림」 위에 🎉 지금 행사 · ✨ 새로 생겼어요, 언제나 다시 여는 버튼과 안 본 점.
- 서버: `GET /api/island/tree`, `POST /api/island/tree/hang`(트리 9 m 안, requestId, 줄 세움). 자리 먼저 잡고(pending) → 포인트 빼기(claim `xmas_tree:<계정>:<requestId>`) → 확정. 실패면 자리 되돌림. 서버가 그 사이 꺼지면 60초 지난 pending은 claim이 있으면 남기고 없으면 지움. 같은 요청은 같은 결과(한 번만 빠짐).
- 화면: `public/plaza/island-tree.js`(종류 · 값 · 자리 80곳 표, 규칙), 트리 모델 틀에 자리 표대로 1.8배로 붙임(`orn_color` 복제 색). 「트리 꾸미기」 창: 종류 · 색 · 앞에서 본 자리 지도(찬 자리는 누가 달았는지).
- 광장: 조명 줄은 분수 둘레 북쪽 가로등 둘 사이, 아치는 북쪽 입구(택시 길 중심에서 4.7 m), 선물 더미 · 큰 눈사람 · 사슴은 분수 둘레 길 바깥 대각선, 눈 덮개는 서쪽 긴 화단. 막힘은 `xmas:plaza` 원(아치 기둥 둘, 선물 더미, 눈사람, 사슴 둘).
- 오늘 알림: `public/plaza/island-news.js` 목록(7일, 최대 3), 「가 보기」는 화살표 안내(택시 자동 이동은 안 함). 🔔 버튼은 채팅 줄 끝, 폰 세로에서는 ☰ 아래.
- 시험: island-tree-483(규칙 · 서버: 멀리서 · 한 번만 빠짐 · 같은 자리 · 하루 3개 · 31일 닫힘), island-xmas-festival 마켓 시험에 창으로 달기(500P, 자리 표시), asset-pipeline, dalmaru-walk.
