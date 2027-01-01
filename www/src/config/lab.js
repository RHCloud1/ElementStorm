// 实验场（T-089）的场景预设，只在测试版。坐标相对玩家出生点（像素）；血量 = 怪物基础血 × hpMul，或直接给 hp。数值 REVIEW。
// wave 是固定的初始敌群，不刷新；tiles 是元素地块（T-090，systems/terrain.js）。
const pack = (type, cx, cy, n, gap, o = {}) => Array.from({ length: n }, (_, i) => {
  const c = Math.ceil(Math.sqrt(n));
  return { type, x: cx + ((i % c) - (c - 1) / 2) * gap, y: cy + (Math.floor(i / c) - (c - 1) / 2) * gap, ...o };
});
const ring = (type, n, r, o = {}, a0 = 0) => Array.from({ length: n }, (_, i) => {
  const a = a0 + (i / n) * Math.PI * 2;
  return { type, x: Math.round(Math.cos(a) * r), y: Math.round(Math.sin(a) * r), ...o };
});

export const LAB_SCENES = {
  single: { name: '高血单体', stage: 1, desc: '一只 2 万血的史莱姆从上方走来', wave: () => [{ type: 'slime', x: 0, y: -300, hp: 20000 }] },
  clusters: { name: '两团分散', stage: 1, desc: '左上、右下各 16 只', wave: () => [...pack('slime', -280, -220, 16, 46, { hpMul: 6 }), ...pack('slime', 280, 240, 16, 46, { hpMul: 6 })] },
  charge: { name: '突进夹远程', stage: 1, desc: '10 只冰狼围一圈，外面 6 只远程', wave: () => [...ring('wolf', 10, 300, { hpMul: 4 }), ...ring('crystal', 6, 400, { hpMul: 4 }, 0.3)] },
  meadow: {
    name: '草原 · 草丛', stage: 1, desc: '四片草丛，两团怪站在草里，外加蝙蝠',
    wave: () => [...pack('slime', -210, -230, 14, 44, { hpMul: 6 }), ...pack('slime', 230, 200, 14, 44, { hpMul: 6 }), ...ring('bat', 6, 330, { hpMul: 6 })],
    tiles: [{ kind: 'grass', x: -210, y: -230, r: 120 }, { kind: 'grass', x: 230, y: 200, r: 130 }, { kind: 'grass', x: 260, y: -250, r: 95 }, { kind: 'grass', x: -250, y: 220, r: 95 }],
  },
  swamp: {
    name: '沼泽 · 水洼', stage: 2, desc: '四片水洼，两团怪站在水里，外加蝙蝠',
    wave: () => [...pack('slime', -210, -230, 14, 44, { hpMul: 6 }), ...pack('slime', 230, 200, 14, 44, { hpMul: 6 }), ...ring('bat', 6, 330, { hpMul: 6 })],
    tiles: [{ kind: 'water', x: -210, y: -230, r: 120 }, { kind: 'water', x: 230, y: 200, r: 130 }, { kind: 'water', x: 260, y: -250, r: 95 }, { kind: 'water', x: -250, y: 220, r: 95 }],
  },
  // 九系猎场第一批（ES-FOE-01）：三种新怪各摆一场，选技能那页并成一排
  flea: { name: '跳露虫', stage: 1, row: true, desc: '两路各 7 只', wave: () => [-1, 1].flatMap((s) => Array.from({ length: 7 }, (_, i) => ({ type: 'flea', x: s * (330 + (i % 2) * 70), y: -260 + i * 85, hpMul: 6 }))) },
  rhino: { name: '角锤犀', stage: 1, row: true, desc: '两只，从不同方向', wave: () => [{ type: 'rhino', x: -240, y: -330, hpMul: 6 }, { type: 'rhino', x: 320, y: 120, hpMul: 6 }] },
  fluff: { name: '霜绒群', stage: 1, row: true, desc: '三列四排，前排带壳', wave: () => Array.from({ length: 12 }, (_, i) => ({ type: 'fluff', x: ((i % 3) - 1) * 46, y: -240 - Math.floor(i / 3) * 46, hpMul: 6, file: i % 3 })) },
  stove: { name: '炭炉兽', stage: 1, row: true, desc: '两只，从两边来', wave: () => [{ type: 'stove', x: -260, y: -220, hpMul: 6 }, { type: 'stove', x: 280, y: 160, hpMul: 6 }] },
  needler: { name: '棘针射手', stage: 1, row: true, desc: '三只，隔开站', wave: () => ring('needler', 3, 330, { hpMul: 6 }, 0.9) },
  carrier: { name: '运兵虫', stage: 1, row: true, desc: '两只，走近放幼虫', wave: () => [{ type: 'carrier', x: -280, y: -160, hpMul: 6 }, { type: 'carrier', x: 300, y: 120, hpMul: 6 }] },
  priest: { name: '缝魂祭司', stage: 1, row: true, desc: '一只，带十只史莱姆', wave: () => [{ type: 'priest', x: 0, y: -340, hpMul: 6 }, ...ring('slime', 10, 230)] },
  stalker: { name: '围猎石傀', stage: 1, row: true, desc: '三只，三面围', wave: () => ring('stalker', 3, 330, { hpMul: 6, team: true }, 0.5) },
  skate: { name: '剪翼鳐', stage: 1, row: true, desc: '四只在天上绕', wave: () => ring('skate', 4, 330, { hpMul: 6 }, 0.6) },
};
export const LAB_SCENE_IDS = Object.keys(LAB_SCENES);
export const LAB_SEED = 20261223;
export const LAB_PLAYER_HP = 1e6; // 不会死，但照常记受击

// 元素地块（ES-ECO-01，试值 REVIEW）
export const TERRAIN = {
  water: { name: '水洼', shockGap: 2, iceTime: 3, iceSlow: 0.25 },     // 电 → 同一片里的地面敌人感电一次（同片 shockGap 秒内只放一次）；冰 → 结冰减速，期间不导电
  grass: { name: '草丛', burnTime: 4, burnTick: 0.5, burnDamage: 10 }, // 火 → 燃烧，每跳伤害 × 攻击倍率；烧尽后本轮不复燃
};
