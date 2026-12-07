# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.473 Rapier 1단계 ③ 실내 (결정 203 B · 204 C, 스위치 꺼짐)

- 실내도 바깥과 같은 방식(`plaza-scene.js` PHYS_ROOMS): 방마다 사각형(벽 1 m 밖까지)이 그 안 메시를 원처럼 가짐 — 방 바닥 위 몸 띠(0.3~1.7 m)로 자르고 사각형으로 자름. 관공서 · 백화점 4층 · 감옥 · 박물관 3방 · 거래소 · 도박장 · 집(필지마다 1 · 2층, 큰 집 크기).
- 방 안 걷기: `physics.move(…, 방 바닥 y, flat)` — 땅 칸 없이 그 높이. 켜면 방 상자(clamp) 안 씀; 끄면 예전 그대로.
- 규칙은 그대로: 감옥 수감자는 칸 안, 방문객은 칸 밖. 관공서 창구 뒤(직원 자리)는 Rapier 투명 벽 하나(deskLine, island-terrain 내보냄).
- 서버(결정 204 C): 방 안 위치는 벽(0.3 m 안)까지만 — 바깥처럼 가구는 안 봄(server.js roomWalls · museumWalls · homeWalls · jailWalls · townhallWalls). 관공서 창구 줄 · 감옥 칸은 규칙이라 남김.
- 고친 것: 사람 · 펫(makeCharacter · petHolder 뿌리, userData.noPhysics)은 모양 스캔에서 뺌 — 멈춰 선 구운 몸이 충돌체가 되어 내가 내 안에 갇혔음. 놓인 자리가 모델 안이면 그 모델에서만 걸어 나갈 수 있음(다른 벽은 그대로 막음). 세 번 움직인 메시는 10초 쉬고 다시 봄(집 가구 옮긴 뒤 다시 충돌).
- 시험: 유닛 rapier-walk-464(놓인 모델에서 나오기, 뒤 벽은 막힘), room-walls-473(서버: 가구 옆 그대로, 벽 · 창구 뒤 막힘), island-jail. 로컬 Rapier 켜고: 방 9곳 16방향 걷기 방 밖 0, my-home 8개, 방 관련 e2e.
- 폰 측정은 1단계 표에(총괄에게 보고).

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
