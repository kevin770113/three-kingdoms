/**
 * 《墨甲三國》v3.2.4 雙語字典（zh-TW / en）
 */

const LANG_KEY = 'tk_v32_lang';

const DICT = {
  'zh-TW': {
    gameTitle: '墨甲三國',
    subtitle: '四季種田經營・十二名城地形博弈・2.5D 橫向無雙攻城',
    startNew: '開啟新霸業',
    continueGame: '繼續',
    hallOfFame: '名將殿堂',
    freeMode: '自由模式（全將）',
    replayColdOpen: '重溫虎牢關',
    coldOpenTutorial: '虎牢關教學戰',
    settings: '設定與存檔',
    privacyPolicy: '隱私權政策',
    roster: '武將',
    logs: '戰報',
    enterDomestic: '進入內政',
    transferAssign: '調兵／駐將',
    attackFromHere: '從此出兵',
    attackThisCity: '攻打此城',
    endSeason: '結束本季',
    backToMap: '返回大地圖',
    autoBuildCity: '一鍵託管本城',
    autoBuildEmpire: '全國一鍵委任',
    quickResolve: '一鍵速戰',
    launchBattle: '鳴鼓開戰！',
    bgmVolume: '背景音樂音量 (BGM)',
    sfxVolume: '介面與打擊音效 (SFX)',
    languageLabel: '介面語言',
    saveSlotsTitle: '戰役存檔槽位（自動＋3 手動）',
    exportImportTitle: '存檔字串匯出／匯入',
    resetAllSaves: '重置存檔',
    guideTurn1: '新手導引 (第1季)：點擊「進入內政」試著相鄰建造「良田＋水車」，可觸發 +25% 糧產加成！',
    guideTurn2: '新手導引 (第2季)：點擊鄰近中立城池「攻打此城」，留意傷兵僅守不攻與精銳 2:1 耗兵規則。',
    dismissGuide: '知道了',
  },
  en: {
    gameTitle: 'Inksteel Kingdoms',
    subtitle: 'Four-Season Farming・12-City Strategy・2.5D Horizontal Siege',
    startNew: 'New Campaign',
    continueGame: 'Continue',
    hallOfFame: 'Hall of Fame',
    freeMode: 'Free Mode (All Generals)',
    replayColdOpen: 'Replay Hulao Pass',
    coldOpenTutorial: 'Hulao Pass Tutorial',
    settings: 'Settings & Saves',
    privacyPolicy: 'Privacy Policy',
    roster: 'Generals',
    logs: 'Chronicle',
    enterDomestic: 'City Affairs',
    transferAssign: 'Troops / Governor',
    attackFromHere: 'March Out',
    attackThisCity: 'Siege City',
    endSeason: 'End Season',
    backToMap: 'World Map',
    autoBuildCity: 'Auto-Build City',
    autoBuildEmpire: 'Empire Auto-Build',
    quickResolve: 'Quick Resolve',
    launchBattle: 'Sound the Drums!',
    bgmVolume: 'BGM Volume',
    sfxVolume: 'SFX Volume',
    languageLabel: 'Language',
    saveSlotsTitle: 'Campaign Save Slots (Auto + 3 Manual)',
    exportImportTitle: 'Export / Import Save String',
    resetAllSaves: 'Reset Auto-Save',
    guideTurn1: 'Guide (Turn 1): Enter City Affairs and place a Farm next to a Waterwheel for +25% food adjacency!',
    guideTurn2: 'Guide (Turn 2): Attack a neighbor city. Remember wounded troops defend only & elites cost 2:1.',
    dismissGuide: 'Got it',
  },
};

let currentLang = (() => {
  try {
    const saved = typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(LANG_KEY) : null;
    return saved === 'en' ? 'en' : 'zh-TW';
  } catch {
    return 'zh-TW';
  }
})();

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  currentLang = lang === 'en' ? 'en' : 'zh-TW';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANG_KEY, currentLang);
    }
  } catch {}
  return currentLang;
}

export function t(key) {
  return DICT[currentLang]?.[key] || DICT['zh-TW'][key] || key;
}
