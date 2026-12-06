# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.467 로딩 화면 (결정 181 ②) + 겨울 장식 · 마켓 날짜 (결정 189 A)

- 첫 입장 덮개(`public/loading-cover.js` `state`): 실제 단계 받기(리소스 묶음 바이트, `GameBoot.progress()`) → 모델(장면이 돎 · 오는 모델 0) → 땅·충돌 준비(땅 그림 0 · 셰이더 첫 굽기 · Rapier가 켜졌으면 그 준비 `PlazaReady().physics`) → 입장(10장면 50 ms 안, 또는 준비 뒤 3초). 단계마다 실제 개수로만 나아감(가짜 퍼센트 없음). 넷 다 끝나야 걷힘 — 368의 20초 걷힘을 없애고 90초는 안전망(문제 보고 `[로딩 90초]`). 단계 시각은 `window.LoadingTimes`(island-view-modes e2e가 CI 기록에 `LOADTIME`으로 찍음). 짧은 덮개(장소 바뀜)는 그대로.
- 받다가 멈춘 파일(`public/game-boot.js`, U2 CI 「98%」): 파일마다 20초 동안 한 바이트도 안 오면 멈춤(느려도 오는 중이면 조각마다 다시 20초, 시험은 `gc.testFileTimeout`) → 다시 2번 → 그래도 멈추면 그 파일 없이 들어가고(워커가 쓸 때 서버에서 받음, 다음 접속에 다시 받음) 「일부 파일은 들어간 뒤에 받아요」 한 줄. 끊김 · 거절은 예전처럼 다시 시도 화면. 시도마다 `GameBoot.stalls`(파일 · 몇 번째 · 이유 · ms) → 서버 문제 보고 `[리소스 받기]`. 4개 넘게 빠지면 다시 시도 화면.
- 기다리는 카드(`cards`): 오늘의 섬(행사 · 날씨 · 대회 시각) · 내 할 일(받은 심부름 3) · 주민 한마디 · 도감 한 장 · 명예(연속 출석 · 내 주간 칭호) · 기기별 조작법 · 그새 바뀐 것(최근 공지 2). 6초마다 · 누르면 다음. 데이터는 가벼운 `GET /api/island/loading-cards` 하나(기억 · 읽기만, IP당 분 30회, 세션 없으면 할 일 · 명예 빠짐, 낮은 우선순위로 받기). 첫 입장 덮개와 로그인 전 리소스 묶음 화면(`#bootCards`) 둘 다.
- 결정 189 A: `IslandTerrain.isWinterFest` = 12~2월(3/1 0시 꺼짐), 새 `isXmasMarket` = 12월 ~ 1/1 01:00 — 마켓 가판대 · 사기(`/api/island/market/buy` CLOSED)만 따로. 해 넘김 예행연습에 1/1 00:30 열림 · 01:00 닫힘 · 1/15 켜짐 · 2/28 켜짐 · 3/1 꺼짐(재현 → 고침 → 통과).
- 측정(로컬, 빈 캐시, 소프트웨어 그리기): 전 — 받기 6.7~8.9초, 준비 12.2~14.2초, 덮개 걷힘 21.5초(20초 걷힘). 후 — 받기 7.2~7.5초, 모델 7.3~7.6초, 땅·충돌 12.4~13.2초, 입장 · 걷힘 15.8~16.6초. 첫 입장 리소스: 미리 받는 묶음 3,842개 124.2 MB 중 첫 입장 장면이 쓰는 것 약 910개 27.7 MB(약 24% · 22%) — 줄이는 방법은 제안만(총괄 보고).
- 시험: loading-cover 유닛(단계 · 카드 · 카드 API), new-year-rehearsal, asset-cache(멈춘 파일 한 개: 1.5초 × 3번 → 빠짐 · 안내 · 다음 접속에 받음), island-view-modes 로딩 화면(n/4 단계 줄 · 카드 누르면 넘김 · 화면 안 · 15px · 단계 순서).

## v1.10.466 날짜 시험 고정 + 해 넘김 예행연습 (결정 186 ④, 공지 없음)

- 시험 서버 시계: `TEST_SERVER_CLOCK=1`로 띄운 시험 서버만 프로세스 전체 시계를 옮김(`/api/test/server-clock { at }`, 옮긴 뒤 분 단위 정산 — 주간 · 행사 · 대회 · 세금 — 을 두 번 바로 돌림). 라이브 서버에는 없음.
- 해 넘김 예행연습 `test/new-year-rehearsal.test.js`: 12/30 → 12/31 23:50 → 1/1 0:00~1:00 → 1/4 0:10. 출석 연속 · 세금(하루 한 번, 낼 날 해 넘김) · 오늘의 물건 · 카운트다운(0시 칭호 한 번) · 대회 · 주식 · 별 · 12/28 주 정산(트로피 한 번). 다음 해에는 `YEAR`만 바꾸고, 그해 행사를 달력에 넣어야 통과(지금 달력은 2026년 것만).
- 유닛 날짜 고정: `test-support/fake-clock.js` `pinClock()` — 시험과 그 서버를 2026-11-11 12:00(수, 행사 · 장식 · 대회 없음)에 같이 맞춤. 17개 파일. 확인: `FAKE_REAL_SHIFT` + `NODE_OPTIONS=--require`로 「실제」 시계를 12/31 23:59:30 · 1/3 23:59:40 · 10/15 14:05로 옮겨도 통과.
- e2e(결정 A): spec이 날짜 · 주를 스스로 계산하지 않고 서버 시각(`/api/test/now`, `serverClock`)을 씀 — 9개. 섬 대회 「시작!」 알림이 기다리는 알림을 가리던 14개 spec은 `quietContest(test)`(대회 시계 after → 끝나고 reset). 남은 위험: 서버가 시험 도중 자정 · 월요일 0시를 넘는 몇 초, 여러 spec이 같은 서버라 로컬 병렬 실행 때 대회 시계가 섞일 수 있음. 전체 가짜 날짜(B)는 하지 않음.
- 찾은 것: 해 넘김에서 고칠 곳은 없었음. 겨울 장식 · 크리스마스 마켓은 「12월」 규칙이라 1/1 0시(카운트다운 중)에 꺼짐 — 설계 확인 필요.
- CI chromium-2 묶음 순서에서 되풀이되던 두 실패(main 0047349d로 같은 목록을 돌려도 똑같이 실패 → 466 전부터 있던 시험 문제): island-pets는 b 화면이 섬을 싣고 셰이더를 굽느라 30 초 동안 멈춰 한 번 본 값(「나비」)이 30 초 뒤에 옴 → 두 화면 모두 `PlazaReady().ready`(파일 다 옴 · 첫 굽기 끝)까지 기다린 뒤 펫을 봄. U2 1366은 첫 진입이 리소스 묶음 약 5,700개를 받는 시간까지 방 15 초에 들어가 차가운 CI 서버에서 98%에서 끝남(멈춘 파일 없음, 받는 중) → 반복 전에 로비까지 한 번 들어가 묶음을 받고(60 초), 방마다 15 초는 그대로.

## v1.10.465 Codex 452~460 검토 고침 (결정 186, P1 9 · P2 7 · P3 2)

- 별 보상 가구: 준 기록을 `trophyClaims:<계정>`에 따로 남김(창고에서만 찾다가 벼룩시장에 맡기면 또 생김). 재료 상자: 물고기 길이(산 것 · 아닌 것 따로)를 상자에 두고 그대로 돌려줌, 상자 시작 때 필요량(`need`) 고정, 산 것과 아닌 것 따로 돌려받기, 가방 가득은 BAG_FULL 먼저.
- 오늘의 물건: 화면에 본 품목 · 값(`todayId` · `unit`)을 서버가 대조(TODAY_CHANGED), 같은 요청은 한도 대신 저장한 구매로(`storetoday.reqs`). 잡화점 구매 키를 `island_buy:<계정>:<요청>`로, 같은 키 다른 품목은 REQUEST_REUSED.
- 대회: 관리 화면이 회차 ID(`contestId`)를 보내고 서버는 다음 대회일 때만 그 칸(`<day>` · `<day>e`)을 바꿈. 오래 쉬고 온 첫 접속: 이전 방문일을 손보기 문서 `restFrom`에 두고 낡음 계산이 저장된 뒤 지움.
- 별: 정상 완료를 `solofair` 문서에 따로 세고, 남은 최단이 「너무 빠름」이면 그것으로 별. 레이싱: 서버 최대 240초(화면 제한과 같게, 시험이 맞춰 봄), 없는 효과음 4개 추가, 프레임 시간을 1/30초 조각으로 나눠 실제 시간대로, 시간 초과는 보내지 않음. 판 진행 검증(바퀴 · 생존)은 하지 않음 -- 리플레이가 필요해서 따로.
- 첫날 안내: 출석 · 낚싯대 · 물고기 단계는 서버 기록(출석일 · 가방 · 도감)으로, 오늘 이미 출석했으면 넘어감. 집 모델: 부품 하나라도 못 받으면 대체 집 유지 + 30초 뒤 다시, 실패 파일도 30초 뒤 다시 받음. 가구 돌리기: 휠 · Q/E 방향 전달.
- 유닛: box-codex-465 · visit-rest-465 · guide-codex-465 · racing-codex-465 · asset-retry-465 · place-turn-465, 457 별 · 456 오늘의 물건 · 대회 시험에 더함.
