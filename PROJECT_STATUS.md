# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.478 연말 특사 · 2027 달력 (결정 226 A · 질문 1 A)

- 연말 특사: 서버가 처음 켤 때 한 번(`island_world` `world:pardon_454_v1`, 한 트랜잭션에서 표시 줄을 먼저 잡음). 계정마다 탕감 = 체납 − (2026-12-01부터, 오늘 기준 체납이 됐을 수 있는 날(발행일 + 4일 ≤ 오늘)의 하루 세금 합). 454 휴식일(세금 0)은 빼지 않음. 0P가 된 계정은 반성문 줄 수 초기화(완납과 같음). `[economy] pardon-454 accounts N forgiven XP` 한 줄.
  - 파일 저장소(개발 · 시험)는 하루 세금 금액이 없어 12-01 뒤 세금 낸 날이 있으면 전부 남김(휴식일 키는 'rest'로 구분).
- 2027 달력: 수확제 · 크리스마스 · 카운트다운을 한 해 뒤 날짜로(`yearOn` — 날짜 · 흰 눈 날 · 점등 · 썰매, id도 -2027). 트리 점등은 이번 겨울의 행사(1~2월은 지난 12월), 썰매는 그해 행사. 2027년 행사 이야기 장은 새로 한 번 더 받음.
- 네온 두 번째 읽기 3건(탕감 계산 · 반성문 · 1월 트리 소등) 반영. 설날 · 1월 행사는 480.

## v1.10.477 작은 정리 (결정 224)

- 게임관: 준비 중 게임(랜드킹 · 잿빛 원정)은 목록 · 분류 수에서 뺌(목록 자료 `soon`은 그대로 — 열 때 지움). 랜드킹 업적 4개 숨김(`lib/achievements.js` GAMES에서 뺌, 전체 74 → 70). 팬데믹은 그대로.
- 주민 대사: MOODS를 28명 모두로(`island-cast.js` — 10~27번의 비 · 무지개 · 별 · 대회 · 겨울 대사가 적혀 있었는데 안 쓰였음). SEASON 표: 크리스마스 인사 18명(10~27), 새해 인사 28명(`newyear` — 서버가 연말 카운트다운 축제 동안 보냄), 콩이의 할로윈 인사(`halloween` — 할로윈 장식 동안). 콩이의 평소 대사 · 첫인사 · 부탁 · 근무 대사는 할로윈 말 없이.
- 문구: 시스템 문구(sendError · showToast) 상위 30개 해요체(결정 B, 표와 남은 것: notes `docs/haeyo-rest-477.md`). 윷놀이 2~4인, 스파이더 1·2·4무늬, 설정 효과음 「게임방·게임관」.

## v1.10.476 되살리기 도구 고침 (결정 222 · 223 리허설)

- `tools/backup/restore.js`: 대상 DB의 칸 타입을 먼저 읽고(`information_schema.columns`), `lib/db-backup.js`의 `restorePlan`으로 넣을 것을 정함.
  - json · jsonb 칸은 값이 글자여도 늘 `JSON.stringify`(글자 값을 그대로 넣어 island_world에서 'invalid input syntax for type json'이 났음).
  - 백업에는 있는데 대상 DB에 없는 표: 줄이 0개면 건너뜀(운영 DB에 남은 빈 tax_auto), 줄이 있으면 표 이름 · 줄 수를 말하고 멈춤.
  - (네온 두 번째 읽기) bytea 칸(메신저 사진 · 프로필)은 백업에 { type: 'Buffer', data }로 남음 → 바이트로 되돌림. NOT NULL json 칸(island_world.value)의 JSON null은 SQL NULL이 아니라 JSON null로.
- 시험: `test/db-backup.test.js` 476 — 빈 표 건너뜀 · 줄 있는 표 멈춤 · json 칸 글자 값 · text 칸 그대로.
