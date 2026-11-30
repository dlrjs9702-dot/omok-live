# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.456 잡화점 「오늘의 물건」 (사용자 결정 「전부 추천」, 에셋 185)

- 자리: 진열판 앞줄 4자리 today:0~3. 놀이 물건 넷은 가운데 곤돌라 빈 면으로(계속 팜).
- 무엇: 집 재료 3(광석 9 · 나뭇가지 · 잔가지 · 작은 돌 · 퇴비 · 나무 열매 · 버섯 · 푸른 버섯 중) + 소모품 1. 작물 · 물고기 · 곤충 · 보석 · 별 없음. 서울 0시, 모두 같음(IslandStore.todayOf 날짜 씨앗).
- 값 · 한도: 재료 상인 값 × store:todayMul(2), 소모품은 제 값(상인 값 없음, 총괄 확인). 한 사람 물건마다 하루 store:todayMax(20)개, 넘으면 409 TODAY_MAX. 재료는 「산 것」 표시.
- 모습: 에셋 185 자루 · 바구니(keepNodes, fill만 복제해 재료 색). glb-budget 파일 예외(몸 + fill 두 메시).
- 0시에 가게 안이면 목록을 다시 받음.
- 시험: 유닛 store-today-456 · store-tools · island-asset-pipeline · glb-budget, e2e general-store.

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
