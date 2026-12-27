// 三道试炼题（T-129，V3.1 第 13 章；试验玩法 quiz，默认关）：每题只考一件本职，起手、怪和目标都固定，过了记最快用时。
// 不耗能量、不发奖励；普通局不会要求做这些。先做电、冰、暗各一题，数值全部 REVIEW。
//   main / lv 用哪个主角技能、几级；stage 用哪一关的场地；time 限时（秒）；goal 要做到几次；hp 主角血量（固定，不吃天赋，大家一样）
export const QUIZ = {
  thunder: {
    name: '越过前排', main: 'chain', lv: 3, stage: 5, time: 45, goal: 14, hp: 160, unit: '次',
    task: '射手躲在一排甲壳虫后面，让闪电从甲壳虫跳过去打中射手',
    how: '闪电先劈最近的，再跳到旁边的。和前排拉开一点，让前排正好夹在你和射手中间',
    front: 7, back: 4, // 前排甲壳虫几只、后面射手几只；死了会补
  },
  ice: {
    name: '拦下齐射', main: 'orbit', lv: 4, stage: 4, time: 44, goal: 40, hp: 160, unit: '发',
    task: '六轮齐射，一共拦下 40 发子弹',
    how: '冰锥转到哪里就挡哪里。齐射从一个方向来，迎着它站定，让冰锥多扫几下；来不及就侧身躲开',
    volleys: 6, every: 6, first: 3, shots: 14, arc: 0.55, speed: 210, damage: 9, // 几轮、几秒一轮、第一轮第几秒、一轮几发、张开多宽、多快、多疼
  },
  void: {
    name: '聚住两路', main: 'voidorb', lv: 4, stage: 7, time: 60, goal: 3, hp: 160, unit: '次',
    task: '怪从左右两边来，让一个黑洞同时抓住两边各 4 只，做到三次',
    how: '往上或往下跑，让两边的怪都跟到你身后，挤到一起再等黑洞张开；按钮的大黑洞也算',
    side: 9, need: 4, // 一边几只、一个黑洞里每边至少几只
  },
};
export const QUIZ_IDS = Object.keys(QUIZ);
