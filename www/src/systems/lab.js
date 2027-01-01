// 实验场（T-089，只在测试版）：固定场景 + 种子 + 配装，一键重开，显示有效伤害 / 命中目标数 / 首次受击 / 击杀时间。
// 建在训练场（trial）之上：不扣能量、不发奖励、不写进度、不存快照；局外天赋不生效。从正式局进入时先按「保存并退出」存好那一局（LabScene）。
/**
 * @module M12
 * @feature ES-MODE-01.lab
 * @owner Claude
 * @status REVIEW
 * @contract 固定步长推进（不随帧率变），同一配置、同样操作 → 初始敌群、首击、伤害一致；重开走场景重启，不留投射物 / 计时器 / 监听；
 *           配置字符串能完整还原场景、种子、地块开关和配装；正式版没有入口（DEBUG_PANEL）
 * @depends M08/run-save rebuildWeapons, M13/events, M05/terrain
 * @verify tools/test/check-lab.mjs
 * @evidence pending
 * @completed pending
 */
import { LAB_SCENES, LAB_PLAYER_HP, LAB_SEED } from '../config/lab.js';
import { DEPTH, FONT } from '../config/game.js';
import { WEAPONS } from '../config/weapons.js';
import { snapshot, rebuildWeapons } from './run-save.js';
import { Terrain } from './terrain.js';
import { Rng } from '../core/rng.js';
import { Save } from './save.js';

const STEP = 1000 / 60;
const PREFIX = 'ESLAB1:';

const studyKey = () => JSON.stringify(Object.entries(Save.data.study || {}).filter(([, v]) => v > 0).sort());

export class Lab {
  constructor(gs, cfg) {
    this.gs = gs;
    this.cfg = cfg;
    this.def = LAB_SCENES[cfg.scene] || LAB_SCENES.single;
    this.acc = 0;
    const off = () => {};
    gs.spawner.update = off;
    gs.bosses.update = off;
    gs.xp.add = off;       // 不升级（配装由面板给）
    gs.pickups.update = off;
    if (gs.pickups.dropChest) gs.pickups.dropChest = off;
    // 这几个系统每局新建，gs 上的方法不用改
    const warn = [];
    if (cfg.load) {
      rebuildWeapons(gs, cfg.load.weapons, warn);
      for (const el of cfg.load.consumed || []) gs.weapons.consumed.add(el);
      gs.upgrades.passives = new Map(cfg.load.passives || []);
      gs.weapons.starter = gs.weapons.owned.has(cfg.main) ? cfg.main : null;
    }
    if (cfg.study !== undefined && cfg.study !== studyKey()) warn.push('研修等级和这份配置不同，伤害会有差别');
    gs.restoreWarnings = warn;
    gs.upgrades.recalcPlayer();
    const p = gs.player;
    p.stats.maxHp = p.hp = LAB_PLAYER_HP;
    const recalc = gs.upgrades.recalcPlayer.bind(gs.upgrades);
    gs.upgrades.recalcPlayer = () => { const hp = p.hp; recalc(); p.stats.maxHp = LAB_PLAYER_HP; p.hp = hp; };

    Rng.seed(cfg.seed); // 重建配装可能用过随机数：布阵前重新置种子
    if (cfg.terrain !== false && this.def.tiles) gs.terrain = new Terrain(gs, this.def.tiles.map((t) => ({ ...t, x: p.x + t.x, y: p.y + t.y })));
    this.wave = [];
    const file = {}, team = { st: 0, t: 0, list: [], px: p.x, py: p.y, lost: false }; // 霜绒：同一列里谁替谁挡；石傀：一起围
    for (const u of this.def.wave()) {
      const e = gs.enemies.spawn(u.type, p.x + u.x, p.y + u.y, 1);
      if (!e) continue;
      e.maxHp = e.hp = u.hp || Math.round(e.def.hp * (u.hpMul || 1)); // 不乘关卡 / 时间倍率，数字好核对
      if (u.file !== undefined) gs.foes.line(e, file[u.file]);
      file[u.file] = e;
      if (u.team) { Object.assign(e, { team, bX: Math.atan2(u.y, u.x) }); team.list.push([e, e.serial]); }
      this.wave.push({ type: u.type, x: Math.round(e.x), y: Math.round(e.y), hp: e.hp });
    }

    // 统计：只听事件总线（总线每局新建，重开不会重复监听）
    this.s = { dealt: 0, hits: 0, firstDealt: null, firstHurt: null, hurts: 0, hurtSum: 0, kills: [], clearAt: null };
    this.targets = new Set();
    gs.bus.on('damage', (ev) => {
      const s = this.s;
      s.dealt += ev.eff;
      s.hits++;
      this.targets.add(ev.e.serial);
      if (s.firstDealt === null) s.firstDealt = gs.run.time;
    });
    gs.bus.on('hurt', (ev) => {
      const s = this.s;
      s.hurts++;
      s.hurtSum += ev.amount;
      if (s.firstHurt === null) s.firstHurt = gs.run.time;
    });
    gs.bus.on('kill', () => {
      const s = this.s;
      s.kills.push(gs.run.time);
      if (s.kills.length === this.wave.length) s.clearAt = gs.run.time;
    });
    this.text = gs.add.text(24, 210, '', { fontFamily: FONT, fontSize: '20px', color: '#dfe8ff', lineSpacing: 4, backgroundColor: 'rgba(8,14,28,0.62)', padding: { x: 10, y: 8 } })
      .setScrollFactor(0).setDepth(DEPTH.joystick - 2);
    this.textT = 0;
  }

  // 固定步长：一帧最多补 4 步（再慢就当慢动作，不跳步）
  frame(time, deltaMs) {
    this.acc = Math.min(this.acc + deltaMs, STEP * 4 + 1e-6);
    while (this.acc >= STEP - 1e-6) {
      this.acc -= STEP;
      this.gs.step(time, STEP);
    }
    this.textT -= deltaMs;
    if (this.textT <= 0) { this.textT = 200; this.draw(); }
  }

  report() {
    const s = this.s, t = this.gs.run.time, r2 = (v) => (v === null || v === undefined ? null : +v.toFixed(2));
    const end = s.clearAt ?? t;
    return {
      scene: this.cfg.scene, seed: this.cfg.seed, time: r2(t), dealt: Math.round(s.dealt), dps: end > 0 ? Math.round(s.dealt / end) : 0, hits: s.hits, targets: this.targets.size,
      firstDealt: r2(s.firstDealt), firstHurt: r2(s.firstHurt), hurts: s.hurts, hurtSum: Math.round(s.hurtSum),
      kills: s.kills.length, total: this.wave.length, firstKill: r2(s.kills[0]), clearAt: r2(s.clearAt), terrain: this.gs.terrain ? { ...this.gs.terrain.stats } : null,
    };
  }

  draw() {
    const r = this.report();
    const sec = (v) => (v === null ? '—' : `${v.toFixed(2)} 秒`);
    this.text.setText([
      `实验场 · ${this.def.name}　${r.time.toFixed(1)} 秒`,
      `有效伤害 ${r.dealt}（每秒 ${r.dps}）`,
      `命中过 ${r.targets} / ${r.total} 只　首击 ${sec(r.firstDealt)}`,
      `首次受击 ${sec(r.firstHurt)}　共 ${r.hurts} 次 ${r.hurtSum}`,
      `击杀 ${r.kills} / ${r.total}　首杀 ${sec(r.firstKill)}　清完 ${sec(r.clearAt)}`,
    ]);
  }
}

// 当前配装（技能 / 专精 / 觉醒 / 融合 / 词缀 / 被动）。不带冷却、储能等运行状态，每次重开都从头开始
export function loadoutOf(gs) {
  const s = snapshot(gs);
  return { weapons: s.weapons.map(({ state, pair, ...w }) => w), consumed: s.consumed, passives: s.passives };
}

// 组一份配置。keep = false：清空，只留起始技能 Lv1
export function labConfig(gs, { scene, seed, terrain, keep = true } = {}) {
  const old = gs.labCfg || {};
  const main = gs.weapons.owned.has(gs.mainWeapon) || !keep ? gs.mainWeapon : ([...gs.weapons.owned.values()].map((i) => i.id).find((id) => WEAPONS[id] && !WEAPONS[id].hidden) || gs.mainWeapon);
  return {
    v: 1, scene: scene || old.scene || 'single', seed: (seed ?? old.seed ?? LAB_SEED) >>> 0, terrain: terrain ?? old.terrain ?? true,
    main, char: gs.character.id, study: studyKey(), load: keep ? loadoutOf(gs) : null,
  };
}

export function encodeLab(cfg) {
  return PREFIX + btoa(unescape(encodeURIComponent(JSON.stringify(cfg))));
}

// 解析配置字符串；不认识 / 坏的返回 null
export function decodeLab(text) {
  const m = String(text || '').match(/ESLAB1:([A-Za-z0-9+/=]+)/);
  if (!m) return null;
  try {
    const c = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    if (!c || c.v !== 1 || !LAB_SCENES[c.scene] || !Number.isFinite(c.seed) || !WEAPONS[c.main]) return null;
    if (c.load && !Array.isArray(c.load.weapons)) return null;
    return c;
  } catch {
    return null;
  }
}

// 用这份配置（重新）开一局实验场
export function startLab(gs, cfg) {
  gs.scene.stop('Hud');
  gs.scene.restart({ trial: true, lab: cfg, stage: LAB_SCENES[cfg.scene].stage, main: cfg.main, seed: cfg.seed, character: cfg.char });
}
