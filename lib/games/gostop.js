'use strict';

const engine = require('./gostop/engine');

const metadata = {
  id: 'gostop',
  name: '고스톱 · 맞고',
  size: 0,
  // v1.7.3: settles its own points (per-score stakes, 10% of each real transfer burned) -- no
  // common entry fee.
  points: 'settlement',
  rules: '2명은 맞고(각 10장·바닥 8장), 3명은 고스톱(각 7장·바닥 6장). 넷마블 대박맞고 계열 대박모드: 맞고 7점·고스톱 3점부터 고/스톱, 1고 +1점 ×2 … 7고 ×128. 광·열끗·고도리·띠·홍단/청단/초단·피 점수, 9월 국진은 열끗/쌍피 선택. 쪽·따닥·판쓸이·뻑·자뻑·흔들기·폭탄·콩알탄·보너스피, 총통·3뻑 10점 즉시 승리, 피박·광박·멍박·고박, 나가리 다음 판 ×2. 자기 마지막 패로 한 쪽·따닥·판쓸이는 피를 뺏지 않음. 아일랜드 포인트(점당 10/50/100P)로만 정산하며 실제 돈과는 관계없습니다.',
};

module.exports = { ...metadata, ...engine };
