# Game Center 릴리스 기술 기록

릴리스별 구현·검증의 기술 이력이다. 현재 코드·버전은 [omok-live main](https://github.com/dlrjs9702-dot/omok-live), 진행 작업과 담당은 비공개 [STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/STATUS.md), 확정 결정은 비공개 [IDEAS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/IDEAS.md)를 확인한다. 운영 배포 상태는 Render에서 조회하고 공통 작업 규칙은 [AGENTS.md](AGENTS.md)를 따른다.

- **보관(2026-10-10):** 이 파일에는 최근 3개 버전만 둔다. v1.10.57 이전 기록과 앞으로 밀려나는 절은 비공개 [gamecenter-notes/archive/기술기록-PROJECT_STATUS.md](https://github.com/dlrjs9702-dot/gamecenter-notes/blob/main/archive/%EA%B8%B0%EC%88%A0%EA%B8%B0%EB%A1%9D-PROJECT_STATUS.md)에 있다(코드 주석이 가리키는 옛 버전 절도 그 파일에서 찾는다).

## 데이터 저장 구조

- `DATABASE_URL`이 설정된 환경의 PostgreSQL: 입장키·닉네임·관리자 메모·공지사항과 전체 게임 누적 전적/대전 결과를 영구 저장한다. 개발용 환경에서 `DATABASE_URL`이 없으면 각 저장소 모듈의 JSON 파일 방식을 사용한다. 구현 근거: `lib/access-store.js`, `lib/announcement-store.js`, `lib/match-records.js` 및 `server.js`.
- 서버 메모리: 게임방, 진행 중 대국, 세션, 초대, 로비·방 채팅(재배포하면 초기화). 실제 운영 배포 상태와 PostgreSQL 만료 대응은 Render 및 비공개 `STATUS.md`에서 확인한다.

## 코드 위치 참고

- 서버 `server.js`, 화면 `public/index.html`·`public/app.js`·`public/styles.css`, 게임 로직 `lib/games/`, 영구 저장 `lib/access-store.js`·`lib/announcement-store.js`·`lib/match-records.js`, 자동 공지 `lib/release-announcements.js`, 테스트 `test/`. 초기 `README.md`는 현재 기능의 기준 문서가 아니다.

## v1.10.465 Codex 452~460 검토 고침 (결정 186, P1 9 · P2 7 · P3 2)

- 별 보상 가구: 준 기록을 `trophyClaims:<계정>`에 따로 남김(창고에서만 찾다가 벼룩시장에 맡기면 또 생김). 재료 상자: 물고기 길이(산 것 · 아닌 것 따로)를 상자에 두고 그대로 돌려줌, 상자 시작 때 필요량(`need`) 고정, 산 것과 아닌 것 따로 돌려받기, 가방 가득은 BAG_FULL 먼저.
- 오늘의 물건: 화면에 본 품목 · 값(`todayId` · `unit`)을 서버가 대조(TODAY_CHANGED), 같은 요청은 한도 대신 저장한 구매로(`storetoday.reqs`). 잡화점 구매 키를 `island_buy:<계정>:<요청>`로, 같은 키 다른 품목은 REQUEST_REUSED.
- 대회: 관리 화면이 회차 ID(`contestId`)를 보내고 서버는 다음 대회일 때만 그 칸(`<day>` · `<day>e`)을 바꿈. 오래 쉬고 온 첫 접속: 이전 방문일을 손보기 문서 `restFrom`에 두고 낡음 계산이 저장된 뒤 지움.
- 별: 정상 완료를 `solofair` 문서에 따로 세고, 남은 최단이 「너무 빠름」이면 그것으로 별. 레이싱: 서버 최대 240초(화면 제한과 같게, 시험이 맞춰 봄), 없는 효과음 4개 추가, 프레임 시간을 1/30초 조각으로 나눠 실제 시간대로, 시간 초과는 보내지 않음. 판 진행 검증(바퀴 · 생존)은 하지 않음 -- 리플레이가 필요해서 따로.
- 첫날 안내: 출석 · 낚싯대 · 물고기 단계는 서버 기록(출석일 · 가방 · 도감)으로, 오늘 이미 출석했으면 넘어감. 집 모델: 부품 하나라도 못 받으면 대체 집 유지 + 30초 뒤 다시, 실패 파일도 30초 뒤 다시 받음. 가구 돌리기: 휠 · Q/E 방향 전달.
- 유닛: box-codex-465 · visit-rest-465 · guide-codex-465 · racing-codex-465 · asset-retry-465 · place-turn-465, 457 별 · 456 오늘의 물건 · 대회 시험에 더함.

## v1.10.464 Rapier 시험판 (결정 178 B, 이용자에게는 꺼짐 · 공지 없음)

- `?physics=rapier`(또는 `PlazaDebug().physics('rapier')`)일 때만 `@dimforge/rapier3d-compat` 0.21.0(정확한 버전, `/vendor/rapier/rapier.mjs`)을 늦게 받아 내 캐릭터 걷기를 KinematicCharacterController(캡슐)로 -- 땅은 그대로 heightAt, 충돌체는 y = 0의 기둥: 원은 원기둥, 박물관 · 큰 집(모든 자리)은 모델에서 잰 상자, 켜고 꺼짐은 blocksNow 그대로(public/plaza/rapier-walk.js). 벽에 붙은 채 한 걸음이 통째로 지나가는 경우를 3 cm 얇은 캡슐 겹침 검사로 막음. 끄면 받지 않고 원 방식, 불러오기 실패도 원 방식. 유닛 rapier-walk-464.

## v1.10.463 집 공사 연출 (결정 176 A, 지침 animate-3d-construction 결정 175 A)

- 하나의 시계: island-home.js BUILD.clock(지금, 시작, 끝) 0~1, BUILD.pose(p, 계획, out) -- 같은 시각이면 같은 모습, 매 프레임 같은 객체에 채움.
- 넓히기: 신청 시각 upgradeAt 저장(옛 기록은 그날 00:00), 집 목록 build { from, to(다음 날 00:00) }. 다음 단계 집을 조각별 holder(attachHome)로 -- 몸통은 재질 복사본 + 월드 높이 자르기(clipShadows, polygonOffset)로 기초부터 아래→위(처음 느리게 ^1.5), 지붕은 1.6 m 위에서 내려앉음, 문 · 창 · 덧붙임 차례로. 옛 집은 그대로, 충돌 원 그대로.
- 2시간 공사(지붕 모양 · 외벽): 비계 그대로, 새 벽(자르기) → 새 지붕(내려앉음, 옛 지붕은 새 지붕이 거의 앉을 때 숨김). work { from, until } 내보냄.
- 끝: 서버의 완성 집이 평소대로 그려짐 -- app.js refreshHomes가 넓히기 끝 시각(다음 날 00:00)에도 다시 부름.
- 시험: 유닛 home-build-463(0 · 1/4 · 1/2 · 끝 직전 · 1, 거꾸로 안 감, 차례, 같은 out, 시작 시각 · 끝나면 지움), home-addon-453 공사 2시간 시계, e2e my-home 넓히기 흐름에 buildPin 두 줄.
