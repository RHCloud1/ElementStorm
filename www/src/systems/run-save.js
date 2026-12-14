// 进行中一局的存档（用户：每次进去可以接着上次的玩）：GameScene 每几秒拍一次快照写进 Save.run，
// 下次打开游戏在主菜单点"继续"就用 restore() 把这一局的构筑和进度恢复出来。
// 存：关卡、主武器、时间 / 击杀 / 等级 / 经验 / 待选升级、本局金币 / 复活 / 清场次数、技能（等级、融合）、被消耗的元素、
//     属性被动、生命、碰撞减伤、Boss 进度。不存场上的怪和掉落物（恢复后重新刷怪；正在打的 Boss 会马上重新出现）。
import { PAIRS } from '../config/fusions.js';
import { REGISTRY } from '../weapons/weapon-manager.js';
import { pathFor } from '../config/forms.js';
import { mainDef } from '../config/mains.js';

export const RUN_SAVE_VERSION = 1;

export function snapshot(gs) {
  const run = gs.run;
  const w = gs.weapons;
  const bd = gs.bosses;
  const weapons = [];
  for (const [key, inst] of w.owned) {
    weapons.push({
      id: inst.id,
      key: key !== inst.id ? key : undefined, // 测试面板加的独立实例（pair:n / awk:id），和同名技能同时存在
      level: inst.level,
      fused: inst.fused || null,
      pair: inst.fusion ? PAIRS.indexOf(inst.fusion) : -1,
      result: !!(inst.fusion && inst.fusion.result === inst.id),
      awaken: inst.awaken || 0,
      route: inst.route, charge: inst.charge, emberTimer: inst.emberTimer,
      locked: !!inst.locked,
    });
  }
  return {
    v: RUN_SAVE_VERSION,
    stage: gs.stage.n,
    main: gs.mainWeapon,
    savedAt: Date.now(),
    run: {
      time: run.time, kills: run.kills, level: run.level, xp: run.xp, xpNext: run.xpNext,
      gold: run.gold, revives: run.revives, clears: run.clears, bossKills: run.bossKills,
    },
    pending: gs.xp.pending,
    weapons,
    consumed: [...w.consumed],
    passives: [...gs.upgrades.passives],
    hp: gs.player.hp,
    contactDR: gs.player.contactDR || 0,
    bossIndex: bd.boss && !bd.boss.dead ? bd.bossIndex - 1 : bd.bossIndex, // 正在打的 Boss 恢复后重新出现
    eliteT: bd.eliteT,
  };
}

// @module M08 @feature ES-FORM-01.c @owner Codex @status REVIEW @verify check-forms
function restoreForm(inst, s) {
  if (!s.awaken) return;
  const m = mainDef(s.id);
  if (!m) return;
  inst.route = s.route === 'alternate' && pathFor(m, s.route) ? 'alternate' : 'original';
  const path = pathFor(m, inst.route);
  if (!path) return;
  for (const cfg of path.slice(0, s.awaken)) inst.awakenWith(cfg);
  inst.charge = s.charge || 0;
  inst.emberTimer = s.emberTimer || 0;
}

export function restore(gs, snap) {
  const run = gs.run;
  Object.assign(run, snap.run);
  gs.xp.pending = snap.pending || 0;
  const w = gs.weapons;
  // 先清掉开局自带的主武器，按存档重建
  for (const inst of w.owned.values()) inst.destroy();
  w.owned.clear();
  w.consumed.clear();
  for (const s of snap.weapons) {
    const pair = s.pair >= 0 ? PAIRS[s.pair] : null;
    if (s.key) {
      // 测试面板加的独立实例：照原样重建在原来的键下
      if (!REGISTRY[s.id]) continue;
      const R = new REGISTRY[s.id](w.ctx);
      R.level = Math.min(s.level, w.maxLevel(s.id));
      if (pair && s.result) R.fusion = pair;
      else if (pair && s.fused) R.fuse(s.fused, pair);
      restoreForm(R, s);
      R.locked = !!s.locked;
      w.owned.set(s.key, R);
      continue;
    }
    if (s.result && pair) {
      const R = new REGISTRY[s.id](w.ctx);
      R.level = w.maxLevel(s.id);
      R.fusion = pair;
      R.locked = true;
      w.owned.set(s.id, R);
      continue;
    }
    if (!REGISTRY[s.id]) continue;
    w.add(s.id);
    const inst = w.owned.get(s.id);
    inst.level = Math.min(s.level, w.maxLevel(s.id));
    if (s.fused && pair) inst.fuse(s.fused, pair);
    restoreForm(inst, s);
  }
  for (const el of snap.consumed) w.consumed.add(el);
  gs.upgrades.passives = new Map(snap.passives);
  gs.upgrades.recalcPlayer();
  const p = gs.player;
  p.hp = Math.min(p.stats.maxHp, Math.max(1, snap.hp));
  p.contactDR = snap.contactDR || 0;
  gs.bosses.bossIndex = snap.bossIndex || 0;
  if (snap.eliteT !== undefined) gs.bosses.eliteT = snap.eliteT;
  const main = w.owned.get(gs.mainWeapon);
  if (main) p.setPalette(main.palette);
}
