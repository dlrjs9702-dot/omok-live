# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.453 집 꾸미기 ③ 붙이는 것 + 외벽 재질 (결정 48 A, 확정안 §7, 에셋 165)

- 붙이는 것 16: 현관 위 3 · 지붕 위 3 · 창 아래 4 · 문 옆 4 · 처마 2. 한 자리에 하나. 단계별 자리(48 A): 오두막 지붕 위 · 창 아래 → 작은 집 + 현관 위 → 큰 집 + 문 옆 → 2층 큰 집 + 처마. 넓히면 자리가 늘고 단 것은 그대로.
- 외벽 재질: 회벽(기본) · 나무 판자 · 벽돌 · 돌. 오두막은 통나무 그대로.
- 얻기: ②의 재료 상자(target add:<id> · mat:<id>), 경제 키 home:ext:scale 하나. 달기: POST /api/home/exterior { add, mat } — 가진 것만(NOT_OWNED), 없는 자리 NO_SLOT, 오두막 외벽 NO_WALL, 자리 안 맞음 BAD_ADDON. 달기 · 떼기 30분, 외벽 2시간.
- 그리기: 붙이는 것도 집과 한 덩어리, 그 자리 몸 기본 장식 숨김. 외벽 그림은 wall만 따로 재질(집당 그리기 2, 같은 그림 공유). 등은 밤에 빛남. 부서짐 · 압류면 숨김.
- 저장 { 자리: id }, 집과 합쳐 그려 90 m까지 보임(확정안과 다른 점, 총괄 확인).
- 시험: 유닛 home-addon-453 · home-ext-450 · home-shape-452 · island-asset-pipeline · glb-budget · floor-low, e2e my-home(PC · 폰).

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
