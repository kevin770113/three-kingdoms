/**
 * 《墨甲三國》GDD v1.5 完整靜態數值設定表
 */

export const MAX_SEASONS = 16;
export const SEASON_NAMES = ['春', '夏', '秋', '冬'];

export const FACTIONS = {
  wei: {
    id: 'wei',
    name: '魏國',
    short: '魏',
    monarchId: 'caocao',
    capitalId: 'xuchang',
    color: '#3b82f6',
    dark: '#1e3a8a',
    light: '#93c5fd',
    backyard: ['ye', 'guandu'],
    desc: '霸道精兵｜曹操「唯才是舉」發掘招降 +20%，許昌 Lv.3 解鎖虎衛玄甲軍',
  },
  shu: {
    id: 'shu',
    name: '蜀國',
    short: '蜀',
    monarchId: 'liubei',
    capitalId: 'chengdu',
    color: '#22c55e',
    dark: '#14532d',
    light: '#86efac',
    backyard: ['hanzhong', 'zitong'],
    desc: '仁政種田｜劉備「仁政愛民」農民相鄰 +20%，成都 Lv.3 全國糧產 +30% 兼軍糧 +6s',
  },
  wu: {
    id: 'wu',
    name: '吳國',
    short: '吳',
    monarchId: 'sunquan',
    capitalId: 'jianye',
    color: '#ef4444',
    dark: '#7f1d1d',
    light: '#fca5a5',
    backyard: ['chibi', 'kuaiji'],
    desc: '江東富商｜孫權「江東商貿」市集銅錢 +25%，建業 Lv.3 解鎖錦帆神弩衛',
  },
  neutral: {
    id: 'neutral',
    name: '在野',
    short: '野',
    monarchId: null,
    capitalId: null,
    color: '#a8a29e',
    dark: '#44403c',
    light: '#e7e5e4',
    backyard: [],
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

export const CITY_LEVEL_CONFIG = {
  1: { rows: 3, cols: 3, usableSlots: 8, fortHp: 1000, baseTroopCap: 800, upgradeReqLevels: 0, goldCost: 0, foodCost: 0 },
  2: { rows: 4, cols: 3, usableSlots: 11, fortHp: 1500, baseTroopCap: 1400, upgradeReqLevels: 5, goldCost: 400, foodCost: 200 },
  3: { rows: 4, cols: 4, usableSlots: 15, fortHp: 2400, baseTroopCap: 2200, upgradeReqLevels: 12, goldCost: 900, foodCost: 450 },
};

// 12 名城 Lv.3 專屬特殊建築（v1.5 定案）
export const SPECIAL_BUILDINGS = {
  luoyang: { id: 'luoyang_spec', name: '虎豹鐵騎營', tag: '特殊騎兵', desc: '解鎖特殊騎兵「虎豹騎」(2:1 轉換，極速衝鋒爆發)' },
  xuchang: { id: 'xuchang_spec', name: '虎衛玄甲營', tag: '特殊步兵', desc: '解鎖特殊步兵「虎衛玄甲軍」(2:1 轉換，重甲格擋盾)' },
  jianye: { id: 'jianye_spec', name: '錦帆神弩營', tag: '特殊弓兵', desc: '解鎖特殊弓兵「錦帆神弩衛」(2:1 轉換，320射程 0.85s連矢)' },
  chengdu: { id: 'chengdu_spec', name: '天府大司農屯署', tag: '軍糧續航', desc: '全國每季糧產 +30%，出征軍糧戰鬥時限 +6 秒' },
  changan: { id: 'changan_spec', name: '西涼鑄甲鍛造司', tag: '全軍攻守', desc: '我方全軍所有出戰單位 HP +12%、DEF +12%' },
  ye: { id: 'ye_spec', name: '銅雀演武大校場', tag: '出戰上限', desc: '單場出戰武將人數上限 +1（升至 4 名）' },
  guandu: { id: 'guandu_spec', name: '烏巢軍需轉運站', tag: '遠征補兵', desc: '派兵攻打相鄰城池時，額外附帶 +15% 免費先鋒兵力' },
  xiangyang: { id: 'xiangyang_spec', name: '隆中軍令觀星台', tag: '軍令氣條', desc: '戰鬥中軍令氣條自然速度與激戰充能效率 +25%' },
  hanzhong: { id: 'hanzhong_spec', name: '劍閣磐石守備營', tag: '守城主堡', desc: '我方所有城池主堡血量 +35%' },
  chibi: { id: 'chibi_spec', name: '連環火計兵法閣', tag: '武將技能', desc: '我方全體武將自動技能冷卻 -15%，技能傷害 +15%' },
  zitong: { id: 'zitong_spec', name: '蜀錦黃金商會', tag: '經濟擴張', desc: '全國每季銅錢稅收 +25%' },
  kuaiji: { id: 'kuaiji_spec', name: '蓬萊招賢酒館', tag: '招降戰功', desc: '戰後發掘／招降武將機率 +20%' },
};

// 12 座名城精確座標（對齊 assets/world-map.webp 3:4 水墨山川底圖）與連線
export const CITIES = [
  {
    id: 'xuchang', name: '許昌', initialOwner: 'wei', homeFaction: 'wei', tier: 'capital',
    x: 0.59, y: 0.33, neighbors: ['ye', 'guandu'],
    initTroops: 600, initFortHp: 1000, discoverGeneral: 'caocao', mvpFirstCaptureBonus: false,
  },
  {
    id: 'ye', name: '鄴城', initialOwner: 'neutral', homeFaction: 'wei', tier: 'outer',
    x: 0.63, y: 0.13, neighbors: ['xuchang', 'guandu', 'changan'],
    initTroops: 450, initFortHp: 800, discoverGeneral: null, futureGeneral: '夏侯惇', mvpFirstCaptureBonus: true,
  },
  {
    id: 'guandu', name: '官渡', initialOwner: 'neutral', homeFaction: 'wei', tier: 'outer',
    x: 0.80, y: 0.26, neighbors: ['xuchang', 'ye', 'luoyang', 'kuaiji'], seaLinks: ['kuaiji'],
    initTroops: 450, initFortHp: 800, discoverGeneral: null, futureGeneral: '張遼', mvpFirstCaptureBonus: true,
  },
  {
    id: 'chengdu', name: '成都', initialOwner: 'shu', homeFaction: 'shu', tier: 'capital',
    x: 0.16, y: 0.70, neighbors: ['hanzhong', 'zitong'],
    initTroops: 600, initFortHp: 1000, discoverGeneral: 'liubei', mvpFirstCaptureBonus: false,
  },
  {
    id: 'hanzhong', name: '漢中', initialOwner: 'neutral', homeFaction: 'shu', tier: 'outer',
    x: 0.20, y: 0.47, neighbors: ['chengdu', 'zitong', 'changan'],
    initTroops: 450, initFortHp: 800, discoverGeneral: null, futureGeneral: '關羽', mvpFirstCaptureBonus: true,
  },
  {
    id: 'zitong', name: '梓潼', initialOwner: 'neutral', homeFaction: 'shu', tier: 'outer',
    x: 0.34, y: 0.78, neighbors: ['chengdu', 'hanzhong', 'xiangyang'],
    initTroops: 450, initFortHp: 800, discoverGeneral: null, futureGeneral: '諸葛亮', mvpFirstCaptureBonus: true,
  },
  {
    id: 'jianye', name: '建業', initialOwner: 'wu', homeFaction: 'wu', tier: 'capital',
    x: 0.84, y: 0.54, neighbors: ['chibi', 'kuaiji'],
    initTroops: 600, initFortHp: 1000, discoverGeneral: 'sunquan', mvpFirstCaptureBonus: false,
  },
  {
    id: 'chibi', name: '赤壁', initialOwner: 'neutral', homeFaction: 'wu', tier: 'outer',
    x: 0.62, y: 0.72, neighbors: ['jianye', 'kuaiji', 'xiangyang', 'luoyang'],
    initTroops: 450, initFortHp: 800, discoverGeneral: null, futureGeneral: '周瑜', mvpFirstCaptureBonus: true,
  },
  {
    id: 'kuaiji', name: '會稽', initialOwner: 'neutral', homeFaction: 'wu', tier: 'outer',
    x: 0.81, y: 0.81, neighbors: ['jianye', 'chibi', 'guandu'], seaLinks: ['guandu'],
    initTroops: 450, initFortHp: 800, discoverGeneral: null, futureGeneral: '孫尚香', mvpFirstCaptureBonus: true,
  },
  {
    id: 'luoyang', name: '洛陽', initialOwner: 'neutral', homeFaction: 'neutral', tier: 'boss',
    x: 0.45, y: 0.43, neighbors: ['guandu', 'chibi', 'changan', 'xiangyang'],
    initTroops: 1800, initFortHp: 2200, discoverGeneral: 'lubu', mvpFirstCaptureBonus: false,
  },
  {
    id: 'changan', name: '長安', initialOwner: 'neutral', homeFaction: 'neutral', tier: 'mid',
    x: 0.28, y: 0.24, neighbors: ['ye', 'hanzhong', 'luoyang', 'xiangyang'],
    initTroops: 1100, initFortHp: 1500, discoverGeneral: 'zhaoyun', mvpFirstCaptureBonus: false,
  },
  {
    id: 'xiangyang', name: '襄陽', initialOwner: 'neutral', homeFaction: 'neutral', tier: 'mid',
    x: 0.47, y: 0.61, neighbors: ['zitong', 'chibi', 'luoyang', 'changan'],
    initTroops: 1100, initFortHp: 1500, discoverGeneral: 'huangyueying', mvpFirstCaptureBonus: false,
  },
];

// 6 位 Phase 1A MVP 墨甲武將（含精確數值技能與內政被動）
export const GENERALS = {
  caocao: {
    id: 'caocao', name: '曹操', courtesy: '孟德', faction: 'wei',
    weapon: '倚天青釭雙劍', accent: '#3b82f6',
    cardImg: './assets/generals/caocao.webp',
    avatarImg: './assets/avatars/caocao.webp',
    aptitude: { infantry: 4, cavalry: 4, archer: 3 },
    autoSkill: { name: '挾令突擊', cd: 7, desc: '自身與最近 1 名友軍攻速 +15%（持續 4s）' },
    ultSkill: { name: '霸業號令', quote: '寧教我負天下人——全軍聽令，破陣！', desc: '全軍 ATK +20%、移速 +15%（持續 5s）' },
    passive: { name: '唯才是舉', desc: '攻城後發掘／招降武將機率 +20%' },
  },
  liubei: {
    id: 'liubei', name: '劉備', courtesy: '玄德', faction: 'shu',
    weapon: '雙股雌雄長劍', accent: '#22c55e',
    cardImg: './assets/generals/liubei.webp',
    avatarImg: './assets/avatars/liubei.webp',
    aptitude: { infantry: 4, cavalry: 3, archer: 4 },
    autoSkill: { name: '仁德鼓舞', cd: 8, desc: '回復自身與血量最低友軍各 6% 最大 HP' },
    ultSkill: { name: '桃園結義', quote: '不求同年同月生，但求同心破強敵！', desc: '全軍回復 10% 最大 HP，4s 內免疫擊退與減速' },
    passive: { name: '仁政愛民', desc: '全國農田／民居相鄰加成 +20%' },
  },
  sunquan: {
    id: 'sunquan', name: '孫權', courtesy: '仲謀', faction: 'wu',
    weapon: '赤虎古錠佩劍', accent: '#ef4444',
    cardImg: './assets/generals/sunquan.webp',
    avatarImg: './assets/avatars/sunquan.webp',
    aptitude: { infantry: 3, cavalry: 3, archer: 4 },
    autoSkill: { name: '江東齊射', cd: 7, desc: '對 280 內最近敵軍追加 1 箭 120% ATK，我方弓兵 3s 攻速 +12%' },
    ultSkill: { name: '制衡天下', quote: '江東兒郎何在？萬箭齊發，退敵千里！', desc: '全軍獲 8% 最大 HP 護盾（5s），遠程攻速 +20%（5s）' },
    passive: { name: '江東商貿', desc: '全國市集每季銅錢產出 +25%' },
  },
  zhaoyun: {
    id: 'zhaoyun', name: '趙雲', courtesy: '子龍', faction: 'neutral',
    weapon: '龍膽亮銀長槍', accent: '#60a5fa',
    cardImg: './assets/generals/zhaoyun.webp',
    avatarImg: './assets/avatars/zhaoyun.webp',
    aptitude: { infantry: 4, cavalry: 5, archer: 2 },
    autoSkill: { name: '銀龍七進', cd: 6, desc: '面前長 100×寬 80 內敵軍受 125% ATK 並自回 4% 最大 HP' },
    ultSkill: { name: '單騎救主', quote: '吾乃常山趙子龍，誰敢擋我銀槍！', desc: '朝敵陣突進 120，終點 R=80 造成 145% ATK 並為全軍回 6% HP' },
    passive: { name: '常勝神速', desc: '攻城戰場剩餘軍糧時限 +4 秒' },
  },
  lubu: {
    id: 'lubu', name: '呂布', courtesy: '奉先', faction: 'neutral',
    weapon: '巨型方天畫戟', accent: '#dc2626',
    cardImg: './assets/generals/lubu.webp',
    avatarImg: './assets/avatars/lubu.webp',
    aptitude: { infantry: 4, cavalry: 5, archer: 3 },
    autoSkill: { name: '無雙橫掃', cd: 6, desc: '面前半徑 R=100 內敵軍受 135% ATK（附帶穿甲 15%）' },
    ultSkill: { name: '天下無雙', quote: '方天畫戟所指，爾等土雞瓦狗皆為齏粉！', desc: '5s 內自身 ATK +25%、普攻吸血 12%' },
    passive: { name: '霸王掠奪', desc: '破城直接掠奪雙倍糧草與銅錢' },
  },
  huangyueying: {
    id: 'huangyueying', name: '黃月英', courtesy: '巧匠', faction: 'neutral',
    weapon: '齒輪機關重連弩', accent: '#d97706',
    cardImg: './assets/generals/huangyueying.webp',
    avatarImg: './assets/avatars/huangyueying.webp',
    aptitude: { infantry: 2, cavalry: 1, archer: 5 },
    autoSkill: { name: '機關破城弩', cd: 8, desc: '280 內優先鎖定敵主堡（否則打最近敵軍），造成 140% ATK' },
    ultSkill: { name: '木牛流馬砲陣', quote: '齒輪上膛、軍糧補給——見識機關術的威力吧！', desc: '立即補充 3 秒軍糧，對 280 內前線／主堡連射 3 發 60% ATK 巨箭' },
    passive: { name: '巧匠天工', desc: '全國城池升級與建造費用 -20%' },
  },
  deputy: {
    id: 'deputy', name: '守城校尉', courtesy: '守將', faction: 'neutral', isNpc: true,
    weapon: '制式長戟', accent: '#78716c',
    cardImg: './assets/generals/deputy.webp', avatarImg: './assets/avatars/deputy.webp',
    aptitude: { infantry: 0, cavalry: 0, archer: 0 },
    autoSkill: { name: '堅守陣線', cd: 10, desc: '自身獲得 3% 最大 HP 護盾（2.5s）' },
    ultSkill: null,
    passive: { name: '無', desc: '一般守城校尉（無內政加成）' },
  },
  npc_vanguard: {
    id: 'npc_vanguard', name: '先鋒偏將', courtesy: '校尉', faction: 'neutral', isNpc: true,
    weapon: '制式長戟', accent: '#78716c',
    cardImg: './assets/generals/deputy.webp', avatarImg: './assets/avatars/deputy.webp',
    aptitude: { infantry: 0, cavalry: 0, archer: 0 },
    autoSkill: { name: '穩守陣型', cd: 10, desc: '自身獲得 3% 最大 HP 護盾（2.5s）' },
    ultSkill: null,
    passive: { name: '無', desc: '軍中偏將（全兵種 D 適性，供填補出戰席位）' },
  },
  npc_left: {
    id: 'npc_left', name: '左營偏將', courtesy: '校尉', faction: 'neutral', isNpc: true,
    weapon: '制式長戟', accent: '#78716c',
    cardImg: './assets/generals/deputy.webp', avatarImg: './assets/avatars/deputy.webp',
    aptitude: { infantry: 0, cavalry: 0, archer: 0 },
    autoSkill: { name: '穩守陣型', cd: 10, desc: '自身獲得 3% 最大 HP 護盾（2.5s）' },
    ultSkill: null,
    passive: { name: '無', desc: '軍中偏將（全兵種 D 適性，供填補出戰席位）' },
  },
  npc_right: {
    id: 'npc_right', name: '右營偏將', courtesy: '校尉', faction: 'neutral', isNpc: true,
    weapon: '制式長戟', accent: '#78716c',
    cardImg: './assets/generals/deputy.webp', avatarImg: './assets/avatars/deputy.webp',
    aptitude: { infantry: 0, cavalry: 0, archer: 0 },
    autoSkill: { name: '穩守陣型', cd: 10, desc: '自身獲得 3% 最大 HP 護盾（2.5s）' },
    ultSkill: null,
    passive: { name: '無', desc: '軍中偏將（全兵種 D 適性，供填補出戰席位）' },
  },
};

export const MVP_GENERAL_IDS = ['caocao', 'liubei', 'sunquan', 'zhaoyun', 'lubu', 'huangyueying'];
export const NPC_LIEUTENANT_IDS = ['npc_vanguard', 'npc_left', 'npc_right'];

// 三基礎兵種 + 三大 Lv.3 解鎖特殊兵種（v1.5 10.1 & 10.4）
export const UNIT_TYPES = {
  infantry: {
    id: 'infantry', name: '步兵', baseClass: 'infantry', isSpecial: false, ratio: 1,
    hpPer100: 140, atkPer100: 16, def: 45, spd: 55, rng: 80, atkInterval: 1.0,
    counters: 'archer', attackFoodPer100: 10, defenseFoodPer100: 5,
    color: '#60a5fa', badge: '步', desc: '高防前排・剋弓兵 (+25%)',
  },
  cavalry: {
    id: 'cavalry', name: '騎兵', baseClass: 'cavalry', isSpecial: false, ratio: 1,
    hpPer100: 110, atkPer100: 24, def: 25, spd: 95, rng: 80, atkInterval: 1.0,
    counters: 'infantry', attackFoodPer100: 10, defenseFoodPer100: 5,
    color: '#f59e0b', badge: '騎', desc: '高速破陣・剋步兵 (+25%)',
  },
  archer: {
    id: 'archer', name: '弓兵', baseClass: 'archer', isSpecial: false, ratio: 1,
    hpPer100: 85, atkPer100: 22, def: 15, spd: 65, rng: 280, atkInterval: 1.0,
    counters: 'cavalry', attackFoodPer100: 10, defenseFoodPer100: 5,
    color: '#34d399', badge: '弓', desc: '280 遠程・剋騎兵 (+25%)',
  },
  tiger_guard: {
    id: 'tiger_guard', name: '虎衛玄甲軍', baseClass: 'infantry', isSpecial: true, ratio: 2,
    unlockCity: 'xuchang',
    hpPer100: 320, atkPer100: 35, def: 65, spd: 55, rng: 80, atkInterval: 1.0,
    counters: 'archer', attackFoodPer100: 30, defenseFoodPer100: 15,
    color: '#38bdf8', badge: '精步', desc: '許昌 Lv.3 精銳 (2:1)・重鎧金藍格擋盾',
  },
  tiger_cavalry: {
    id: 'tiger_cavalry', name: '虎豹騎', baseClass: 'cavalry', isSpecial: true, ratio: 2,
    unlockCity: 'luoyang',
    hpPer100: 245, atkPer100: 58, def: 30, spd: 115, rng: 80, atkInterval: 1.0,
    counters: 'infantry', attackFoodPer100: 30, defenseFoodPer100: 15,
    color: '#fb7185', badge: '精騎', desc: '洛陽 Lv.3 精銳 (2:1)・115 極速赤金衝鋒',
  },
  brocade_crossbow: {
    id: 'brocade_crossbow', name: '錦帆神弩衛', baseClass: 'archer', isSpecial: true, ratio: 2,
    unlockCity: 'jianye',
    hpPer100: 190, atkPer100: 46, def: 20, spd: 65, rng: 320, atkInterval: 0.85,
    counters: 'cavalry', attackFoodPer100: 30, defenseFoodPer100: 15,
    color: '#fbbf24', badge: '精弩', desc: '建業 Lv.3 精銳 (2:1)・320 射程 0.85s 連矢',
  },
};

// 預設三陣型（2D 平面相對站位）
export const FORMATIONS = {
  wedge: {
    id: 'wedge', name: '鋒矢陣', desc: '前 1 後 2・單點突穿（適重步/虎衛頂前）',
    // attacker offsets from anchor (x=220, y=300)
    attackerOffsets: [
      { dx: 70, dy: 0 },
      { dx: -40, dy: -95 },
      { dx: -40, dy: 95 },
      { dx: -110, dy: 0 },
    ],
    defenderOffsets: [
      { dx: -70, dy: 0 },
      { dx: 40, dy: -95 },
      { dx: 40, dy: 95 },
      { dx: 110, dy: 0 },
    ],
  },
  crane: {
    id: 'crane', name: '鶴翼陣', desc: '前 2 後 1・雙翼包抄（適騎兵兩翼切入）',
    attackerOffsets: [
      { dx: 55, dy: -85 },
      { dx: 55, dy: 85 },
      { dx: -55, dy: 0 },
      { dx: -115, dy: -45 },
    ],
    defenderOffsets: [
      { dx: -55, dy: -85 },
      { dx: -55, dy: 85 },
      { dx: 55, dy: 0 },
      { dx: 115, dy: 45 },
    ],
  },
  square: {
    id: 'square', name: '方圓陣', desc: '緊密護核・守城穩防（弓兵居中齊射）',
    attackerOffsets: [
      { dx: 45, dy: -55 },
      { dx: 45, dy: 55 },
      { dx: -35, dy: -45 },
      { dx: -35, dy: 45 },
    ],
    defenderOffsets: [
      { dx: -45, dy: -55 },
      { dx: -45, dy: 55 },
      { dx: 35, dy: -45 },
      { dx: 35, dy: 45 },
    ],
  },
};

// 8 種通用種田建築卡（v1.5 單向去重規則）
export const BUILDINGS = {
  farm: {
    id: 'farm', name: '良田', category: 'agro', img: './assets/buildings/farm.webp', baseCost: 100,
    color: '#84cc16', roof: '#ca8a04',
    outputs: [80, 140, 220], unitLabel: '糧草/季',
    adjText: '每相鄰 1 座水車或良田，本格糧產 +25%',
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
    outputs: [4, 7, 10], unitLabel: '% 本城出征ATK',
    adjText: '同城出征 ATK 上限 +20%；周圍兵營 +20% 產兵',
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
    outputs: [15, 28, 40], unitLabel: '% 主堡血量',
    adjText: '守城氣條 +10%；每相鄰 1 座兵營，本城守城 DEF +8%',
  },
};

export const BUILDING_LIST = Object.values(BUILDINGS);

// 12 個換季三國事件（偶數季 2,4,6,8,10,12,14 不重複直接生效）
export const SEASON_EVENTS = [
  { id: 'E01', good: true, name: '江南風調雨順', desc: '本季全國糧產 +30%' },
  { id: 'E02', good: true, name: '商旅雲集', desc: '立即獲得 350 銅錢，且本季市集產出 +20%' },
  { id: 'E03', good: true, name: '流民慕名投奔', desc: '隨機 1 座我方城池免費獲得 +300 通用兵力' },
  { id: 'E04', good: true, name: '西域馬商獻寶', desc: '本季與下季我方出戰騎兵移速與 ATK +12%' },
  { id: 'E05', good: true, name: '工匠改良連弩', desc: '本季與下季我方出戰弓兵 ATK +12%' },
  { id: 'E06', good: true, name: '名士獻策', desc: '獲得免費建築券 1 張（本季建造任一建築免銅錢）' },
  { id: 'E07', good: true, name: '捷報振奮軍心', desc: '下一場戰鬥開局軍令氣條直接從 35% 起跳' },
  { id: 'E08', good: false, name: '中原蝗災', desc: '本季全國糧產 -25%' },
  { id: 'E09', good: false, name: '軍中疫病流言', desc: '兵力最多之我方城池損失 10% 兵力' },
  { id: 'E10', good: false, name: '山賊劫掠商道', desc: '國庫損失 200 銅錢（不足則歸零）' },
  { id: 'E11', good: false, name: '連日暴雨泥濘', desc: '本季出征攻城戰場剩餘軍糧時限 -4 秒（守城不受影響）' },
  { id: 'E12', good: false, name: '敵國細作縱火', desc: '國庫損失 200 糧草（不足扣至 0）＋隨機 1 座前線城池本季禁止升階擴地' },
];
