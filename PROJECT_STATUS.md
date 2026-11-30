# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.455 배치 도구 2단계 — 1인칭 들고 놓기 (결정 122 · 123 A, 문제 기록 495fbc04)

- 「1인칭」: 배치 도구 막대의 켜고 끄는 단추(처음 켜짐, gc.placeHand 기억). 켜면 위에서 보는 화면 대신 1인칭으로 걸으며 들고 놓기, 끄면 1단계 그대로.
- 미리보기: 가운데 십자가 가리키는 바닥(눈에서 4.5 m, 탁자 위 포함)에 반투명 미리보기, 못 놓으면 붉고 이유, 멀면 「조금 더 가까이」.
- PC: 클릭 · SPACE 놓기 / 빈손이면 집기, 휠 · Q · E · R 돌리기, 처음 클릭은 마우스 잡기. 폰: 십자 + 막대 「놓기」(빈손이면 「집기」) · 「돌리기」, 막대기로 걷기, 「한 칸씩」 뺌.
- 마당은 yardHand로 위에서 보기 없이 겨눔. 규칙 · 서버는 1단계 그대로. 손 모형 없이 미리보기 · 눈에서 4.5 m(총괄 확인).
- 시험: e2e place-tool(PC · 폰, 1단계 + 집 · 마당 1인칭), 유닛 layout-443 정규식.

## v1.10.454 작은 묶음: 등반 폰 단추 · 섬 대회 두 번 · 휴식 보호 (결정 117 A · 120 A · 121 A) + #607 P1

- 등반 폰 단추(121 A): 마우스 없는 화면에서 ← → · ↑ ↓ · 점프 큰 단추, 누르는 동안 키와 같음. 사다리 때문에 ↑ ↓도 더함(총괄 확인).
- 섬 대회 두 번(120 A): 14:00 + 21:00, 저녁 id contest_d<날>e — 상금 · 기록 · 기록의 탑 따로. 종목은 반 바퀴 떨어진 차례. 첫 시각이 늦어 저녁 천막과 겹치면 저녁은 쉼. 가락 「오늘 21:00」, 주민 「곧 ○○ 대회」.
- 휴식 보호(117 A): 마지막으로 들어온 날에서 4일째부터 그날 고지서 없음 · 기한 지난 고지서 체납으로 안 넘김 · 집 낡음 멈춤. 「들어온 날」은 예금 이자와 같은 기준. 압류 · 자전거/펫 금지는 보류.
- 주식 알림 「아직 거래 중」 판정을 시장 시계로(우연 실패 원인).
- #607 Codex P1(결정 167 A): 재료 상자 그만두기로 돌려받은 산 재료가 산 재료 표시를 잃던 것 — 넣을 때 산 수를 따로 두고 돌려줄 때 나눠 넣음.
- 시험: 유닛 resident-tax · island-farm · island-contest 자체 · island-stocks · box-bought-454, e2e climb(폰) · island-contest.

## v1.10.453 집 꾸미기 ③ 붙이는 것 + 외벽 재질 (결정 48 A, 확정안 §7, 에셋 165)

- 붙이는 것 16: 현관 위 3 · 지붕 위 3 · 창 아래 4 · 문 옆 4 · 처마 2. 한 자리에 하나. 단계별 자리(48 A): 오두막 지붕 위 · 창 아래 → 작은 집 + 현관 위 → 큰 집 + 문 옆 → 2층 큰 집 + 처마. 넓히면 자리가 늘고 단 것은 그대로.
- 외벽 재질: 회벽(기본) · 나무 판자 · 벽돌 · 돌. 오두막은 통나무 그대로.
- 얻기: ②의 재료 상자(target add:<id> · mat:<id>), 경제 키 home:ext:scale 하나. 달기: POST /api/home/exterior { add, mat } — 가진 것만(NOT_OWNED), 없는 자리 NO_SLOT, 오두막 외벽 NO_WALL, 자리 안 맞음 BAD_ADDON. 달기 · 떼기 30분, 외벽 2시간.
- 그리기: 붙이는 것도 집과 한 덩어리, 그 자리 몸 기본 장식 숨김. 외벽 그림은 wall만 따로 재질(집당 그리기 2, 같은 그림 공유). 등은 밤에 빛남. 부서짐 · 압류면 숨김.
- 저장 { 자리: id }, 집과 합쳐 그려 90 m까지 보임(확정안과 다른 점, 총괄 확인).
- 시험: 유닛 home-addon-453 · home-ext-450 · home-shape-452 · island-asset-pipeline · glb-budget · floor-low, e2e my-home(PC · 폰).
