/**
 * 训练场（负责人 2026-12-24：「加一个训练模式，就是开局就刷大量血厚怪，并且主角无敌没有经验，就用来测试技能效果」）。
 *   怪：一开局就铺满画面，死一只从屏幕边补一只；种类、只数、血量都固定（config/training.js），前后两次好比较。
 *   主角：碰撞和子弹都不掉血（岩盾、霜甲照样挡，看得到效果）。没有经验、金币、道具、精英、首领、随机事件，时间不限。
 *   技能：进来先打开技能面板（scenes/DebugScene.js）挑，关掉开打，点右上角「技」随时再换；一开始身上没有技能，选什么就只有什么。
 *   天赋、研修、角色照自己的存档算，和正式打一样；关卡的元素环境不算（伤害数字就是技能自己的）。
 * 建在训练场试用（trial，D17）之上：不扣能量、不发奖励、不写进度、不动「继续上一局」。规则都在这个文件里，GameScene 只负责建它。
 * @module M12
 * @feature ES-TRAIN-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 不改任何技能的效果和数值；不写存档（金币 / 晶核 / 碎片 / 能量 / 成绩 / 图鉴 / 续局快照都不变）
 * @depends scenes/GameScene（trial）, systems/spawner.ringPoint, entities/player.immortal, scenes/DebugScene
 * @verify tools/test/check-training.mjs
 * @evidence pending
 * @completed pending
 */
import { TRAINING } from '../config/training.js';
import { ENEMIES } from '../config/enemies.js';
import { PULL } from '../config/pull.js';
import { WEAPONS } from '../config/weapons.js';
import { REGISTRY } from '../weapons/weapon-manager.js';
import { pairByKey, elementOfSkill } from '../config/fusions.js';
import { SPECS, specDef } from '../config/specs.js';

const TURN = Math.PI * (3 - Math.sqrt(5)); // 黄金角：一圈圈铺开不扎堆
const STEP = 0.5;                          // 每秒伤害多久记一次（秒）

export class Training {
  constructor(gs, kit = null) {
    this.gs = gs;
    this.kit = kit;     // { main, els, goals }：进来就带着（图鉴「借去训练场」）；没有 = 先打开技能面板
    this.seals = new Set(); // 借来试的刻印（T-127）
    this.asked = false; // 开局的技能面板弹过没有
    this.marks = [];    // 最近几秒的总伤害（每 STEP 秒一笔）
    this.markT = 0;
    this.dps = 0;       // 每秒伤害（HUD 读）
    this.foe = 0;       // 现在是第几批敌人（TRAINING.foes）
    const off = () => {};
    gs.spawner.update = () => this.fill();
    gs.bosses.update = off;
    gs.xp.drop = off;
    gs.coins.drop = off;
    gs.pickups.update = off;
    gs.pickups.dropChest = off;
    gs.combat.elementBias = null;
    gs.player.immortal = true;
    for (const inst of gs.weapons.owned.values()) inst.destroy();
    gs.weapons.owned.clear();
    gs.weapons.starter = null;
    gs.weapons.kept = null;
    const law = PULL.law, poison = WEAPONS.trail.pure, stack = poison.stack; // 技能面板里能换暗的吸力、毒沼的叠加规则，只在训练场里算数
    gs.events.once('shutdown', () => { PULL.law = law; poison.stack = stack; });
    this.fill(true);
  }

  // 现在这一批：{ name, crowd, hp, elite }；第一批没写的用原来那群
  get set() { return { crowd: TRAINING.crowd, hp: TRAINING.hp, ...TRAINING.foes[this.foe] }; }

  /**
   * 换下一批敌人（大纲第 13 章「训练场随时验证一个问题，暂停、换敌、重播，不产生经济奖励」）
   * @module M12
   * @feature ES-TRAIN-02
   * @owner Claude（设计 Codex 第 13 章）
   * @status REVIEW
   * @contract 只换训练场里的怪，技能、按钮不动；每秒伤害从头算；进来总是「混合」；这里的怪打死什么都不给
   * @depends config/training.js foes, M05/enemy-manager, M05/bosses.makeElite
   * @verify tools/test/check-train-foes.mjs
   * @evidence pending
   * @completed pending
   */
  nextFoes() {
    const { gs } = this;
    this.foe = (this.foe + 1) % TRAINING.foes.length;
    gs.enemies.releaseAll();
    this.marks = [];
    this.markT = 0;
    this.dps = 0;
    this.fill(true);
  }

  place(id, pt, set) {
    const { enemies, bosses } = this.gs;
    const e = set.elite ? bosses.makeElite(id, pt, []) : enemies.spawn(id, pt.x, pt.y, set.hp / ENEMIES[id].hp);
    if (!e) return null;
    if (set.elite) e.maxHp = e.hp = set.hp;
    e.free = true; // 打死什么都不给
    return e;
  }

  // 每种少几只补几只。first：开局，直接铺在画面里
  fill(first = false) {
    const { enemies, spawner, player } = this.gs, set = this.set, total = set.crowd.reduce((n, [, k]) => n + k, 0);
    const have = {};
    for (const e of enemies.list) if (!e.dead) have[e.typeId] = (have[e.typeId] || 0) + 1;
    const lack = set.crowd.map(([id, n]) => [id, n - (have[id] || 0)]);
    let i = 0;
    // 几种怪轮着放，别一种堆在一边
    for (let more = true; more;) {
      more = false;
      for (const c of lack) {
        if (c[1] <= 0) continue;
        c[1]--;
        more = true;
        const pt = first ? this.spot(i++, player, total) : spawner.ringPoint();
        if (!this.place(c[0], pt, set)) return;
      }
    }
  }

  // 照一套构筑装上：成品直接做好，剩下的元素给满级的普通技能，按钮给主角技能。全是借的，出去就没了
  wear({ main, els = [], goals = [] }) {
    const { weapons: w, actives } = this.gs, used = new Set();
    const make = (id) => { const inst = new REGISTRY[id](w.ctx); inst.level = w.maxLevel(id); return inst; };
    for (const g of goals) {
      if (g.k === 'fusion') {
        const p = pairByKey(g.id);
        if (!p || p.reserved) continue;
        const inst = make(p.result || p.host);
        if (p.result) inst.fusion = p; else inst.fuse(p.els.find((e) => e !== elementOfSkill(WEAPONS[p.host])), p);
        inst.locked = true;
        w.owned.set(p.result || `pair:${p.key}`, inst); // 键和技能面板（DebugScene pairKey）一样，面板里能接着拿掉
        p.els.forEach((el) => used.add(el));
      } else {
        const c = specDef(g.id), id = g.id.split('.')[0];
        if (!c || !REGISTRY[id]) continue;
        const inst = make(id);
        inst.specWith(c);
        w.owned.set(id, inst);
        used.add(elementOfSkill(WEAPONS[id]));
      }
    }
    for (const id of Object.keys(SPECS)) {
      const el = elementOfSkill(WEAPONS[id]);
      if (els.includes(el) && !used.has(el) && !w.owned.has(id)) w.owned.set(id, make(id));
    }
    if (main) { actives.setMain(main); actives.cd = 0; }
  }

  spot(i, p, total) {
    const { near, far } = TRAINING, k = Math.sqrt((i + 0.5) / total), a = i * TURN;
    return { x: p.x + Math.cos(a) * (near.x + (far.x - near.x) * k), y: p.y + Math.sin(a) * (near.y + (far.y - near.y) * k) };
  }

  update(dt) {
    const gs = this.gs;
    if (!this.asked && this.kit) { this.asked = true; this.wear(this.kit); }
    if (!this.asked) {
      const hud = gs.scene.get('Hud');
      if (hud && hud.sys.isActive() && hud.gs === gs) {
        this.asked = true;
        hud.openDebug();
      }
    }
    this.markT -= dt;
    if (this.markT > 0) return;
    this.markT += STEP;
    let sum = 0;
    for (const s of gs.combat.ledger.src.values()) sum += s.eff;
    this.marks.push(sum);
    if (this.marks.length > TRAINING.dpsWindow / STEP + 1) this.marks.shift();
    const n = this.marks.length - 1;
    this.dps = n > 0 ? (sum - this.marks[0]) / (n * STEP) : 0;
  }
}
