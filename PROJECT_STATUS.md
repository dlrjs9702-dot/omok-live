# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.474 Rapier 켜기 (결정 205 · 206)

- 모두에게 Rapier 켬: `rapier-walk.js` RAPIER_ON = true. 끄는 스위치는 그대로(주소 `?physics=circles`, 관리자 · 시험 `PHYSICS=circles`) — 되돌릴 때 씀.
- 켤 때 모양 두 바퀴를 8 ms씩 나눠 함(한 번에 하면 화면이 2초 멈춤). 로딩 화면 「땅 · 충돌 준비」는 이 일이 끝난 뒤 끝남(onAt). 켜는 중에 다시 켜라 하면 끝날 때 답함(전엔 '꺼짐'으로 답함).
- 고친 것 (켜고 e2e 돌리다 찾음):
  - 두 모양 사이 구석에 대고 걸으면 몇 cm씩 왔다 갔다 → 요청한 걸음의 1/5도 못 가면 멈춤(오를 수 있는 비탈은 예외).
  - 속 빈 모델(관공서 고화질 LOD가 없을 때 남는 모델) 안의 원은 모양이 없어 앞면 틈으로 들어감 → 자기 모양이 원 한가운데를 덮지 못하면 그 원의 옛 기둥을 남김.
  - 사람 원에 1 cm 밀려도 '새로 놓임'으로 보아 기대던 벽을 통과 → 1 m 넘게 옮겨졌을 때만 놓인 것으로 봄.
  - 태그 목록(setTagged) 원도 다른 원처럼: 모델이 대신하면 기둥을 빼고, 모델이 사라지면 기둥을 되돌림.
  - 투명하게 흐려진 건물(카메라 앞)은 이미 만든 모양을 그대로 둠.
  - 창이 닫힌 뒤의 포커스: close 이벤트가 한 박자 늦게 와서, 그 사이 Enter로 연 채팅의 포커스를 빼앗아 닫았음 → 아무도 포커스를 안 가졌을 때만 섬으로. 사진 모드를 나갈 때 셔터 버튼이 숨으면 섬으로 포커스(I 가방이 안 열렸음).
- 시험: CI는 PC · 폰 모두 Rapier 켠 채로(skin-support `PHYSICS`, 기본 rapier). island-view-modes LOADTIME이 켜짐과 「땅 · 충돌 준비」 ≥ onAt 확인. 유닛 rapier-walk-464(구석 멈춤, 속 빈 모델 기둥). 광장 충돌 시험은 걸음을 각 화면 프레임마다 잼(Rapier로 읽기가 느려져 100 ms 간격이 0.3 s가 됨).
- 폰(S21+) 낮음 · 높음 6곳: fps 57.8~59.8로 원 방식과 같음. JS 힙 원 276 MB → Rapier 343 MB(+67 MB; 473 측정 +161 MB는 모양을 한 번에 다 만든 값).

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
