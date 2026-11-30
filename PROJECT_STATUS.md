# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.450 집 꾸미기 ① 색 (notes home-decor-overhaul-draft §5, 결정 28 · 29 · 31 · 36 A) + 에셋 167 낡음 덮개

- 에셋 167: 기본 낡음 덮개 24파일(High · Low) 덮어씀, SHA256 확인. 기와용 16은 ② 때.
- 에셋 162: 구역 나눈 집 4단계(High · Low) + 공사 소품. 등록부 home.hut · house · manor · manor2(snow: true), home.paint_kit. 옛 지붕색 32파일은 다음 버전에서 지움.
- IslandHome.EXT: 외벽 8 · 지붕 8 · 문 6 · 창틀 4, 염료 표(§5-4, 「또는」은 앞이 모자랄 때만), 외벽 · 지붕 ×2, 경제 키 home:ext:scale(결정 29). 무료: 외벽 크림 · 문 갈색 · 창틀 나무색 · 옛 지붕 4색. 밝기 EXT.GAIN · 구운 평균 맞춤 EXT.MEAN(결정 124).
- 서버 POST /api/home/exterior: 바뀐 구역 염료를 가방에서 한 번에(모자라면 409 NEED_ITEMS + 목록), 요청 id 한 번만, 낡음 2 잠김, 5분 공사(ext.work) 뒤 바뀜, 공사 중 또 꾸미기 · 집 넓히기 막음. /api/home 목록에 ext · 염료 이름 · 배수.
- 화면: 문 왼쪽 1.6 m 「집 꾸미기」 띠(PC 오른쪽 · 폰 아래, 카메라 물러남), 색을 누르면 내 화면에서만 입혀 봄, 재료 가진/필요(모자라면 빨강), 공사 중 사다리 · 페인트 통 · 「칠하는 중」 팻말, 5분 뒤 다시 불러 모두의 화면에. 집 안 창의 지붕 줄은 「집 꾸미기로 옮겼어요」.
- 로더: 칠([r,g,b])이 합칠 때 흰색으로 읽히던 것 고침 — 마당 창고 지붕이 이제 집 지붕 색. attach의 집마다 paint · paintMean.
- 시험: 유닛 home-ext-450, island-asset-pipeline · glb-budget(목록 · 2층 큰 집 상한), e2e my-home 한 흐름(PC · 폰), 겨울 지붕 눈 · 마당 창고 · 크리스마스 집.

## v1.10.449 작은 손질 7 (총괄 449 목록)

- 게임관 스도쿠 · 네모로직 카드: 「처음 푼 한 번만 포인트」 → 「처음 푼 기록만 남아요」(포인트 없음, reflex 문구와 같게).
- 밝은 테마 안 보이던 글자: .chatJumpBtn(초록 바탕 초록 글자 → 흰 글자), .boardOverlay · .twentyCategory · .twentyStatus · .twentyPrivate(밝은 바탕 흰 글자 → 진한 글자). theme-light.css 손 고침. .twentyResult는 진한 초록 바탕이 그대로라 흰 글자 유지. e2e plaza Esc 메뉴에 4.5:1 대비 검사.
- 주민 이름표 색: 10~27번(꽃님~다래) 18색 추가, 28명 모두 흰 글자 4.5:1 이상 · 서로 다른 색.
- 일일 미션: 랜드킹(준비 중) 1판 완료를 마라톤처럼 RETIRED(안 뽑음, 이미 받은 날은 그대로). 팬데믹은 그대로.
- 주민 말투: 한결 해요체, 느티 하오체(「내 제자 AI」 → 「정자 바둑판 상대」), 꽃님 「새싹아」.
- 확인 창: 친구 끊기 · 부탁 그만두기 · 의상 선물 · 변신 의상 사기 · 판 끝내기 · 기권의 브라우저 confirm → 섬 종이 확인 창(askYesDialog, 섬 위는 종이 · 게임방은 게임관 모양). 관리자 화면 confirm은 그대로.
- 이벤트 창: 「오늘 하루 보지 않음」 그대로 입력 → 「오늘 하루 보지 않기」 체크 상자, 체크하고 닫으면(나중에 · 받기 · Esc) 오늘 다시 안 뜸.
- 시험: 유닛 small-449 · missions, e2e event-reward · plaza(대비) · island-quest-list · my-home · transform-shop · dress-room.

## v1.10.448 달무리 사목 ② AI (결정 114 A) · 우레 바위 내리기

- 게임방 「상대: AI」에 달무리 사목(app.js 방 만들기 AI 고르기, room-ai GAMES, 워커 THINK, server applyMove 6번째 인자로 밀기). 한판마당 AI 화면은 없음 — 게임관 'ai' 분류에도 안 넣음(윷놀이와 같음).
- AI는 lib/games/orbit4.js 안(aiPick): 게임 자체 applyMove로 두어 보므로 규칙과 어긋날 수 없음. 쉬움: 이기는 수 → 바로 지지 않는 수 중 무작위. 보통: 2수. 어려움: 4수 알파베타, 한 수 0.9초 상한(초반 3수 · 중반부터 4수, 평균 0.57초).
- AI 대 AI(일회용 스크립트): 보통 1,000판 선공 369 · 후공 330 · 무 301, 쉬움 1,000판 345 · 219 · 436, 어려움 100판 39 · 18 · 43. 선공 승률 36.9% · 34.5% · 39%(결정 59 기준 60% 아래). 승부만 선공 비율 52.8% · 61.2% · 68.4%(어려움은 57판).
- 우레 바위(총괄): 1.8배 바위 밑 테두리가 내리막 쪽에서 최대 0.85 m 떠 있어(High · Low 꼭짓점으로 잼) 0.9 m 내림(isle2-props ROCK[3], island.js 그리기 · island-tigers 낮잠 높이 1.53 → 0.63 · 뛰어오르기 끝 높이 같이).
- 시험: 유닛 orbit4-ai(세 수준 끝까지 · 모든 수 규칙 통과 · 밀기 · 이기는 수 · 쉬움이 바로 지는 수 피함 · 어려움 1초 안), room-ai-server(달무리 AI 방에서 AI가 먼저 두고 받아 둠, 포인트 없음), island-tigers(낮잠 0.63).
