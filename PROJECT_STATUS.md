# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.441 ④ C1 · C2 — 막는 것 한 곳에서 · 쓸어 가며 검사 (결정 62 「5 B」)

- C1 막는 것 한 곳에서: 서버가 주민 · 이벤트 · 채집을 비키게 하는 원(자연물 · 마을 · 구조물, 8,096개)마다 화면에서도 막는지 e2e dalmaru-walk가 봄(`GET /api/test/island/solids`, 화면 `solidsAt(x, z, any)` — 지금 꺼져 있는 것(책수레)도 있는 것으로). 처음 돌리니 49개가 화면에 없었음: 48개는 화면이 땅에 놓지 않아(island.js `settled`) 그리지도 막지도 않는 통나무 — 공유 `natureSolids`도 같은 `settledSpot`으로(바위처럼), 1개는 꺼진 책수레.
- C2 쓸어 가며 검사(plaza-scene `tryMove`): 0.3 m 넘는 한 걸음(3 m 이하)은 0.3 m마다 밀어내기 — 주민 `move`와 같음. 빠른 자전거 · 느린 프레임의 긴 걸음이 목책 반 두께를 넘어가던 것.
- 시험: 유닛 collide-441(놓이지 않은 통나무는 서버 목록에 없음 · 모형 목책을 한 번 보기는 넘고 쓸어 가기는 못 넘음), e2e dalmaru-walk · bicycle · island-solids · climb.
- C3 내비메시 실험은 npm 내려받기 허락 뒤(코드 변경 없음).

## v1.10.440 ④ P2 · P3 — 하루 줄에 긴 프레임 비율 · 같은 재기 도구로 PC와 폰 (결정 62)

- P2 하루 `[client]` 줄: 화면이 15분마다 보내는 성능 보고에 「지난 보고 뒤 50 ms 넘은 프레임 %」(`long`, 100프레임 넘을 때만)를 싣고, 서버가 기기별로 `long: { n, p50, p90 }`를 더해요(lib/client-report, 0~100으로 자름 · 다시 켜져도 이어짐). 장면이 세는 곳은 하나(`LONG_MS = 50`, plaza-scene `longFrames`) — 「성능 재기」 표의 `over50`과 새 `long` %도 같은 50 ms.
- P2 · P3 재기 도구 `tools/perf-run.cjs`: 이 저장소 서버를 빈 데이터 폴더로 띄우고 손님 하나로 섬에 들어가 관리자 단추와 같은 `PlazaDebug().perfRun`을 돌려 표와 JSON을 남겨요. 그냥 돌리면 이 PC 크롬(그래픽 카드 그대로, 자동화 표시 없이), `--phone`이면 USB로 연결한 안드로이드 폰의 크롬 새 탭을 adb로 몰아요. 이 PC(RX 570) 낮음 · 높음 68~69.6 fps · 50 ms 넘은 프레임 0, 폰(S21+) 59.7~59.8 fps · 0.
- 「성능 재기」 그리기 수: PC 높음은 후처리를 거치며 그릴 때마다 수를 다시 세서 1로 나오던 것 → 한 프레임 전체를 셈(높음 239~407).
- `[perf]` 줄에도 `long` %.
- 시험: 유닛 client-report(긴 프레임 비율) · perf-439.

## v1.10.439 ④ 엔진 대신 셋 P1 — 폰 실측 · 성능 재기 · 장면 계산 줄이기 (결정 62 · 101 · 102)

- 장면 위치 계산 줄이기(plaza-scene): 장면 자체는 위치 행렬을 다시 만들지 않고(`scene.matrixAutoUpdate = false`), 장면에 바로 붙는 물체마다 `childadded`로 감싸서 숨겨진 물체는 건너뛰고 다시 보일 때 한 번 강제 갱신. 택시 정류장 표지 · 도로 표지 · 탑승 표시 · 차선 · 광장 택시 길은 처음 한 번 계산 뒤 고정(island-taxi-scene). 한 프레임 `updateMatrixWorld` 호출 16,213 → 6,502(PC).
- 결정 101: 자동 화질이 한 단계 내리는 기준 — 손가락 화면(`(pointer:coarse)`)만 느린 시간 30 % 넘으면, PC는 그대로 50 %.
- 관리자 「성능 재기」(관리자 창): 섬에서 누르면 약 1분 동안 다섯 곳(대청마당 · 정류장 앞 · 별마루다리 · 마을 거리 · 숲) × 화질 낮음 · 높음(정류장은 건물 비침 켬 · 끔)을 재서 표(fps · p95 · 50 ms 넘은 프레임 · 스크립트 ms · 그리기 수)로 보여 주고, `POST /api/admin/perf`로 서버 로그 `[perf]` 한 줄(이름 · 아이디 없음, 60초에 한 번).
- 프레임 시간이 거꾸로 가면 0으로(시험의 가짜 시계가 진짜 시간보다 작게 시작할 때 내 위치가 NaN이 되던 것).
- e2e island-assets:334 「동작 줄이기에서도 수동 시점과 이동 유지」: main에서도 4~8번에 1번 실패 — 가짜 시계 설치 직후 프레임이 아직 진짜 시간이라 키가 먼저 들어가고, `fastForward`가 프레임을 한 번씩만 돌려 부하 속 걷기 0.12 m. `runFor`로 바꿔 3명 동시 10/10.
- 폰 실측(S21+, 결정 102): 높음 다섯 곳 59.6~59.7 fps(27.6 °C), 이어서 자동 세 바퀴 내내 높음 유지 58.5~59.7 fps · 50 ms 넘은 프레임 0~1(33 °C까지). 스크립트 중앙값은 식었을 때 10~11 ms, 데워지면 12~18 ms — 순서를 바꿔도(자동 → 높음) 같아서 화질 모드가 아니라 온도 탓. 이번엔 느린 프레임이 30 %에 못 미쳐 자동이 내려갈 일이 없었음(내려가는 기준은 유닛으로만 확인).
- 시험: 유닛 perf-439, e2e island-assets · island-taxi-stops · island-taxi-yield · island-view-modes · plaza · island-map · island-solids · economy-admin · admin-issue-log.
