// 升级：生成三选一选项、应用玩家的选择、根据被动道具重新计算玩家属性。
// 选项种类：元素技能（新/升级）、激光升级、属性被动（新/升级）、融合、全满时的回血药水。
// 属性被动不限数量；元素技能（用户 12-12）：起始技能 + 最多 6 个其他元素（两两融合成 3 个组合技，一局最多学 7 个）。
// 12-24 起（ES-MAIN-01，run.rules = 2）：主角技能和别的技能一样，满级后融合或觉醒二选一；觉醒 = 原来的专精 + 起始觉醒，每个技能一次、两种里选一种。
// 老规则（12-24 以前开的局，run.rules = 1）：起始技能（weapons.starter）不能融合（既不当主体也不当材料），满级后出两档"觉醒"卡（config/mains.js awaken）。
import { PASSIVES, PASSIVE_MAX_LEVEL, CHOICE_WEIGHTS, HEAL_FALLBACK, DRAFT_TOOLS, RUN_CAPS, OLD_CAPS, DRAFT_STARVE } from '../config/upgrades.js';
import { Save } from './save.js';
import { WEAPONS } from '../config/weapons.js';
import { PAIRS, TRIADS, TRIAD_SWITCH, FUSION_WEIGHT, elementOfSkill } from '../config/fusions.js';
import { ELEMENTS, MAIN_ELEMENTS, REACTIONS, reactionsBetween } from '../config/elements.js';
import { LIMITS } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { mainDef, MAX_SKILLS, ROUTE_NAMES, awakenDef, defaultRoute, offeredRoutes } from '../config/mains.js';
import { SPECS, ACTIVE_SPECS, AWAKEN_B } from '../config/specs.js';
import { ACTIVE_POWER } from '../config/actives.js';
import { SKILL_AFFIX, SKILL_AFFIXES } from '../config/affixes.js';
import { WeaponBase } from '../weapons/weapon-base.js';
import { weightedSample } from '../core/math.js';
import { DEBUG_PANEL } from '../config/game.js';
import { rand } from '../core/rng.js';
import { Runes } from './runes.js';
import { GROW_MAX } from '../config/growth.js';
import { Trials } from './trials.js';

export class UpgradeSystem {
  constructor(player, weapons) {
    this.player = player;
    this.weapons = weapons;
    this.passives = new Map(); // 被动 id -> 等级
    // 升级卡工具（ES-DRAFT-02）：本局剩余次数、放逐名单、锁定的卡（都进快照）
    this.tools = { refresh: DRAFT_TOOLS.refresh, lock: DRAFT_TOOLS.lock, banish: DRAFT_TOOLS.banish };
    this.banned = new Set();   // 'weapon:flame' / 'passive:area'
    this.lockKey = null;       // 锁定的卡（下次升级必出，出现过的那一轮结束后清掉）
    this.lockShown = false;    // 锁定的卡已经出现在当前这一轮
    this.blockedPairs = new Set(); // 本局屏蔽的融合配方（ES-DRAFT-03，pair.key = 两个元素 id 排序拼接），进快照
    this.run = null;           // GameScene 设置（跳过给金币）
    this.extraCaps = null;     // () => 遗物改掉的名额（T-121）或 null
    this.extraMods = null;     // () => [属性修正]，排在被动后面（遗物，systems/relics.js）
    this.baseMods = [];        // 属性修正，排在被动前面（全局天赋，systems/talents.js）
    this.charMods = null;      // () => [属性修正]，天赋之后、被动之前（角色，systems/character.js）
    this.history = [];         // 构筑路径（ES-REPORT-02）：[{ t, kind, name }]，进快照
    this.choiceCount = 3;      // 三选一的张数（灾变「窄选」改成 2，GameScene 设）
    this.curseMods = null;     // () => [属性修正]，随机事件的诅咒（systems/encounters.js）
  }

  static keyOf(c) {
    if (c && c.kind === 'affix') return `affix:${c.id}:${c.affix}`; // 技能词缀（ES-AFFIX-01）：按技能 + 词缀，能锁定 / 放逐
    if (c && c.kind === 'grow') return `grow:${c.id}:${c.el}`; // 成品成长（ES-GROW-01）
    return c && (c.kind === 'weapon' || c.kind === 'passive') ? `${c.kind}:${c.id}` : null;
  }

  /**
   * 刷新 / 锁定 / 放逐 / 跳过（设计指导 v2 §7.1）。
   * @module M02
   * @feature ES-DRAFT-02
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 次数用完不能再用；锁定的卡下次升级一定出现（仍然有效时），刷新时保留；放逐的卡本局不再出现并当场补一张；已学没满的技能升级卡不能放逐（T-079）；
   *           只能锁定 / 放逐技能和被动（觉醒、融合、药水不行）；跳过不改构筑、只给金币；次数 / 名单 / 锁定都进快照
   * @depends M02/choices, M08/run-save, M07/LevelUpScene 工具栏
   * @verify tools/test/check-build.mjs（draft / ui）
   * @evidence pending
   * @completed pending
   */
  canUse(tool, card) {
    if (tool === 'skip') return true;
    if (!(this.tools[tool] > 0)) return false;
    if (tool === 'refresh') return true;
    const k = UpgradeSystem.keyOf(card);
    if (!k) return false;
    if (tool === 'banish') return !this.learnedUpgrade(card); // T-079：已学没满的技能升级卡不能放逐（否则可能只剩药水）
    return k !== this.lockKey;
  }

  // 已经学了、还没满级的技能的升级卡（T-079：不能放逐，放逐名单里有也不算）
  learnedUpgrade(c) {
    if (!c || c.kind !== 'weapon') return false;
    const inst = this.weapons.owned.get(c.id);
    return !!inst && inst.level < this.weapons.maxLevel(c.id);
  }

  // T-079：放逐名单里去掉已学没满的技能（旧版本能放逐它们，旧档 / 快照里可能有）；已消耗的材料不在手上，不会被放回来
  sanitizeBanned() {
    for (const k of this.banned) {
      if (!k.startsWith('weapon:')) continue;
      const id = k.slice(7);
      if (this.learnedUpgrade({ kind: 'weapon', id })) this.banned.delete(k);
    }
  }

  // 刷新：返回新的一组选项（失败返回 null）
  refresh() {
    if (!this.canUse('refresh')) return null;
    this.tools.refresh--;
    return this.choices(3);
  }

  // 锁定当前这一轮里的一张卡（这一轮选完后依然有效，下一轮出现）
  lock(card) {
    if (!this.canUse('lock', card)) return false;
    this.tools.lock--;
    this.lockKey = UpgradeSystem.keyOf(card);
    this.lockShown = false;
    return true;
  }

  // 放逐：list = 当前这一轮的卡；返回补上那张卡后的新列表（失败返回 null）
  banish(card, list) {
    if (!this.canUse('banish', card)) return null;
    this.tools.banish--;
    const k = UpgradeSystem.keyOf(card);
    this.banned.add(k);
    if (this.lockKey === k) { this.lockKey = null; this.lockShown = false; }
    const shown = new Set(list.map((c) => UpgradeSystem.keyOf(c)).filter(Boolean));
    const pool = this.candidates().filter((c) => {
      const ck = UpgradeSystem.keyOf(c);
      return ck && !shown.has(ck) && !this.banned.has(ck);
    });
    const [rep] = weightedSample(pool, 1);
    return list.map((c) => (c === card ? (rep || this.healCard()) : c));
  }

  healCard() {
    return {
      kind: 'heal', id: 'heal', level: 0, isNew: false,
      name: '生命药水', desc: `回复 ${HEAL_FALLBACK * 100}% 生命`,
      color: HEX.hp, icon: '药',
    };
  }

  // 新元素技能能和已有技能触发哪些反应，例如 "可触发 融化 · 蒸发"；没有返回 null
  reactionHint(id) {
    const el = WEAPONS[id].element;
    if (!el) return null;
    const names = new Set();
    for (const owned of this.weapons.owned.values()) {
      const other = owned.fused || owned.def.element;
      if (other) for (const r of reactionsBetween(el, other)) names.add(REACTIONS[r].name);
    }
    return names.size ? `可触发 ${[...names].join(' · ')}` : null;
  }

  // 新技能卡的提示：本关元素环境增强（设计指导 §1：用一次真实选择教会环境规则）+ 能触发的反应
  newSkillHint(id) {
    const el = WEAPONS[id].element || WEAPONS[id].mainElement;
    const bias = this.stage && this.stage.elementBias ? this.stage.elementBias[el] : 0;
    const parts = [];
    if (bias > 1) parts.push(`本关增强 +${Math.round((bias - 1) * 100)}%`);
    const r = this.reactionHint(id);
    if (r) parts.push(r);
    return parts.length ? parts.join(' · ') : null;
  }

  /**
   * 单局容量（Codex D16，config/upgrades.js RUN_CAPS）：闯关 / 无尽两套上限；专精局外预选（Save.data.specPref）只决定选卡页里的排序。
   * @module M02
   * @feature ES-MODE-02
   * @owner Claude（主要开发者，直接推 main；设计 Codex）
   * @status REVIEW
   * @contract 新元素：累计元素和在场位都没满才给；专精：已专精数 < 上限才给，主动另限 1 个；融合：已融合组数 < 上限才给；
   *           无尽（run.endless）用放宽的上限；超限的旧存档不删技能
   * @depends M01/RUN_CAPS, M02/candidates specChoices fusionChoices, M12/GameScene.startEndless
   * @verify tools/test/check-modes.mjs
   * @evidence pending
   * @completed pending
   */
  caps() {
    const c = this.old ? OLD_CAPS : RUN_CAPS;
    if (this.run && this.run.endless) return c.endless;
    const x = this.extraCaps && this.extraCaps(); // 改名额的遗物（T-121），只管闯关
    return x ? { ...c.stage, ...x } : c.stage;
  }

  // 12-24 以前开的局：按老规则打完
  get old() {
    return !!this.run && this.run.rules === 1;
  }

  // 主角技能也能融合 / 觉醒（新规则）；老规则里不能
  mainLocked(inst) {
    return this.old && inst.id === this.weapons.starter;
  }

  // 在场的小技能数（不含起始技能；融合主体 / 合成技能各算 1）
  activeSlots() {
    const w = this.weapons;
    let n = 0;
    for (const inst of w.owned.values()) if (inst.id !== w.starter) n++;
    return n;
  }

  specCount() {
    let n = 0;
    for (const inst of this.weapons.owned.values()) if (inst.spec) n++;
    return n;
  }

  fusionCount() {
    let n = 0;
    for (const inst of this.weapons.owned.values()) if (inst.fusion) n++;
    return n;
  }

  /**
   * T-020 / T-106：容量说明（选卡页 / 暂停页 / 空格说明共用）。起始技能单列，不算在场格和累计元素。
   * blocked：为什么不再出新元素 —— 'elements'（累计已满，融合腾格也不会再出）/ 'slots'（在场已满）/ null
   * capText：line 四个数，why 为什么没有新元素，next 接下来还能做什么（只写真做得到的），short 选卡页那一行
   * @module M02
   * @feature ES-CAP-01
   * @owner Claude（主要开发者，直接推 main；要求 T-106）
   * @status REVIEW
   * @contract 格子满、元素满、融合或觉醒用完分开说；融合腾不出格子时不说能腾；续局、无尽、老规则的局都按当时的上限算
   * @depends M01/RUN_CAPS OLD_CAPS, M01/PAIRS
   * @verify tools/test/check-modes.mjs（T-106）
   * @evidence pending
   * @completed pending
   */
  capStatus() {
    const caps = this.caps();
    const st = {
      endless: !!(this.run && this.run.endless),
      slots: [this.activeSlots(), caps.slots], elements: [this.usedSlots(), caps.elements],
      specs: [this.specCount(), caps.specs], fusions: [this.fusionCount(), caps.fusions],
    };
    st.blocked = st.elements[0] >= st.elements[1] ? 'elements' : st.slots[0] >= st.slots[1] ? 'slots' : null;
    return st;
  }

  capText() {
    const st = this.capStatus();
    const w = this.weapons;
    const main = w.mainInst;
    const line = `${st.endless ? '无尽' : '闯关'} · 在场 ${st.slots.join('/')} · 累计元素 ${st.elements.join('/')} · 觉醒 ${st.specs.join('/')} · 融合 ${st.fusions.join('/')}`;
    const more = this.capMore(st);
    const why = st.blocked === 'elements' ? `累计元素已满：这一局学过 ${st.elements[1]} 种了，空出的格子不再出新元素`
      : st.blocked === 'slots' ? (more.frees ? '在场已满：两个满级技能融合可腾出一格，再学新元素' : '在场已满：剩下的技能都融合或觉醒过，腾不出格子了')
        : `主角技能${main ? '「' + main.def.name + '」' : ''}另算，不占在场格和累计元素`;
    const short = st.blocked === 'elements' ? `新元素学满了，${more.todo}`
      : st.blocked === 'slots' ? (more.frees ? '技能格已满，融合可腾出 1 格' : `技能格已满，${more.todo}`) : '';
    return { line, why, next: more.text, short, st };
  }

  // 接下来还能做什么：还没融合、没觉醒的技能能凑几组、能觉醒几个，有几个没满级
  capMore(st = this.capStatus()) {
    const w = this.weapons, starter = w.starter;
    const left = [...w.owned.values()].filter((i) => !this.mainLocked(i) && !i.fused && !i.fusion && !i.locked && !i.spec);
    const up = [...w.owned.values()].filter((i) => i.level < w.maxLevel(i.id)).length;
    const pairOf = (a, b) => PAIRS.find((p) => !p.reserved && !this.blockedPairs.has(p.key) && [a, b].some((h) => p.host === h.id) && p.els.includes(elementOfSkill(a.def)) && p.els.includes(elementOfSkill(b.def)) && a !== b);
    const most = (list) => { // 最多能凑几组
      if (list.length < 2) return 0;
      const [a, ...rest] = list;
      let best = most(rest);
      for (const b of rest) if (pairOf(a, b)) best = Math.max(best, 1 + most(rest.filter((x) => x !== b)));
      return best;
    };
    const fuse = Math.min(st.fusions[1] - st.fusions[0], most(left)), awake = Math.min(st.specs[1] - st.specs[0], left.length);
    const frees = fuse > 0 && left.some((a) => left.some((b) => {
      const p = pairOf(a, b);
      if (!p) return false;
      const host = p.host === a.id ? a : b, mat = host === a ? b : a;
      return p.result ? (host.id !== starter) + (mat.id !== starter) > 1 : mat.id !== starter;
    }));
    const both = fuse > 0 && awake > 0, joint = fuse * 2 + awake <= left.length ? '、' : '或';
    const goal = `${fuse > 0 ? `融合 ${fuse} 组` : ''}${both ? joint : ''}${awake > 0 ? `觉醒 ${awake} 个` : ''}`;
    const todo = goal ? `还能${goal}` : up ? `还有 ${up} 个技能没升满` : '这一局的技能都成型了';
    const wide = !st.endless && !this.old && st.blocked ? `通关后接着打无尽，能带 ${RUN_CAPS.endless.elements} 种。` : '';
    const text = goal || up ? `接下来${up ? `先把 ${up} 个没满的技能升满` : ''}${up && goal ? '，' : ''}${goal ? `还能${goal}` : ''}。${wide}` : `技能都成型了，之后升级存成技能点，可以回血或换属性。${wide}`;
    return { up, fuse, awake, frees, todo, text };
  }

  // 已占用的元素技能名额（不含起始技能）：被消耗的元素 + 手上的非合成技能（融合主体算 1，它吸收的材料在 consumed 里）
  usedSlots() {
    const w = this.weapons;
    let n = w.consumed.size;
    if (w.kept && w.consumed.has(elementOfSkill(w.kept.def))) n--; // 主角技能被融合用掉：主角元素本来就不算在里面
    for (const inst of w.owned.values()) if (inst.id !== w.starter && !inst.locked) n++;
    return n;
  }

  /**
   * 这一局学过哪几种副元素：live 还在手上，used 融合用掉了。和 usedSlots 数的是同一批（大纲第 6 章「本局已学 6/6，点击能看到材料清单」）
   * @module M02
   * @feature ES-CAP-02
   * @owner Claude（规则 Codex 第 6 章）
   * @status REVIEW
   * @contract 只读；两组加起来 = usedSlots()；主角元素不算
   * @depends M02/usedSlots
   * @verify tools/test/check-go-there.mjs
   * @evidence pending
   * @completed pending
   */
  learned() {
    const w = this.weapons, own = w.kept && elementOfSkill(w.kept.def);
    return {
      live: [...w.owned.values()].filter((i) => i.id !== w.starter && !i.locked).map((i) => elementOfSkill(i.def)),
      used: [...w.consumed].filter((el) => el !== own),
    };
  }

  /**
   * 起始技能的觉醒卡（满级后依次两档）。第一档有两条路线时出一张"二选一"卡（只占一个候选位），
   * 卡上预告两个形态，点开后在升级界面里原地选（LevelUpScene），确认后才消耗这次升级、锁定本局路线；
   * 第二档只出已选路线的下一档。
   * @module M02
   * @feature ES-FORM-01.b
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 候选只带路线 ID 和期望档数（tier）；apply 时重查起始资格、满级、当前档数、路线一致，不符就不生效
   * @depends M01/routesOf awakenDef offeredRoutes, M07/LevelUpScene routes 面板
   * @verify tools/test/check-forms.mjs（choice / confirm / back）
   * @evidence pending
   * @completed pending
   */
  awakenChoice(out) {
    if (!this.old) return; // 新规则：和专精合成一次（specChoices）
    const w = this.weapons;
    const inst = w.starter && w.owned.get(w.starter);
    const m = inst && mainDef(w.starter);
    if (!m || !m.awaken || inst.level < w.maxLevel(inst.id) || inst.awaken >= m.awaken.length) return;
    const elc = ELEMENTS[m.el] || MAIN_ELEMENTS[m.el];
    const tier = inst.awaken; // 0 起
    const base = {
      kind: 'awaken', id: inst.id, tier: tier + 1, level: 0, isNew: false, color: elc.color, icon: elc.name, weight: FUSION_WEIGHT,
    };
    let blockedNote = '';
    if (tier === 0 && !inst.route) {
      // D25：给主动的路线（冰攻 / 风守）在主动位被副技能占了时不能选，标明原因；另一条非主动路线照常给（不会死选）
      const holder = this.activeHolder();
      // 更新前开的局（legacyForm）：卡上照旧给旧的自动路线
      const all = offeredRoutes(inst.id).map((r) => (inst.legacyForm && r.legacy ? { ...r, tiers: r.legacy } : r));
      const routes = all.filter((r) => !(r.tiers[0].active && holder));
      const blocked = all.filter((r) => r.tiers[0].active && holder);
      if (blocked.length) blockedNote = blocked.map((r) => `${ROUTE_NAMES[r.dir]}「${r.tiers[0].name}」不可选：主动位已被「${holder}」占用`).join('；');
      if (routes.length > 1) {
        out.push({
          ...base,
          name: `${inst.def.name} · 觉醒`,
          desc: routes.map((r) => `${ROUTE_NAMES[r.dir]}：${r.tiers[0].name}`).join('  /  '),
          hint: `点开二选一 · 本局锁定形态`,
          routes: routes.map((r) => ({ id: r.id, dir: r.dir, star: r.star, cfg: r.tiers[0], next: r.tiers[1] || null })),
        });
        return;
      }
      if (routes.length === 1 && !routes[0].star) { // 只剩一条非默认路线（理论上不会：默认路线都不给主动）
        const r = routes[0];
        out.push({ ...base, route: r.id, awaken: r.tiers[0], name: `${inst.def.name} · ${r.tiers[0].name}`, desc: r.tiers[0].desc, hint: `起始技能专属觉醒 1/${m.awaken.length}${blockedNote ? ' · ' + blockedNote : ''}`, blockedNote });
        return;
      }
    }
    const route = inst.route || defaultRoute(inst.id);
    const cfg = awakenDef(inst.id, route, tier, !!inst.legacyForm);
    if (!cfg) return; // 未知路线（旧档兼容问题）：不再出卡
    out.push({
      ...base, route, awaken: cfg,
      name: `${inst.def.name} · ${cfg.name}`, desc: cfg.desc,
      hint: `起始技能专属觉醒 ${tier + 1}/${m.awaken.length}${blockedNote ? ' · ' + blockedNote : ''}`,
      blockedNote: blockedNote || undefined,
    });
  }

  // 确认觉醒：重查资格后才写入（返回是否生效）
  applyAwaken(choice) {
    const w = this.weapons;
    const inst = w.owned.get(choice.id);
    if (!inst || choice.id !== w.starter || inst.level < w.maxLevel(inst.id)) return false;
    if (inst.awaken !== choice.tier - 1) return false;
    const route = choice.route || inst.route || defaultRoute(inst.id);
    if (inst.route && inst.route !== route) return false;
    const cfg = awakenDef(inst.id, route, inst.awaken, !!inst.legacyForm);
    if (!cfg) return false;
    if (cfg.active && this.activeHolder()) return false; // 主动位已被占用：不生效（选卡前已标明）
    inst.route = route;
    inst.awakenWith(cfg);
    this.note('awaken', `觉醒 ${cfg.name}`);
    if (cfg.active && inst.activeCfg && this.onActive) this.onActive(inst.activeCfg); // 首次获得主动 → 教学（第二档不再播）
    return true;
  }

  // 正在学习（没升满）的元素技能数量
  learningCount() {
    const w = this.weapons;
    let n = 0;
    for (const inst of w.owned.values()) if (inst.id !== w.starter && !inst.locked && !inst.fused && inst.level < w.maxLevel(inst.id)) n++;
    return n;
  }

  // 融合候选：PAIRS 里每组（非预留）——主体技能满级未融合 + 另一元素的技能满级未融合 → 一张卡（主体升级、材料被消耗）
  fusionChoices(out) {
    const w = this.weapons;
    if (this.fusionCount() >= this.caps().fusions) return; // D16：融合组数上限
    const maxedByEl = new Map(); // 元素 -> 满级且未融合的技能实例
    for (const inst of w.owned.values()) {
      if (this.mainLocked(inst)) continue; // 老规则：起始技能不能融合
      if (!inst.fused && !inst.locked && !inst.spec && inst.level >= w.maxLevel(inst.id)) maxedByEl.set(elementOfSkill(inst.def), inst); // 专精过的退出融合候选
    }
    for (const pair of PAIRS) {
      if (pair.reserved || this.blockedPairs.has(pair.key)) continue; // 本局屏蔽（ES-DRAFT-03）
      const host = w.owned.get(pair.host);
      if (!host || host.fused || host.locked || host.spec || this.mainLocked(host)) continue;
      // 主体也要满级（光不再是"万能主体"，用户 12-12：光变普通元素）
      if (host.level < w.maxLevel(host.id)) continue;
      const matEl = pair.els.find((el) => el !== elementOfSkill(host.def));
      const mat = maxedByEl.get(matEl);
      if (!mat || mat === host) continue;
      out.push({
        kind: 'fusion', id: host.id, material: mat.id, fusion: pair, level: 0, isNew: false,
        name: pair.name, desc: Trials.desc(this.run, pair), color: (ELEMENTS[matEl] || MAIN_ELEMENTS[matEl]).color, icon: (ELEMENTS[matEl] || MAIN_ELEMENTS[matEl]).name,
        hint: (pair.result ? `${host.def.name} + ${mat.def.name} 合成新技能` : `${host.def.name} 吸收 ${mat.def.name}（消耗）`) + this.keepNote(host, mat, pair) + this.affixNote(host, mat, !!pair.result),
        frees: pair.result ? (host.id !== w.starter) + (mat.id !== w.starter) - 1 : mat.id !== w.starter ? 1 : 0, // 腾出几格：主角技能本来就不占格
        weight: FUSION_WEIGHT,
      });
    }
  }

  // 主角技能被融合用掉时，卡上说清楚它还留在场上
  keepNote(host, mat, pair) {
    const id = this.weapons.starter;
    if (mat.id !== id && !(pair.result && host.id === id)) return '';
    const gone = mat.id === id ? mat : host;
    return ` · 主角技能「${gone.def.name}」留在场上${id === 'tornado' ? '' : '，伤害减半'}，按钮照样能用`;
  }

  // 三元素融合候选（ES-TRI-01）：组合技（两两融合主体 / 合成技能）+ 第三个元素的满级技能 → 终极技，和融合 / 专精共用一格
  triadChoices(out) {
    if (!TRIAD_SWITCH.on) return; // 负责人 12-23：三元素从所有版本拿掉，代码保留（开关在 config/fusions.js）
    const w = this.weapons;
    for (const t of TRIADS) {
      if (this.blockedPairs.has(t.key)) continue;
      for (const [key, host] of w.owned) {
        if (key !== host.id || host.triad || !host.fusion || !t.from.includes(host.fusion.key)) continue;
        const need = t.els.find((el) => !host.fusion.els.includes(el));
        for (const mat of w.owned.values()) {
          if (mat === host || mat.id === w.starter || mat.fused || mat.fusion || mat.locked || mat.spec) continue;
          if (mat.level < w.maxLevel(mat.id) || elementOfSkill(mat.def) !== need) continue;
          const elc = ELEMENTS[need] || MAIN_ELEMENTS[need];
          out.push({
            kind: 'triad', id: key, material: mat.id, triad: t, level: 0, isNew: false,
            name: t.name, desc: t.desc, color: elc.color, icon: elc.name,
            hint: `${host.fusion.name} 吸收 ${mat.def.name}（消耗）· 三元素终极技` + this.affixNote(host, mat, false),
            weight: FUSION_WEIGHT,
          });
        }
      }
    }
  }

  /**
   * 普通专精候选（Codex 单系进化第一稿 docs/art/single-evolution-v1.md）：非起始技能满级、未融合、不是合成技能、没专精过 → 一张专精卡。
   * 和融合共用一个候选位（draft 里和融合卡合成一组，点开后分页挑），确认前列出本局因此放弃的融合配方（forfeits）。
   * @module M02
   * @feature ES-SPEC-01
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 每个技能只能专精一次、消耗一次升级；专精后不再出现在任何融合候选里（主体 / 材料都不行）；起始技能不出专精卡；
   *           apply 时重查资格，不符就不生效；专精状态和融合、觉醒、共鸣分开存进快照，旧快照默认未专精
   * @depends M01/config/specs.js, M02/fusionChoices draft groupFusion, M07/LevelUpScene openSpec, M08/run-save
   * @verify tools/test/check-spec.mjs
   * @evidence pending
   * @completed pending
   */
  specChoices(out) {
    const w = this.weapons;
    const caps = this.caps();
    if (this.specCount() >= caps.specs) return; // D16：专精名额（闯关 1 / 无尽 2，主动算在里面）
    for (const inst of w.owned.values()) {
      if (this.mainLocked(inst) || inst.fused || inst.fusion || inst.locked || inst.spec) continue;
      const cfg = SPECS[inst.id];
      if (!cfg || inst.level < w.maxLevel(inst.id)) continue;
      const elc = ELEMENTS[cfg.el] || MAIN_ELEMENTS[cfg.el];
      const forfeits = this.forfeits(inst);
      if (!this.old) { // 觉醒：甲乙两种都摆出来
        for (const c of [cfg, AWAKEN_B[inst.id]]) {
          if (!c) continue;
          out.push({
            kind: 'spec', id: inst.id, spec: c, level: 0, isNew: false,
            name: `${inst.def.name} · ${c.name}`, desc: c.desc, color: elc.color, icon: elc.name, forfeits,
            capNote: `每个技能只能觉醒一次，两种里选一种。${inst.id === w.starter ? `主动按钮照样能用，伤害再 +${Math.round((ACTIVE_POWER.grown - 1) * 100)}%。` : ''}`,
            hint: (Save.data.specPref === c.key ? '预选方向 · ' : '') + `觉醒名额 ${this.specCount()}/${caps.specs}` + (forfeits.length ? ` · 放弃 ${forfeits.length} 种融合` : ''),
            weight: FUSION_WEIGHT,
          });
        }
        continue;
      }
      // D16：确认页预告名额影响（闯关一项专精 → 其余元素最多还能做几组融合）
      const left = caps.elements - 1, fus = Math.min(caps.fusions, Math.floor(left / 2));
      const capNote = `本局专精名额 ${caps.specs} 项（已用 ${this.specCount()}）。专精后其余 ${left} 种元素最多还能做 ${fus} 组融合${left % 2 ? `，会剩 1 种停在 Lv5` : ''}。`;
      out.push({
        kind: 'spec', id: inst.id, spec: cfg, level: 0, isNew: false,
        name: `${inst.def.name} · ${cfg.name}`, desc: cfg.desc, color: elc.color, icon: elc.name,
        forfeits, capNote,
        hint: (Save.data.specPref === cfg.key ? '预选方向 · ' : '') + `专精名额 ${this.specCount()}/${caps.specs}` + (forfeits.length ? ` · 放弃 ${forfeits.length} 种融合` : ''),
        weight: FUSION_WEIGHT,
      });
      // 主动专精（ES-ACT-01）：和上面的自动专精二选一，每局最多一个主动（D25：起始技能觉醒给的主动也占这个位）
      const act = ACTIVE_SPECS[inst.id];
      const holder = this.activeHolder();
      if (act && holder) out[out.length - 1].hint += ` · 主动「${act.name}」不可选：主动位已被「${holder}」占用`;
      if (act && !holder && caps.actives > 0) {
        out.push({
          kind: 'spec', id: inst.id, spec: act, level: 0, isNew: false,
          name: `${inst.def.name} · ${act.name}`, desc: act.desc, color: elc.color, icon: elc.name,
          forfeits, capNote,
          hint: (Save.data.specPref === act.key ? '预选方向 · ' : '') + `主动 · 与「${cfg.name}」二选一 · 占 1 个专精名额`,
          weight: FUSION_WEIGHT,
        });
      }
    }
  }

  // 本局是否已经有主动（每局最多一个主动位：副技能主动专精，或 D25 起始技能觉醒给的主动）
  hasActive() {
    return !!this.activeHolder();
  }

  // 占着主动位的那个主动的名字（没有返回 null）
  activeHolder() {
    for (const inst of this.weapons.owned.values()) {
      if (inst.spec && inst.spec.active) return inst.spec.name;
      if (inst.activeCfg) return inst.activeCfg.name;
    }
    return null;
  }

  // 专精这个技能后本局再也拿不到的融合配方名（没被屏蔽、另一种元素还能学或已在手上且没融合 / 专精）
  forfeits(inst) {
    const w = this.weapons;
    const el = elementOfSkill(inst.def);
    const starterEl = this.old && w.starter && w.owned.get(w.starter) ? elementOfSkill(w.owned.get(w.starter).def) : null;
    const names = [];
    for (const pair of PAIRS) {
      if (pair.reserved || !pair.els.includes(el) || this.blockedPairs.has(pair.key)) continue;
      const other = pair.els.find((x) => x !== el);
      if (!other || other === starterEl || w.consumed.has(other)) continue;
      let blocked = false;
      for (const o of w.owned.values()) {
        if (o === inst || elementOfSkill(o.def) !== other) continue;
        if (o.fused || o.fusion || o.locked || o.spec) blocked = true;
      }
      if (!blocked) names.push(pair.name);
    }
    return names;
  }

  // 确认专精：重查资格后才写入（返回是否生效）
  applySpec(choice) {
    const valid = [];
    this.specChoices(valid);
    const match = valid.find((c) => c.id === choice.id && (!choice.spec || c.spec === choice.spec));
    const inst = match && this.weapons.owned.get(choice.id);
    if (!inst || !inst.specWith(match.spec)) return false;
    this.note('spec', `觉醒 ${match.name}`);
    if (match.spec.active && this.onActive) this.onActive(match.spec); // GameScene：首次学会主动 → 教学
    return true;
  }

  /**
   * 技能词缀候选：满级、还没有词缀的技能（起始 / 融合 / 合成 / 三元素都算），每个词缀一张卡，进普通随机池。
   * @module M02
   * @feature ES-AFFIX-01
   * @owner Claude（主要开发者，直接推 main；规则 / 数值 Codex）
   * @status REVIEW
   * @contract 每个技能最多 SKILL_AFFIX.perSkill 个词缀；not 列表里的技能不出该词缀；apply 时重查资格；词缀进快照，融合 / 三元素后保留在主体上
   * @depends M01/config/affixes.js SKILL_AFFIXES, M03/WeaponBase.setAffix, M03/WeaponManager.update, M08/run-save
   * @verify tools/test/check-skill-affix.mjs
   * @evidence pending
   * @completed pending
   */
  affixChoices(out) {
    const w = this.weapons;
    const ids = Object.keys(SKILL_AFFIXES);
    for (const [key, inst] of w.owned) {
      if (key !== inst.id || inst.affix || inst.level < w.maxLevel(inst.id)) continue;
      const fit = ids.filter((a) => WeaponBase.affixFits(inst.id, a));
      const name = this.skillName(inst);
      for (const a of fit) {
        const af = SKILL_AFFIXES[a];
        out.push({
          kind: 'affix', id: key, affix: a, level: 0, isNew: false,
          name: `${name} · ${af.name}`, desc: `${af.name}：这个技能${inst.affixDesc(a)}`, color: inst.palette.color, icon: af.icon,
          hint: `技能词缀 · 每个技能限 ${SKILL_AFFIX.perSkill} 个`,
          weight: SKILL_AFFIX.weight / fit.length,
        });
      }
    }
  }

  // 成品成长（T-116 试验，config/growth.js）：五种融合成品各出两张，偏哪个来源元素；长满 GROW_MAX 次就没了
  growChoices(out) {
    if (!Trials.on(this.run, 'grow')) return;
    for (const [key, inst] of this.weapons.owned) {
      const list = inst.growths;
      if (!list || inst.grown.length >= GROW_MAX) continue;
      for (const g of list) {
        const e = ELEMENTS[g.el] || MAIN_ELEMENTS[g.el], had = inst.grown.filter((x) => x === g.el).length;
        out.push({
          kind: 'grow', id: key, el: g.el, level: inst.grown.length + 1, isNew: false,
          name: `${inst.fusion ? inst.fusion.name : inst.spec.name} · ${g.name}`, desc: g.desc + (had ? `（已经选过 ${had} 次，叠加）` : ''), color: e.color, icon: e.name,
          hint: `${list.length > 1 ? `偏${e.name} · ` : ''}还能长 ${GROW_MAX - inst.grown.length} 次`, weight: CHOICE_WEIGHTS.weaponUpgrade / list.length, // 觉醒深化和融合成长抽到的机会一样
        });
      }
    }
  }

  // 成长每次是「两边选一边」：抽到一张就把另一边也摆上来（顶掉一张被动 / 新技能 / 词缀，没有就算了）；两件成品都抽到时只留先出的那件
  pairGrow(picked, out) {
    const first = picked.find((c) => c.kind === 'grow');
    if (!first) return;
    for (let i = picked.length - 1; i >= 0; i--) if (picked[i].kind === 'grow' && picked[i].id !== first.id && !picked[i].lockedCard) picked.splice(i, 1);
    const other = out.find((c) => c.kind === 'grow' && c.id === first.id && !picked.some((p) => p.kind === 'grow' && p.id === c.id && p.el === c.el));
    if (!other) return;
    if (picked.length < 3) { picked.push(other); return; }
    const easy = (c) => !c.lockedCard && (c.kind === 'passive' || c.kind === 'affix' || (c.kind === 'weapon' && c.isNew));
    for (let i = picked.length - 1; i >= 0; i--) if (easy(picked[i])) { picked[i] = other; return; }
  }

  // 融合 / 三元素卡上提示词缀去留（Codex 12-21）：主体原地升级保留词缀；材料、合成新技能时两边的词缀都会消失
  affixNote(host, mat, result) {
    const stays = !this.old && (host.id === this.weapons.starter ? host : mat.id === this.weapons.starter ? mat : null); // 主角技能留在场上，词缀跟着它
    const n = (i) => i.affix && !(i === stays && (result || i === mat)) ? `「${i.affix.name}」` : '';
    if (result) return n(host) || n(mat) ? ` · 词缀${n(host)}${n(mat)}会消失` : '';
    return (host.affix ? ` · 保留词缀${n(host)}` : '') + (n(mat) ? ` · 材料词缀${n(mat)}会消失` : '');
  }

  // 卡片 / 构筑路径上的技能名：三元素 > 组合技 > 技能本名
  skillName(inst) {
    return inst.triad ? inst.triad.name : inst.fusion ? inst.fusion.name : inst.def.name;
  }

  // 选项结构：{ kind: 'weapon'|'passive'|'fusion'|'heal', id, material?, fusion?, level, isNew, name, desc, color, icon, weight, hint? }
  choices(n = 3) {
    this.sanitizeBanned();
    const all = this.candidates();
    const out = all.filter((c) => !this.banned.has(UpgradeSystem.keyOf(c)));
    const learning = this.learningCount();
    let picked = n === 3 ? this.draft(out, learning) : weightedSample(out, n);
    // 锁定的卡：还有效就一定出现（顶掉最后一张普通卡，不顶觉醒 / 融合）
    const locked = this.lockKey && out.find((c) => UpgradeSystem.keyOf(c) === this.lockKey);
    if (this.lockKey && !locked) { this.lockKey = null; this.lockShown = false; } // 满级了 / 名额满了：锁定作废
    if (locked) {
      const card = { ...locked, lockedCard: true };
      const i = picked.findIndex((c) => UpgradeSystem.keyOf(c) === this.lockKey);
      if (i >= 0) picked[i] = card;
      else {
        let j = -1;
        for (let k = picked.length - 1; k >= 0; k--) if (UpgradeSystem.keyOf(picked[k])) { j = k; break; }
        if (j >= 0) picked[j] = card;
        else if (picked.length < n) picked.push(card);
      }
      this.lockShown = true;
    }
    this.oneAffix(picked, out);
    if (n === 3) this.pairGrow(picked, out);
    if (n === 3 && this.choiceCount < 3) UpgradeSystem.trim(picked, this.choiceCount);
    if (n === 3) this.guardStarved(picked, out, this.choiceCount); // T-080：裁完再保底，计数按最终展示的卡
    if (picked.length === 0) {
      picked.push(this.healCard());
      this.notePotionOnly(all, out);
    }
    return picked;
  }

  // 能学的都学完了，升级卡只剩药水（ES-POTION-01：这时升级存成技能点，不弹窗）
  // quiet：只看一眼，不写 T-079 的日志（存着技能点时每秒看一次）
  onlyPotions(quiet = false) {
    this.sanitizeBanned();
    const all = this.candidates();
    if (all.some((c) => !this.banned.has(UpgradeSystem.keyOf(c)))) return false;
    if (!quiet) this.notePotionOnly(all, []);
    return true;
  }

  // T-079：只给药水、手里却有没满级的技能 → 测试版把当时的状态记进存档（Save.data.draftLog，最近 5 条），下次能定位
  notePotionOnly(all, out) {
    const w = this.weapons;
    const owned = [...w.owned].map(([k, i]) => ({ key: k, id: i.id, lv: i.level, max: w.maxLevel(i.id), locked: !!i.locked, fused: i.fused || undefined }));
    if (!owned.some((o) => o.lv < o.max)) return;
    const rec = {
      at: Date.now(), seed: this.run ? this.run.seed : null, t: this.run ? Math.round(this.run.time) : 0, round: this.history.length, starter: w.starter,
      owned, consumed: [...w.consumed], banned: [...this.banned], lockKey: this.lockKey,
      all: all.map((c) => UpgradeSystem.keyOf(c) || c.kind), out: out.map((c) => UpgradeSystem.keyOf(c) || c.kind),
    };
    this.potionLog = (this.potionLog || []).concat(rec).slice(-5);
    if (!DEBUG_PANEL) return;
    console.warn('[draft] potion-only with unmaxed skills', JSON.stringify(rec));
    Save.data.draftLog = (Save.data.draftLog || []).concat(rec).slice(-5);
    Save.markDirty();
  }

  // 技能词缀（ES-AFFIX-01，Codex 12-21）：每屏最多一张词缀卡，多的换成别的普通卡（没有就去掉），给没满级的技能留升级机会
  oneAffix(picked, out) {
    let seen = picked.some((c) => c.kind === 'affix' && c.lockedCard); // 锁定的词缀卡算那一张、不换
    for (let i = 0; i < picked.length; i++) {
      if (picked[i].kind !== 'affix' || picked[i].lockedCard) continue;
      if (!seen) { seen = true; continue; }
      const shown = new Set(picked.map((c) => UpgradeSystem.keyOf(c)).filter(Boolean));
      const [rep] = weightedSample(out.filter((c) => c.kind !== 'affix' && UpgradeSystem.keyOf(c) && !shown.has(UpgradeSystem.keyOf(c))), 1);
      if (rep) picked[i] = rep;
      else picked.splice(i--, 1);
    }
  }

  // 灾变「窄选」（ES-DIFF-01）：去掉多出来的卡。先去被动 / 新技能，再去药水，再去技能升级；觉醒、融合 / 专精、锁定卡最后才动
  static trim(picked, count) {
    const rank = (c) => (c.lockedCard ? 9 : c.kind === 'awaken' || c.kind === 'fusion' || c.kind === 'spec' || c.kind === 'triad' ? 8
      : (c.kind === 'weapon' && !c.isNew) || c.kind === 'affix' || c.kind === 'grow' ? 3 : c.kind === 'heal' ? 2 : 1);
    while (picked.length > count) {
      let j = 0;
      for (let k = 1; k < picked.length; k++) if (rank(picked[k]) <= rank(picked[j])) j = k;
      picked.splice(j, 1);
    }
  }

  // 保底：已学没满的技能连续 DRAFT_STARVE 次没出现 → 塞进它的升级卡（放逐过的不在 out 里，不会被塞回来）
  // limit：这一屏几张（窄选 2）。T-080：在裁卡之后调用，裁掉的不算出现；计数只按最终展示的卡更新
  guardStarved(picked, out, limit = 3) {
    const unseen = this.unseen || (this.unseen = {});
    const shownIds = () => new Set(picked.filter((c) => c.kind === 'weapon').map((c) => c.id));
    let shown = shownIds();
    let pick = null, best = 0;
    for (const c of out) {
      if (c.kind !== 'weapon' || c.isNew || shown.has(c.id)) continue;
      const u = (unseen[c.id] || 0) + 1;
      if (u >= DRAFT_STARVE && u > best) { pick = c; best = u; }
    }
    if (pick) {
      // 有空位就补；否则顶最后一张被动 / 新技能 / 词缀卡，再没有就顶别的技能升级卡，
      // 都没有（两格都是觉醒 / 融合这类特殊卡）就顶最后一张特殊卡，特殊卡下轮还会出（轮换，不能永久占满）；锁定卡不动
      const free = (c) => !c.lockedCard;
      const normal = (c) => UpgradeSystem.keyOf(c) && free(c);
      let j = picked.length < limit ? picked.length : -1;
      for (let k = picked.length - 1; k >= 0 && j < 0; k--) if (normal(picked[k]) && !(picked[k].kind === 'weapon' && !picked[k].isNew)) j = k;
      for (let k = picked.length - 1; k >= 0 && j < 0; k--) if (normal(picked[k])) j = k;
      for (let k = picked.length - 1; k >= 0 && j < 0; k--) if (free(picked[k]) && picked[k].kind !== 'heal') j = k;
      if (j >= 0) picked[j] = pick;
    }
    shown = shownIds();
    for (const c of out) if (c.kind === 'weapon' && !c.isNew) unseen[c.id] = shown.has(c.id) ? 0 : (unseen[c.id] || 0) + 1;
  }


  // 全部候选（未经放逐过滤、未抽样）
  candidates() {
    const out = [];
    const w = this.weapons;
    this.fusionChoices(out);
    this.triadChoices(out);
    this.specChoices(out);
    this.awakenChoice(out);
    this.affixChoices(out);
    this.growChoices(out);
    const learning = this.learningCount();
    const newScale = learning >= 4 ? 0.25 : learning === 3 ? 0.55 : learning === 0 ? 1.2 : 1;
    const caps = this.caps();
    const full = this.usedSlots() >= caps.elements || this.activeSlots() >= caps.slots; // D16：累计元素 / 在场位（旧 MAX_SKILLS 6）

    for (const id of w.availableIds()) {
      const def = WEAPONS[id];
      const lv = w.levelOf(id);
      // 新元素技能：名额满了不再刷出；被融合吸收的元素不再刷出（光 / 暗也是普通元素，可以学）
      if (lv === 0 && (full || w.consumed.has(elementOfSkill(def)))) continue;
      if (lv >= w.maxLevel(id)) continue;
      out.push({
        kind: 'weapon', id, level: lv + 1, isNew: lv === 0,
        name: def.name, desc: lv === 0 ? def.desc : (def.pureLevels || def.levels)[lv].desc,
        color: def.element ? ELEMENTS[def.element].color : MAIN_ELEMENTS[def.mainElement].color, icon: def.icon,
        hint: lv === 0 ? this.newSkillHint(id) : null,
        weight: (lv === 0 ? CHOICE_WEIGHTS.weaponNew * newScale : CHOICE_WEIGHTS.weaponUpgrade) * Runes.card(elementOfSkill(def)), // 元素核心「更容易抽到」
      });
    }

    for (const [id, def] of Object.entries(PASSIVES)) {
      const lv = this.passives.get(id) || 0;
      if (id === 'multicast' && !this.hasMulticastTarget(lv + 1)) continue;
      if (id === 'haste' && !this.hasHasteTarget()) continue;
      if (id === 'magnet' && this.autoPickup) continue;
      if (lv >= PASSIVE_MAX_LEVEL) continue;
      out.push({
        kind: 'passive', id, level: lv + 1, isNew: lv === 0,
        name: def.name, desc: def.levelDesc(lv + 1),
        color: def.color, icon: def.name[0],
        weight: lv === 0 ? CHOICE_WEIGHTS.passiveNew : CHOICE_WEIGHTS.passiveUpgrade,
      });
    }
    return out;
  }

  /** @module M02 @feature ES-DRAFT-01.a @owner Codex @status REVIEW
   * @contract 普通三选一按类别保留成长机会。融合共用一个名额，满级可直接选，仍消耗一次升级。
   * @verify tools/test/check-draft.mjs
   */
  draft(out, learning) {
    const picked = [];
    const pairs = out.filter(c => c.kind === 'fusion' || c.kind === 'spec' || c.kind === 'triad'); // 融合、三元素和专精共用一个候选位（ES-SPEC-01 / ES-TRI-01）
    const pref = Save.data.specPref;
    if (pref) pairs.sort((a, b) => (b.kind === 'spec' && b.spec.key === pref ? 1 : 0) - (a.kind === 'spec' && a.spec.key === pref ? 1 : 0)); // D16 预选置顶（稳定排序）
    const awake = out.find(c => c.kind === 'awaken');
    const pool = out.filter(c => c.kind !== 'fusion' && c.kind !== 'spec' && c.kind !== 'triad' && c.kind !== 'awaken');
    const take = (filter) => {
      const [card] = weightedSample(pool.filter(filter), 1);
      if (card) picked.push(...pool.splice(pool.indexOf(card), 1));
    };
    if (awake) picked.push(awake);
    if (pairs.length) picked.push(this.groupFusion(pairs));
    // 同时有两个里程碑时，最后一位仍允许被动或新元素，避免强制融合。
    if (learning >= 2 && picked.length < 2) take(c => c.kind === 'weapon' && !c.isNew);
    if (!learning && !picked.length) take(c => c.kind === 'weapon');
    picked.push(...weightedSample(pool, 3 - picked.length));
    for (let i = picked.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [picked[i], picked[j]] = [picked[j], picked[i]];
    }
    return picked;
  }

  // 融合 / 专精候选合成一张卡（点开后分页挑一组）
  groupFusion(pairs) {
    const [first] = pairs;
    const specs = pairs.filter(p => p.kind === 'spec').length;
    const fus = pairs.length - specs;
    const title = !fus ? '选择觉醒' : specs ? '融合 / 觉醒' : '选择融合';
    const tail = !fus ? specs + ' 种觉醒' : specs ? fus + ' 种融合 · ' + specs + ' 种觉醒' : pairs.length + ' 种搭配';
    return { ...first, pairs, icon: pairs.length > 1 ? (fus ? '融' : '觉') : first.icon, name: pairs.length === 1 ? first.name : title,
      desc: pairs.length === 1 ? first.desc : pairs.map(p => p.kind === 'spec' ? p.spec.name : p.name).join(' · '),
      hint: pairs.length === 1 ? (first.kind === 'spec' ? '查看放弃的配方并确认' : '查看材料并确认') : '共 ' + tail + ' · 自选一组' };
  }

  /**
   * 本局屏蔽一个融合配方（Codex 第四轮评审 docs/art/element-review-04.md）：这一局任何选牌入口都不再出现这组配方，
   * 两种材料照样能学、能和别的元素融合；只补被屏蔽的那一格（融合组里还有别的配方就只去掉这一组）。不限次数、不消耗升级。
   * @module M02
   * @feature ES-DRAFT-03
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 按 pair.key（两个元素 id 排序）屏蔽，和宿主方向、卡片实例无关；刷新 / 锁定 / 续局都生效；可在本次选牌结束前撤销；下一局清空
   * @depends M02/fusionChoices draft, M07/LevelUpScene, M08/run-save
   * @verify tools/test/check-ban.mjs
   * @evidence pending
   * @completed pending
   */
  blockPair(pair, list) {
    if (!pair || !pair.key) return null;
    this.blockedPairs.add(pair.key);
    const out = list.slice();
    const idx = out.findIndex((c) => c.pairs && c.pairs.some((p) => p.fusion === pair));
    if (idx < 0) return out;
    const rest = out[idx].pairs.filter((p) => p.fusion !== pair);
    if (rest.length) out[idx] = this.groupFusion(rest);
    else {
      const shown = new Set(out.map((c) => UpgradeSystem.keyOf(c)).filter(Boolean));
      const pool = this.candidates().filter((c) => {
        const k = UpgradeSystem.keyOf(c);
        return k && !shown.has(k) && !this.banned.has(k);
      });
      const [rep] = weightedSample(pool, 1);
      out[idx] = rep || this.healCard();
    }
    return out;
  }

  unblockPair(key) {
    this.blockedPairs.delete(key);
  }

  /**
   * 手上有没有吃冷却的技能（大纲第 6 章：对当前构筑完全无效的选项不占稀缺卡位）。一个都没有就不发「咏唱加速」，学了别的技能马上又会出现。
   * @module M02
   * @feature ES-DRAFT-06
   * @owner Claude
   * @status REVIEW
   * @contract 只影响「咏唱加速」出不出现；已经拿到的等级照旧算
   * @depends weapons/weapon-base.js usesCooldown
   * @verify tools/test/check-haste-card.mjs
   * @evidence pending
   * @completed pending
   */
  hasHasteTarget() {
    for (const inst of this.weapons.live()) if (inst.usesCooldown) return true;
    return false;
  }

  hasMulticastTarget(level) {
    for (const inst of this.weapons.live()) {
      if (inst.id === 'chain' || inst.id === 'nova') return true;
      if (inst.id === 'orbit' && (level % 2 === 0 ||
          inst.stats.count + inst.mod('countAdd', 0) + this.player.stats.projectileBonus < 10)) return true;
      if (inst.id === 'tornado' && (level % 2 === 0 ||
          (level === 1 && inst.stats.count + inst.mod('countAdd', 0) < inst.def.maxPerCast))) return true;
      if (inst.id === 'meteor' && (level % 2 === 0 || (level === 1 && !inst.mod('countOverride', 0)))) return true;
    }
    return false;
  }

  apply(choice) {
    // 这一轮结束：锁定的卡已经出现过 → 清掉（这一轮刚锁的留到下一轮）
    if (this.lockShown) { this.lockKey = null; this.lockShown = false; }
    if (choice.kind !== 'awaken' && choice.kind !== 'spec') this.note(choice.kind, choice.kind === 'fusion' ? choice.fusion.name : choice.kind === 'weapon' || choice.kind === 'passive' ? `${choice.name}${choice.isNew ? '' : ' Lv' + choice.level}` : choice.name);
    if (choice.kind === 'skip') {
      // D17：每局前 skipPaidMax 次给金币，之后仍可跳过（不给钱）
      const paid = this.run ? (this.run.skipPaid || 0) : 0;
      if (paid >= (DRAFT_TOOLS.skipPaidMax ?? Infinity) || (this.run && this.run.trial)) return;
      const g = DRAFT_TOOLS.skipGold;
      if (this.run) { this.run.gold += g; this.run.skipPaid = paid + 1; }
      Save.addGold(g);
      return;
    }
    if (choice.kind === 'weapon') {
      this.weapons.add(choice.id);
      if (this.extraMods) this.recalcPlayer(); // 名额变了（孤独王冠）
    } else if (choice.kind === 'fusion') {
      const valid = [];
      this.fusionChoices(valid);
      const match = valid.find(c => c.id === choice.id && c.material === choice.material && c.fusion === choice.fusion);
      if (!match) return false;
      this.weapons.fuse(match.id, match.material, match.fusion);
      if (this.extraMods) this.recalcPlayer();
    } else if (choice.kind === 'triad') {
      // 三元素融合（ES-TRI-01）：确认时重查资格
      const valid = [];
      this.triadChoices(valid);
      const match = valid.find(c => c.id === choice.id && c.material === choice.material && c.triad === choice.triad);
      if (!match || !this.weapons.triFuse(match.id, match.material, match.triad)) return false;
      if (this.extraMods) this.recalcPlayer();
    } else if (choice.kind === 'affix') {
      // 技能词缀（ES-AFFIX-01）：确认时重查资格
      const valid = [];
      this.affixChoices(valid);
      const match = valid.find(c => c.id === choice.id && c.affix === choice.affix);
      const inst = match && this.weapons.owned.get(match.id);
      if (!inst || !inst.setAffix(match.affix)) return false;
    } else if (choice.kind === 'grow') {
      const inst = Trials.on(this.run, 'grow') && this.weapons.owned.get(choice.id); // 确认时重查资格
      if (!inst || !inst.growWith(choice.el)) return false;
    } else if (choice.kind === 'awaken') {
      return this.applyAwaken(choice);
    } else if (choice.kind === 'spec') {
      return this.applySpec(choice);
    } else if (choice.kind === 'passive') {
      this.passives.set(choice.id, (this.passives.get(choice.id) || 0) + 1);
      this.recalcPlayer();
    } else if (choice.kind === 'heal') {
      this.player.heal(this.player.stats.maxHp * HEAL_FALLBACK);
    }
  }

  // 构筑路径记一笔（遗物、觉醒也走这里）
  note(kind, name) {
    this.history.push({ t: Math.round(this.run ? this.run.time : 0), kind, name });
    if (this.history.length > 80) this.history.shift();
    if (this.onNote) this.onNote(kind);
  }

  // 主角属性从哪几处来，按先后排：[名字, 修正函数们]（「伤害怎么来的」也照这份一处一处算，ES-NUM-03）
  modGroups() {
    return [
      ['天赋', this.baseMods], ['角色', this.charMods ? this.charMods() : []],
      ['被动', [...this.passives].map(([id, lv]) => (s) => PASSIVES[id].apply(s, lv))],
      ['遗物', this.extraMods ? this.extraMods() : []],
      ['诅咒', this.curseMods ? this.curseMods() : []], // 随机事件的诅咒（ES-EVENT-01，systems/encounters.js）
      ['核心', this.runeMods ? this.runeMods() : []], // 元素核心：学会这个元素以后的生命、减伤、移速、经验（ES-RUNE-01）
      ['技能点', this.potionMods ? this.potionMods() : []], // 用技能点换的基础属性（ES-POTION-01，systems/potions.js）
    ];
  }

  recalcPlayer() {
    this.player.recalc(this.modGroups().flatMap(([, mods]) => mods));
  }
}
