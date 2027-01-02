// 进行中一局的存档（用户：每次进去可以接着上次的玩）：GameScene 每几秒拍一次快照写进 Save.run，
// 下次打开游戏在主菜单点"继续"就用 restore() 把这一局的构筑和进度恢复出来。
// 存：关卡、主武器、时间 / 击杀 / 等级 / 经验 / 待选升级、本局金币 / 复活 / 清场次数、技能（等级、融合）、被消耗的元素、
//     属性被动、生命、碰撞减伤、Boss 进度、场上没捡的宝箱（T-040：相对位置 + 剩余寿命 + 遗物标记）。
//     不存场上的怪和其他掉落物（恢复后重新刷怪；正在打的 Boss 会马上重新出现）；只有关底首领死后的清场阶段存剩下的怪（systems/sweep.js）。
import { PAIRS, pairByKey, triadByKey } from '../config/fusions.js';
import { REGISTRY } from '../weapons/weapon-manager.js';
import { awakenDef, defaultRoute } from '../config/mains.js';
import { specDef } from '../config/specs.js';
import { Rng } from '../core/rng.js';

export const RUN_SAVE_VERSION = 1;

export function snapshot(gs) {
  const run = gs.run;
  const w = gs.weapons;
  const bd = gs.bosses;
  const weapons = [];
  const pack = (key, inst) => ({
      id: inst.id,
      key: key !== inst.id ? key : undefined, // 测试面板加的独立实例（pair:n / awk:id），和同名技能同时存在
      level: inst.level,
      fused: inst.fused || null,
      pair: inst.fusion ? PAIRS.indexOf(inst.fusion) : -1,   // 旧字段（序号），保留给旧版本读
      pairKey: inst.fusion ? inst.fusion.key : undefined,    // 稳定配方 ID（优先用这个）
      result: !!(inst.fusion && inst.fusion.result === inst.id),
      awaken: inst.awaken || 0,
      route: inst.route || undefined,            // 觉醒路线（ES-FORM-01）；旧档没有 = 默认路线
      formVer: 2,                                // D25：2 = 冰攻 / 风守走主动；旧快照没有这个字段 = 按旧的自动路线续玩
      legacy: inst.legacyForm || undefined,      // 更新前开的局：本局一直按旧路线
      triad: inst.triad ? inst.triad.key : undefined, // 三元素终极技（ES-TRI-01）；旧快照没有 = 没有
      triEl: inst.triEl || undefined,
      grown: inst.grown.length ? [...inst.grown] : undefined, // 成品成长选过的来源（ES-GROW-01）；旧快照没有 = 没长过
      affix: inst.affix ? inst.affix.id : undefined, // 技能词缀（ES-AFFIX-01）；旧快照没有 = 没有
      affixMode: inst.affix ? inst.affix.mode : undefined, // 复制当时走的是数量还是冷却（旧快照没有 = 按现在的规则定）
      spec: inst.spec ? inst.spec.key : undefined, // 普通专精（ES-SPEC-01）键：技能 id / 主动 = id.active；旧档没有 = 未专精
      state: inst.saveState ? inst.saveState() : undefined, // 形态的储能 / 冷却（防读档套利）
      locked: !!inst.locked,
    });
  for (const [key, inst] of w.owned) weapons.push(pack(key, inst));
  return {
    v: RUN_SAVE_VERSION,
    stage: gs.stage.n,
    main: gs.mainWeapon,
    savedAt: Date.now(),
    run: {
      time: run.time, kills: run.kills, level: run.level, xp: run.xp, xpNext: run.xpNext,
      gold: run.gold, revives: run.revives, clears: run.clears, bossKills: run.bossKills,
      rules: run.rules, // 新规则（ES-MAIN-01）：旧快照没有 = 12-24 以前开的局，按老规则打完
      id: run.id, awakenAt: run.awakenAt ?? null, seed: run.seed,
      endless: run.endless || undefined, endlessMode: run.endlessMode, endlessAt: run.endlessAt, endlessGold: run.endlessGold, endlessChests: run.endlessChests, // 无尽模式（ES-MODE-01）
      endlessTier: run.endlessTier, endlessPendGold: run.endlessPendGold, endlessMat: run.endlessMat, // T-014 已记档位 / 待领（旧快照没有 = 材料按时长补记）
      calamity: run.calamity, // 灾变条目（ES-DIFF-01），旧快照没有 = 无
      intel: run.intel, // 敌情（ES-INTEL-01）：开局时定下的那一类；旧快照没有 = 原来的刷怪表
      loot: run.loot && { ...run.loot, got: { ...run.loot.got } }, // 碎片（ES-FARM-01）：这一局掉不掉、翻几倍、已经掉了多少；旧快照没有 = 不掉
      runes: run.runes && run.runes.length ? run.runes : undefined, // 元素核心（ES-RUNE-01）：开局时带的那三枚；旧快照没有 = 没带
      oaths: run.oaths,   // 噩梦 3 开局挑的两条规则（ES-NIGHT-03）
      regalia: run.regalia, // 圣器（ES-REGALIA-01）：开局时带的那件；旧快照没有 = 按钮跟着起始元素
      trials: run.trials, // 试验玩法（ES-TRIAL-01）：开局时打开的那几样；旧快照没有 = 没有
      realm: run.realm, legend: run.legend, // 秘境、领域传奇（ES-REALM-01）：开局定下的；旧快照没有 = 没有
      daily: run.daily, // 每日挑战日期键（ES-MODE-01），旧快照没有 = 不是
      skipPaid: run.skipPaid || undefined, // 本局已经发过金币的跳过次数（D17）
      eliteMet: run.eliteMet || undefined, // 这一局来过精英了（ES-KIN-03）
      sweep: run.sweep || undefined, // 关底首领已击败、正在清场
      energyDone: run.energyDone || undefined, energyCost: run.energyCost || undefined, // T-013：本局已扣 / 已登记过能量（续局不再扣）
    },
    endlessT: gs.endlessT,
    rng: Rng.state(), // 逻辑随机源的当前状态（继续游戏接着走，读档不能重抽升级卡）
    pending: gs.xp.pending,
    weapons,
    kept: w.kept ? pack(w.kept.id, w.kept) : undefined, // 主角技能被融合用掉后留在场上的那一份（ES-MAIN-01）
    consumed: [...w.consumed],
    passives: [...gs.upgrades.passives],
    relics: [...gs.relics.owned],        // 遗物（ES-RELIC-01）
    relicActs: gs.relics.acts.save(),    // 静电外衣的连杀、逆流沙漏数到第几次（ES-RELIC-02）：没有这两件 = 没有
    relicPending: gs.relicPending || 0,
    chests: gs.pickups ? gs.pickups.saveChests() : undefined, // T-040 没捡的宝箱（旧快照没有 = 不放）
    active: gs.actives ? gs.actives.saveState() : undefined, // 主动专精（ES-ACT-01）
    potions: gs.potions ? gs.potions.saveState() : undefined, // 技能点（ES-POTION-01）：存着几点、换过几次属性；旧快照没有 = 还没开始攒
    shift: gs.shift ? gs.shift.saveState() : undefined, // 无尽轮换顶住了几考（ES-SHIFT-01）
    feats: gs.feats ? gs.feats.saveState() : undefined, // 角色专长这一局攒了几次、是不是「存劲」（ES-CHAR-03）
    night: gs.night ? gs.night.saveState() : undefined, // 噩梦 3 自选规则（ES-NIGHT-03）：安全区在哪儿、上一只精英的词缀
    storm: gs.storm ? gs.storm.saveState() : undefined, // 元素风暴（ES-STORM-01）：没打开试验 = 没有
    replay: gs.replay ? gs.replay.saveState() : undefined, // 复盘的各段（ES-REPLAY-01）：没打开试验 = 没有
    land: gs.land ? gs.land.saveState() : undefined, // 主线的草丛 / 水洼（ES-LAND-01）
    encounters: gs.encounters ? gs.encounters.saveState() : undefined, // 随机事件（ES-EVENT-01）：共鸣额外点、诅咒；旧快照没有 = 无
    character: gs.character ? gs.character.id : undefined, // 角色（ES-CHAR-01），旧快照没有 = 漫游者 / 当前选择
    charState: gs.character ? gs.character.saveState() : undefined,
    draft: { tools: { ...gs.upgrades.tools }, banned: [...gs.upgrades.banned], lockKey: gs.upgrades.lockKey, lockShown: gs.upgrades.lockShown, history: gs.upgrades.history.slice(), blockedPairs: [...gs.upgrades.blockedPairs], unseen: { ...(gs.upgrades.unseen || {}) } }, // 升级卡工具（ES-DRAFT-02）；unseen = 保底计数（T-080）
    hp: gs.player.hp,
    contactDR: gs.player.contactDR || 0,
    bossIndex: bd.boss && !bd.boss.dead ? bd.bossIndex - 1 : bd.bossIndex, // 正在打的 Boss 恢复后重新出现
    eliteT: bd.eliteT,
    sweep: gs.sweep ? gs.sweep.saveState() : undefined, // 清场阶段剩下的怪；旧快照没有 = 不在清场
  };
}

/**
 * 觉醒恢复：从基础实例按路线重放一次（不保存最终倍率）。
 * @module M08
 * @feature ES-FORM-01.d
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 旧档（有档数、没路线）映射到默认 ★ 路线；未知路线保留原记录（route / awaken 原样写回）并提示，不清档、不应用效果；
 *           形态状态（电荷、冷却）通过 saveState/loadState 原样恢复
 * @depends M01/awakenDef defaultRoute
 * @verify tools/test/check-forms.mjs（resume）
 * @evidence pending
 * @completed pending
 */
function replayAwaken(inst, s, warn) {
  // D25：更新前开的局（快照没有 formVer）本局一直按旧规则：冰攻 / 风守用旧的自动路线（裂晶 / 棱枪、侧风 / 开路）
  if (s.legacy || s.formVer === undefined) inst.legacyForm = true;
  if (s.awaken > 0) {
    const route = s.route || defaultRoute(s.id);
    const legacy = !!inst.legacyForm;
    const ok = route && Array.from({ length: s.awaken }, (_, i) => awakenDef(s.id, route, i, legacy)).every(Boolean);
    if (ok) {
      inst.route = route;
      for (let i = 0; i < s.awaken; i++) inst.awakenWith(awakenDef(s.id, route, i, legacy));
    } else {
      inst.route = s.route || null;
      inst.awaken = s.awaken;
      inst.routeUnknown = true;
      warn.push(`${inst.def.name} 的觉醒路线 ${s.route || '?'} 在这个版本里不存在，效果暂未生效（存档已保留）`);
    }
  }
  if (s.state && inst.loadState) inst.loadState(s.state);
}

// 三元素终极技（ES-TRI-01）：组合技恢复后再套上；这个版本没有这条配方 → 按组合技恢复并提示
function replayTriad(inst, s, warn) {
  if (!s.triad) return;
  const t = triadByKey(s.triad);
  if (!t || !inst.triWith(t, s.triEl || t.els.find((el) => !(inst.fusion && inst.fusion.els.includes(el))))) warn.push(`三元素融合 ${s.triad} 在这个版本里不存在，按组合技恢复`);
}

// 按快照里的技能列表重建（续局和实验场 T-089 共用）：先清掉现有技能
export function rebuildWeapons(gs, list, warn = []) {
  const w = gs.weapons;
  // 先清掉开局自带的主武器，按存档重建
  for (const inst of w.owned.values()) inst.destroy();
  w.owned.clear();
  w.consumed.clear();
  if (w.kept) w.kept.destroy();
  w.kept = null;
  for (const s of list) {
    // 先按稳定配方 ID 找；没有（旧档）再按序号；有 ID 但这个版本没有这条配方 → 不套用、提示
    let pair = null;
    if (s.pairKey) {
      pair = pairByKey(s.pairKey);
      if (!pair) warn.push(`融合配方 ${s.pairKey} 在这个版本里不存在，${s.id} 按未融合恢复`);
    } else if (s.pair >= 0) pair = PAIRS[s.pair] || null;
    if (s.key) {
      // 测试面板加的独立实例：照原样重建在原来的键下
      if (!REGISTRY[s.id]) continue;
      const R = new REGISTRY[s.id](w.ctx);
      R.level = Math.min(s.level, w.maxLevel(s.id));
      if (pair && s.result) R.fusion = pair;
      else if (pair && s.fused) R.fuse(s.fused, pair);
      replayAwaken(R, s, warn);
      R.locked = !!s.locked;
      w.owned.set(s.key, R);
      continue;
    }
    if (s.result && pair) {
      const id = pair.result && REGISTRY[pair.result] ? pair.result : s.id; // 配方换了成品（光暗 12-29：真空射线 → 日蚀）：旧局接着玩时跟着换
      const R = new REGISTRY[id](w.ctx);
      R.level = w.maxLevel(id);
      R.fusion = pair;
      R.locked = true;
      replayTriad(R, s, warn);
      w.owned.set(id, R);
      continue;
    }
    if (!REGISTRY[s.id]) continue;
    w.add(s.id);
    const inst = w.owned.get(s.id);
    inst.level = Math.min(s.level, w.maxLevel(s.id));
    if (s.fused && pair) inst.fuse(s.fused, pair);
    replayTriad(inst, s, warn);
    replayAwaken(inst, s, warn); // 起始技能的觉醒
    if (s.spec) {
      if (!specDef(s.spec) || !inst.specWith(specDef(s.spec))) warn.push(`${inst.def.name} 的专精在这个版本里不存在，按未专精恢复`);
    }
  }
  // 技能词缀（ES-AFFIX-01）、成品成长（ES-GROW-01）：技能都重建完再套（三种重建路径共用）
  for (const s of list) {
    const g = s.grown && w.owned.get(s.key || s.id);
    if (g && !s.grown.every((el) => g.growWith(el))) warn.push(`${g.fusion ? g.fusion.name : g.def.name} 的成长在这个版本里不一样，认得的照旧`);
    const inst = s.affix && w.owned.get(s.key || s.id);
    if (inst && !inst.setAffix(s.affix, s.affixMode)) warn.push(`${inst.def.name} 的词缀 ${s.affix} 在这个版本里不存在，按没有词缀恢复`);
  }
}

export function restore(gs, snap) {
  const warn = [];
  gs.restoreWarnings = warn;
  const run = gs.run;
  Object.assign(run, snap.run);
  gs.setRules(snap.run.rules || 1);
  if (snap.rng !== undefined) Rng.setState(snap.rng);
  gs.xp.pending = snap.pending || 0;
  const w = gs.weapons;
  rebuildWeapons(gs, snap.weapons, warn);
  if (snap.kept && REGISTRY[snap.kept.id] && !w.owned.has(snap.kept.id)) { // 留在场上的主角技能
    const K = new REGISTRY[snap.kept.id](w.ctx), s = snap.kept;
    K.level = Math.min(s.level, w.maxLevel(s.id));
    let into = null;
    for (const inst of w.owned.values()) if (inst.fusion && inst.fusion.host === s.id && inst.fusion.result === inst.id) into = inst;
    w.keep(K, into);
    if (s.affix) K.setAffix(s.affix, s.affixMode);
    if (s.state && K.loadState) K.loadState(s.state);
  }
  for (const el of snap.consumed) w.consumed.add(el);
  if (gs.resonance) gs.resonance.refresh(); // 先认出身上有哪些元素：元素核心加的生命上限要在恢复血量之前算好，不然每读一次档多回一点血
  gs.upgrades.passives = new Map(snap.passives);
  gs.relics.restoring = true; // 恢复时不再记构筑路径
  for (const id of snap.relics || []) if (!gs.relics.add(id)) warn.push(`遗物 ${id} 在这个版本里不存在`);
  gs.relics.restoring = false;
  gs.relics.acts.load(snap.relicActs);
  gs.relicPending = snap.relicPending || 0;
  if (snap.charState && gs.character) gs.character.loadState(snap.charState);
  if (snap.draft) {
    const u = gs.upgrades;
    Object.assign(u.tools, snap.draft.tools || {});
    u.banned = new Set(snap.draft.banned || []);
    u.lockKey = snap.draft.lockKey || null;
    u.lockShown = !!snap.draft.lockShown;
    u.history = Array.isArray(snap.draft.history) ? snap.draft.history.slice() : [];
    u.blockedPairs = new Set(snap.draft.blockedPairs || []); // 本局屏蔽的融合（ES-DRAFT-03），旧快照没有 = 空
    u.unseen = { ...(snap.draft.unseen || {}) }; // 保底计数（T-080），旧快照没有 = 从零数
    u.sanitizeBanned(); // T-079：旧版本放逐掉的已学未满技能放回来
  }
  if (gs.actives) gs.actives.loadState(snap.active); // 主动专精的冷却 / 持续（ES-ACT-01）
  if (gs.potions) gs.potions.loadState(snap.potions); // 在 recalcPlayer 之前，换来的属性才算得进去
  if (gs.encounters) gs.encounters.loadState(snap.encounters); // 随机事件（ES-EVENT-01）
  if (gs.night) gs.night.loadState(snap.night);
  if (gs.feats) gs.feats.loadState(snap.feats);
  if (gs.shift) gs.shift.loadState(snap.shift);
  if (gs.storm) gs.storm.loadState(snap.storm); // 元素风暴（ES-STORM-01）：要在共鸣额外点和技能都恢复以后
  if (gs.replay) gs.replay.loadState(snap.replay);
  if (gs.land) gs.land.loadState(snap.land); // 主线的草丛 / 水洼（ES-LAND-01）
  if (gs.pickups) gs.pickups.loadChests(snap.chests);
  gs.upgrades.recalcPlayer();
  const p = gs.player;
  p.hp = Math.min(p.stats.maxHp, Math.max(1, snap.hp));
  p.contactDR = snap.contactDR || 0;
  gs.bosses.bossIndex = snap.bossIndex || 0;
  if (snap.eliteT !== undefined) gs.bosses.eliteT = snap.eliteT;
  if (gs.sweep) gs.sweep.loadState(snap.sweep);
  if (run.endless) {
    gs.setupEndlessBosses(Math.max(60, (snap.bossIndex || 0) + 60));
    gs.endlessT = snap.endlessT ?? 60;
  }
  const main = w.mainInst;
  if (main) p.setPalette(main.palette);
}
