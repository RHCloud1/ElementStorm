// 试验玩法（V3.1 ROADMAP「试验默认关闭，保留独立测试入口」）：默认全关，测试版在 设置 → 试验玩法 里打开，下一局开局生效。
// 打开的是哪几样记在这一局里（run.trials，进快照）：续局、改开关都不影响正在打的这一局；每日挑战大家同一局，不带试验。
//   name / desc 给测试的人看；ready = false 还没做完，不显示；inside = 只在那个玩法自己的面板里开关（设置页一页最多 8 个，满了）
export const TRIALS = {
  pace: { group: 'feel', name: '开场节奏', desc: '第一分钟少弹几次选卡，挪到 3 分钟以后', ready: true },
  // 主线元素领域（Codex ES-DOMAIN-CAMPAIGN，T-156）：和旧的风眼二选一（not），开一个就关另一个。「战场」那页满了，放在「手感」
  domain: { group: 'feel', name: '元素领域', desc: '新的主线风暴：开局攒能量，选主领域和共鸣，被围住时展开', not: ['storm'], ready: true },
  storm: { not: ['domain'], group: 'fight', name: '元素风暴', desc: '融合或觉醒后充能，充满走进风眼刮一场（九种元素各一种）', ready: true },
  clear: { group: 'feel', name: '画面清爽', desc: '主角在自己的特效上面看得见，伤害数字错开、合并', ready: true },
  links: { group: 'fight', name: '元素连锁', desc: '连着三种反应时画线，给风暴充一点能', ready: true },
  hunt: { group: 'build', name: '定向刷核心', desc: '「今日材料」里选元素，去它的图赢，第三次必得且至少绿色', ready: true },
  grow: { group: 'build', name: '成品成长', desc: '五种融合合成以后还能再选三次，每次偏一种元素', ready: true },
  land: { group: 'fight', name: '地上的机关', desc: '七张图各一样：草、水、地缝、冰面、雷柱、孢子、引力井', ready: true },
  night: { group: 'fight', name: '噩梦混地形', desc: '噩梦关草丛水洼挨着；噩梦 2 抢风眼，噩梦 3 自选规则', ready: true },
  golem: { group: 'fight', name: '首领新打法', desc: '七个首领都先画后打，一次只做一件事', ready: true },
  kin: { group: 'fight', name: '元素生态', desc: '水浇火怪熄火，火烤冰怪化水，电水蛭一群一起停；精英护盾能打碎，头一只只带一条词缀', ready: true },
  mud: { group: 'build', name: '泥石流留泥', desc: '泥浪推过的路和脚边留三秒泥，减速掉血；出手先推开贴身的', ready: true },
  backflow: { group: 'feel', name: '真空射线倒流', desc: '光和弧线往回收，不往外射。只换样子，用来比较', ready: false }, // 12-29 藏起来：光暗换成日蚀，用不上了
  gulp: { group: 'feel', name: '真空射线吞吐', desc: '伤害先攒着，每 2.4 秒吐成光柱打整条线；不再扩散状态', ready: false }, // 同上
  vows: { group: 'build', name: '改名额的遗物', desc: '暴食之口：融合 3 组不觉醒；独行誓约：觉醒 4 融合 1', ready: true },
  charms: { group: 'build', name: '元素遗物', desc: '精英宝箱多七件遗物，每件改一条习惯', ready: true },
  events: { group: 'fight', name: '新地图事件', desc: '元素试验、流动商人；同时打开元素风暴还有风暴裂隙', ready: true },
  study: { group: 'home', name: '研究奖励', desc: '元素研究 3 / 6 / 9 级各一档奖励', ready: true },
  quiz: { group: 'home', name: '九道试炼', desc: '点「训练场」选：九种元素各一道题，练它最拿手的事', ready: true },
  week: { group: 'home', name: '每周风暴', desc: '「每日挑战」里多一局每周固定的题', ready: true },
  fall: { group: 'feel', name: '倒下与复活', desc: '倒下时看清是谁打的；复活后先指哪边空', ready: true },
  why: { group: 'feel', name: '战后一句话', desc: '结算写一件最管用的事，倒下了写被谁打的', ready: true },
  replay: { group: 'feel', name: '点开复盘', desc: '结算页拖时间线，看每半分钟谁打了多少', ready: true },
  sets: { group: 'home', name: '天赋预设', desc: '三套现成的加点，自己再存两套，随时免费换', ready: true },
  hall: { group: 'home', name: '圣所展陈', desc: '主界面右上多一个入口：七张图的修复和收集架', ready: true },
  foes: { group: 'feel', name: '九系怪群', desc: '主线里轮着来九种新怪，每种都有一种元素特别好对付', ready: true }, // 「战场」那页满了
  shift: { group: 'fight', name: '无尽轮换', desc: '无尽里两次首领之间多一分钟考题，提前预告', ready: true },
  atlas: { group: 'home', name: '图鉴详情', desc: '图鉴能点开怪、元素和合成过的融合；收藏和融合能借去训练场', ready: true },
  feats: { group: 'home', name: '角色履历', desc: '「角色」页看每个人的专长；练成有出场动作', ready: true },
  regalia: { group: 'home', name: '元素圣器', desc: '主动按钮改由圣器决定，可以和起始元素不同系；九件跟着起始元素解锁', ready: true },
  realm: { group: 'feel', name: '秘境 · 潮汐神殿', desc: '通第三关后，「每日挑战」里多一个入口：四分钟一局，掉改变领域用法的核心', ready: true },
  chain: { group: 'build', inside: 'realm', name: '秘境连着选卡', desc: '秘境里升级先攒一小会儿，弹出来一次选完，写着还能选几次', ready: true },
  air: { group: 'build', inside: 'training', name: '土打飞行减半', desc: '地刺、岩脊、泥浪打飞行怪只算一半，也晕不住它；在训练场里开关', ready: true },
  book: { group: 'build', name: '收藏构筑', desc: '结算页记下这一套，下一局相关的卡标 ★，不改概率', ready: true },
  loot: { group: 'build', name: '核心整理', desc: '去哪刷、战后看最好的一枚、换装前看得失、存两套搭配', ready: true },
  seal: { group: 'build', name: '刻印', desc: '电、冰、暗的橙色核心改变主角按钮，发现后能刻到紫色上', ready: true },
};

// 快捷配置（T-132）：一键换整套。推荐这七样互相不依赖，单开哪一样都有完整效果
//   没放进来的：links（没有元素风暴就只剩画线）、events（风暴裂隙要元素风暴）、night（要先打到噩梦）等，等第一轮试完再加
export const TRIAL_PRESETS = {
  plain: { name: '原版规则', desc: '试验全关，和正式版一样打', ids: [] },
  pick: { name: '推荐试玩', desc: '先看这七样，一局里都能碰到', ids: ['pace', 'storm', 'clear', 'land', 'golem', 'fall', 'why'] },
};

// 试验玩法面板分四页（scenes/hub-panels.js trialsPanel）
export const TRIAL_GROUPS = [['fight', '战场'], ['build', '构筑'], ['feel', '手感'], ['home', '局外']];
