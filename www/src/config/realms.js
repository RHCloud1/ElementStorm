// 秘境和领域传奇（大纲第 12 章「领域传奇与定向掉装副本」；试验玩法 realm，默认关）。先做第一张「潮汐神殿」，数值全部 REVIEW。
//   秘境：地形、怪、首领都固定的一小局（4 分钟上下），打赢必掉一枚核心；有机会掉带「领域传奇」的那种，改的是领域怎么用，不是加伤害
//   领域传奇刻在核心上（r.d），三枚核心里只有一枚的起作用；和刻印（config/seals.js）占同一个位置，有它就没有刻印
//   能量：先不耗（负责人 2027-01-01：「先做成不耗可以」）；以后要改先问负责人
export const REALM = {
  open: 3,        // 首通第几关以后开放
  odds: 0.25,     // 每次打赢掉传奇的机会
  sure: 8,        // 想要的那一件：最多打赢几次必得（拿到就从头数）
  orange: 0.2,    // 掉的传奇是橙色的机会，其余是紫色
  core: 5,        // 没掉传奇时，普通核心按第几关的档位抽
};

// gain 攒能量快几倍 / dur 展开时间 × 几；add 打死一只精英多撑几秒 / cap 一次展开最多多撑几秒（逆转、再临的第二段和第一段共用）
export const LEGENDS = {
  hourglass: { name: '潮汐沙漏', el: 'water', short: '领域攒得快 40%，每次展开短 30%', use: '勤开：小怪一围上来就有得用', gain: 1.4, dur: 0.7 },
  eternal: { name: '永恒刻印', el: 'water', short: '领域展开时打死精英，多撑 3 秒', more: '一次展开最多多撑 9 秒', use: '留着：等精英到齐了再开', add: 3, cap: 9 },
};
export const legendOf = (r) => (r && r.d && LEGENDS[r.d] ? r.d : null);

// packs：从 from 到 to 每 every 秒来一队，左右两边轮着来；types 轮着换；n 一队几只。elites：第几秒、哪一边（-1 左 / 1 右）、哪种怪
// calm：队伍之间四周零星来的。ebb：首领退潮（出完一套停下）时多停几秒、受伤 × 几
export const REALMS = {
  tide: {
    name: '潮汐神殿', stage: 2, el: 'water', pool: ['hourglass', 'eternal'], duration: 165, hpMul: 2.6, dmgMul: 1.8, xpMul: 0.9, bossHp: 4, // 机器人两轮对照后定（2027-01-01，docs 见 PROJECT_REPORT §4）
   
    rows: [
      ['地形', '潮湿的沼泽，电更强、火更弱'],
      ['怪潮', '两波，左右两边轮着来'],
      ['首领', '潮渊水母：退潮时停下，多受 50% 伤害'],
      ['应对', '往上或往下走，别站在两队中间'],
    ],
    calm: [{ time: 0, rate: 1.1, rateEnd: 1.9, types: [['slime', 3], ['leech', 1]] }, { time: 90, rate: 1.9, rateEnd: 2.6, types: [['slime', 1], ['leech', 2]] }],
    packs: [
      { from: 12, to: 72, every: 6, n: [13, 20], types: ['slime', 'leech', 'slime'], say: '第一波：左右两边轮着来' },
      { from: 90, to: 156, every: 5, n: [16, 25], types: ['leech', 'slime', 'toad'], say: '第二波：来得更快，带射手' },
    ],
    elites: [[40, 1, 'slime'], [62, -1, 'leech'], [98, 1, 'leech'], [118, -1, 'slime'], [138, 1, 'leech']],
    boss: 'tidejelly', ebb: { more: 1.4, mul: 1.5 },
  },
};
