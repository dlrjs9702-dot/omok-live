# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.462 문제 기록 관리자 취급 · 답 한 줄 · 이용자 한도 (결정 169~172 A, 쓰기 허용은 그대로 — 결정 B 12-05)

- 관리 화면 계정 「권한」에 「관리자 취급」(world issueOwners, POST /api/admin/keys/<id>/issueOwner, 관리자만). 그 계정 · 관리자 기록은 by.owner(지시).
- 쓴 사람 고르기 맨 앞 「관리자 · 내 계정」 · 「이용자 전체」, 「열린 것 복사」도 고른 칸대로. [issue] 줄 who: 'owner' | 'user'.
- 답: action 'reply' 100자(관리자만, 빈 값은 지움, 띄어쓰기 하나로), 이용자 「내가 쓴 기록」에 「답: …」. [issue] 'reply' 줄은 by 없이 reply만.
- 한도: owner 아닌 기록은 계정마다 서울 날짜 하루 5(429 ISSUE_DAY) · 열린(open+doing) 20(409 ISSUE_OPEN). 500 한도는 이용자 기록 · owner 기록 따로.
- 시험: 유닛 issue-writers 462(켜기 관리자만 · 5 · 20 · owner 제외 · 답 길이 · 이용자 답 못 씀 · 남의 답 안 보임 · 로그에 이름/토큰 없음 · 띄어쓰기), e2e admin-issue-log 답 저장.

## v1.10.461 Codex 441~451 검토 고침 (결정 166 A, P1 8 · P2 10 · P3 2)

- P1-1 · P1-8 칠하기: 염료와 공사(pending)를 한 걸음에, 저장이 안 된 공사는 다음 요청에서 올림(ext.last로 한 번만), 요청 id 180일(최대 5,000).
- P1-2 · 3 · 4 관리자 배치: worldEdit 안에서 rev 비교 · 저장, 목록 빠짐 400 · 400개 넘으면 통째 거절, 기록 먼저 · 기록 못 읽으면 저장 안 함.
- P1-5 수조: hometank 문서에 미완료 넣기 → 다음 수조 요청 · 내 집 문에서 마무리(수조 아니면 가방).
- P1-6 택시: 안 탄 표 7일, 끝나지 않은 승차는 한 번 다시(taxi_resumed), 끝나면 taxi_done. 433 P1-9 시험을 이 규칙으로.
- P1-7: 옛 두 마리 묶음 되돌리기는 제 묶음으로(undoIntoLot), JSON · PostgreSQL.
- P2-9 ~ 18: 집 교체 때 로더 detach(#605) · 공사 끝나면 고른 값 새로(#605) · 옷 비교 want/ready(#606) · 공사 중 옛 지붕 거절 · 재료 셈 서버처럼 · 나무 · 덤불 · 바위 저장 yaw · 배치 읽기 재시도 · 배 타기 nearDock · 배치 도구 옮긴 자리에서 잡기 · 사목 AI 동점 재탐색.
- P3-19 · 20: [perf] null · fail, 빈 배치도 반영 rev.
- e2e 실제 시계 기대는 시계 · 섬 시간 · 장식으로 고정.
- 시험: 유닛 codex-461(JSON 서버 + 저장소 JSON · PostgreSQL), layout-443 · codex-p1-433 · codex-p1-443 바꿈.

## v1.10.460 한판마당 H2 — 총알 피하기 · 질주 레이싱

- 게임 파일: bullets.js, racing.js, racing-core.js(1인칭 · 자유 코스 · 온라인 · 이어하기 뺌). 점수 규칙은 순발력 규칙에.
- 게임관 카드 · 아이콘, 기록의 탑 · 칭호 · 주간 트로피(에셋 187), 게임관 별 21게임.
- 레이싱 위 글 「기록 · 보통」(시간 게임), 순발력 위 글 · 숫자 그림자 + 작은 글 진하게(밝은 연석 위에서도 읽힘).
- DESIGN.md 색 표: 총알 피하기 #7c3aed · #3b0764, 질주 레이싱 #dc2626 · #7f1d1d.
- 시험: 유닛 solo-ranking · reflex-server · gamehall-stars-457 · solo-stars(21게임), e2e hanpan-h2.
