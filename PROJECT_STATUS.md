# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.460 한판마당 H2 — 총알 피하기 · 질주 레이싱

- 게임 파일: bullets.js, racing.js, racing-core.js(1인칭 · 자유 코스 · 온라인 · 이어하기 뺌). 점수 규칙은 순발력 규칙에.
- 게임관 카드 · 아이콘, 기록의 탑 · 칭호 · 주간 트로피(에셋 187), 게임관 별 21게임.
- 레이싱 위 글 「기록 · 보통」(시간 게임), 순발력 위 글 · 숫자 그림자 + 작은 글 진하게(밝은 연석 위에서도 읽힘).
- DESIGN.md 색 표: 총알 피하기 #7c3aed · #3b0764, 질주 레이싱 #dc2626 · #7f1d1d.
- 시험: 유닛 solo-ranking · reflex-server · gamehall-stars-457 · solo-stars(21게임), e2e hanpan-h2.

## v1.10.459 도박장 안 다른 사람 높이 (문제 기록 ff5b6754)

- 원인: 다른 사람 높이를 정할 때 도박장(space 'den') 바닥 DEN.ROOM.y가 빠져 섬 땅 높이를 써서 1 m 묻혀 그려짐.
- 고침: plaza-scene.js 다른 사람 높이에 o.space === 'den' ? DEN.ROOM.y.
- 시험: e2e island-den 두 사람 높이(고치기 전 1.0 m 재현 확인).

## v1.10.458 첫날 안내 (결정 140~147 A)

- 7단계: move → camera → attend → rod → fish → games → menu(잡초 · 납품 뺌).
- 출석은 「오늘 출석하기」로, 낚싯대는 사거나 이미 있으면, 물고기는 잡으면 넘어감. 화살표는 백화점 · 가까운 물가.
- 끝 알림에 「백화점 1층 노점에서 팔아요」. 보상 0P · 2,000P · 건너뛰기 없음은 그대로.
- 시험: 유닛 첫날 안내 단계, e2e 첫날 안내.
