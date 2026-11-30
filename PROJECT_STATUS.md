# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.452 집 꾸미기 ② 모양 (결정 28 · 29 · 31 · 45 A · 47 A, 확정안 §6, 에셋 165 · 167)

- 모양: 지붕 3(맞배 · 모임 · 기와) · 문 4(판문 · 유리 · 아치 · 격자) · 창 3(네모 · 둥근 · 덧문). 첫 모양 무료, 나머지는 한 번 만들면 내 것.
- 재료 상자: POST /api/home/exterior/box(문 왼쪽 상자 앞, 가방에 있는 만큼, 한 번에 한 목표, 다 차면 바로 내 것) · /box/cancel(넣은 것 돌려받기, 가방에 들어가는 만큼, 나머지는 상자에). 상자는 모두에게 보이고 반쯤 차면 반 모습.
- 공사: 색 5분 · 문 · 창 30분(옆 창 앞 발판) · 지붕 2시간(비계, 초록 가림막). 같이 바꾸면 가장 큰 공사. 발판 · 비계의 막는 원은 문 앞 · 대문 길 · 두 상자 자리를 비움. 안 가진 모양 409 NOT_OWNED.
- 그리기: 로더 attachHome — 몸 + 지붕 + 문 + 창 N개를 칠한 뒤 한 덩어리로(집당 그리기 1), 멀리는 몸 · 지붕 Low, 겨울 눈은 지붕 파일. 기와 지붕이 부서짐 · 압류면 decay.<상태>.<단계>.tile(167). tools/home-v2-data.cjs → public/plaza/home-v2-data.js.
- 경제 키 home:ext:scale 하나(결정 29).
- 시험: 유닛 home-shape-452 · glb-budget(home-v2) · island-asset-pipeline · floor-low · inventory-430, e2e my-home(PC · 폰) · dalmaru-walk · 운영 등록부 · 겨울 지붕 눈 · 마당 창고 · 크리스마스 집.

## v1.10.451 섬 위 남색 창 2곳을 종이로 + 옷가게 깨진 그림 (DESIGN.md:391)

- .guidePanel 안내 띠: 섬 위에서 종이 바탕 · 먹 글자 · 종이 선, 「안내 n/7」은 종이의 값 색. 밝은 테마 자동 규칙보다 우선.
- .dressDetail 옷가게 자세히: 섬 위에서 종이 카드 · 먹 글자 · 종이 선.
- 착용 전 / 착용 후 그림: 두 그림이 다 그려진 뒤에만 보임(빈 img가 깨진 그림 표시로 보이던 것).
- 「착용」 · 「선물하기」 흰 아이콘이 종이 단추 위에서 안 보이던 것 → 먹색.
- 시험: e2e island-guide(안내 띠 종이 + 4.5:1), dress-room(자세히 · 단추 줄 종이 + 4.5:1, 착용 전/후 naturalWidth > 0, PC · 폰).

## v1.10.450 집 꾸미기 ① 색 (notes home-decor-overhaul-draft §5, 결정 28 · 29 · 31 · 36 A) + 에셋 167 낡음 덮개

- 에셋 167: 기본 낡음 덮개 24파일(High · Low) 덮어씀, SHA256 확인. 기와용 16은 ② 때.
- 에셋 162: 구역 나눈 집 4단계(High · Low) + 공사 소품. 등록부 home.hut · house · manor · manor2(snow: true), home.paint_kit. 옛 지붕색 32파일은 다음 버전에서 지움.
- IslandHome.EXT: 외벽 8 · 지붕 8 · 문 6 · 창틀 4, 염료 표(§5-4, 「또는」은 앞이 모자랄 때만), 외벽 · 지붕 ×2, 경제 키 home:ext:scale(결정 29). 무료: 외벽 크림 · 문 갈색 · 창틀 나무색 · 옛 지붕 4색. 밝기 EXT.GAIN · 구운 평균 맞춤 EXT.MEAN(결정 124).
- 서버 POST /api/home/exterior: 바뀐 구역 염료를 가방에서 한 번에(모자라면 409 NEED_ITEMS + 목록), 요청 id 한 번만, 낡음 2 잠김, 5분 공사(ext.work) 뒤 바뀜, 공사 중 또 꾸미기 · 집 넓히기 막음. /api/home 목록에 ext · 염료 이름 · 배수.
- 화면: 문 왼쪽 1.6 m 「집 꾸미기」 띠(PC 오른쪽 · 폰 아래, 카메라 물러남), 색을 누르면 내 화면에서만 입혀 봄, 재료 가진/필요(모자라면 빨강), 공사 중 사다리 · 페인트 통 · 「칠하는 중」 팻말, 5분 뒤 다시 불러 모두의 화면에. 집 안 창의 지붕 줄은 「집 꾸미기로 옮겼어요」.
- 로더: 칠([r,g,b])이 합칠 때 흰색으로 읽히던 것 고침 — 마당 창고 지붕이 이제 집 지붕 색. attach의 집마다 paint · paintMean.
- 시험: 유닛 home-ext-450, island-asset-pipeline · glb-budget(목록 · 2층 큰 집 상한), e2e my-home 한 흐름(PC · 폰), 겨울 지붕 눈 · 마당 창고 · 크리스마스 집.
