// 九系猎场第一批（Codex 大纲第 11 章、docs/design-v3/ENEMY-FAMILIES.md「先对比跳露虫、角锤犀、剪翼鳐」；试验玩法 foes）。怪的数在 config/enemies.js，动作在 systems/foes.js。数值 REVIEW。
// 只来主线：从 from 秒起每 every 秒换一批，按 order 轮；这一批有多少血，就从平常刷的怪里扣掉多少，总量不变。首领在场、怪潮、清场、无尽里不来
export const FOES = {
  from: 45, every: 32, most: 200, shift: 3, // shift 后一关比前一关往后错几批开始轮：不然后面几种永远轮不到
  order: [['flea'], ['skate'], ['rhino'], ['fluff'], ['rhino', 'skate'], ['stove'], ['needler'], ['carrier'], ['priest'], ['stalker']],
  flea: { wings: 2, n: [5, 7], gap: 115, late: 1.2, apart: [0.9, 1.5], tip: '跳露虫分两路蹦来：电能一只接一只跳' },
  rhino: { n: 2, late: 0.7, apart: [1.5, 2.4], tip: '角锤犀画线直冲：横着躲，土能卡住它的角' },
  skate: { n: 3, gap: 120, tip: '剪翼鳐飞着时贴地的打不到，风能吹下来' },
  // 第二批：远程的（炭炉兽、棘针射手）不和直冲、俯冲的排在同一批
  fluff: { cols: 3, rows: 4, gap: 46, tip: '霜绒排成三列压过来：前排的壳替后面挡，火能烤化，也能绕到侧面打' },
  stove: { n: 2, apart: [1.2, 2], tip: '炭炉兽烧满了会喷火星：水能浇灭，往旁边走也躲得开' },
  needler: { n: 3, gap: 0.55, tip: '棘针射手先画线再射针：冰晶能挡掉，往旁边走也躲得开' },
  carrier: { n: 2, apart: [1, 1.8], tip: '运兵虫走近了开舱放幼虫：酸把它锈住就放不出来，开舱时打它更疼' },
  priest: { n: 1, tip: '缝魂祭司会把刚倒下的怪拉起来：看到牵线就打它，光照几下就断' },
  stalker: { n: 3, tip: '围猎石傀从三面合围：从空档跑出去，暗把它们拉到一堆就散了' },
};
// 霜壳：前排多少壳（× 自己的血）；guard 从正面打有壳的、或者被它挡着的后排，伤害乘几；cover 离前面那只多远还算被挡着；front 正面有多宽（朝向和主角方向的夹角余弦，0.55 ≈ 左右各 57 度）；fire 火打壳快几倍；burn 身上烧着时几秒烤化；wet 烤化时把 near 以内的霜绒打湿几秒
export const SHELL = { hp: 0.6, guard: 0.5, cover: 120, front: 0.55, fire: 4, burn: 0.8, near: 80, wet: 2 };
// 炭炉兽被水打中：cold 秒里不烧、变轻（被推得更远，倍），again 秒内不重复提示；openUp 喷完歇着时多受多少伤
export const DOUSE = { cold: 3, push: 1.6, openUp: 1.25 };
// 运兵虫开着舱、卡着舱时多受多少伤
export const HATCH_MUL = 1.3;
// 天上的怪（剪翼鳐）：lift 画多高；风连着打中 hits 次（window 秒内）就掉下来，同一只 again 秒内不重复；push 飞着时被风推多远（倍）
export const SKY = { lift: 40, hits: 2, window: 1.6, again: 4, push: 1.5 };
// 地脊（大纲「撞上地脊立即停下」）：身上有土技能时，角锤犀冲到离主角 r 以内会顶起一排地刺把它截住，每 cd 秒一次。震地隔几秒才一下，光靠震地 25 秒只碰得上一次
export const RIDGE = { r: 125, cd: 5 };
// 角卡在土里时多受多少伤
export const STUCK_MUL = 1.3;
