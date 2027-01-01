// 九道入门试炼题（T-129 先做电、冰、暗，2027-01-01 补齐另外六系；V3.1 第 13 章；试验玩法 quiz，默认关）：每题只考一件本职，起手、怪和目标都固定，过了记最快用时。
// 不耗能量、不发奖励；普通局不会要求做这些。组合、精通两档还没做。数值全部 REVIEW。
//   main / lv 用哪个主角技能、几级；stage 用哪一关的场地；time 限时（秒）；goal 要做到几次；hp 主角血量（固定，不吃天赋，大家一样）
export const QUIZ = {
  light: {
    name: '盯住精英', main: 'laser', lv: 5, stage: 1, time: 50, goal: 4, hp: 160, unit: '只',
    task: '让光束一直照着同一只精英，照满专注，做到四只',
    how: '光束照同一只怪越久越疼，断了就从头来。别跑远：让精英留在光束够得着的地方，小怪先绕开',
    minions: 6, harm: 0.6, // 旁边捣乱的小怪几只、打人多疼
  },
  fire: {
    name: '一口清前排', main: 'flame', lv: 4, stage: 3, time: 60, goal: 3, hp: 160, unit: '排',
    task: '一排甲壳虫压过来，从烧到第一只起 3 秒内全清掉，做到三排',
    how: '后面几只慢半拍，太早点着就来不及。先退着别烧到，等它们挤紧了，再迎上去一口烧完',
    row: 8, gap: 50, lag: 110, foeHp: 200, within: 3, // 一排几只、隔多远、隔一只往后错多少、多少血、几秒内清完
  },
  water: {
    name: '浪浪到位', main: 'nova', lv: 2, stage: 2, time: 50, goal: 12, hp: 160, unit: '道',
    task: '让同一只厚甲壳虫连着吃 12 道浪，中间一道都不能漏',
    how: '浪会把它推远，推出圈就漏了。每道浪之后往它那边走几步，让它一直在圈里',
    minions: 0, kb: 0, harm: 0.5, // 捣乱的小怪几只、厚怪多抗推、打人多疼
  },
  wind: {
    name: '一股穿两群', main: 'tornado', lv: 2, stage: 1, time: 28, goal: 6, hp: 160, unit: '次',
    task: '让一股旋风先后卷到两群怪，每群至少 4 只，做到六次',
    how: '旋风朝最近的怪直着走。绕到能把两群连成一条线的位置，再等它出手',
    side: 6, need: 4, harm: 0.5, apart: 1.3, near: 260, far: 360, pace: 0, hold: 8, // 一群几只、每群至少卷到几只、打人多疼、两群隔开多少弧度、各离多远、不走动、几秒换一次地方
  },
  earth: {
    name: '截停冲锋', main: 'guard', lv: 4, stage: 3, time: 60, goal: 6, hp: 200, unit: '次',
    task: '角锤犀冲过来的路上，用震地把它截停，做到六次',
    how: '它先低头对准你，再冲。冲过来时正好赶上震地就会卡住角；怕被撞疼就按按钮扛一下',
    foes: 3, harm: 0.7,
  },
  poison: {
    name: '三片毒潭', main: 'trail', lv: 3, stage: 6, time: 50, goal: 15, hp: 160, unit: '只',
    task: '让同一只怪踩进三片隔开的毒潭，做到十五只',
    how: '走过的地方会留下毒。让它们跟在身后直着走一段，别在原地打转：三片要隔开一段路才算',
    foes: 5, pools: 3, apart: 120, pace: 1.5, // 场上几只、要踩几片、两片至少隔多远
  },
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
    task: '让一个黑洞同时抓住左右两边各 4 只，做到三次',
    how: '往上或往下跑，让两边的怪都跟到你身后，挤到一起再等黑洞张开；按钮的大黑洞也算',
    side: 9, need: 4, // 一边几只、一个黑洞里每边至少几只
  },
};
export const QUIZ_IDS = Object.keys(QUIZ);
