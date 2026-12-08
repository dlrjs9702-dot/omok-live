# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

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

## v1.10.482 실내 충돌 · 구치소 문 · 김우성 대화창 (문제 기록 1facb261 · b7d82baf · 1372eb2e)

- 원인: Rapier 모양 만들기는 섬 전체를 200 ms마다 3 ms씩 도는 느린 배경 훑기였고, 새 메시는 두 번째 바퀴에야 모양이 됐어요. 그래서 방에 막 들어간 뒤나 철창 문이 움직인 뒤 수십 초 동안 옛 모양(없는 의자, 닫힌 문짝)이 남았어요.
- 자리 바꿈(방 출입, 8 m 넘는 순간 이동, 택시 · 기차 · 배에서 내림, 로그인)마다 그 자리 모양을 프레임마다 8 ms씩 한 바퀴 만들고, 끝날 때까지 걷지 않아요(최대 8 s, 넘으면 `[충돌 준비 8초]` 오류 기록). 짧은 로딩 창은 0.3 s 뒤에도 안 끝났을 때만 떠요. `PlazaReady().shaped`.
- 방 안 고정 물건은 첫 바퀴에 바로 모양(집 방의 옮기는 가구는 제자리 확인 그대로). 배경 훑기는 할 일이 남았으면 매 프레임 3 ms.
- 문 근처 몸 줄임(DOOR_PLAYER_R 0.28)을 Rapier에도: 캡슐 두 개(넓은 것 0.45 · 좁은 것 0.28), 문 근처와 구치소 철창 문 근처에서 좁은 것.
- 철창 문이 움직이면 바로 다시 모양.
- 김우성 대화창은 로딩 화면이 걷힌 뒤 열림.
- 시험: dalmaru-walk에 풀린 뒤 철창 문 밖으로 걷기 · 관공서 대기 의자 앞에서 멈춤 · 방 9곳 모양 시간. PC(이 PC, 스탠드인) 119~306 ms, 다시 들어가기 142 ms.
