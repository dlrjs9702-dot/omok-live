# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.472 Rapier 1단계 ② 땅 (결정 182 A, 스위치 꺼짐)

- 땅도 Rapier(`rapier-walk.js` groundAt): 섬을 그리는 같은 높이 함수(heightAt)로 32 m 칸 높이 지도(1 m 간격)를 만들어, 내 둘레 3 × 3칸만 두고 움직이며 새로 만듦(5 × 5 넘으면 지움). 줄 = z, 칸 = x(실험으로 확인).
- 캐릭터 이동: 60°까지 오르막, 0.4 m 턱 넘기. 몸 캡슐 발끝은 발 위 0.25 m(계단에서 높이 함수와 칸 사이 직선이 조금 다름). 내 높이는 그대로 높이 함수 — 그린 땅과 같음. 물가 · 바다는 예전 clearWay 그대로.
- 겹침 검사(벽 뚫림 막는 얇은 캡슐)는 그 자리 땅 높이에서.
- 시험: 유닛(25° 언덕 오름 · 절벽 막힘 · 칸 9개), dalmaru-walk Rapier 단계에 긴 계단 끝까지 걷기. 로컬: `PHYSICS=rapier` my-home 8개 통과, 박물관 · 큰 집 72번 0 뚫림.
- 실내(집 안 · 가게 · 박물관 방)는 아직 방 상자(clamp) — 다음 묶음.

## v1.10.471 Rapier 1단계 ① 모델 모양 충돌 (결정 182 A, 스위치 꺼짐)

- `?physics=rapier`(또는 `PlazaDebug().physics('rapier')`)일 때만. 꺼짐 = 예전 원 그대로(결정 178).
- 모델 → 충돌 모양(`plaza-scene.js` physicsScan · `rapier-walk.js` addModel/removeModel): 장면의 멈춰 있는 메시(두 번 같은 자리, 뼈 · 스킨 아님, 세 번 움직이면 제외)마다, 가운데를 덮는 막는 원을 찾아 그 원 땅 위 몸 높이(0.3~1.7 m) 안 삼각형만 잘라 원 안(팔각형)으로 다시 자름 → 작으면 볼록 껍질, 크면 삼각형 그물. 그 원의 기둥은 뺌. 모델이 없어지거나 바뀌면 충돌체를 빼고 기둥을 되돌림. 모델은 원을 작게(얇은 · 속 빈 것, 문 틈) 만들 뿐 크게 만들지 않음 — 원이 아직 바깥 선.
- 몸: 발 기준 0.3~1.7 m 캡슐(발 높이 따라감 — 지붕 아래는 지나가고 가슴 높이는 막힘).
- 훑기: 0.2초마다 3 ms씩 나눠서(한 번에 다 하면 13 ms), 큰 묶음(나무 수천 그루)도 나눠서, 삼각형마다 근처 원만(2 m 칸). 켤 때는 한 번에 두 바퀴.
- 지도 점검(mapCheck): Rapier 켜짐이면 Rapier가 길을 판단(문 · 쪽문은 예전처럼 열린 것으로).
- 시험: 유닛 rapier-shapes-471(껍질 · 문 틈 · 지붕 높이 · 꺼진 원 · 모델 빠지면 기둥 복귀), dalmaru-walk에 Rapier 켬 단계(모든 문 · 명소 닿음, 박물관 16방향 안 뚫림), e2e 전체를 `PHYSICS=rapier`로 켤 수 있게(skin-support).

## v1.10.470 포인트 · 물건 공용 틀 1단계 (결정 193 A)

- Codex 검토 P1 74건을 유형별로 셈: 서버 꺼짐 중간 22 · 같은 요청 두 번 15 · 검증 빠짐 8 · 두 탭 5 · 차익 3 · 기타 21. 가장 많은 두 가지를 `lib/once-op.js` 하나로.
- 틀: 저장소의 한 번만 쓰이는 기록(settlement)만 씀(새 표 없음). 키 `op_start:` / `op:<종류>:<계정>:<요청 id>`(계정을 키에 — 남의 id로 내 답을 못 봄). 같은 id가 다시 오면 그때 답(`runOnce`) 또는 각자 있던 처리(`beginOp`). 시작만 있고 끝이 없는 10분 넘은 것은 켤 때와 10분마다 종류별 정리(`settlersFor`) — 실제 결과를 먼저 보고 안 된 것만 되돌림. 끝난 기록은 7일 뒤 지움. 저장소 두 곳에 `pendingOps` · `pruneOps`, Postgres는 부분 색인 `point_settlements_op_idx`.
- 붙인 곳(동작 그대로): 잡화점 오늘의 물건(횟수 잡고 → 사기 사이에 꺼지면, 산 기록이 없을 때만 횟수 돌려줌), 택시 타기(요금 · 표 · 재개는 원래 기록 그대로, 끝 기록만), 수조 넣기(요청 id 새로 — 없으면 예전대로) · 놓아주기.
- AGENTS.md: 포인트 · 가방 API가 바뀐 PR은 review.mjs + 두 탭 · 서버 꺼짐 · 같은 요청 3줄 뒤 ready.
- 시험: once-op 유닛(JSON · Postgres 둘 다 — 같은 id 두 번 · 다른 계정 같은 id · 끝 기록 직전 꺼짐(산 것 유지 / 안 산 것 돌려줌) · 7일 지움 · 색인 사용).
