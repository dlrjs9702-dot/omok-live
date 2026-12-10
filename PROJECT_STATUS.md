# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.497 방패 이야기 받기 고침 (293 A · 294 A)
- 고침: 시장 마루의 📜 부탁 → 할게요가 「잘못된 요청이에요」(400). 이야기 id 'cap_shield'의 '_'를 /api/island/event의 id 검사가 막았음(481부터). '_' 허용.
- 293 A: 캡틴 방패 5단계 역 앞 시험의 밤 조건 없앰(서버 NOT_NIGHT · 화면 nightNow · 단계 글).
- 시험: station-quest에 마루에게 말 걸어 받기(변신 없으면 NEED_TRANSFORM, 있으면 받음) · 밤 시험 훅 없앰.

## v1.10.496 흔들림 3차 (285 A ① + 287 A ②)
- 게임: 감정을 바꿀 때 앞 감정의 한 번 동작을 끊음(emotes:8: 춤이 웃음 동작 뒤로 밀림).
- 시험: 고스톱 정산 fxBusy 기다림 · 주민 얼굴 감시 시각 · 대화 카메라 늦은 재열림 · 보기 모드 닫힘/의자 · 대화 뒤 카메라 복귀 poll · 반려동물 자전거는 빈 자리에서 B · 자리 비움 반투명 poll · 크리스마스 미리 보기 끈 뒤 11월 날짜. 시간 늘리기 · 재시도 없음.

## v1.10.495 290 A 카메라 회귀 + 시장 마루 방패 (사용자 12-10, 바로 배포)
- 493 카메라: 방 안은 당기지 않음 · 밖도 3 m 밑은 당기지 않고 예전 비쳐 보기.
- 화면 점검 ② 도감에서 가방 종류 칩 숨김 · ③ 가방 구름 테두리 끝 둥글게 · ⑤ 폰 세로 힌트는 글자 폭만큼. ④ 폰 360 지도/버튼 줄 · ⑥ 큰 게시판은 뺌.
- 캡틴 아메리카 방패 이야기: 백화점 2층 계산대 → 시장 마루(관공서 문). 단계 · 진행 그대로.

## v1.10.494 482~490 묶음 검토 고침 (네온 검토, #654)
- 집 첫 방문 충돌체 2패스(C2), 집 그룹 Box3 캐시를 위치 열쇠로(C3), 방의 덜 끝난 잠금을 섬으로 안 들고 나옴(C4), 저장소 실패 때 구매 requestId 유지(B1), 문 잠금은 받은 표로 자기 것만 풂(C1), 트리 검사 hasOwn · 다 차면 TREE_FULL 먼저(C5 · C6), 달기 중 선택 막음 · 실패 뒤 새 트리(B2 · B3), 트리 claimId에 연도(A1).

## v1.10.493 272 A Rapier 카메라 + 행사 고리 (#652)
- 3인칭 카메라: 나와 카메라 사이 1.6 m 수평 광선(Rapier castWall)에 걸리면 그 앞으로 당김. 행사 가판대 · 대회 천막 · 카운트다운 판 · 선물 자루 · 썰매 · 요새 고리를 setGridSolids로 등록(전엔 늦게 넣어 원 걷기 격자에 없어 통과).
- 함께: #650 CI 탐방선 흔들림 고침(걸어 타기 시계를 SPACE부터, 느린 프레임 6 s까지; 시험 다리 밑 판정 20 m · 걷는 중에도).

## v1.10.492 277 B 이모지 → 그린 SVG 아이콘 1차 (결정 277 B ①, #650)
- index.html 스프라이트 26개(reflex 아이콘 15 재사용 + 새로 11), HUD 이모지 → `<svg class="ico">`, 알림 · 섬 창 제목 · 행사 제목 · 설치 안내의 맨 앞 이모지 중 그린 것이 있는 것만 아이콘으로(이름 · 남의 말 · 게임 기호 그대로). 채팅 감정 이모지는 그대로.
- 남은 것(줄 가운데 · 끝 이모지, 게임 결과 카드, 로딩 카드, 섬 표시)은 다음 PR.

## v1.10.491 277 B 한글 본문 글꼴 + 섬 창 종이 표면 (결정 277 B ②⑤, #649)
- ② Pretendard 1.3.9(OFL) 나눈 woff2 92조각 `public/fonts/pretendard-1.3.9/`, swap, 1년 immutable 캐시, Inter 뺌. ⑤ 섬 창 scrollbar-color · ::selection · caret-color 종이 · 먹색.
- 시험: 로컬 서버 글꼴 적용 · 받은 조각(로그인 6조각 158 KB), 유닛 전체. 실제 폰 확인 없음.

## v1.10.490 491 화면 점검 고침 5건 + 벤치 눈 (총괄 491 주문, #644)

- ① 세로 폰: 행사 띠 폭을 지도 왼쪽까지, 두 줄까지 ② 폰 미니맵: 원 안 · 안 겹치는 지명만, 이름표 14자 ③ 별마루섬 가까운 잎 빼기를 화면 가운데 원 밖까지 ④ 택시 정류장 이름판을 지붕 위에 눕힘 ⑤ 거울호수 위는 깊은 물 파랑. 확인: 광장 벤치 눈 판을 111 벤치에 맞춤.
- 시험: island-view-modes PC · 폰 + island-taxi-stops e2e, 같은 자리 사진 8곳. 실제 폰 확인 없음.

## v1.10.489 크리스마스 12-30 연장 + 490 검토 고침 (결정 234 · 271 A, 총괄 줄 #645)

- 크리스마스 `end` 12-30, 새 `feastDay` 12-25: 성탄 저녁 모임(`lastDayFrom`) · 양말 선물은 25일 그대로.
- 490 검토 고침: ① 순발력 · 카드 판 시작 때 지난 판 정리(끝난 판 10분, 안 끝난 판 하루) + 계정당 20판까지(오래된 것부터) ② 판 끝 처리에서 대회 · 내기를 이야기 단계보다 먼저, 한 번만.
- 488 API 검토 P3: 문마다 `holdInput` 시작 시각을 다시 적음(문 두 개가 겹쳐도 각자 10초).
- 시험: island-calendar · festival-server · new-year-rehearsal · reflex-server 유닛, 유닛 전체. 실제 폰 확인 없음(화면 변화 없음).

## v1.10.488 방 드나들 때 조작 막기 + 로딩창 (사용자 12-09, 총괄 488 주문)

- 문 7곳(백화점 · 구치소 · 집 · 집 계단 · 관공서 · 거래소 · 도박장 · 박물관) 요청 중, 공간이 바뀐 뒤 새 공간 모양 · 모델 준비 + 2프레임까지(최대 8초), 로딩창이 떠 있는 동안 키 · 스틱 · 스페이스 · 클릭을 막음. 막는 동안 누른 키는 버림.
- 0.3초를 넘으면 짧은 로딩창. 로딩창은 `coverHold`, 문 · 가구 · 박물관은 `holdInput` 세기(겹쳐도 풀림이 맞음). 문 요청이 끝나지 않아도 `holdInput`은 10초 뒤 풀림(API 검토). CI 고침: 막는 동안은 「SPACE · …」 안내를 숨김(눌러도 버려지는 안내 없음), 짧은 로딩창은 따로 막지 않고 첫 로딩창만 막되 걷히기 시작할 때 풂. CI 2차: 막기가 끝난 뒤 0.5초도 SPACE를 버리고 안내를 숨김(연타가 막기 끝나자마자 「나가기」로 이어져 도로 나가던 것). API 검토 P3: 방이 모양을 갖춘 뒤엔 섬 쪽 파일을 최대 2초만 기다림(files가 전체 수라서).
- 시험: doorway.spec(다섯 방 들어갈 때 스페이스 연타해도 다시 안 나감, PC · 폰), loading-cover 유닛. 실제 폰 확인은 아직.

## v1.10.487 사용자 문제 기록 고침 (총괄 486 주문)

- ① 1facb261 구치소 문 · ② 1372eb2e 김우성 대화창: 1.10.478 기록, 482(#636)에서 이미 고침 — 코드 변경 없음.
- ③ 7cc5ed3a 눈썰매 언덕 · 눈 요새 통과: 축제 때만 보이는 원(r 0, 크기는 `on`)이 Rapier에 크기 0 기둥으로 만들어져 커지지 않았음. rapier-walk는 `max(r, on)`로 만들고, plaza-scene `blocksNow`는 r 0인 동안 통과. 같은 꼴(대회 천막 · 카운트다운 원)도 함께. 시험: rapier-walk-464 「486」.
- ④ 0a67c726 🔔 단추: `.islandTopRow .islandNewsTab{position:relative}`가 `.islandChatTab`의 top/left 14px를 밀림으로 받아 14 px 아래 · 오른쪽. `top:auto;left:auto`. 878x955 재현 → 같은 줄 확인.
- ⑤ 3a2e4dbf 대각선 배치: 섬 대회 천막 · 가락 · 크리스마스 마켓 노점 셋을 대청마당 축(yaw π, 앞 +z)으로. 배치 규칙 notes docs/placement-rules.md.
- ⑥ 00ed207f 방 그리기 느림: 백화점 1층 들어갈 때 새 파일 101개 · 약 2 MB를 문을 지나는 순간 한꺼번에 받음(로컬 0.5초, 배포에선 연결 따라 몇 초). 고치려면 문에 다가갈 때 미리 받기 — 따로 묶음으로 제안.
- ⑦ e9b6c4e8 · b7d82baf Rapier 느림/미적용: 조사만. b7d82baf 사진은 관공서 대기실 — 482에서 방 모양 준비(로딩창) 고침. e9b6c4e8 광장 게시판 화단 둘레: 오르막으로 판정돼 미끄러지듯 느려지는 규칙(474)으로 추정.
- 시험: issues-486(🔔 CSS · 천막/노점 축), rapier-walk-464, 전체 unit.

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
