'use strict';

// v1.10.257 잡기 카드·설명 (gamecenter-notes docs/catch-card-20261103.md 2절): each fish and insect its one line and the island's
// story about it (story/dex-notes-20261103.md, written and checked twice) -- the 62 kinds, the ones still to come with them
// (their notes wait for their fish). Where and when come from the tables (never written in the words): whereOf.
const Fishing = require('./island-fishing');
const Insects = require('./island-insects');

const DEX_NOTES = Object.freeze({
  fish_anchovy: { line: '은빛 몸으로 한데 모여 반짝이는 떼 물고기', story: ['한 마리씩 잡히는 일이 없어서 낚시꾼들은 물이 반짝이는 쪽을 먼저 봐요.', '은빛이 일렁이면 갈매기들이 먼저 알고 모여든대요.'] },
  fish_mackerel: { line: '등에 푸른 물결무늬가 있고 힘차게 헤엄치는 물고기', story: ['낚싯줄이 팽팽하게 당겨지면 해송 할아버지가 「고등어라네!」 하고 먼저 알아봐요.', '낚아 올리면 등 무늬가 햇빛에 번쩍해서 자꾸 쳐다보게 돼요.'] },
  fish_goby: { line: '눈이 톡 튀어나와 바닥을 기어다니는 작은 물고기', story: ['미끼를 던지자마자 줄이 톡톡 움직여서 낚시를 처음 해 보는 사람이 많이 잡아요.', '바닥에서 뽈뽈 움직이는 걸 보고 웃음이 터진 아이들이 많대요.'] },
  fish_cutlassfish: { line: '허리띠처럼 길고 은빛으로 번쩍이는 물고기', story: ['반짝이는 모습에 섬 아이들은 「은빛 리본」이라고 불러요.', '비늘이 거의 없어 손에 닿으면 미끈해서 놓치기 쉬우니 조심하세요.'] },
  fish_pufferfish: { line: '놀라면 배를 동그랗게 부풀리는 통통한 물고기', story: ['낚시꾼들은 이 녀석이 잡히면 일단 웃어요. 부푼 배가 너무 둥글거든요.', '입을 오물거리는 모습이 귀여워서 자꾸 들여다보게 돼요.'] },
  fish_octopus: { line: '숨바꼭질을 좋아하는 영리한 팔 여덟 개의 친구', story: ['손이 많아 낚싯줄을 칭칭 감아 버려서 푸는 데 한참 걸려요.', '항아리를 던져 두면 제 집인 줄 알고 슬쩍 들어가 버린대요.'] },
  fish_stingray: { line: '넓적한 날개를 펄럭이며 바닥 위를 미끄러지는 물고기', story: ['물속에서 지나가는 그림자를 보면 가오리라고 먼저 알아채는 사람이 있어요.', '부채처럼 활짝 퍼져서 눈이 휘둥그레져요.'] },
  fish_giant_tuna: { line: '쭉 뻗은 몸으로 힘차게 달리는 푸른 달리기 선수', story: ['낚싯대를 쥔 손이 아플 만큼 끌고 가서 한 번 걸리면 한참 씨름해요.', '이 녀석 이야기가 나오면 낚시꾼들이 저마다 놓친 물고기 이야기를 꺼내요.', '끝내 올려 낸 사람은 두고두고 어깨를 으쓱해도 돼요.'] },
  fish_crucian_carp: { line: '느긋하게 헤엄치는 둥근 물고기', story: ['입질이 느려서 낚시는 서두르지 않는 게 요령이라고들 말해요.', '낚싯대를 오래 들고 있어 본 사람이라면 한 번쯤 만나는 단골손님이에요.'] },
  fish_carp: { line: '긴 수염에 비늘이 큼직한 묵직한 물고기', story: ['잉어가 물 위로 튀어 오르는 날은 운이 좋다고들 해요.', '낚싯줄이 쭉 풀려 나가다 멈추면 큰 녀석이 숨을 고르는 중이래요.'] },
  fish_pale_chub: { line: '재빠르게 몰려다니는 날씬한 물고기', story: ['손을 넣으면 순식간에 흩어져서 잡았다 싶으면 어느새 없어요.', '물이 맑을수록 빛을 받아 옆구리가 반짝여서 눈에 잘 띄어요.'] },
  fish_sweetfish: { line: '수박 향기가 은은하게 나는 날렵한 물고기', story: ['잡아서 코에 가까이 대 보면 정말 수박 냄새가 나서 다들 놀라요.', '이끼를 먹고 사는 깔끔한 녀석이라 맑은 물에서만 모습을 보여요.'] },
  fish_catfish: { line: '넓적한 입에 긴 수염이 달린 느릿한 물고기', story: ['느긋하게 지내다가 지나가는 먹이를 입을 쩍 벌려 삼켜요.', '낚싯대를 세우면 묵직하게 끌려와서 팔이 뻐근해지곤 해요.'] },
  fish_mandarin_fish: { line: '표범 무늬 몸에 가시지느러미를 세운 물속 사냥꾼', story: ['숨어 있다가 번개처럼 먹이를 낚아채는 솜씨꾼이에요.', '무늬가 너무 선명해서 한동안 눈을 못 떼요.'] },
  fish_eel: { line: '긴 몸을 꿈틀대며 물속 틈새를 파고드는 물고기', story: ['손으로 잡으면 쏙 빠져나가서 아이들이 한참 씨름하다 웃고 말아요.', '손에 올리면 꿈틀꿈틀 어디로든 가려 해서 아이들은 두 손으로 꼭 감싸 안아요.'] },
  fish_smelt: { line: '투명한 몸이 속까지 비쳐 보이는 물고기', story: ['햇빛에 비춰 보면 몸 안이 훤히 보여서 아이들이 넋을 놓고 봐요.', '여러 마리가 한꺼번에 올라오면 은빛이 반짝반짝 쏟아져요.'] },
  fish_mullet: { line: '수면 위로 훌쩍 뛰어오르길 좋아하는 둥근 물고기', story: ['배가 지나가면 놀라서 물 위로 통통 튀어서 구경하는 사람이 많아요.', '영리해서 미끼만 쏙 빼 먹고 달아나는 일이 흔해요.'] },
  fish_flatfish: { line: '바닥에 납작 엎드려 눈이 한쪽으로 쏠린 물고기', story: ['모래 색으로 몸을 바꿔서 가만히 있으면 눈앞에 있어도 못 찾아요.', '납작한 몸이 바닥에 척 붙어서 떼기가 의외로 힘들어요.'] },
  fish_sea_bass: { line: '은빛 몸에 힘이 넘치는 날쌘 바다 사냥꾼', story: ['물가에서 힘 좋은 입질이 오면 낚시꾼들은 이 녀석부터 떠올려요.', '한 번 물면 낚싯대가 크게 휘어서 손에 땀이 찬대요.'] },
  fish_gizzard_shad: { line: '동그란 몸에 은빛이 도는 맛 좋은 물고기', story: ['구워 먹는 냄새가 퍼지면 이웃들이 슬금슬금 모여들어요.', '입질이 오기 시작하면 줄줄이 올라와서 손이 바빠져요.'] },
  fish_rockfish: { line: '바위 틈에 머물며 눈이 큼직한 얌전한 물고기', story: ['낚싯줄을 살살 흘려 넣어야 입질이 와요.', '눈이 커서 먹이를 놓치는 일이 드물다고 해요.'] },
  fish_yellowtail: { line: '푸른 등에 노란 줄이 선명한 힘 좋은 물고기', story: ['입질이 오면 한눈에 알아볼 만큼 힘차게 줄을 끌어가요.', '낚싯대를 쥔 두 손에 저절로 힘이 들어가요.'] },
  fish_red_seabream: { line: '붉은 비늘이 노을처럼 고운 귀한 물고기', story: ['잔칫상에 오르면 다들 한 번씩 눈길을 주는 반가운 손님이에요.', '낚아 올리면 붉은 몸이 햇빛에 반짝여서 구경꾼이 몰려요.'] },
  fish_horse_mackerel: { line: '옆구리에 가시 같은 비늘줄이 있는 부지런한 물고기', story: ['입질이 시원해서 낚시하는 맛을 가르쳐 주는 친구예요.', '한 마리가 올라오면 곧 다음 녀석이 따라 올라와서 손이 바빠져요.'] },
  fish_filefish: { line: '납작한 몸에 거친 피부를 가진 느긋한 물고기', story: ['입이 작고 앙증맞아서 미끼를 깨작깨작 갉아먹는 솜씨가 일품이에요.', '낚아 올리면 거친 껍질이 신기해서 다들 한 번씩 만져 봐요.'] },
  fish_cod: { line: '커다란 입에 턱수염이 달린 든든한 물고기', story: ['입이 커서 한입에 먹이를 꿀꺽 삼켜서 입질이 시원하게 와요.', '턱수염이 살랑여서 점잖은 어르신 같다고들 해요.'] },
  fish_squid: { line: '불빛을 따라 모여드는 투명한 몸의 헤엄꾼', story: ['불을 밝히면 어디선가 슬금슬금 모여들어서 선원들이 좋아해요.', '놀라면 먹물을 뿜어서 낚시꾼 옷이 까매진 적도 있대요.'] },
  fish_blue_crab: { line: '푸른 집게를 번쩍 든 옆걸음 대장', story: ['집게를 휘휘 저으며 화를 내서 구경하는 아이들이 까르르 웃어요.', '옆으로 걸어 도망가는 걸 쫓아가다 보면 어느새 숨이 차요.'] },
  fish_seahorse: { line: '말처럼 생긴 머리에 꼬리를 말고 사는 작은 물고기', story: ['해초에 꼬리를 감고 가만히 서 있어서 눈 밝은 사람도 쉽게 못 찾아요.', '이 녀석을 만난 날은 하루 종일 기분이 좋아진다는 말이 있어요.'] },
  fish_crayfish: { line: '돌 밑에 숨어 사는 작은 집게발의 친구', story: ['돌을 살짝 들추면 뒷걸음질로 도망가서 아이들이 신나게 쫓아가요.', '깐깐해 보여도 막상 잡아 보면 순해서 아이들이 신나게 불러 모아요.'] },
  fish_medaka: { line: '물 위를 맴도는 앙증맞은 물고기', story: ['무리 지어 움직여서 물이 반짝반짝 흔들리는 것처럼 보여요.', '아이들이 손바닥을 모아 한참 쫓아다니는 단골 놀이 상대예요.'] },
  fish_bagrid_catfish: { line: '가시 달린 지느러미와 둥근 배의 작은 수염 물고기', story: ['「끼익」 하고 소리를 내서 처음 듣는 사람은 깜짝 놀라요.', '활발한 녀석이라 입질이 오면 낚싯대 끝이 파르르 떨려요.'] },
  fish_masu_salmon: { line: '옆구리에 타원 무늬가 줄지어 있는 맑은 물 물고기', story: ['귀한 손님이라 모습을 드러내면 낚시꾼들이 반가워해요.', '몸의 무늬가 젖은 나뭇잎처럼 곱게 빛나요.'] },
  fish_sturgeon: { line: '등에 뼈 방패를 두른 옛 모습 그대로의 큰 물고기', story: ['오래된 물고기라 올라오면 구경꾼들이 한 걸음씩 물러서서 조용히 바라봐요.', '느릿느릿 움직이는 모습이 마치 옛 이야기 속 주인공 같아요.', '올려 보면 등의 뼈 방패가 햇빛을 받아 둔하게 빛나는 게 보여요.'] },
  fish_dotdom: { line: '느릿하고 묵직하게 움직이는 힘센 물고기', story: ['낚싯줄을 한참 풀어야 겨우 만날 수 있어서 낚시꾼들의 오랜 바람이에요.', '이 이름이 나오면 바다를 오래 다닌 사람들도 말없이 수평선을 한 번 바라봐요.', '눈앞에서 그 늠름한 모습을 본 사람은 한동안 말이 안 나온대요.'] },
  fish_giant_squid: { line: '커다란 눈과 기다란 다리를 가진 바다의 신비로운 주인', story: ['이 녀석이 올라오면 소문만 무성하던 이야기가 사실이 되어 섬이 들썩여요.', '이 녀석을 봤다는 사람은 말을 시작하기 전에 목소리부터 낮춰요.', '긴 다리가 사방으로 뻗어 한참 동안 아무도 만져 보지 못해요.'] },
  fish_sunfish: { line: '둥글고 납작한 몸으로 수면에 둥둥 누워 있는 물고기', story: ['가만히 떠 있는 모습만 봐도 괜히 웃음이 나서 다들 발걸음을 멈춰요.', '느릿느릿 헤엄치는 모습이 하도 태평해서 보는 사람도 마음이 풀려요.', '둥글둥글한 모습에 서로 마주 보고 자꾸 웃게 돼요.'] },
  fish_giant_octopus: { line: '굵은 팔로 몸을 단단히 감는 바다의 힘센 친구', story: ['줄이 끌려가기 시작하면 낚시꾼들이 마음을 단단히 먹어요.', '한 번 걸리면 낚시꾼이 땀을 한 바가지 흘려요.', '올라오는 순간 팔이 사방으로 활짝 펼쳐져서 다들 뒷걸음질해요.'] },
  fish_snakehead: { line: '뱀 같은 머리에 물 밖에서도 버티는 억센 물고기', story: ['물 위로 입을 내밀고 숨을 쉬는 모습이 신기해서 아이들이 쪼르르 모여요.', '억센 녀석이라 낚싯대를 확 휘어 버리는 일이 많아서 팔에 힘을 줘야 해요.', '낚아 올리고도 한참 퍼덕여서 붙잡아 두는 일도 만만치 않아요.'] },
  fish_salmon: { line: '힘차게 물살을 거슬러 오르는 늠름한 물고기', story: ['물살을 가르며 위로 오르는 모습에 섬 사람들은 다들 박수를 쳐요.', '낚싯줄이 거센 물살을 타고 팽팽하게 당겨져서 팔이 후들후들 떨려요.', '낚아 올린 뒤에도 한참 힘차게 꿈틀대서 놓치지 않으려면 단단히 쥐어야 해요.'] },
  fish_king_catfish: { line: '수염을 늘어뜨리고 느긋하게 어슬렁거리는 묵직한 물고기', story: ['한 번 줄을 물면 놓지 않는 고집이 있어서 낚시꾼들이 진땀을 빼요.', '굵은 수염이 물결을 슬슬 가르는 걸 보았다는 이야기가 있어요.', '굵은 수염이 출렁출렁 흔들려서 구경하던 사람들이 웃음을 터뜨려요.'] },
  fish_taimen: { line: '이빨이 날카로운 물속의 거친 사냥꾼', story: ['소용돌이 속에서도 먹이를 노리는 눈빛이 매서워요.', '이 녀석이 입질하면 낚싯대가 부러질까 걱정될 정도로 거세요.', '이빨이 번쩍 빛나서 구경하던 사람들이 저도 모르게 숨을 들이켜요.'] },
  fish_golden_carp: { line: '황금빛 비늘을 두른 소문 속의 잉어', story: ['이 잉어를 직접 봤다는 사람은 거의 없어서 이야기만 오래 돌아요.', '비늘이 햇빛을 받으면 금가루를 뿌린 듯 번쩍여서 눈이 부셔요.', '낚아 올린 사람은 제 눈을 의심하며 몇 번이나 다시 쳐다봐요.'] },
  insect_butterfly_cabbage: { line: '하얀 날개로 팔랑팔랑 날아다니는 작은 나비', story: ['이웃 아이가 걸으면 어느새 곁에서 팔랑팔랑 따라와요.', '나비채를 살짝 휘두르기만 해도 잡힐 만큼 순해요.'] },
  insect_butterfly_blue: { line: '푸른 하늘 조각 같은 반짝이는 날개의 나비', story: ['날개를 펼치면 파란빛이 은은하게 빛나서 눈으로만 따라가게 돼요.', '꽃 향기를 따라 살랑살랑 날아다녀요.'] },
  insect_butterfly_swallowtail: { line: '노란 날개에 검은 줄무늬가 선명한 큰 나비', story: ['날개가 커서 날아가는 모습이 먼 데서도 눈에 띄어요.', '꿀 한 모금 마시러 꽃에 앉았다가 사뿐히 날아가요.'] },
  insect_dragonfly_red: { line: '온몸이 붉게 물든 하늘의 작은 비행사', story: ['손가락을 높이 세우고 기다리면 슬며시 앉는 일이 있어서 아이들이 줄을 서요.', '붉은 몸이 햇빛을 받으면 더 곱게 빛나요.'] },
  insect_dragonfly_emperor: { line: '푸른 눈이 큼직하고 날아다니는 솜씨가 빼어난 잠자리', story: ['크고 빨라서 잠자리채를 휘둘러도 한참을 놓치기 일쑤예요.', '정해진 길로만 빙빙 도는 버릇이 있어서 길목을 지키면 잡힐 때가 있어요.'] },
  insect_cicada: { line: '나무에서 우렁차게 노래하는 곤충', story: ['귀가 먹먹할 만큼 울다가도 가까이 다가가면 뚝 그쳐서 조용해져요.', '허물만 남아 있는 걸 보면 노래할 때가 왔구나 싶어요.'] },
  insect_rhinoceros_beetle: { line: '머리에 늠름한 뿔이 달린 힘센 갑옷 곤충', story: ['달콤한 나무즙 냄새를 따라 슬금슬금 모여들어요.', '손으로 들면 다리로 꽉 움켜잡는 힘이 신기해서 아이들이 눈을 반짝여요.'] },
  insect_stag_beetle: { line: '사슴뿔처럼 큰 턱을 가진 듬직한 갑옷 곤충', story: ['숨어 있다가 슬그머니 기어 나오는 조심성 많은 녀석이에요.', '큰 턱을 벌리고 위협해도 알고 보면 겁이 많은 녀석이래요.'] },
  insect_ladybird: { line: '빨간 등에 까만 점이 콕콕 박힌 작은 곤충', story: ['손가락 끝까지 기어 올라가면 소원을 빌고 날려 보내는 아이들이 있어요.', '진딧물을 잡아먹는 고마운 친구라서 다들 반가워해요.'] },
  insect_firefly: { line: '꽁무니에 작은 불을 켜고 스르르 날아다니는 곤충', story: ['어두울수록 더 또렷하게 빛나서 눈이 절로 따라가요.', '손바닥에 올려 보면 작은 불빛이 숨 쉬듯 깜빡여서 자꾸 들여다보게 돼요.'] },
  insect_grasshopper: { line: '폴짝폴짝 뛰어다니는 초록 곤충', story: ['가까이 다가가면 사방으로 튀어 올라서 어디로 갔는지 눈으로 좇기 바빠요.', '뒷다리를 쥐면 발버둥 치지만 손바닥 위에선 금방 얌전해져요.'] },
  insect_snail: { line: '등에 둥근 집을 지고 느릿느릿 기어가는 친구', story: ['기다렸다는 듯 느긋하게 나와서 천천히 산책을 해요.', '집 속으로 쏙 숨었다가 한참 뒤에 슬그머니 뿔을 내밀어요.'] },
  // v1.10.261 새 곤충 12종 (docs/insect-catch-improve-20261107.md 5절)
  insect_butterfly_yellow: { line: '봄 꽃밭을 제일 먼저 찾아오는 연노랑 나비', story: ['노랑나비를 보면 그해 봄이 시작됐다고 섬사람들은 말해요.', '햇살 좋은 날 꽃밭 위를 팔랑팔랑 낮게 날아다녀요.'] },
  insect_honeybee: { line: '꽃가루를 다리에 잔뜩 묻히고 다니는 부지런한 벌', story: ['꽃밭이 잘 자라는 건 반쯤은 꿀벌 덕분이에요.', '쏘지 않게 살살 다뤄요.'] },
  insect_hawkmoth_hummingbird: { line: '벌새처럼 꽃 앞에 떠서 꿀을 빠는 나방', story: ['날갯짓이 너무 빨라서 날개가 안 보일 때가 많아요.', '긴 대롱을 쭉 내밀어 꽃 깊은 곳의 꿀을 마셔요.'] },
  insect_jewel_beetle: { line: '초록과 보랏빛으로 반짝이는 딱지날개', story: ['햇빛 아래서 각도를 바꿀 때마다 색이 달라 보여요.', '여름 한낮 나무 높은 곳에서 반짝 빛나요.'] },
  insect_longhorn_giant: { line: '몸보다 긴 더듬이를 가진 가장 큰 하늘소', story: ['섬에서 본 사람이 손에 꼽을 만큼 드물어요.', '여름 한낮 큰 나무를 잘 살펴봐요.'] },
  insect_water_strider: { line: '긴 다리로 물 위를 미끄러지듯 걷는 곤충', story: ['물에 빠지지 않는 비결은 다리 끝의 잔털이래요.', '강가와 호숫가 물낯 위에서 쓱쓱 미끄러져요.'] },
  insect_mantis: { line: '낫 같은 앞다리로 먹이를 낚아채는 사냥꾼', story: ['고개를 갸웃하며 쳐다보면 꼭 무슨 생각을 하는 것 같아요.', '가을 풀숲에서 꼼짝 않고 먹이를 기다려요.'] },
  insect_cricket: { line: '가을밤 풀숲에서 날개를 비벼 우는 곤충', story: ['귀뚜라미 소리가 들리면 섬의 밤이 한결 시원해져요.', '소리를 따라가면 풀숲 아래에 숨어 있어요.'] },
  insect_moth_silk: { line: '날개에 커다란 눈알 무늬가 넷 있는 큰 나방', story: ['눈알 무늬로 새를 놀라게 한대요.', '여름밤 등불 아래로 모여요.'] },
  insect_winter_moth: { line: '추운 겨울밤에만 날아다니는 연회색 나방', story: ['다른 곤충이 다 숨은 겨울에 오히려 나와 다녀요.', '겨울밤 등불이나 나무 둘레를 조용히 맴돌아요.'] },
  insect_snow_springtail: { line: '눈 위에서 통통 튀어 다니는 아주 작은 곤충', story: ['눈벼룩이라고도 불러요.', '눈밭에 까만 점이 움직이면 톡토기예요.'] },
  insect_snow_scorpionfly: { line: '날개 없이 눈 위를 기어 다니는 겨울 곤충', story: ['겨울 낮 눈 덮인 땅에서만 만날 수 있어요.', '긴 주둥이가 특징이에요.'] },
  fish_minnow: { line: '맑은 물에서 떼 지어 노는 날랜 물고기', story: ['돌 틈으로 쏙쏙 드나들어서 잡으려고 손을 뻗으면 벌써 저만치 가 있어요.', '낚시를 처음 배우는 아이들이 가장 먼저 만나는 단골 친구예요.'] },
  fish_bitterling: { line: '몸에 은은하고 고운 빛이 도는 맵시 있는 물고기', story: ['입질이 얌전해서 찌가 살짝만 움직여도 마음이 두근거려요.', '알을 낳을 때면 조개를 찾아간다고 낚시꾼들이 말해요.'] },
  fish_bluegill: { line: '동글납작한 몸에 파란 볼을 가진 먹성 좋은 물고기', story: ['미끼를 던지기가 무섭게 달려들어서 손이 쉴 틈이 없어요.', '아가미 끝의 짙은 푸른빛이 신기해서 한참 들여다보게 돼요.'] },
  fish_barbel_steed: { line: '입술이 두툼하고 몸이 길쭉한 힘센 물고기', story: ['한 번 걸리면 힘이 어찌나 센지 줄이 쭉쭉 끌려가요.', '물 밑을 천천히 훑으며 먹이를 찾는 모습이 눈에 선해요.'] },
  fish_bass: { line: '입이 큼직하고 성질 급한 물속 사냥꾼', story: ['움직이는 것이면 일단 덥석 물어서 손끝이 찌릿한 입질이에요.', '낚싯대를 휘어 놓고 물 위로 튀어 오르는 몸부림이 정말 대단해요.'] },
  fish_rainbow_trout: { line: '옆구리에 무지갯빛 띠가 흐르는 매끈한 물고기', story: ['찬물을 좋아하는 몸이라 힘이 넘치는 모습을 자주 보여 줘요.', '햇빛이 닿을 때마다 몸의 빛깔이 달라져서 다들 한참 구경해요.'] },
  fish_aucha_perch: { line: '얼룩무늬 몸으로 숨기를 잘하는 용감한 물고기', story: ['가만히 숨어 있다가 먹이가 지나가면 불쑥 튀어나와요.', '깐깐하게 맑은 물만 고르는지 만나기 쉽지 않은 손님이에요.'] },
  // 1.10.378 N2b: 별마루섬에서만 (assets 131 · 132)
  insect_moth_longtail: { line: '연둣빛 날개 끝에 긴 꼬리가 달린 큰 나방', story: ['별마루섬 숲의 여름밤에만 날개를 펴요.', '달빛 아래 꼬리가 하늘하늘 흔들려서 꼭 춤추는 것 같아요.'] },
  insect_stag_giant: { line: '짧고 굵은 턱을 가진 까만 사슴벌레의 왕', story: ['별마루섬 숲 깊은 나무에서만 만날 수 있어요.', '턱은 짧아도 힘이 세서 한 번 물면 놓지 않는대요.'] },
  fish_lenok: { line: '금빛 몸에 검은 점이 촘촘한 찬물의 송어', story: ['별마루섬 개울 맑은 찬물에서만 사는 귀한 물고기예요.', '눈이 붉게 보인다고 해서 열목어라는 이름이 붙었대요.'] },
  fish_kumgang_minnow: { line: '옆구리에 주황 줄이 곱게 그어진 작은 물고기', story: ['별마루섬 개울 돌 틈에서 떼 지어 다녀요.', '물살이 센 곳을 좋아해서 작아도 몸놀림이 아주 날래요.'] },
  fish_striped_beakperch: { line: '굵은 검은 줄무늬가 일곱 개 있는 갯바위 물고기', story: ['별마루섬 동쪽 갯바위 아래에서만 낚을 수 있어요.', '단단한 이빨로 조개도 깨 먹는 힘센 물고기예요.'] },
});

const WATERS = Object.freeze({ sea: '바깥 바다', bay: '윤슬만', river: '강', lake: '거울호수', pool: '폭포 웅덩이' });
const ISLE2_WATERS = Object.freeze({ river: '별마루섬 개울', rock: '별마루섬 갯바위' }); /* (1.10.378) */
const SEASONS = Object.freeze({ spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' });
const SEASON_ORDER = Object.keys(SEASONS);
const SPOT_WORD = Object.freeze({ tree: '나무', flower: '꽃밭', grass: '풀숲', shore: '강·호숫가', lamp: '등불 둘레' });
const seasonText = (list) => (list.length === 4 ? '사계절' : SEASON_ORDER.filter((s) => list.includes(s)).map((s) => SEASONS[s]).join('·'));

/** where and when a kind comes, from the game's tables: [{ place, seasons }], and the hour ('낮'·'밤'·'낮·밤'·'비 올 때') */
function whereOf(id) {
  const [kind, ...rest] = String(id).split('_'); const sp = rest.join('_');
  if (kind === 'fish' && Fishing.SPECIES[sp]) {
    const places = [...Object.keys(WATERS).map((w) => ({ place: WATERS[w], seasons: SEASON_ORDER.filter((s) => (Fishing.TABLE[w]?.[s] || []).includes(sp)) })),
      ...Object.entries(ISLE2_WATERS).map(([w, place]) => ({ place, seasons: SEASON_ORDER.filter((s) => (Fishing.ISLE2?.[w]?.[s] || []).includes(sp)) }))].filter((p) => p.seasons.length); /* (378: 별마루섬's own waters) */
    return { places: places.map((p) => ({ place: p.place, seasons: seasonText(p.seasons) })), when: Fishing.SPECIES[sp].night ? '밤' : '낮·밤' };
  }
  if (kind === 'insect' && Insects.SPECIES[sp]) {
    const s = Insects.SPECIES[sp];
    const h = Insects.HABITAT[sp] || []; const place = s.isle2 ? '별마루섬 숲' /* (378) */ : Insects.TYPES.filter((t) => h.includes(t)).map((t) => SPOT_WORD[t]).join('·'); // (505 A: the very spot -- 나무·꽃밭·풀숲·물가·등불)
    return { places: [{ place, seasons: `${seasonText(s.seasons)} 땅` /* (505 A: the season zones the island has) */ }], when: { day: '낮', night: '밤', any: '낮·밤', rain: '비 올 때' }[s.when] || '낮' };
  }
  return null;
}
/** the words shown -- the waters of the same seasons together (총괄 #407): 「강·거울호수·폭포 웅덩이 · 봄·가을·겨울 · 낮·밤」,
 *  two kinds of seasons: 「바깥 바다 · 여름 / 윤슬만 · 봄 · 밤」 */
function whereText(w) {
  if (!w) return '';
  const groups = new Map(); for (const p of w.places) groups.set(p.seasons, [...(groups.get(p.seasons) || []), p.place]);
  return `${[...groups].map(([seasons, places]) => `${places.join('·')} · ${seasons}`).join(' / ')} · ${w.when}`;
}

module.exports = { DEX_NOTES, WATERS, whereOf, whereText };
