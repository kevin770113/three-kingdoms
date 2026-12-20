/**
 * 《墨甲三國》v3.1 完整靜態數值與設定表（無時限精神時光屋＋橫屏 16:9 史詩攻城）
 */

export const GAME_VERSION = 'v3.9.0-A';
// 上線前改為 false 即可完全隱藏 QA 測試開關
export const QA_DEBUG_MODE = true;
export const SEASON_NAMES = ['春', '夏', '秋', '冬'];

export const SEASON_EFFECTS = {
  0: {
    id: 'spring', name: '春', role: '耕作季', color: '#f472b6',
    shortDesc: '良田糧 +20%｜建造升級費 -10%',
    farmMult: 1.20, buildCostMult: 0.90, barracksMult: 1.0, taxMult: 1.0,
    atkFoodMult: 1.0, defFortArrowMult: 1.0, woundedBoost: false,
  },
  1: {
    id: 'summer', name: '夏', role: '練兵季', color: '#4ade80',
    shortDesc: '兵營產兵 +20%｜傷兵加速康復',
    farmMult: 1.0, buildCostMult: 1.0, barracksMult: 1.20, taxMult: 1.0,
    atkFoodMult: 1.0, defFortArrowMult: 1.0, woundedBoost: true,
  },
  2: {
    id: 'autumn', name: '秋', role: '豐收征伐季', color: '#fb923c',
    shortDesc: '糧產 +25%、錢稅 +15%｜出征耗糧 -20%',
    farmMult: 1.25, buildCostMult: 1.0, barracksMult: 1.0, taxMult: 1.15,
    atkFoodMult: 0.80, defFortArrowMult: 1.0, woundedBoost: false,
  },
  3: {
    id: 'winter', name: '冬', role: '嚴寒休養季', color: '#93c5fd',
    shortDesc: '出征耗糧 +40%｜守城主堡箭雨 +15%',
    farmMult: 1.0, buildCostMult: 1.0, barracksMult: 1.0, taxMult: 1.0,
    atkFoodMult: 1.40, defFortArrowMult: 1.15, woundedBoost: false,
  },
};

export const FACTIONS = {
  wei: {
    id: 'wei', name: '魏國', short: '魏', monarchId: 'caocao', capitalId: 'xuchang',
    color: '#3b82f6', dark: '#1e3a8a', light: '#93c5fd', backyard: ['ye', 'guandu'],
    desc: '霸道精兵｜曹操「唯才是舉」發掘招降 +20%，許昌 Lv.3 解鎖虎衛玄甲軍',
    difficultyTier: 'hard',
    difficultyBadge: '高難挑戰｜中原核心・強敵環伺',
    difficultyBadgeEn: 'Hard | Central Plains・Surrounded by Rivals',
  },
  shu: {
    id: 'shu', name: '蜀國', short: '蜀', monarchId: 'liubei', capitalId: 'chengdu',
    color: '#22c55e', dark: '#14532d', light: '#86efac', backyard: ['hanzhong', 'zitong'],
    desc: '仁政種田｜劉備「仁政愛民」良田／民居相鄰 +20%，成都 Lv.3 全國糧產 +30%',
    difficultyTier: 'easy',
    difficultyBadge: '新手推薦｜巴蜀天險・易守難攻',
    difficultyBadgeEn: 'Recommended | Bashu Passes・Easy to Defend',
  },
  wu: {
    id: 'wu', name: '吳國', short: '吳', monarchId: 'sunquan', capitalId: 'jianye',
    color: '#ef4444', dark: '#7f1d1d', light: '#fca5a5', backyard: ['chibi', 'kuaiji'],
    desc: '江東富商｜孫權「江東商貿」市集銅錢 +25%，建業 Lv.3 解鎖錦帆神弩衛',
    difficultyTier: 'normal',
    difficultyBadge: '均衡進取｜江東水師・商貿豐厚',
    difficultyBadgeEn: 'Balanced | Jiangdong Fleet・Rich Trade',
  },
  neutral: {
    id: 'neutral', name: '在野', short: '野', monarchId: null, capitalId: null,
    color: '#a8a29e', dark: '#44403c', light: '#e7e5e4', backyard: [],
    desc: '中立勢力',
  },
};

export const APTITUDE_LABELS = {
  0: { grade: 'D', bonus: -0.20, text: 'D (-20%)' },
  1: { grade: 'C', bonus: -0.10, text: 'C (-10%)' },
  2: { grade: 'B', bonus: 0.00, text: 'B (+0%)' },
  3: { grade: 'A', bonus: 0.08, text: 'A (+8%)' },
  4: { grade: 'S', bonus: 0.16, text: 'S (+16%)' },
  5: { grade: 'S+', bonus: 0.25, text: 'S+ (+25%)' },
};

export const GENERAL_MAX_LEVEL = 10;
export const GENERAL_XP_CURVE = [0, 0, 100, 220, 380, 580, 820, 1100, 1450, 1850, 2300];

export const CITY_LEVEL_CONFIG = {
  1: { rows: 3, cols: 3, usableSlots: 8, fortHp: 1000, baseTroopCap: 800, upgradeReqLevels: 0, goldCost: 0, foodCost: 0 },
  2: { rows: 4, cols: 3, usableSlots: 11, fortHp: 1500, baseTroopCap: 1400, upgradeReqLevels: 5, goldCost: 400, foodCost: 200 },
  3: { rows: 4, cols: 4, usableSlots: 15, fortHp: 2400, baseTroopCap: 2200, upgradeReqLevels: 12, goldCost: 900, foodCost: 450 },
};

export const SPECIAL_BUILDING_COST = 500;

export const SPECIAL_BUILDINGS = {
  luoyang: { id: 'luoyang_spec', name: '虎豹鐵騎營', tag: '特殊騎兵', cost: 500, spriteKey: 'wonder_military', desc: '解鎖特殊騎兵「虎豹騎」(2:1 轉換，極速衝鋒爆發)' },
  xuchang: { id: 'xuchang_spec', name: '虎衛玄甲營', tag: '特殊步兵', cost: 500, spriteKey: 'wonder_military', desc: '解鎖特殊步兵「虎衛玄甲軍」(2:1 轉換，重甲格擋盾)' },
  jianye: { id: 'jianye_spec', name: '錦帆神弩營', tag: '特殊弓兵', cost: 500, spriteKey: 'wonder_military', desc: '解鎖特殊弓兵「錦帆神弩衛」(2:1 轉換，320射程 0.85s連矢)' },
  chengdu: { id: 'chengdu_spec', name: '天府大司農屯署', tag: '軍糧續航', cost: 500, spriteKey: 'wonder_economy', desc: '全國每季糧產 +30%，出征軍糧戰鬥時限 +6 秒' },
  changan: { id: 'changan_spec', name: '西涼鑄甲鍛造司', tag: '全軍攻守', cost: 500, spriteKey: 'wonder_military', desc: '我方全軍所有出戰單位 HP +12%、DEF +12%' },
  ye: { id: 'ye_spec', name: '銅雀演武大校場', tag: '出戰上限', cost: 500, spriteKey: 'wonder_military', desc: '提前解鎖出戰武將人數上限 +1（硬上限 5 名）' },
  guandu: { id: 'guandu_spec', name: '烏巢軍需轉運站', tag: '遠征補兵', cost: 500, spriteKey: 'wonder_military', desc: '派兵攻打相鄰城池時，額外附帶 +15% 免費先鋒兵力' },
  xiangyang: { id: 'xiangyang_spec', name: '隆中軍令觀星台', tag: '軍令氣條', cost: 500, spriteKey: 'wonder_strategy', desc: '戰鬥中軍令氣條充能效率 +25%（總加成上限 +50%）' },
  hanzhong: { id: 'hanzhong_spec', name: '劍閣磐石守備營', tag: '守城主堡', cost: 500, spriteKey: 'wonder_strategy', desc: '我方所有城池主堡血量 +35%' },
  chibi: { id: 'chibi_spec', name: '連環火計兵法閣', tag: '武將技能', cost: 500, spriteKey: 'wonder_strategy', desc: '我方全體武將自動技能冷卻 -15%，技能傷害 +15%' },
  zitong: { id: 'zitong_spec', name: '蜀錦黃金商會', tag: '經濟擴張', cost: 500, spriteKey: 'wonder_economy', desc: '全國每季銅錢稅收 +25%' },
  kuaiji: { id: 'kuaiji_spec', name: '蓬萊招賢酒館', tag: '招降戰功', cost: 500, spriteKey: 'wonder_economy', desc: '戰後發掘／招降武將機率 +20%' },
};

// 12 座名城精確座標（對齊新繪 4:3 橫向水墨古地圖 assets/world-map.webp）＋專屬地形天賦
export const CITIES = [
  {
    id: 'xuchang', name: '許昌', initialOwner: 'wei', homeFaction: 'wei', tier: 'capital',
    x: 0.60, y: 0.53, neighbors: ['ye', 'guandu'],
    initTroops: 600, initFortHp: 1000, discoverGeneral: 'caocao', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '中原兵樞', desc: '本城兵營產兵 +15%', barracksMult: 1.15 },
  },
  {
    id: 'ye', name: '鄴城', initialOwner: 'neutral', homeFaction: 'wei', tier: 'outer',
    x: 0.60, y: 0.24, neighbors: ['xuchang', 'guandu', 'changan'],
    initTroops: 450, initFortHp: 800, discoverGeneral: 'xiahoudun', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '河北重鎮', desc: '本城兵營與鍛造坊效果 +15%', barracksMult: 1.15, forgeMult: 1.15 },
  },
  {
    id: 'guandu', name: '官渡', initialOwner: 'neutral', homeFaction: 'wei', tier: 'outer',
    x: 0.66, y: 0.36, neighbors: ['xuchang', 'ye', 'luoyang', 'kuaiji'], seaLinks: ['kuaiji'],
    initTroops: 450, initFortHp: 800, discoverGeneral: 'zhangliao', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '轉運要衝', desc: '自本城出征耗糧 -15%', marchFoodMult: 0.85 },
  },
  {
    id: 'chengdu', name: '成都', initialOwner: 'shu', homeFaction: 'shu', tier: 'capital',
    x: 0.24, y: 0.68, neighbors: ['hanzhong', 'zitong'],
    initTroops: 600, initFortHp: 1000, discoverGeneral: 'liubei', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '天府之國', desc: '本城良田產糧 +30%', farmMult: 1.30 },
  },
  {
    id: 'hanzhong', name: '漢中', initialOwner: 'neutral', homeFaction: 'shu', tier: 'outer',
    x: 0.35, y: 0.55, neighbors: ['chengdu', 'zitong', 'changan'],
    initTroops: 450, initFortHp: 800, discoverGeneral: 'guanyu', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '天險關隘', desc: '本城主堡血量 +20%', fortHpMult: 1.20 },
  },
  {
    id: 'zitong', name: '梓潼', initialOwner: 'neutral', homeFaction: 'shu', tier: 'outer',
    x: 0.36, y: 0.79, neighbors: ['chengdu', 'hanzhong', 'xiangyang'],
    initTroops: 450, initFortHp: 800, discoverGeneral: 'zhugeliang', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '蜀道商埠', desc: '本城市集銅錢 +20%', marketMult: 1.20 },
  },
  {
    id: 'jianye', name: '建業', initialOwner: 'wu', homeFaction: 'wu', tier: 'capital',
    x: 0.78, y: 0.59, neighbors: ['chibi', 'kuaiji'],
    initTroops: 600, initFortHp: 1000, discoverGeneral: 'sunquan', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '江東商港', desc: '本城市集銅錢 +30%', marketMult: 1.30 },
  },
  {
    id: 'chibi', name: '赤壁', initialOwner: 'neutral', homeFaction: 'wu', tier: 'outer',
    x: 0.60, y: 0.72, neighbors: ['jianye', 'kuaiji', 'xiangyang', 'luoyang'],
    initTroops: 450, initFortHp: 800, discoverGeneral: 'zhouyu', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '長江水寨', desc: '自本城出征氣條起跳 +15%', startGaugeBonus: 15 },
  },
  {
    id: 'kuaiji', name: '會稽', initialOwner: 'neutral', homeFaction: 'wu', tier: 'outer',
    x: 0.81, y: 0.75, neighbors: ['jianye', 'chibi', 'guandu'], seaLinks: ['guandu'],
    initTroops: 450, initFortHp: 800, discoverGeneral: 'sunshangxiang', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '東南富庶', desc: '本城民居銅錢與兵力上限 +15%', houseMult: 1.15 },
  },
  {
    id: 'luoyang', name: '洛陽', initialOwner: 'neutral', homeFaction: 'neutral', tier: 'boss',
    x: 0.51, y: 0.41, neighbors: ['guandu', 'chibi', 'changan', 'xiangyang'],
    initTroops: 1800, initFortHp: 2200, discoverGeneral: 'lubu', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '天下帝都', desc: '本城全資源產出 +15%', allYieldMult: 1.15 },
  },
  {
    id: 'changan', name: '長安', initialOwner: 'neutral', homeFaction: 'neutral', tier: 'mid',
    x: 0.40, y: 0.42, neighbors: ['ye', 'hanzhong', 'luoyang', 'xiangyang'],
    initTroops: 1100, initFortHp: 1500, discoverGeneral: 'zhaoyun', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '關中兵府', desc: '本城兵營 +20%、鍛造坊 +15%', barracksMult: 1.20, forgeMult: 1.15 },
  },
  {
    id: 'xiangyang', name: '襄陽', initialOwner: 'neutral', homeFaction: 'neutral', tier: 'mid',
    x: 0.50, y: 0.61, neighbors: ['zitong', 'chibi', 'luoyang', 'changan'],
    initTroops: 1100, initFortHp: 1500, discoverGeneral: 'huangyueying', mvpFirstCaptureBonus: false,
    terrainTalent: { name: '荊襄沃野', desc: '本城良田 +20%、軍糧倉 +15%', farmMult: 1.20, granaryMult: 1.15 },
  },
];


function makeFallbackSvgUri(name, accent = '#d4a853', tag = '墨甲武將', w = 240, h = 300) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#24180f"/>
        <stop offset="55%" stop-color="#140d08"/>
        <stop offset="100%" stop-color="${accent}" stop-opacity="0.35"/>
      </linearGradient>
    </defs>
    <rect width="${w}" height="${h}" rx="16" fill="url(#bg)"/>
    <rect x="8" y="8" width="${w - 16}" height="${h - 16}" rx="12" fill="none" stroke="${accent}" stroke-width="2" stroke-opacity="0.7"/>
    <circle cx="${w / 2}" cy="${h * 0.42}" r="${Math.min(w, h) * 0.24}" fill="none" stroke="${accent}" stroke-width="2.5" stroke-opacity="0.55"/>
    <text x="${w / 2}" y="${h * 0.46}" text-anchor="middle" fill="#fff6dc" font-family="serif" font-weight="900" font-size="${Math.round(w * 0.20)}">${name}</text>
    <text x="${w / 2}" y="${h * 0.78}" text-anchor="middle" fill="${accent}" font-family="sans-serif" font-weight="700" font-size="${Math.round(w * 0.08)}">${tag}</text>
  </svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

// 12 位全開墨甲武將（6 位精繪＋6 位名將備援圖卡，支援 Lv.1->Lv.10 成長與太守專精）（支援 Lv.1->Lv.10 成長、Lv.4/Lv.7 技能進化與太守專精）
export const GENERALS = {
  caocao: {
    id: 'caocao', name: '曹操', courtesy: '孟德', faction: 'wei', role: 'warrior',
    weapon: '倚天青釭雙劍', accent: '#3b82f6', govRole: 'military', govDesc: '駐守太守：本城兵營產兵 +12%',
    cardImg: './assets/generals/caocao.webp', avatarImg: './assets/avatars/caocao.webp',
    aptitude: { infantry: 4, cavalry: 4, archer: 3 },
    autoSkill: { name: '挾令突擊', cd: 7, desc: '自身與最近 1 名友軍攻速 +15%（持續 4s）', evoDesc: 'Lv.6 強化：攻速 +25%、持續 5s' },
    ultSkill: { name: '霸業號令', quote: '寧教我負天下人——全軍聽令，破陣！', desc: '全軍 ATK +20%、移速 +15%（持續 5s）', evoDesc: 'Lv.9 強化：ATK +28%、移速 +22%（6.5s，強化光環）' },
    passive: { name: '唯才是舉', desc: '攻城後發掘／招降武將機率 +20%' },
  },
  liubei: {
    id: 'liubei', name: '劉備', courtesy: '玄德', faction: 'shu', role: 'strategist',
    weapon: '雙股雌雄長劍', accent: '#22c55e', govRole: 'agro', govDesc: '駐守太守：本城良田產糧 +15%',
    cardImg: './assets/generals/liubei.webp', avatarImg: './assets/avatars/liubei.webp',
    aptitude: { infantry: 4, cavalry: 3, archer: 4 },
    autoSkill: { name: '仁德鼓舞', cd: 8, desc: '回復自身與血量最低友軍各 6% 最大 HP', evoDesc: 'Lv.6 強化：回復提升至 8% 最大 HP（+25% 效力）' },
    ultSkill: { name: '桃園結義', quote: '不求同年同月生，但求同心破強敵！', desc: '全軍回復 10% 最大 HP，4s 內免疫擊退與減速', evoDesc: 'Lv.9 強化：全軍回復 13% HP、免疫 5.5s（強化光環）' },
    passive: { name: '仁政愛民', desc: '全國良田／民居相鄰加成 +20%' },
  },
  sunquan: {
    id: 'sunquan', name: '孫權', courtesy: '仲謀', faction: 'wu', role: 'strategist',
    weapon: '赤虎古錠佩劍', accent: '#ef4444', govRole: 'commerce', govDesc: '駐守太守：本城市集銅錢 +15%',
    cardImg: './assets/generals/sunquan.webp', avatarImg: './assets/avatars/sunquan.webp',
    aptitude: { infantry: 3, cavalry: 3, archer: 4 },
    autoSkill: { name: '江東齊射', cd: 7, desc: '對 280 內最近敵軍追加 1 箭 120% ATK，弓兵攻速 +12%', evoDesc: 'Lv.6 強化：箭傷 150%、弓兵攻速 +15%' },
    ultSkill: { name: '制衡天下', quote: '江東兒郎何在？萬箭齊發，退敵千里！', desc: '全軍獲 8% 最大 HP 護盾（5s），遠程攻速 +20%', evoDesc: 'Lv.9 強化：護盾 11%、遠程攻速 +26%（6.5s）' },
    passive: { name: '江東商貿', desc: '全國市集每季銅錢產出 +25%' },
  },
  zhaoyun: {
    id: 'zhaoyun', name: '趙雲', courtesy: '子龍', faction: 'neutral', role: 'warrior',
    weapon: '龍膽亮銀長槍', accent: '#60a5fa', govRole: 'military', govDesc: '駐守太守：本城兵營產兵 +12%',
    cardImg: './assets/generals/zhaoyun.webp', avatarImg: './assets/avatars/zhaoyun.webp',
    aptitude: { infantry: 4, cavalry: 5, archer: 2 },
    autoSkill: { name: '銀龍七進', cd: 6, desc: '面前敵軍受 125% ATK 並自回 4% 最大 HP', evoDesc: 'Lv.6 強化：傷害 156%、自回 5.5% HP' },
    ultSkill: { name: '單騎救主', quote: '吾乃常山趙子龍，誰敢擋我銀槍！', desc: '突進 120，終點造成 145% ATK 並為全軍回 6% HP', evoDesc: 'Lv.9 強化：終點 188% ATK、全軍回 9% HP' },
    passive: { name: '常勝神速', desc: '攻城戰場剩餘軍糧時限 +4 秒' },
  },
  lubu: {
    id: 'lubu', name: '呂布', courtesy: '奉先', faction: 'neutral', role: 'warrior',
    weapon: '巨型方天畫戟', accent: '#dc2626', govRole: 'military', govDesc: '駐守太守：本城守城主堡箭雨 +12%',
    cardImg: './assets/generals/lubu.webp', avatarImg: './assets/avatars/lubu.webp',
    aptitude: { infantry: 4, cavalry: 5, archer: 3 },
    autoSkill: { name: '無雙橫掃', cd: 6, desc: '面前 R=100 敵軍受 135% ATK（穿甲 15%）', evoDesc: 'Lv.6 強化：傷害 170%、範圍擴大、穿甲 22%' },
    ultSkill: { name: '天下無雙', quote: '人中呂布，馬中赤兔——擋我者死！', desc: '5s 內自身 ATK +25%、普攻吸血 12%', evoDesc: 'Lv.9 強化：6.5s 內 ATK +35%、吸血 16%' },
    passive: { name: '霸王掠奪', desc: '破城直接掠奪雙倍糧草與銅錢' },
  },
  huangyueying: {
    id: 'huangyueying', name: '黃月英', courtesy: '婉貞', faction: 'neutral', role: 'strategist',
    weapon: '齒輪機關重連弩', accent: '#d97706', govRole: 'commerce', govDesc: '駐守太守：本城全資源產出 +10%',
    cardImg: './assets/generals/huangyueying.webp', avatarImg: './assets/avatars/huangyueying.webp',
    aptitude: { infantry: 2, cavalry: 1, archer: 5 },
    autoSkill: { name: '機關破城弩', cd: 8, desc: '優先鎖定敵主堡造成 140% ATK 巨箭傷害', evoDesc: 'Lv.6 強化：巨箭傷害提升至 175% ATK' },
    ultSkill: { name: '木牛流馬砲陣', quote: '機關已成！三矢連發，直破敵城！', desc: '立即補 3 秒軍糧，連射 3 發 60% ATK 巨箭', evoDesc: 'Lv.9 強化：補 4 秒軍糧、連射 4 發 78% 巨箭' },
    passive: { name: '巧匠天工', desc: '全國城池升級與建造費用 -20%' },
  },
  xiahoudun: {
    id: 'xiahoudun', name: '夏侯惇', courtesy: '元讓', faction: 'wei', role: 'warrior', defaultUnit: 'infantry',
    weapon: '玄鋼重槍盾', accent: '#2563eb', govRole: 'military', govDesc: '駐守太守：本城兵營產兵 +20%',
    cardImg: './assets/generals/xiahoudun.webp',
    avatarImg: './assets/avatars/xiahoudun.webp',
    aptitude: { infantry: 5, cavalry: 3, archer: 1 },
    autoSkill: { name: '剛烈護盾', cd: 8, desc: '獲 8% 最大 HP 護盾，碎裂時對周圍造成 80% ATK', evoDesc: 'Lv.6 強化：護盾 10% HP，碎裂傷害 100% ATK' },
    ultSkill: { name: '獨眼死戰', quote: '父精母血，不可棄也——來戰！', desc: '4s 內自身減傷 30% 並嘲諷 R=200 敵軍', evoDesc: 'Lv.9 強化：減傷 40%（5.2s）並震傷周圍敵軍' },
    passive: { name: '剛毅屯防', desc: '駐守城池兵營產兵 +20%' },
  },
  zhangliao: {
    id: 'zhangliao', name: '張遼', courtesy: '文遠', faction: 'wei', role: 'warrior', defaultUnit: 'cavalry',
    weapon: '鉤鐮墨鐵戟', accent: '#1d4ed8', govRole: 'military', govDesc: '駐守太守：騎兵出征額外 +10% 免費兵力',
    cardImg: './assets/generals/zhangliao.webp',
    avatarImg: './assets/avatars/zhangliao.webp',
    aptitude: { infantry: 3, cavalry: 5, archer: 2 },
    autoSkill: { name: '疾風貫陣', cd: 6, desc: '面前 100×80 造成 125% ATK 並降防 20%（3s）', evoDesc: 'Lv.6 強化：傷害 156%、降防 25%（3.8s）' },
    ultSkill: { name: '威震逍遙津', quote: '張文遠在此，誰敢越雷池一步！', desc: '貫穿 320×140 造成 130% ATK 並大幅擊退', evoDesc: 'Lv.9 強化：傷害 170% ATK 並大幅震懾敵軍' },
    passive: { name: '輕騎速徵', desc: '麾下騎兵部隊出征額外 +10% 免費先鋒兵' },
  },
  guanyu: {
    id: 'guanyu', name: '關羽', courtesy: '雲長', faction: 'shu', role: 'warrior', defaultUnit: 'infantry',
    weapon: '青龍偃月重刀', accent: '#16a34a', govRole: 'military', govDesc: '駐守太守：攻城勝仗功勳與銅錢 +25%',
    cardImg: './assets/generals/guanyu.webp',
    avatarImg: './assets/avatars/guanyu.webp',
    aptitude: { infantry: 5, cavalry: 4, archer: 2 },
    autoSkill: { name: '青龍斬月', cd: 7, desc: '面前 110×110 揮斬造成 130% ATK 破陣傷害', evoDesc: 'Lv.6 強化：傷害提升至 165% ATK、範圍擴大' },
    ultSkill: { name: '威震華夏', quote: '玉可碎而不可改其白，青龍斬！', desc: 'R=100 造成 160% ATK 重創並降敵 ATK 15%', evoDesc: 'Lv.9 強化：傷害 208% ATK、降敵 ATK 20%' },
    passive: { name: '武聖威望', desc: '攻城戰勝後武將功勳與戰利銅錢 +25%' },
  },
  zhugeliang: {
    id: 'zhugeliang', name: '諸葛亮', courtesy: '孔明', faction: 'shu', role: 'strategist', defaultUnit: 'archer',
    weapon: '玄鐵八卦羽扇', accent: '#10b981', govRole: 'agro', govDesc: '駐守太守：本城建築相鄰加成 1.5 倍',
    cardImg: './assets/generals/zhugeliang.webp',
    avatarImg: './assets/avatars/zhugeliang.webp',
    aptitude: { infantry: 2, cavalry: 1, archer: 4 },
    autoSkill: { name: '八陣緩兵', cd: 8, desc: '對 280 內敵陣施加 R=70 緩速與降攻速 20%（3s）', evoDesc: 'Lv.6 強化：緩速降攻速 25%（3.8s，範圍擴大）' },
    ultSkill: { name: '東風借箭', quote: '萬事俱備，只欠東風——火矢齊發！', desc: 'R=140 持續 4s 每秒 30% ATK 灼燒並緩速', evoDesc: 'Lv.9 強化：持續 5.2s 每秒 39% ATK 灼燒' },
    passive: { name: '奇門巧築', desc: '駐守城池所有相鄰建築加成效果 1.5 倍' },
  },
  zhouyu: {
    id: 'zhouyu', name: '周瑜', courtesy: '公瑾', faction: 'wu', role: 'strategist', defaultUnit: 'archer',
    weapon: '赤壁火紋長弓', accent: '#dc2626', govRole: 'commerce', govDesc: '駐守太守：戰場軍令氣條充能 +20%',
    cardImg: './assets/generals/zhouyu.webp',
    avatarImg: './assets/avatars/zhouyu.webp',
    aptitude: { infantry: 3, cavalry: 2, archer: 4 },
    autoSkill: { name: '業火連箭', cd: 7, desc: 'R=80 範圍火矢灼燒 4s（每秒 22% ATK）', evoDesc: 'Lv.6 強化：灼燒每秒 28% ATK、範圍擴大' },
    ultSkill: { name: '火燒赤壁', quote: '談笑間，檣櫓灰飛煙滅——火起！', desc: '300×220 大範圍烈焰 4s（每秒 28% ATK）', evoDesc: 'Lv.9 強化：持續 5.2s 每秒 36% ATK 烈焰' },
    passive: { name: '水師軍略', desc: '戰鬥中軍令氣條充能效率 +20%' },
  },
  sunshangxiang: {
    id: 'sunshangxiang', name: '孫尚香', courtesy: '梟姬', faction: 'wu', role: 'warrior', defaultUnit: 'archer',
    weapon: '雙輪墨金連弩', accent: '#f43f5e', govRole: 'commerce', govDesc: '駐守太守：弓兵出征額外 +10% 免費兵力',
    cardImg: './assets/generals/sunshangxiang.webp',
    avatarImg: './assets/avatars/sunshangxiang.webp',
    aptitude: { infantry: 2, cavalry: 3, archer: 5 },
    autoSkill: { name: '連弩點射', cd: 6, desc: '鎖定 280 內敵後排連射 2 發 65% ATK', evoDesc: 'Lv.6 強化：連射 2 發 82% ATK' },
    ultSkill: { name: '梟姬亂舞', quote: '誰說女子不如男？看我百步穿楊！', desc: '5s 內攻速 +30%、破甲 +25%', evoDesc: 'Lv.9 強化：6.5s 內攻速 +40%、破甲 +33%' },
    passive: { name: '弓馬嫻熟', desc: '麾下弓兵部隊出征額外 +10% 免費先鋒兵' },
  },
};

export const NPC_LIEUTENANT_IDS = ['npc_deputy_1', 'npc_deputy_2', 'npc_deputy_3', 'npc_deputy_4'];

export const NPC_LIEUTENANT_TEMPLATE = {
  id: 'deputy',
  name: '守城校尉',
  courtesy: '偏將',
  faction: 'neutral',
  isNpc: true,
  weapon: '制式環首刀',
  accent: '#94a3b8',
  cardImg: './assets/generals/deputy.webp',
  avatarImg: './assets/avatars/deputy.webp',
  aptitude: { infantry: 0, cavalry: 0, archer: 0 },
  autoSkill: null,
  ultSkill: null,
  passive: { name: '制式偏將', desc: '全兵種 D 級適性（-20%），無主動大絕；可供名將不足時填補編隊上限' },
};

export function isNpcGeneralId(id) {
  return typeof id === 'string' && (id.startsWith('npc_deputy') || id === 'deputy' || id.startsWith('garrison_'));
}


export const COALITION_ELITE_GENERALS = {
  coalition_guard: {
    id: 'coalition_guard',
    name: '聯軍御林統領',
    nameEn: 'Imperial Guard Cmdr.',
    courtesy: '御林',
    faction: 'neutral',
    role: 'warrior',
    isCoalitionElite: true,
    weapon: '玄鐵重刃',
    accent: '#dc2626',
    cardImg: './assets/generals/coalition_guard.webp',
    avatarImg: './assets/avatars/coalition_guard.webp',
    aptitude: { infantry: 3, cavalry: 2, archer: 2 },
    autoSkill: { name: '御林鐵壁', cooldown: 8.5, type: 'shield', value: 0.25, duration: 4.5 },
    ultSkill: { name: '玄甲鎮嶽斬', type: 'aoe_damage', mult: 2.35, radius: 130 },
    passive: { name: '禁軍死守', desc: '天下聯軍精銳統領，全軍防禦堅若磐石' },
  },
  coalition_vanguard: {
    id: 'coalition_vanguard',
    name: '天下盟軍先鋒',
    nameEn: 'Coalition Vanguard',
    courtesy: '先鋒',
    faction: 'neutral',
    role: 'warrior',
    isCoalitionElite: true,
    weapon: '破陣重戟',
    accent: '#ea580c',
    cardImg: './assets/generals/coalition_vanguard.webp',
    avatarImg: './assets/avatars/coalition_vanguard.webp',
    aptitude: { infantry: 2, cavalry: 3, archer: 2 },
    autoSkill: { name: '破軍突刺', cooldown: 8.0, type: 'damage', mult: 1.65 },
    ultSkill: { name: '血戰八荒', type: 'aoe_damage', mult: 2.45, radius: 140 },
    passive: { name: '聯軍死志', desc: '天下聯軍突擊先鋒，攻勢狂猛無匹' },
  },
};

export function getGeneralMeta(id) {
  if (GENERALS[id]) return GENERALS[id];
  if (COALITION_ELITE_GENERALS[id]) return COALITION_ELITE_GENERALS[id];
  if (typeof id === 'string' && id.startsWith('coalition_guard')) return { ...COALITION_ELITE_GENERALS.coalition_guard, id };
  if (typeof id === 'string' && id.startsWith('coalition_vanguard')) return { ...COALITION_ELITE_GENERALS.coalition_vanguard, id };
  const idx = NPC_LIEUTENANT_IDS.indexOf(id);
  const label = idx === 0 ? '先鋒偏將' : idx === 1 ? '中軍偏將' : idx === 2 ? '後衛偏將' : idx === 3 ? '遊騎偏將' : '守城校尉';
  return { ...NPC_LIEUTENANT_TEMPLATE, id, name: label };
}

export const UNIT_TYPES = {
  infantry: {
    id: 'infantry', name: '步兵', baseClass: 'infantry', isSpecial: false, ratio: 1,
    hp100: 140, atk100: 16, def: 45, spd: 55, rng: 85, aspd: 1.0,
    counters: 'archer', counterText: '剋弓兵 +25%',
    atkFoodPer100: 10, defFoodPer100: 5, badge: '步',
    spriteImg: './assets/units/infantry.webp',
  },
  cavalry: {
    id: 'cavalry', name: '騎兵', baseClass: 'cavalry', isSpecial: false, ratio: 1,
    hp100: 110, atk100: 24, def: 25, spd: 95, rng: 85, aspd: 1.0,
    counters: 'infantry', counterText: '剋步兵 +25%',
    atkFoodPer100: 10, defFoodPer100: 5, badge: '騎',
    spriteImg: './assets/units/cavalry.webp',
  },
  archer: {
    id: 'archer', name: '弓兵', baseClass: 'archer', isSpecial: false, ratio: 1,
    hp100: 85, atk100: 22, def: 15, spd: 65, rng: 290, aspd: 1.0,
    counters: 'cavalry', counterText: '剋騎兵 +25%',
    atkFoodPer100: 10, defFoodPer100: 5, badge: '弓',
    spriteImg: './assets/units/archer.webp',
  },
  tiger_guard: {
    id: 'tiger_guard', name: '虎衛玄甲軍', baseClass: 'infantry', isSpecial: true, ratio: 2, unlockCity: 'xuchang',
    hp100: 320, atk100: 35, def: 65, spd: 55, rng: 88, aspd: 1.0,
    counters: 'archer', counterText: '精銳步兵｜剋弓兵 +25%',
    atkFoodPer100: 30, defFoodPer100: 15, badge: '玄',
    spriteImg: './assets/units/tiger_guard.webp',
  },
  tiger_cavalry: {
    id: 'tiger_cavalry', name: '虎豹騎', baseClass: 'cavalry', isSpecial: true, ratio: 2, unlockCity: 'luoyang',
    hp100: 245, atk100: 58, def: 30, spd: 115, rng: 88, aspd: 1.0,
    counters: 'infantry', counterText: '精銳騎兵｜剋步兵 +25%',
    atkFoodPer100: 30, defFoodPer100: 15, badge: '豹',
    spriteImg: './assets/units/tiger_cavalry.webp',
  },
  brocade_crossbow: {
    id: 'brocade_crossbow', name: '錦帆神弩衛', baseClass: 'archer', isSpecial: true, ratio: 2, unlockCity: 'jianye',
    hp100: 190, atk100: 46, def: 20, spd: 65, rng: 330, aspd: 0.85,
    counters: 'cavalry', counterText: '精銳弓兵｜剋騎兵 +25%',
    atkFoodPer100: 30, defFoodPer100: 15, badge: '弩',
    spriteImg: './assets/units/brocade_crossbow.webp',
  },
};

export const FORMATIONS = {
  wedge: {
    id: 'wedge', name: '鋒矢陣', desc: '前 1 尖刀破陣、後翼雙側包夾，適合高速強攻',
    slots: [
      { dx: 120, dy: 0 }, { dx: 45, dy: -90 }, { dx: 45, dy: 90 },
      { dx: -25, dy: -135 }, { dx: -25, dy: 135 },
    ],
    gridSlots: [{ row: 1, col: 2 }, { row: 0, col: 1 }, { row: 2, col: 1 }, { row: 0, col: 0 }, { row: 2, col: 0 }],
  },
  crane: {
    id: 'crane', name: '鶴翼陣', desc: '前 2 寬翼壓陣、中後火力支援，正面覆蓋最廣',
    slots: [
      { dx: 110, dy: -82 }, { dx: 110, dy: 82 }, { dx: 25, dy: 0 },
      { dx: -30, dy: -115 }, { dx: -30, dy: 115 },
    ],
    gridSlots: [{ row: 0, col: 2 }, { row: 2, col: 2 }, { row: 1, col: 1 }, { row: 0, col: 0 }, { row: 2, col: 0 }],
  },
  square: {
    id: 'square', name: '方圓陣', desc: '緊密護核防禦，保護後排弓弩持續齊射',
    slots: [
      { dx: 95, dy: 0 }, { dx: 35, dy: -72 }, { dx: 35, dy: 72 },
      { dx: -25, dy: -45 }, { dx: -25, dy: 45 },
    ],
    gridSlots: [{ row: 1, col: 2 }, { row: 0, col: 1 }, { row: 2, col: 1 }, { row: 0, col: 0 }, { row: 2, col: 0 }],
  },
};

// 8 種通用種田建築（v3.1：良田僅相鄰水車 +25%，移除良田互疊）
export const BUILDINGS = {
  farm: {
    id: 'farm', name: '良田', category: 'agro', img: './assets/buildings/farm.webp', baseCost: 100,
    color: '#84cc16', roof: '#ca8a04',
    outputs: [80, 140, 220], unitLabel: '糧草/季',
    adjText: '每相鄰 1 座水車，本格糧產 +25%（最多 4 面）',
  },
  waterwheel: {
    id: 'waterwheel', name: '水車', category: 'agro', img: './assets/buildings/waterwheel.webp', baseCost: 150,
    color: '#0ea5e9', roof: '#0369a1',
    outputs: [40, 70, 110], unitLabel: '糧草/季',
    adjText: '周圍 4 格良田各 +25% 糧產（由良田單向結算）',
  },
  market: {
    id: 'market', name: '市集', category: 'agro', img: './assets/buildings/market.webp', baseCost: 120,
    color: '#f59e0b', roof: '#b45309',
    outputs: [90, 160, 250], unitLabel: '銅錢/季',
    adjText: '每相鄰 1 座民居，本格銅錢 +25%',
  },
  house: {
    id: 'house', name: '民居', category: 'agro', img: './assets/buildings/house.webp', baseCost: 100,
    color: '#d97706', roof: '#92400e',
    outputs: [150, 260, 400], goldBonus: 40, unitLabel: '兵力上限',
    adjText: '固定 +40 銅錢/季；周圍市集 +25%、兵營 +20%',
  },
  barracks: {
    id: 'barracks', name: '兵營', category: 'mil', img: './assets/buildings/barracks.webp', baseCost: 150,
    color: '#ef4444', roof: '#991b1b',
    outputs: [120, 210, 320], unitLabel: '通用兵/季',
    adjText: '每相鄰 1 座鍛造坊或民居，產兵量 +20%',
  },
  forge: {
    id: 'forge', name: '鍛造坊', category: 'mil', img: './assets/buildings/forge.webp', baseCost: 200,
    color: '#f97316', roof: '#9a3412',
    outputs: [8, 14, 20], armorPierce: [6, 12, 18], unitLabel: '% 本城出征ATK',
    adjText: '同城出征 ATK 上限 +25%、破甲 +6/+12/+18%(上限 20%)；本城精銳行軍糧 -25%；周圍兵營 +20% 產兵',
  },
  granary: {
    id: 'granary', name: '軍糧倉', category: 'mil', img: './assets/buildings/granary.webp', baseCost: 180,
    color: '#eab308', roof: '#854d0e',
    outputs: [1, 2, 3], unitLabel: '秒出征軍糧',
    adjText: '同城出征軍糧上限 +6s；每相鄰 1 座良田額外 +40 糧',
  },
  beacon: {
    id: 'beacon', name: '烽火校場', category: 'mil', img: './assets/buildings/beacon.webp', baseCost: 180,
    color: '#dc2626', roof: '#7f1d1d',
    outputs: [20, 35, 50], atkStartGauge: [10, 18, 25], openingDrSec: [8, 9, 10], openingDrPct: 15, defFortArrowBonus: 25,
    unitLabel: '% 主堡HP',
    adjText: '主堡HP +20/+35/+50% & 箭塔 +25%；出征開局氣條 +10/+18/+25%；鄰接兵營：守城 DEF +8% 且攻城開局 8/9/10 秒減傷 15%',
  },
};

export const BUILDING_LIST = Object.values(BUILDINGS);

// Stage 3：三國動態二選一抉擇事件（每 2–3 季隨機觸發）
export const DYNAMIC_EVENTS = [
  {
    id: 'D01', title: '關中蝗災預警',
    desc: '斥候來報，鄰近郡縣出現蝗蟲過境跡象，若不及早處置恐重創本季收成。',
    choices: [
      { label: '撥款捕蝗賑災（-180 銅錢，本季糧產 +15%）', effect: { gold: -180, foodYieldBonus: 0.15 } },
      { label: '節省國庫開支（本季全國糧產 -20%）', effect: { foodYieldBonus: -0.20 } },
    ],
  },
  {
    id: 'D02', title: '流民慕名來投',
    desc: '戰亂四起，數百戶中原流民攜家帶口湧向我軍治下城池尋求庇護。',
    choices: [
      { label: '開倉安置屯田（-150 糧草，隨機城池 +350 通用兵）', effect: { food: -150, randomCityTroops: 350 } },
      { label: '就地徵收安家稅（+260 銅錢，無新增兵力）', effect: { gold: 260 } },
    ],
  },
  {
    id: 'D03', title: '西域良駒商隊',
    desc: '一批來自西域的駿馬商隊途經我境，願以優惠價出售戰馬給軍府。',
    choices: [
      { label: '重金採購戰馬（-220 銅錢，連兩季騎兵 ATK/移速 +15%）', effect: { gold: -220, cavBuffSeasons: 2 } },
      { label: '徵收過境商稅（+180 銅錢）', effect: { gold: 180 } },
    ],
  },
  {
    id: 'D04', title: '墨家機關名匠來訪',
    desc: '一位隱世機關巧匠登門拜訪，願為我軍改良連弩與攻城器械。',
    choices: [
      { label: '禮聘改良軍械（-200 銅錢，連兩季弓兵 ATK +15% 且下場氣條 +35%）', effect: { gold: -200, arcBuffSeasons: 2, nextBattleGaugeStart: 35 } },
      { label: '請其協助民用營建（本季免費建造券 +1）', effect: { freeBuildTickets: 1 } },
    ],
  },
  {
    id: 'D05', title: '江南豪族獻糧',
    desc: '地方大族願捐獻大批軍糧，但暗示希望朝廷減免本季商稅。',
    choices: [
      { label: '欣然收糧備戰（+350 糧草，本季市集銅錢 -15%）', effect: { food: 350, goldYieldBonus: -0.15 } },
      { label: '婉拒並嚴格徵稅（+240 銅錢）', effect: { gold: 240 } },
    ],
  },
  {
    id: 'D06', title: '軍營大演武',
    desc: '諸將請命舉辦全軍大演武，提升士氣並磨練麾下武將實戰經驗。',
    choices: [
      { label: '大擺宴席犒軍（-160 糧草，全體武將功勳 +80、下場氣條 +30%）', effect: { food: -160, allGeneralXp: 80, nextBattleGaugeStart: 30 } },
      { label: '低調操練節流（全體武將功勳 +35）', effect: { allGeneralXp: 35 } },
    ],
  },
  {
    id: 'D07', title: '商道山賊出沒',
    desc: '山賊趁亂劫掠商隊，導致各地商旅觀望不前。',
    choices: [
      { label: '派兵清剿匪患（兵最多城池 -80 兵，繳獲 +320 銅錢＋全將功勳 +50）', effect: { maxCityTroopsDelta: -80, gold: 320, allGeneralXp: 50 } },
      { label: '暫時改道避讓（損失 150 銅錢，保存兵力）', effect: { gold: -150 } },
    ],
  },
  {
    id: 'D08', title: '醫館名醫義診',
    desc: '名醫華佗弟子途經我境，願為各城傷兵義診療傷。',
    choices: [
      { label: '厚禮留醫助陣（-120 銅錢，全國所有傷兵立即 100% 康復）', effect: { gold: -120, healAllWounded: true } },
      { label: '贈糧結緣（-100 糧草，獲得免費建築券 +1）', effect: { food: -100, freeBuildTickets: 1 } },
    ],
  },
];

export const RANK_TIERS = [
  { tier: 0, title: '偏將軍', minCities: 1, maxOrders: 3, rewardGold: 0, desc: '初領偏師，每季獲 3 枚出征軍令' },
  { tier: 1, title: '四鎮將軍', minCities: 3, maxOrders: 4, rewardGold: 200, desc: '拓土三城，軍令上限提升至 4 枚' },
  { tier: 2, title: '大將軍', minCities: 6, maxOrders: 5, rewardGold: 400, desc: '威震半壁，軍令上限提升至 5 枚' },
  { tier: 3, title: '大司馬', minCities: 9, maxOrders: 6, rewardGold: 600, desc: '總攬天下兵馬，軍令上限提升至 6 枚' },
];

// v3.3：武將 Lv.3 雙分支天賦（武將系 vs 謀士系，2 選 1）
export const BRANCH_TALENTS = {
  warrior: [
    { id: 'siege_breaker', name: '攻城破壁', desc: '本隊對敵方城池主堡傷害 +25%', effect: { fortDmgBonus: 0.25 } },
    { id: 'iron_commander', name: '鐵血統帥', desc: '本隊 DEF +15%', effect: { squadDefBonus: 0.15 } },
  ],
  strategist: [
    { id: 'grand_minister', name: '大司農', desc: '駐守城池全資源產出 +25%', effect: { governYieldBonus: 0.25 } },
    { id: 'master_tactician', name: '軍師神算', desc: '戰鬥中軍令氣條充能 +15%', effect: { gaugeChargeBonus: 0.15 } },
  ],
};

// v3.3：自由模式 3 項挑戰詞條（名人堂金印記錄）
export const FREE_MODE_MODIFIERS = [
  {
    id: 'M1', key: 'shuffle', name: '群雄洗牌',
    desc: '開局隨機洗牌 12 城歸屬與在野名將（鎖定自選起手城）',
    sealName: '群雄金印',
  },
  {
    id: 'M2', key: 'besieged', name: '四面楚歌',
    desc: '移除首 3 季保護期；AI 自第 2 季起積極進攻、產兵 +20% 且無視安全距離',
    sealName: '楚歌金印',
  },
  {
    id: 'M3', key: 'lone_city', name: '孤城崛起',
    desc: '玩家僅 1 座 Lv.1 城與 300 兵開局；3 名 AI 君主各擁 2 座 Lv.2 城',
    sealName: '孤城金印',
  },
  {
    id: 'M4', key: 'tactics', name: '兵法詭道',
    desc: '兵種剋制增傷 +45%、被剋減傷 -25%；敵城守軍偏科強化；嚴格迷霧（未偵查城池禁止快速結算）',
    sealName: '詭道金印',
  },
];

// v3.3：自由模式 4 勢力配色（玩家＋隨機 3 AI 君主）
export const FREE_MODE_FACTION_PALETTES = {
  player: { id: 'player', color: '#d4a853', dark: '#78350f', light: '#fef08a', short: '主' },
  ai1: { id: 'ai1', color: '#3b82f6', dark: '#1e3a8a', light: '#93c5fd', short: '霸' },
  ai2: { id: 'ai2', color: '#22c55e', dark: '#14532d', light: '#86efac', short: '雄' },
  ai3: { id: 'ai3', color: '#ef4444', dark: '#7f1d1d', light: '#fca5a5', short: '梟' },
};

// v3.3：行商市集與倉庫 14 件道具（3 消耗品 + 4 藍裝 + 7 傳奇金寶）
export const MARKET_MANUAL_REFRESH_COST = 80;
export const MARKET_MANUAL_REFRESH_COST_2ND = 240;
export const MARKET_SECRET_VAULT_COST = 1200;

export const ITEMS = {
  c1_wine: {
    id: 'c1_wine', code: 'C1', name: '陳年杜康酒', tier: 'white', type: 'consumable', target: 'general',
    cost: 120, sellPrice: 0, lockedNoSell: false, uniquePerRun: false,
    img: './assets/items/c1_wine.webp',
    desc: '立即為指定武將增加 +150 功勳經驗（達 Lv.3 立即觸發天賦抉擇）',
    effect: { exp: 150 },
  },
  c2_salve: {
    id: 'c2_salve', code: 'C2', name: '華佗金瘡藥', tier: 'white', type: 'consumable', target: 'city',
    cost: 150, sellPrice: 0, lockedNoSell: false, uniquePerRun: false,
    img: './assets/items/c2_salve.webp',
    desc: '立即治癒指定城池 50% 現有傷兵並歸入可出擊兵力',
    effect: { healWoundedPct: 0.50 },
  },
  c3_rations: {
    id: 'c3_rations', code: 'C3', name: '急行乾糧袋', tier: 'white', type: 'consumable', target: 'global',
    cost: 100, sellPrice: 0, lockedNoSell: false, uniquePerRun: false,
    img: './assets/items/c3_rations.webp',
    desc: '下次出征行軍耗糧 -30%、軍糧戰鬥時限 +5s（啟用中不可疊加）',
    effect: { nextAtkFoodMult: 0.70, nextAtkGrainBonus: 5 },
  },
  c4_taigong: {
    id: 'c4_taigong', code: 'C4', name: '太公兵書', tier: 'white', type: 'consumable', target: 'general',
    cost: 400, sellPrice: 0, lockedNoSell: false, uniquePerRun: false, shopExclude: true,
    img: './assets/items/c4_taigong.webp',
    desc: '秘庫珍藏兵法，立即為指定武將增加 +400 功勳經驗（達 Lv.3 立即觸發天賦抉擇）',
    effect: { exp: 400 },
  },
  a1_mirror: {
    id: 'a1_mirror', code: 'A1', name: '精鋼護心鏡', tier: 'blue', type: 'equip', target: 'equip',
    cost: 260, sellPrice: 130, lockedNoSell: false, uniquePerRun: false,
    img: './assets/items/a1_mirror.webp',
    desc: '裝備武將所率部隊 ATK +5%、DEF +5%',
    effect: { squadAtkBonus: 0.05, squadDefBonus: 0.05 },
  },
  a2_steed: {
    id: 'a2_steed', code: 'A2', name: '千里健馬', tier: 'blue', type: 'equip', target: 'equip',
    cost: 280, sellPrice: 140, lockedNoSell: false, uniquePerRun: false,
    img: './assets/items/a2_steed.webp',
    desc: '裝備武將所率部隊移速 +10%',
    effect: { squadSpdBonus: 0.10 },
  },
  a3_bamboo: {
    id: 'a3_bamboo', code: 'A3', name: '竹簡兵法', tier: 'blue', type: 'equip', target: 'equip',
    cost: 300, sellPrice: 150, lockedNoSell: false, uniquePerRun: false,
    img: './assets/items/a3_bamboo.webp',
    desc: '裝備武將出戰時，開場軍令氣條 +8%',
    effect: { startGaugeBonus: 8 },
  },
  a4_jade: {
    id: 'a4_jade', code: 'A4', name: '翡翠玉佩', tier: 'blue', type: 'equip', target: 'equip',
    cost: 320, sellPrice: 160, lockedNoSell: false, uniquePerRun: false,
    img: './assets/items/a4_jade.webp',
    desc: '裝備武將駐守為太守時，該城全資源產出 +10%',
    effect: { governYieldBonus: 0.10 },
  },
  t1_redhare: {
    id: 't1_redhare', code: 'T1', name: '赤兔馬', tier: 'gold', type: 'equip', target: 'equip',
    cost: 750, sellPrice: 0, lockedNoSell: true, uniquePerRun: true,
    img: './assets/items/t1_redhare.webp',
    desc: '部隊移速 +25%、開場軍令氣條 +10%（傳說級唯一，不可出售）',
    effect: { squadSpdBonus: 0.25, startGaugeBonus: 10 },
  },
  t2_halberd: {
    id: 't2_halberd', code: 'T2', name: '方天畫戟', tier: 'gold', type: 'equip', target: 'equip',
    cost: 800, sellPrice: 0, lockedNoSell: true, uniquePerRun: true,
    img: './assets/items/t2_halberd.webp',
    desc: '部隊 ATK +12%、普攻破甲 +20%（傳說級唯一，不可出售）',
    effect: { squadAtkBonus: 0.12, armorPierce: 0.20 },
  },
  t3_guandao: {
    id: 't3_guandao', code: 'T3', name: '青龍偃月刀', tier: 'gold', type: 'equip', target: 'equip',
    cost: 800, sellPrice: 0, lockedNoSell: true, uniquePerRun: true,
    img: './assets/items/t3_guandao.webp',
    desc: '部隊 ATK +10%、斬殺敵將額外回氣 +15%（傳說級唯一，不可出售）',
    effect: { squadAtkBonus: 0.10, killGaugeBonus: 15 },
  },
  t4_sunzi: {
    id: 't4_sunzi', code: 'T4', name: '孫子兵法', tier: 'gold', type: 'equip', target: 'equip',
    cost: 850, sellPrice: 0, lockedNoSell: true, uniquePerRun: true,
    img: './assets/items/t4_sunzi.webp',
    desc: '開場氣條 +20%、氣條充能 +12%（受 +50% 上限約束，不可出售）',
    effect: { startGaugeBonus: 20, gaugeChargeBonus: 0.12 },
  },
  t5_qingnang: {
    id: 't5_qingnang', code: 'T5', name: '青囊書', tier: 'gold', type: 'equip', target: 'equip',
    cost: 700, sellPrice: 0, lockedNoSell: true, uniquePerRun: true,
    img: './assets/items/t5_qingnang.webp',
    desc: '本隊或駐守城池戰後傷兵回收 +15%（傳說級唯一，不可出售）',
    effect: { woundedRecoveryBonus: 0.15 },
  },
  t6_oxcart: {
    id: 't6_oxcart', code: 'T6', name: '木牛流馬圖', tier: 'gold', type: 'equip', target: 'equip',
    cost: 650, sellPrice: 0, lockedNoSell: true, uniquePerRun: true,
    img: './assets/items/t6_oxcart.webp',
    desc: '裝備武將所率部隊行軍耗糧 -30%、出征軍糧時限 +4s（不可出售）',
    effect: { squadMarchFoodMult: 0.70, grainBonusSec: 4 },
  },
  t7_seal: {
    id: 't7_seal', code: 'T7', name: '傳國玉璽', tier: 'gold', type: 'equip', target: 'equip',
    cost: 1200, sellPrice: 0, lockedNoSell: true, uniquePerRun: true,
    img: './assets/items/t7_seal.webp',
    desc: '全國每季銅錢產出 +15%、全體武將功勳經驗 +30%（不可出售）',
    effect: { globalGoldYieldBonus: 0.15, globalMeritXpBonus: 0.30 },
  },
};

export const ITEM_LIST = Object.values(ITEMS);


// v3.4：12 枚「墨甲勳章」（純榮譽紀錄，零跨局數值加成）
export const ACHIEVEMENTS = [
  { id: 'first_city', name: '初露鋒芒', nameEn: 'First Blood', desc: '首次攻克任意敵城或中立城', descEn: 'Conquer your first enemy or neutral city', icon: 'swords', priority: 1 },
  { id: 'first_luoyang', name: '鬼神降世', nameEn: 'Fall of Luoyang', desc: '首次攻克洛陽並擊敗呂布', descEn: 'Conquer Luoyang and defeat Lu Bu for the first time', icon: 'crown', priority: 9 },
  { id: 'first_branch', name: '天賦覺醒', nameEn: 'Talent Awakened', desc: '首次為 Lv.3 武將選擇天賦分支', descEn: 'Choose a Lv.3 branch talent for a general', icon: 'spark', priority: 2 },
  { id: 'first_legendary', name: '奇珍入手', nameEn: 'Relic Seeker', desc: '首次獲得任一件傳說級神兵／珍寶', descEn: 'Acquire your first Legendary relic', icon: 'gem', priority: 5 },
  { id: 'first_wonder', name: '百工奇觀', nameEn: 'Grand Wonder', desc: '首次建造任一座 Lv.3 城池奇觀', descEn: 'Construct your first Lv.3 City Wonder', icon: 'castle', priority: 6 },
  { id: 'first_capitulate', name: '傳檄而定', nameEn: 'Bloodless Surrender', desc: '首次成功以「傳檄勸降」不戰併吞城池', descEn: 'Annex a city via Capitulation without battle', icon: 'scroll', priority: 7 },
  { id: 'first_lv9', name: '無雙極境', nameEn: 'Peerless Peak', desc: '首次培育武將達到 Lv.9 終極境界', descEn: 'Level any general to Lv.9 ultimate tier', icon: 'flame', priority: 8 },
  { id: 'city_adj_3', name: '巧奪天工', nameEn: 'Master Architect', desc: '單座城池同時達成 3 組以上相鄰建築加成', descEn: 'Activate 3+ adjacency synergies in a single city', icon: 'grid', priority: 4 },
  { id: 'grand_general', name: '大將軍之路', nameEn: 'Grand General', desc: '單局同時掌控 6 座城池（解鎖自由模式）', descEn: 'Control 6 cities in a run (Unlocks Free Mode)', icon: 'flag', priority: 10 },
  { id: 'unification', name: '天下一統', nameEn: 'Grand Unification', desc: '完成一次標準模式 12 城大統一', descEn: 'Unify all 12 cities in Standard Mode', icon: 'trophy', priority: 12 },
  { id: 'twelve_generals', name: '十二墨甲', nameEn: 'Twelve Inksteel', desc: '發掘並收齊全部 12 位傳奇名將', descEn: 'Discover all 12 legendary generals', icon: 'users', priority: 11 },
  { id: 'lone_city_clear', name: '孤城逆轉', nameEn: 'Lone City Triumph', desc: '在自由模式開啟「孤城崛起（M3）」並達成統一', descEn: 'Unify China in Free Mode with Lone City (M3)', icon: 'shield', priority: 13 },
];

// v3.6：1+1 階段解鎖特殊地塊（Lv.1 3×3 解鎖 1 格非主府地塊；Lv.2 4×3 解鎖第 4 列 r=3 第 2 格，僅正向單格加成）
export const CITY_TERRAIN_TILES = {
  xuchang:   { lv1: [0, 1], lv2: [3, 1], name: '演武重鎮', nameEn: 'Imperial Drill Ground', sprite: 'drill_terrace', match: ['barracks', 'forge', 'beacon'], bonus: 0.35 },
  ye:        { lv1: [2, 0], lv2: [3, 0], name: '銅雀演武臺', nameEn: 'Bronze Sparrow Terrace', sprite: 'drill_terrace', match: ['barracks', 'forge', 'beacon'], bonus: 0.35 },
  guandu:    { lv1: [0, 2], lv2: [3, 2], name: '古渡漕運', nameEn: 'Ancient Canal Ferry', sprite: 'river_port', match: ['market', 'house', 'granary'], bonus: 0.35 },
  chengdu:   { lv1: [1, 0], lv2: [3, 1], name: '天府沃渠', nameEn: 'Tianfu Irrigated Canal', sprite: 'fertile_canal', match: ['farm', 'waterwheel', 'granary'], bonus: 0.40 },
  hanzhong:  { lv1: [1, 1], lv2: [3, 2], name: '劍閣險峰', nameEn: 'Sword Gate Peak', sprite: 'mountain_pass', match: ['forge', 'beacon', 'barracks'], bonus: 0.35 },
  zitong:    { lv1: [2, 1], lv2: [3, 0], name: '蜀道商埠', nameEn: 'Shu Road Trade Post', sprite: 'trade_harbor', match: ['market', 'house'], bonus: 0.35 },
  jianye:    { lv1: [1, 2], lv2: [3, 1], name: '江東商埠', nameEn: 'Jiangdong Trade Harbor', sprite: 'trade_harbor', match: ['market', 'house'], bonus: 0.40 },
  chibi:     { lv1: [2, 2], lv2: [3, 2], name: '赤崖水寨', nameEn: 'Red Cliff Naval Camp', sprite: 'water_camp', match: ['beacon', 'barracks', 'granary'], bonus: 0.35 },
  kuaiji:    { lv1: [0, 1], lv2: [3, 0], name: '古渡漕運', nameEn: 'Ancient Canal Ferry', sprite: 'river_port', match: ['market', 'house'], bonus: 0.35 },
  luoyang:   { lv1: [1, 1], lv2: [3, 1], name: '紫金龍脈', nameEn: 'Imperial Dragon Vein', sprite: 'dragon_vein', match: 'ALL', bonus: 0.25 },
  changan:   { lv1: [1, 0], lv2: [3, 2], name: '關中鐵礦', nameEn: 'Guanzhong Iron Mine', sprite: 'iron_mine', match: ['forge', 'barracks', 'beacon'], bonus: 0.40 },
  xiangyang: { lv1: [2, 0], lv2: [3, 0], name: '天府沃渠', nameEn: 'Jingzhou Fertile Canal', sprite: 'fertile_canal', match: ['farm', 'waterwheel', 'granary'], bonus: 0.35 },
};

// v3.6：區域偏科守軍編隊
export const REGIONAL_GARRISON_BIAS = {
  ye: 'heavy_cav', changan: 'heavy_cav', luoyang: 'heavy_cav', guandu: 'heavy_cav',
  jianye: 'volley_archer', chibi: 'volley_archer', kuaiji: 'volley_archer', zitong: 'volley_archer',
  xuchang: 'shield_inf', hanzhong: 'shield_inf', chengdu: 'shield_inf', xiangyang: 'shield_inf',
};
