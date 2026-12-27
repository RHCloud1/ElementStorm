// 试验玩法（V3.1 ROADMAP「试验默认关闭，保留独立测试入口」）：默认全关，测试版在 设置 → 试验玩法 里打开，下一局开局生效。
// 打开的是哪几样记在这一局里（run.trials，进快照）：续局、改开关都不影响正在打的这一局；每日挑战大家同一局，不带试验。
//   name / desc 给测试的人看；ready = false 还没做完，不显示
export const TRIALS = {
  pace: { group: 'feel', name: '开场节奏', desc: '第一分钟少弹几次选卡，挪到 3 分钟以后', ready: true },
  storm: { group: 'fight', name: '元素风暴', desc: '融合或觉醒后充能，充满走进风眼刮一场（九种元素各一种）', ready: true },
  clear: { group: 'feel', name: '画面清爽', desc: '主角在自己的特效上面看得见，伤害数字错开、合并', ready: true },
  links: { group: 'fight', name: '元素连锁', desc: '连着三种反应时画出从哪儿到哪儿，写多打中几只，给风暴充一点能', ready: true },
  hunt: { group: 'build', name: '定向刷核心', desc: '「今日材料」里选想要的元素，去它的图赢三次内必得一枚', ready: true },
  grow: { group: 'build', name: '成品成长', desc: '五种融合合成以后还能再选三次，每次偏一种元素', ready: true },
  land: { group: 'fight', name: '地上的草和水', desc: '第 1 关的草丛能点着，第 2 关的水洼能导电、结冰', ready: true },
  night: { group: 'fight', name: '噩梦混地形', desc: '噩梦关草丛和水洼挨着，火会化冰；噩梦 2 起首领会抢风眼（配元素风暴），噩梦 3 起开局自选两条规则', ready: true },
  golem: { group: 'fight', name: '首领新打法', desc: '七个首领都换成看得懂的打法：先画出来再打，一次只做一件事，做完停一下；每个都有一种元素能破招', ready: true },
  kin: { group: 'fight', name: '元素生态', desc: '水浇火怪会熄火，火烤冰怪留下一滩水，电水蛭会一群一起停', ready: true },
  vows: { group: 'build', name: '改名额的遗物', desc: '暴食之口：融合 3 组不觉醒；独行誓约：觉醒 4 个只融合 1 组', ready: true },
  charms: { group: 'build', name: '元素遗物', desc: '精英宝箱多七件遗物，每件改一条习惯', ready: true },
  events: { group: 'fight', name: '新地图事件', desc: '元素试验、流动商人；同时打开元素风暴还有风暴裂隙', ready: true },
  study: { group: 'home', name: '研究奖励', desc: '元素研究 3 / 6 / 9 级各一档奖励，图鉴「研究」里看；没做好的会写明', ready: true },
  quiz: { group: 'home', name: '三道试炼', desc: '点「训练场」选：电越过前排、冰拦齐射、暗聚两路', ready: true },
  week: { group: 'home', name: '每周风暴', desc: '「每日挑战」里多一个入口：一周一局固定的题，和自己、好友比', ready: true },
  fall: { group: 'feel', name: '倒下与复活', desc: '倒下时定住，画出是谁从哪儿打的；复活后先指哪边空，敌人的子弹过一会儿再来', ready: true },
  why: { group: 'feel', name: '战后一句话', desc: '结算页写一件最管用的事，倒下了写主要是被谁打的', ready: true },
  replay: { group: 'feel', name: '点开复盘', desc: '结算页多一个「复盘」：拖时间线看每半分钟带着什么、谁打了多少', ready: true },
  sets: { group: 'home', name: '天赋预设', desc: '天赋页多三套现成的加点，还能自己存两套，随时免费换', ready: true },
  hall: { group: 'home', name: '圣所展陈', desc: '主界面右上多一个「圣所」：七张图修到哪一步，还有收集架；只展示，不发东西', ready: true },
  shift: { group: 'fight', name: '无尽轮换', desc: '无尽里两次首领之间多一分钟考题，轮着考铺场、单体、防守、走位；提前说来什么、怕什么', ready: true },
  atlas: { group: 'home', name: '图鉴详情', desc: '图鉴里点怪物看怕什么、上次怎么倒下的；点元素看配方，能进训练场试；收藏的构筑能借去试', ready: true },
  feats: { group: 'home', name: '角色履历', desc: '「角色」页记每个人通关过哪些图、拿手的事练到多少；练成有出场动作，磁环能换「存劲」', ready: true },
  book: { group: 'build', name: '收藏构筑', desc: '结算页能记下这一套，下一局遇到相关的卡标个 ★（不改概率）', ready: true },
  seal: { group: 'build', name: '刻印', desc: '电、冰、暗的橙色核心改变主角按钮的用法；发现以后能刻到紫色核心上', ready: true },
};

// 试验玩法面板分四页（scenes/hub-panels.js trialsPanel）
export const TRIAL_GROUPS = [['fight', '战场'], ['build', '构筑'], ['feel', '手感'], ['home', '局外']];
