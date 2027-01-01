// 九系猎场第一批（Codex 大纲第 11 章、docs/design-v3/ENEMY-FAMILIES.md「先对比跳露虫、角锤犀、剪翼鳐」；试验玩法 foes）。怪的数在 config/enemies.js，动作在 systems/foes.js。数值 REVIEW。
// 只来主线：从 from 秒起每 every 秒换一批，按 order 轮；这一批有多少血，就从平常刷的怪里扣掉多少，总量不变。首领在场、怪潮、清场、无尽里不来
export const FOES = {
  from: 45, every: 32, most: 200,
  order: [['flea'], ['skate'], ['rhino'], ['flea'], ['rhino', 'skate']],
  flea: { wings: 2, n: [5, 7], gap: 115, late: 1.2, apart: [0.9, 1.5], tip: '跳露虫分两路蹦来：电能一只接一只跳' },
  rhino: { n: 2, late: 0.7, apart: [1.5, 2.4], tip: '角锤犀画线直冲：横着躲，土能卡住它的角' },
  skate: { n: 3, gap: 120, tip: '剪翼鳐飞着时贴地的打不到，风能吹下来' },
};
// 天上的怪（剪翼鳐）：lift 画多高；风连着打中 hits 次（window 秒内）就掉下来，同一只 again 秒内不重复；push 飞着时被风推多远（倍）
export const SKY = { lift: 40, hits: 2, window: 1.6, again: 4, push: 1.5 };
// 地脊（大纲「撞上地脊立即停下」）：身上有土技能时，角锤犀冲到离主角 r 以内会顶起一排地刺把它截住，每 cd 秒一次。震地隔几秒才一下，光靠震地 25 秒只碰得上一次
export const RIDGE = { r: 125, cd: 5 };
// 角卡在土里时多受多少伤
export const STUCK_MUL = 1.3;
