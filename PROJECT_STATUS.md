# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.459 도박장 안 다른 사람 높이 (문제 기록 ff5b6754)

- 원인: 다른 사람 높이를 정할 때 도박장(space 'den') 바닥 DEN.ROOM.y가 빠져 섬 땅 높이를 써서 1 m 묻혀 그려짐.
- 고침: plaza-scene.js 다른 사람 높이에 o.space === 'den' ? DEN.ROOM.y.
- 시험: e2e island-den 두 사람 높이(고치기 전 1.0 m 재현 확인).

## v1.10.458 첫날 안내 (결정 140~147 A)

- 7단계: move → camera → attend → rod → fish → games → menu(잡초 · 납품 뺌).
- 출석은 「오늘 출석하기」로, 낚싯대는 사거나 이미 있으면, 물고기는 잡으면 넘어감. 화살표는 백화점 · 가까운 물가.
- 끝 알림에 「백화점 1층 노점에서 팔아요」. 보상 0P · 2,000P · 건너뛰기 없음은 그대로.
- 시험: 유닛 첫날 안내 단계, e2e 첫날 안내.

## v1.10.457 게임관 별 3개 (결정 133~139 A, 에셋 186)

- 별: 혼자 게임 19개마다 동 · 은 · 금. 점수 게임은 paid 기록 기준 · 역대 1위의 55% · 80%(고정), 깨기 게임은 쉬움 · 보통 · 어려움. lib/solo-stars.js.
- 지난 기록도 한 번에(soloStarsSync), 너무 빠른 기록은 셈하지 않음. 포인트 없음.
- 보상: 별 10 · 25 · 40에 칭호 + 마당 장식(에셋 186 별빛: 작은 별 등 · 별 아치 · 큰 별 탑, 아치는 기둥만 막음).
- 화면: 게임관 카드 · 내 업적에 별. /api/solo/stars.
- 시험: 유닛 gamehall-stars-457 · solo-stars 자체 검사 · 파이프라인 id, e2e 게임관.
