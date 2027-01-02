// 主场景：只负责创建各系统，并在每帧按固定顺序调用它们。具体逻辑都在 systems/ 等模块里。
import { ActiveSkills } from '../systems/actives.js';
import { Potions } from '../systems/potions.js';
import { GAME_WIDTH, GAME_HEIGHT, DEPTH, LIMITS, SPATIAL_CELL } from '../config/game.js';
import { stageAt, starsOf } from '../config/stages.js';
import { groundFor } from '../config/world-art.js';
import { stageMods } from '../config/enemies.js';
import { Behaviors } from '../systems/behaviors.js';
import { snapshot, restore } from '../systems/run-save.js';
import { unlockedMains } from '../config/mains.js';
import { WEAPONS } from '../config/weapons.js';
import { SpatialGrid } from '../core/spatial-grid.js';
import { Player } from '../entities/player.js';
import { InputController } from '../systems/input.js';
import { EnemyManager } from '../systems/enemy-manager.js';
import { Spawner } from '../systems/spawner.js';
import { Combat } from '../systems/combat.js';
import { WeaponManager } from '../weapons/weapon-manager.js';
import { ElementArt } from '../systems/element-art.js';
import { XpSystem } from '../systems/xp.js';
import { UpgradeSystem } from '../systems/upgrades.js';
import { PickupSystem } from '../systems/pickups.js';
import { BossDirector } from '../systems/bosses.js';
import { CoinSystem } from '../systems/coins.js';
import { RelicSystem } from '../systems/relics.js';
import { ResonanceSystem } from '../systems/resonance.js';
import { Ward } from '../systems/ward.js';
import { CodexTracker } from '../systems/codex.js';
import { QuestTracker } from '../systems/quests.js';
import { Research } from '../systems/research.js';
import { Talents } from '../systems/talents.js';
import { heroTex } from '../systems/hero-art.js';
import { CharacterSystem } from '../systems/character.js';
import { equippedChar } from '../config/characters.js';
import { PerfMonitor } from '../systems/perf.js';
import { ENDLESS, FIRSTS, TIER_EVERY } from '../config/endless.js';
import * as EndlessRewards from '../systems/endless-rewards.js';
import { EndlessPressure } from '../systems/endless-pressure.js';
import { EndlessShift } from '../systems/endless-shift.js';
import { FirstTips } from '../systems/first-tips.js';
import { Sweep } from '../systems/sweep.js';
import { Training } from '../systems/training.js';
import { Energy } from '../systems/energy.js';
import { ENERGY } from '../config/energy.js';
import { EliteAffixes } from '../systems/affixes.js';
import { DEBUG_PANEL } from '../config/game.js';
import { RELIC_SLOTS } from '../config/relics.js';
import { Save } from '../systems/save.js';
import { GOLD, CLEAR, REVIVE } from '../config/economy.js';
import { HEX } from '../config/palette.js';
import { rand, fxRand, Rng, newSeed } from '../core/rng.js';
import { METAL } from '../config/elements.js';
import { calamityOf } from '../config/calamity.js';
import { Encounters } from '../systems/encounters.js';
import { Lab } from '../systems/lab.js';
import { Daily } from '../systems/daily.js';
import { Weekly } from '../systems/weekly.js';
import { Nightmare, NightRun } from '../systems/nightmare.js';
import { Links } from '../systems/links.js';
import { MapNotes } from '../systems/map-notes.js';
import { Kin } from '../systems/kin.js';
import { Foes } from '../systems/foes.js';
import { FeatRun } from '../systems/feats.js';
import { WEEKLY } from '../config/weekly.js';
import { studyFair } from '../config/study.js';
import { INTEL, TIDE, applyIntel, applyTide, intelFor } from '../config/intel.js';
import { MAIN_RULES } from '../config/actives.js';
import { Regalia } from '../systems/regalia.js';
import { Book } from '../systems/book.js';
import { Trials } from '../systems/trials.js';
import { Clarity } from '../systems/clarity.js';
import { Land } from '../systems/land.js';
import { CampaignDomain } from '../systems/campaign-domain.js';
import { Storm } from '../systems/storm.js';
import { Quiz } from '../systems/quiz.js';
import { Realm, RealmRun } from '../systems/realm.js';
import { REALMS } from '../config/realms.js';
import { Replay } from '../systems/replay.js';
import { Fall } from '../systems/fall.js';
import { QUIZ } from '../config/quiz.js';
import { bestPart, whyDown } from '../systems/explain.js';
import { Atlas } from '../systems/atlas.js';
import { Farm, ShardDrops } from '../systems/farm.js';
import { Runes } from '../systems/runes.js';

const GAME_OVER_DELAY = 700; // 死亡后多久弹出结算（毫秒）
const SNAP_EVERY = 5;        // 每隔多少秒（游戏时间）给进行中的一局拍快照（继续游戏用）

export class GameScene extends Phaser.Scene {
  constructor() {
    super('Game');
  }

  // data：{ main 主武器 id（laser / voidorb），stage 第几关，resume 进行中一局的快照（主菜单"继续"传入）}
  init(data) {
    this.resumeSnap = (data && data.resume) || null;
    this.mainWeapon = this.resumeSnap?.main || (data && data.main) || 'laser';
    this.stageN = this.resumeSnap?.stage || (data && data.stage) || 1;
    this.seedArg = data && Number.isFinite(data.seed) ? data.seed >>> 0 : null; // 指定种子（每日挑战 / 测试复现）
    this.charArg = this.resumeSnap?.character || (data && data.character) || null; // 角色（ES-CHAR-01；不传 = 存档里选的）
    this.trainArg = !this.resumeSnap && !!(data && data.training); // 训练场（ES-TRAIN-01，systems/training.js）：厚血怪、无敌、没有经验
    this.kitArg = this.trainArg && data.kit ? data.kit : null; // 训练场里一进来就带着的技能（图鉴借构筑，ES-CODEX-02）
    this.quizArg = !this.resumeSnap && data && QUIZ[data.quiz] ? data.quiz : null; // 试炼题（ES-QUIZ-01）：固定起手和场地，按试用局处理
    if (this.quizArg) { this.mainWeapon = QUIZ[this.quizArg].main; this.stageN = QUIZ[this.quizArg].stage; this.charArg = 'wanderer'; }
    const rk = this.resumeSnap ? this.resumeSnap.run?.realm?.id : data && data.realm; // 秘境（ES-REALM-01，试验）：固定的怪和首领，不耗能量、不写主线成绩
    this.realm = !this.quizArg && !this.trainArg && REALMS[rk] ? rk : null;
    if (this.realm) this.stageN = REALMS[rk].stage;
    this.trial = this.trainArg || !!this.quizArg || (!this.resumeSnap && !!(data && data.trial)); // 训练场试用（D17）：不消耗、不产资源、不推进进度、不存快照
    this.labCfg = DEBUG_PANEL && this.trial && data && data.lab ? data.lab : null; // 实验场（T-089，只在测试版）：场景预设 + 种子 + 配装，systems/lab.js
    // 独立无尽（D18 / T-012）：第 1 关首通后在主菜单直接开，第一关基础倍率和刷怪表，起始 Lv1，从 0 计时；不计主线首通 / 星级 / 解锁
    this.solo = this.resumeSnap ? this.resumeSnap.run?.endlessMode === 'solo' : !this.trial && !!(data && data.endless === 'solo');
    if (this.solo) this.stageN = 1;
    // 每日挑战（ES-MODE-01）：关卡 / 起始元素 / 灾变 / 种子都按日期键定（systems/daily.js）；续局用快照里开局那天的键
    const dk = this.resumeSnap ? this.resumeSnap.run?.daily : !this.trial && !this.solo && data && data.daily;
    this.daily = dk ? (Weekly.is(dk) ? Weekly : Daily).of(dk) : null; // 每周风暴（ES-WEEK-01）走同一条路，键是 W 开头，this.daily.week = true
    if (this.daily && this.daily.week) this.charArg = WEEKLY.hero;
    if (this.daily) {
      this.stageN = this.daily.stage;
      this.mainWeapon = this.daily.main;
      if (!this.resumeSnap) this.seedArg = this.daily.seed;
    }
  }

  create() {
    this.shotsBlocked = this.shotsIntercepted = 0; // 这一局拦下几发子弹（场景复用实例，不清会把上一局的也算进来）
    this.picks = { n: 0, pops: 0, ms: 0, at: 0 }; // 选了几次、弹了几次、一共停了多久（T-173，只在测试版战报里看）
    this.settled = false; // 结算奖励是否已发（scene.restart 复用同一个实例，要重置）
    this.endlessSettled = null; // T-014 无尽待领入账结果
    this.energyRefunded = 0;    // T-013 本局返还的能量
    this.reward = null;
    // 逻辑随机源的种子（core/rng.js）：继续游戏用快照里的；否则用指定的或新取一个。要在各系统构造前设好
    const seed = this.resumeSnap?.run?.seed ?? this.seedArg ?? newSeed();
    Rng.seed(seed);
    // 关卡（config/stages.js）：地面、氛围、刷怪表、倍率、Boss 时间表、元素环境
    this.stage = stageAt(this.stageN);
    if (this.solo) this.stage = { ...this.stage, solo: true }; // 横幅 / 暂停 / 结算页显示「无尽挑战」
    if (this.trainArg) this.stage = { ...this.stage, training: true };
    if (this.quizArg) this.stage = { ...this.stage, quiz: QUIZ[this.quizArg].name };
    if (this.realm) this.stage = Realm.stage(this.realm);
    // 噩梦 3 起自选两条规则（ES-NIGHT-03，试验 night）：续局用开局时的
    const plainRun = this.trial || this.solo || this.daily || this.realm, noHeal = !this.resumeSnap && !plainRun && calamityOf(Save.data.calamity).noHeal;
    const oaths = plainRun ? null : Nightmare.begin(this.stageN, this.resumeSnap, noHeal);
    this.stage = Nightmare.stage(this.stage, oaths);
    if (this.daily) this.stage = { ...this.stage, daily: this.daily.key }; // 横幅 / 结算页显示「每日挑战」
    // 敌情（ES-INTEL-01）：主线才有，开局 90 秒和中段一波换怪；续局用开局时定下的
    const intel = this.resumeSnap ? this.resumeSnap.run?.intel : this.trial || this.solo || this.daily || this.realm ? null : intelFor(this.stageN, !!Save.best(this.stageN)?.cleared, Energy.today());
    this.stage = applyIntel(this.stage, intel);
    if (intel) this.stage = applyTide(this.stage); // 怪潮（ES-WAVE-01）：和敌情一样只有主线有，第 1 关第一次通关前没有
    studyFair(!!(this.daily && this.daily.week)); // 每周风暴不带研修
    stageMods.hp = this.stage.hpMul;
    stageMods.dmg = this.stage.dmgMul;
    // 灾变（ES-DIFF-01）：只给主线关卡；继续游戏用快照里开局时定下的，中途改主菜单勾选不影响这一局
    this.calamity = calamityOf(this.resumeSnap ? this.resumeSnap.run?.calamity : (this.trial || this.solo || this.realm ? [] : this.daily ? this.daily.calamity : Save.data.calamity));
    stageMods.speed = this.calamity.speedMul;
    this.snapT = SNAP_EVERY;
    // 局内状态（HUD、结算界面读取这里）
    this.run = {
      id: Date.now(),   // 本局 ID（统计用，继续游戏时从快照恢复）
      trial: this.trial || undefined, // 训练场试用（D17）
      seed,             // 逻辑随机种子（快照里存的是当前状态 Rng.state()）
      awakenAt: null,   // 第一次刷出觉醒卡的局内秒数
      time: 0,
      kills: 0,
      level: 1,
      xp: 0,
      xpNext: 1,
      over: false,
      gold: 0,          // 本局捡到的金币（coins.js 写入）
      revives: 0,       // 本局已复活次数
      clears: 0,        // 本局一键清场次数（价格逐次上涨）
      clearCd: 0,       // 清场冷却
      bossKills: 0,
      sweep: false,     // 关底首领已击败、正在清剩下的怪（bosses.js 置 true，systems/sweep.js）
      victory: false,   // 剩下的怪也清完了 → 通关
      calamity: this.calamity.ids.length ? this.calamity.ids : undefined, // 灾变条目（ES-DIFF-01）
      daily: this.daily ? this.daily.key : undefined, // 每日挑战的日期键（ES-MODE-01）
      intel: intel || undefined, // 敌情（ES-INTEL-01）
      trials: Trials.begin(this.resumeSnap, !!this.daily || this.trainArg || !!this.quizArg, this.daily && this.daily.week ? WEEKLY.trials.slice() : this.realm ? Realm.trials() : null), // 试验玩法（ES-TRIAL-01）：开局时定下
      oaths: oaths || undefined, // 噩梦 3 自选的两条规则（ES-NIGHT-03）
      // loot：碎片（ES-FARM-01），开局第一帧 Energy.charge 写入
    };

    if (this.realm) this.run.realm = this.resumeSnap ? this.resumeSnap.run.realm : Realm.begin(this.realm); // 掉什么开局就定下（进快照）
    this.run.legend = this.resumeSnap ? this.resumeSnap.run?.legend : this.trial || this.solo || this.daily ? undefined : Realm.legend(this.run); // 领域传奇（ES-REALM-01）

    // 无限地面：固定在屏幕上，纹理偏移跟随玩家（第一关用 T-035 新草地，见 config/world-art.js groundFor）
    this.ground = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, groundFor(this, this.stage))
      .setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH.ground);
    // 暗雾层：尺寸和地面不同（384 vs 512 / 1120），叠加后打破平铺的重复感
    this.fog = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, 'fog')
      .setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH.ground + 1);

    this.player = new Player(this, 0, 0);
    this.inputCtl = new InputController(this);
    this.grid = new SpatialGrid(SPATIAL_CELL);
    this.enemies = new EnemyManager(this, this.player, this.grid);
    this.spawner = new Spawner(this, this.enemies, this.player);
    this.run.runes = Runes.begin(this.resumeSnap ? this.resumeSnap.run.runes : this.quizArg || (this.daily && this.daily.week) ? [] : Runes.equipped(), Trials.on(this.run, 'seal')); // 元素核心（ES-RUNE-01）：战斗里的特性倍数开局读一次，要在 Combat 之前
    this.run.regalia = Regalia.begin(this.resumeSnap, Trials.on(this.run, 'regalia'), this.charArg || equippedChar(Save), this.mainWeapon); // 圣器（ES-REGALIA-01 试验）：开局时带的那件，决定主动按钮
    this.combat = new Combat(this, this.enemies, this.run, this.player);
    this.combat.elementBias = this.stage.elementBias;
    this.bus = this.combat.bus; // 战斗事件总线（systems/events.js；Phaser 自己的 this.events 是场景事件，别混用）
    this.spawner.table = this.stage.spawn;
    this.spawner.rateMul = this.stage.spawnMul * this.calamity.spawnMul;
    this.spawner.metalShare = this.stageN >= METAL.fromStage ? METAL.share : 0; // 金属怪混入（ES-ACID-01）
    this.spawner.onWave = (id) => { const w = id === 'tide' ? TIDE : INTEL[id]; this.onDiscover(`${w.name}来了：${w.desc}`); }; // 中段那一波、关底前的怪潮
    this.behaviors = new Behaviors(this, this.player, this.combat);
    this.enemies.behaviors = this.behaviors;
    this.enemies.buildup = this.combat.buildup;
    this.makeAmbient();
    this.elementArt = new ElementArt(this);
    this.weapons = new WeaponManager({
      scene: this, player: this.player, enemies: this.enemies, grid: this.grid, combat: this.combat,
    });
    this.weapons.starter = this.mainWeapon; // 起始元素技能（主角技能）：开局就有主动按钮，满级后融合或觉醒（ES-MAIN-01）
    this.weapons.add(this.mainWeapon);
    this.player.setPalette(this.weapons.owned.get(this.mainWeapon).palette);
    this.xp = new XpSystem(this, this.player, this.run);
    this.upgrades = new UpgradeSystem(this.player, this.weapons);
    this.upgrades.stage = this.stage; // 卡片上的"本关增强"提示
    this.upgrades.run = this.run;     // 跳过升级给金币（ES-DRAFT-02）
    this.upgrades.choiceCount = this.calamity.choices; // 灾变「窄选」：升级只给两个选项
    this.player.noHeal = this.calamity.noHeal;          // 灾变「断愈」
    this.relics = new RelicSystem({ player: this.player, weapons: this.weapons, upgrades: this.upgrades, combat: this.combat }); // 遗物（ES-RELIC-01）
    this.relicPending = 0;            // 待选的遗物三选一（精英宝箱）
    this.resonance = new ResonanceSystem(this.weapons); // 元素共鸣（ES-RES-01）
    this.ward = new Ward(this);             // 元素护体（ES-WARD-01）：站着不动时，身上元素越多越扛
    this.actives = new ActiveSkills(this);  // 主动专精（ES-ACT-01）：风守破阵风暴 / 冰守寒潮封界
    this.potions = new Potions(this);       // 技能点（ES-POTION-01）：技能学完后升级存成技能点，自己点着回血；又有得学时弹出来选
    this.upgrades.potionMods = () => this.potions.mods();
    this.upgrades.runeMods = () => Runes.mods(this.resonance.els);
    this.resonance.onEls = () => this.upgrades.recalcPlayer();
    this.activeTip = null;                  // 首次学会主动后待播放的教学（配置）
    this.upgrades.onActive = (cfg) => { if (this.labCfg) return; if (!Save.data.seenActiveTips || !Save.data.seenActiveTips[cfg.key]) this.activeTip = cfg; };
    this.setRules(this.labCfg ? 1 : MAIN_RULES); // 实验场按老规则：那里还能挑旧的两档觉醒
    this.character = new CharacterSystem(this, this.charArg || equippedChar(Save)); // 角色（ES-CHAR-01），要在天赋之前（天赋开局会补满血）
    this.player.sprite.setTexture(heroTex(this, this.character.id)); // 袍子颜色跟着角色走（和商城、角色页一样）
    this.upgrades.autoPickup = !!this.xp.auto; // 磁环不用捡经验 → 不出「磁石」卡、地上不刷磁铁
    this.talentInfo = this.labCfg || this.quizArg || (this.daily && this.daily.week) ? null : Talents.apply(this);  // 全局天赋（ES-TALENT-01）：开局生效
    this.codex = new CodexTracker(this);    // 图鉴发现（ES-CODEX-01）
    this.quests = this.trial ? null : new QuestTracker(this); // 每日任务 / 成就的计数（ES-QUEST-01）；训练场和试用不算
    this.onDiscover = (text) => { const hud = this.scene.get('Hud'); if (hud && hud.showDiscovery) hud.showDiscovery(text); };
    this.researchGiven = {};                // 已经发过研究经验的部分（按元素，ES-LAB-01）
    this.lastResearch = [];
    this.perf = new PerfMonitor(this);      // 性能监控（ES-PERF-03，测试版 HUD / 战报显示）
    this.combat.onKill((e) => e.free || this.xp.drop(e.x, e.y, e.xpValue * (this.stage.xpMul || 1))); // D16 缩时补经验
    this.pickups = new PickupSystem(this, this.player, this.combat, this.xp, this.run);
    this.bosses = new BossDirector({
      scene: this, enemies: this.enemies, spawner: this.spawner, combat: this.combat,
      player: this.player, run: this.run, xp: this.xp, pickups: this.pickups,
    });
    this.bosses.schedule = this.stage.bosses;
    this.bosses.eliteMul = this.calamity.eliteMul; // 灾变「精英频出」
    this.bosses.affixes = new EliteAffixes({ scene: this, enemies: this.enemies, combat: this.combat, run: this.run, stageN: this.stageN }); // 精英词缀（ES-ELITE-01）
    this.shift = new EndlessShift(this);       // 无尽轮换（ES-SHIFT-01，试验）
    this.pressure = new EndlessPressure(this); // 无尽压力分段（D18 §3）：只在 run.endless 时起作用
    this.encounters = this.trial || this.realm ? null : new Encounters(this); // 随机事件（ES-EVENT-01）：训练场不刷
    this.firstTips = new FirstTips(this); // 首局条件教学（T-055）
    // 主线元素领域（T-156）：设置里的开关，或者测试版网址加 ?domain=1；和旧风眼二选一。续局看这一局带的开关
    if (!this.resumeSnap && DEBUG_PANEL && !this.trial && !this.solo && !this.daily && !this.realm && new URLSearchParams(globalThis.location?.search).get('domain') === '1') this.run.trials = [...(this.run.trials || []).filter((id) => id !== 'storm'), 'domain'];
    this.resonance.storm = Trials.on(this.run, 'storm');
    if (Trials.on(this.run, 'clear')) this.combat.clear = new Clarity(this, this.player); // 画面清爽（T-105 试验）
    this.night = new NightRun(this);      // 噩梦 3 自选规则（ES-NIGHT-03，没有规则时什么都不做）
    MapNotes.greet(this);                 // 头两次进一张图说一句这里的规律（ES-HALL-02，试验）
    this.feats = new FeatRun(this);       // 角色履历（ES-CHAR-03，试验）
    this.foes = new Foes(this);           // 九系猎场第一批（ES-FOE-01，试验）
    this.kin = new Kin(this);             // 元素生态（ES-KIN-01，试验）
    this.links = new Links(this);         // 元素连锁（ES-LINK-01，试验）
    // ES-DOMAIN-CAMPAIGN · Codex · 主线领域
    const domain = Trials.on(this.run, 'domain') || !!(this.resumeSnap && this.resumeSnap.storm?.domain);
    this.storm = domain && !this.trial && !this.solo && !this.daily ? new CampaignDomain(this) : new Storm(this);
    this.fall = new Fall(this);           // 倒下定格、复活后指路（ES-FALL-01，试验）
    this.replay = new Replay(this);       // 复盘（ES-REPLAY-01，试验，没打开时不记）
    this.sweep = new Sweep(this);         // 关底首领死后的清场阶段
    this.combat.onKill((e) => this.bosses.onKill(e)); // 精英/Boss 掉落
    // 金币掉落：普通怪小概率 1 枚，精英一把，Boss 一大把
    this.coins = new CoinSystem(this, this.player, this.run);
    this.coins.auto = this.xp.auto; // 磁环：金币也自己飞来
    this.coins.onEat = this.xp.auto && (() => this.character.stats.coins++);
    this.combat.onKill((e) => {
      if (e.free) return; // 放出来、拉起来的怪什么都不给（ES-FOE-01）
      if (e.boss) { this.run.bossKills++; this.coins.drop(e.x, e.y, GOLD.bossValue, GOLD.bossCoins); }
      else if (e.elite && !e.extra) this.coins.drop(e.x, e.y, GOLD.eliteValue, GOLD.eliteCoins);
      else if (rand() < GOLD.dropChance) this.coins.drop(e.x, e.y, 1, 1);
    });
    this.shards = new ShardDrops(this); // 碎片掉落（ES-FARM-01）
    this.combat.onKill((e) => e.free || Farm.onKill(this, e).forEach(([el, n]) => this.shards.drop(e.x, e.y, el, n)));
    // HUD 上的按钮区域不触发摇杆
    this.inputCtl.blocker = (x, y) => {
      const hud = this.scene.get('Hud');
      return !!(hud && hud.hitButton && hud.hitButton(x, y));
    };

    // 独立无尽：开局就是无尽（从 0 计时、首领 60 秒起每 120 秒轮换、每分钟奖励；容量按无尽 8 / 8 / 2 / 4）
    if (this.solo && !this.resumeSnap) {
      Object.assign(this.run, { endless: true, endlessMode: 'solo', endlessAt: 0, endlessGold: 0, endlessChests: 0, endlessTier: 0, endlessPendGold: 0, endlessMat: {} });
      this.endlessT = ENDLESS.rewardEvery;
      this.setupEndlessBosses();
      this.bosses.bossIndex = 0;
    }
    this.training = this.trainArg ? new Training(this, this.kitArg) : null;
    this.terrain = null; // 元素地块（T-090）：实验场会建；主线由 land 放（试验）
    this.land = new Land(this); // 主线的草丛 / 水洼（ES-LAND-01，试验，没打开时什么都不做）
    if (this.daily && this.daily.week) Weekly.apply(this, !!this.resumeSnap); // 这一周的规则
    // 继续上一局：恢复构筑和进度
    if (this.resumeSnap) restore(this, this.resumeSnap);
    // T-014：别的局留下、已经没法继续的无尽待领（死在结算页时关了应用、放弃了快照）先入账；本局的记录不动
    if (!this.trial) EndlessRewards.settleOrphan(this.run.id);
    if (this.run.endless && !this.trial) EndlessRewards.recordFor(this.run); // 进入无尽就建结算记录（独立无尽开局 / 读档）
    if (!this.labCfg && !this.training && !this.realm) Save.setLast(this.stageN, this.mainWeapon);
    this.quiz = this.quizArg ? new Quiz(this, this.quizArg) : null;
    this.realmRun = this.realm ? new RealmRun(this, this.realm) : null;
    this.lab = this.labCfg ? new Lab(this, this.labCfg) : null;

    this.cameras.main.startFollow(this.player.sprite, false, 1, 1);

    // 场景的 events 在重开后仍然保留，所以监听要在 shutdown 时移除
    const onResume = () => { this.inputCtl.reset(); this.xp.since = 0; };
    this.events.on('resume', onResume);
    // 切到后台（锁屏 / 来电 / 切 App）：自动打开暂停菜单，回来不会直接被怪围死
    const onHide = () => {
      if (!document.hidden || this.run.over || !this.scene.isActive()) return; // 已经停着（选卡、暂停）：停之前存过了，见 keepRun
      this.keepRun(true);
      const hud = this.scene.get('Hud');
      if (hud && hud.openPause) hud.openPause();
    };
    document.addEventListener('visibilitychange', onHide);
    this.events.once('shutdown', () => {
      document.removeEventListener('visibilitychange', onHide);
      studyFair(false);
      this.events.off('resume', onResume);
      this.inputCtl.destroy();
    });

    this.scene.launch('Hud');
  }

  // 1 = 12-24 以前开的局（起始两档觉醒、专精另算、没有主角按钮），2 = 主角按钮 + 觉醒合并（ES-MAIN-01）。续局按开局时的规则打完
  setRules(n) {
    this.run.rules = n;
    this.actives.setMain(n >= 2 && !this.trainArg ? Regalia.skill(this.run, this.mainWeapon) : null); // 训练场在技能面板里挑按钮
  }

  // 每帧：逻辑（step）+ 性能记录（ES-PERF-03）
  update(time, deltaMs) {
    const t0 = performance.now();
    if (this.lab) this.lab.frame(time, deltaMs); // 实验场按固定步长推进：同一配置的结果不随帧率变
    else this.step(time, deltaMs);
    if (this.perf) this.perf.frame(deltaMs, performance.now() - t0);
  }

  step(time, deltaMs) {
    const dt = Math.min(deltaMs / 1000, LIMITS.maxDt);
    const run = this.run;
    if (run.over) return;
    // T-013：场景就绪、第一次可操作时扣主线能量或登记首战免费（同一局只记一次；续局 / 训练场 / 无尽不扣）
    if (!run.energyDone) Energy.charge(this);

    run.time += dt;
    if (!this.trial) Save.addPlayed(dt);
    this.bus.update(dt);

    const dir = this.inputCtl.getDirection();
    this.player.update(dt, dir);

    if (!run.sweep) this.spawner.update(dt, run.time); // 清场阶段不再出新怪
    this.enemies.update(dt);
    this.relics.update(dt);
    this.bosses.affixes.update(dt);
    this.resonance.update(dt);
    this.ward.update(dt, dir);
    if (this.encounters && (!run.sweep || this.encounters.active)) this.encounters.update(dt); // 清场阶段：场上已有的事件点还能走进去，不出新的
    if (!this.trial) this.codex.update(dt); // 训练场不记图鉴发现
    if (this.quests) this.quests.update(dt);
    this.character.update(dt);
    this.actives.update(dt);
    this.storm.update(dt);
    this.night.update(dt);
    this.links.update(dt);
    this.foes.update(dt);
    this.kin.update(dt);
    this.feats.update(dt);
    this.fall.update(dt);
    this.potions.update(dt);
    this.firstTips.update(dt);
    this.weapons.update(dt);
    this.elementArt.update(this);
    this.combat.update(dt);
    if (this.combat.clear) this.combat.clear.update();
    this.land.update(dt);
    if (this.terrain) this.terrain.update(dt);
    this.xp.update(dt);
    this.pickups.update(dt);
    this.bosses.update(dt);
    this.behaviors.update(dt);
    this.coins.update(dt);
    this.shards.update(dt);
    this.updateAmbient(dt);
    if (run.clearCd > 0) run.clearCd -= dt;
    this.sweep.update();
    this.replay.update();
    if (this.training) this.training.update(dt);
    if (this.realmRun) this.realmRun.update();
    if (this.quiz) { this.quiz.update(dt); if (run.over) return; } // 这一步过了 / 没过：已经进结算
    this.enemies.drawBars(); // 血条放在所有伤害结算之后画

    // 镜头紧跟玩家，所以地面偏移直接按玩家坐标算（比读 camera.scrollX 少一帧延迟）
    this.ground.tilePositionX = this.player.x - GAME_WIDTH / 2;
    this.ground.tilePositionY = this.player.y - GAME_HEIGHT / 2;
    this.fog.tilePositionX = this.ground.tilePositionX;
    this.fog.tilePositionY = this.ground.tilePositionY;

    // 无尽奖励在死亡判断之前核对（D18 §4：20:00 同帧死亡也拿到这一档）
    if (run.endless) this.updateEndless(dt);
    if (!this.player.alive) {
      this.endRun(false);
      return;
    }
    if (run.victory) {
      this.endRun(true); // 关底首领和剩下的怪都清完了
      return;
    }
    // 进行中一局的快照（继续游戏）；宝箱掉落 / 被捡的那一帧立刻写盘（T-040）
    let now = false;
    if (this.pickups.chestEvent) {
      this.pickups.chestEvent = false;
      if (!this.trial) { this.snapT = 0; now = true; }
    }
    this.snapT -= dt;
    if (this.snapT <= 0 && !this.trial) {
      this.snapT = SNAP_EVERY;
      if (this.quests) this.quests.flush();
      Save.setRun(snapshot(this), now);
    }
    if (this.relicPending > 0) this.openRelic();
    else if (this.storm.domain && !this.storm.act && !this.storm.echoWait && (this.storm.due || this.storm.settings)) this.storm.choose();
    else if (this.storm.pick) this.openCards(this.storm.open());
    else if (this.encounters && this.encounters.pending) this.openEncounter();
    else if (this.relics.acts.spare.length) this.openSpare();
    else if (this.xp.pending > 0 && this.xp.due) { if (!this.potions.collect()) this.openLevelUp(); }
    else if (this.potions.takeBack()) this.openLevelUp(); // 存着的技能点又有得学了（例如进了无尽）
    else if (this.potions.again) this.openPotions();
    else if (this.activeTip) this.openActiveTip(this.activeTip);
  }

  // 停下来之前先存（T-134）：弹选择、暂停、切后台时被系统杀掉，都从这一刻接着打（原来只有每 5 秒一次，会倒退）。
  // 要在弹出来之前存 —— 弹出来以后「还欠一次选择」已经划掉了，再存就丢了
  keepRun(now = false) {
    if (this.trial || this.run.over || !this.player.alive) return;
    this.snapT = SNAP_EVERY;
    Save.setRun(snapshot(this), now);
  }

  // 主动专精教学（ES-ACT-01）：首次学会时暂停播放，可跳过；暂停菜单里可以重看（rewatch = true 时不记已看）
  openActiveTip(cfg, rewatch = false) {
    this.activeTip = null;
    if (!rewatch) {
      const seen = Save.data.seenActiveTips || (Save.data.seenActiveTips = {});
      seen[cfg.key] = true;
      Save.markDirty();
    }
    if (!this.scene.isPaused()) this.scene.pause();
    this.scene.launch('ActiveTip', { cfg, onClose: () => { this.scene.stop('ActiveTip'); if (!rewatch) this.scene.resume(); } });
  }

  /**
   * 无尽模式（设计指导 v2 D3）：通关后从结算页进入，这一局接着打。本关 Boss 每 bossEvery 秒轮流出现（不是关底，打死不结束），
   * 每坚持 rewardEvery 秒：金币（越往后越多）+ 宝箱。通关奖励已经在通关时发过，不会重复发；死了照常结算（研究经验、无尽最好成绩）。
   * @module M12
   * @feature ES-MODE-01
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 只有通关后能进；Boss 按时间表轮流、不触发通关；奖励按时间发、只发一次；快照恢复后时间表和奖励计时接上；数值为试验值
   * @depends M05/BossDirector.schedule, M12/pickups.dropChest, M08/Save
   * @verify tools/test/check-endless.mjs
   * @evidence pending
   * @completed pending
   */
  startEndless() {
    const run = this.run;
    if (!run.victory || run.endless) return false;
    run.victory = false;
    run.sweep = false; // 继续刷怪
    run.over = false;
    run.endless = true;
    run.endlessMode = 'continue'; // 通关续战（和独立无尽分开记纪录，T-012）
    run.endlessAt = run.time;
    run.endlessGold = 0;
    run.endlessChests = 0;
    run.endlessTier = 0;
    run.endlessPendGold = 0;
    run.endlessMat = {};
    this.endlessT = ENDLESS.rewardEvery;
    this.setupEndlessBosses();
    this.bosses.bossIndex = 0;
    EndlessRewards.recordFor(run); // T-014：无尽单独的结算记录（主线这时已经结算过）
    Save.flush();
    this.scene.stop('GameOver');
    this.hudResult(false);
    this.scene.resume();
    this.player.invuln = 2;
    this.potions.wake(); // 无尽名额变多：主线里存着的技能点弹出来选（ES-POTION-01）
    const hud = this.scene.get('Hud');
    if (hud && hud.showDiscovery) hud.showDiscovery('无尽模式：坚持越久奖励越多');
    return true;
  }

  // 无尽的 Boss 时间表（从进入无尽的时间算，继续游戏时按同样的规则重建）
  setupEndlessBosses(count = 60) {
    const ids = this.stage.bosses.map((b) => b.id);
    const at0 = this.run.endlessAt + ENDLESS.firstBoss;
    this.bosses.schedule = Array.from({ length: count }, (_, k) => ({ at: at0 + k * ENDLESS.bossEvery, id: ids[k % ids.length] }));
  }

  // 无尽最好成绩（坚持的秒数，从进入无尽算）：发奖励时和结束时都按最大值记（Codex 评审：只在发奖励时记会丢掉最后不满一分钟的部分）
  // T-012：独立无尽记 Save.data.soloBest，通关续战仍按关记 Save.data.endlessBest[关]，两者分开
  noteEndlessBest() {
    const run = this.run;
    if (!run.endless) return;
    if (this.solo) {
      Save.data.soloBest = Math.max(Save.data.soloBest || 0, Math.floor(run.time - (run.endlessAt || 0)));
      Save.markDirty();
      return;
    }
    const best = Save.data.endlessBest || (Save.data.endlessBest = {});
    best[this.stageN] = Math.max(best[this.stageN] || 0, Math.floor(run.time - run.endlessAt));
    Save.markDirty();
  }

  // 每帧（死亡判断之前）：按无尽有效时间补齐跨过的整分钟（定时金币 + 宝箱）和 5 分钟材料档（T-014，systems/endless-rewards.js）。
  // 金币和材料记进本局待领，最终死亡 / 确认退出时入账（settle）；宝箱照旧当场掉。
  updateEndless(dt) {
    const run = this.run;
    // Boss 时间表快用完时续排（每 60 个一批，按同一规则接着算）
    const sch = this.bosses.schedule;
    if (sch && this.bosses.bossIndex >= sch.length - 2) this.setupEndlessBosses(sch.length + 60);
    this.endlessT = ENDLESS.rewardEvery - ((run.time - run.endlessAt) % ENDLESS.rewardEvery); // 旧字段，只给快照 / 调试看
    this.shift.update(dt);
    this.pressure.update(dt); // D18 §3 压力分段（刷怪混入 / 成对精英 / 特殊怪群 / 高压波）
    if (this.trial) return;
    const hud = this.scene.get('Hud');
    const got = EndlessRewards.advance(run, (k, gold) => {
      const p = this.player;
      if (ENDLESS.chest) this.pickups.dropChest(p.x + 70, p.y, !this.relics.full);
      if (hud && hud.showDiscovery) hud.showDiscovery(`无尽 ${k} 分钟：宝箱 + ${gold} 金币（结束时入账）`);
    });
    if (!got) return;
    // T-039：记录和快照同一次写盘（活着：拍快照一起写；同帧死亡：endRun 清快照时一起写）
    if (this.player.alive) { this.snapT = SNAP_EVERY; Save.setRun(snapshot(this)); this.pickups.chestEvent = false; }
    for (const t of got.tiers) {
      const extra = t.firsts.map((at) => `首次：${FIRSTS[at].name}`).join(' · ');
      if (hud && hud.showDiscovery) hud.showDiscovery(`无尽 ${t.at}:00：${EndlessRewards.matText(t.add)}${extra ? ' · ' + extra : ''}（结束时入账）`);
      if (hud && hud.pulseEndless) hud.pulseEndless();
    }
    this.noteEndlessBest();
    if (this.player.alive) Save.flush(); // 达标即时保存
  }

  // 本局达成、还没入账的首次奖励（结算页显示）
  endlessFirstNames() {
    const rec = Save.data.endlessPending;
    return rec && rec.runId === this.run.id ? rec.firsts.map((at) => `${at} 分钟 ${FIRSTS[at].name}`) : [];
  }

  // T-014：无尽待领入账（只一次）。最终死亡不再复活 / 确认退出时由 settle 调；结算页显示 this.endlessSettled
  settleEndless() {
    const run = this.run;
    if (!run.endless || this.trial || this.endlessSettled) return;
    const rec = Save.data.endlessPending;
    if (!rec || rec.runId !== run.id) return;
    this.endlessSettled = EndlessRewards.settleRecord(rec) || null;
  }

  // 随机事件（ES-EVENT-01）：走进事件点 → 升级界面那套卡片，选完继续
  openEncounter() {
    this.keepRun();
    const kind = this.encounters.pending;
    this.encounters.pending = null;
    const ev = this.encounters.open(kind);
    if (ev) this.openCards({ ...ev, pick: (c) => { ev.pick(c); if (c.id !== 'leave' && !c.later) this.storm.event(kind); } }); // later：完成以后才算（元素试验）
  }

  // 用升级界面那套卡片选一样：{ title, subtitle, cards, pick(card) }
  openCards(ev) {
    this.scene.pause();
    this.scene.launch('LevelUp', {
      choices: ev.cards,
      title: ev.title,
      subtitle: ev.subtitle,
      onPick: (c) => {
        ev.pick(c);
        this.scene.stop('LevelUp');
        this.scene.resume();
      },
    });
  }

  // 精英宝箱：遗物三选一 + 「改为免费升级」；遗物满了 / 没得选 → 直接给一次升级
  openRelic() {
    this.keepRun();
    const cards = this.relics.offer(3);
    this.relicPending--;
    if (!cards.length) {
      this.xp.pending++;
      return;
    }
    cards.push({ kind: 'upgrade', id: 'upgrade', level: 0, isNew: false, name: '改为免费升级', desc: '不拿遗物，换一次升级三选一', color: HEX.gold, icon: '升' });
    this.scene.pause();
    this.scene.launch('LevelUp', {
      choices: cards,
      title: '遗 物',
      subtitle: `精英宝箱 · 选择一件遗物（已有 ${this.relics.owned.length}/${RELIC_SLOTS}）`,
      onPick: (c) => {
        if (c.kind === 'relic') this.relics.add(c.id);
        else this.xp.pending++;
        this.scene.stop('LevelUp');
        this.scene.resume();
      },
    });
  }

  // 关卡氛围粒子（萤火虫 / 气泡 / 火星 / 雪 / 电火花）：在镜头范围内随机冒出
  makeAmbient() {
    const a = this.stage.ambient;
    this.ambientAcc = 0;
    if (!a) return;
    this.ambient = this.add.particles(0, 0, a.tex, {
      emitting: false, lifespan: a.life, speed: { min: a.speed * 0.4, max: a.speed }, gravityY: a.gravityY,
      scale: { start: a.scale, end: a.scale * 0.3 }, alpha: { start: a.alpha, end: 0 }, tint: a.color,
      blendMode: Phaser.BlendModes.ADD,
    }).setDepth(DEPTH.ground + 2);
  }

  updateAmbient(dt) {
    const a = this.stage.ambient;
    if (!a || !this.ambient) return;
    this.ambientAcc += a.rate * dt;
    const v = this.cameras.main.worldView;
    while (this.ambientAcc >= 1) {
      this.ambientAcc -= 1;
      this.ambient.emitParticleAt(v.x + fxRand() * v.width, v.y + fxRand() * v.height, 1);
    }
  }

  // 结算战报（纯数据）：技能输出 / 反应 / 受到的伤害 / 起始技能形态数据
  battleReport() {
    const sum = this.combat.ledger.summary();
    const forms = [];
    for (const inst of this.weapons.owned.values()) {
      const f = inst.formStats ? inst.formStats() : null;
      if (f) forms.push(`${inst.def.name}：${f}`);
    }
    const act = this.actives.formStats();
    if (act) forms.push(`主动：${act}`);
    const lg = this.storm && this.storm.domain ? this.storm.legendText() : null; // 领域传奇这一局起了什么作用（T-174）
    if (lg) forms.push(lg);
    const po = this.potions.summary();
    if (po) forms.push(`技能点：${po}`);
    const t = this.player.taken || {};
    return {
      ...sum,
      taken: { contact: Math.round(t.contact || 0), shot: Math.round(t.shot || 0), skill: Math.round(t.skill || 0), other: Math.round(t.other || 0), hits: t.hits || 0 },
      forms,
      bestChain: this.bus.bestChain, // 最高连锁击杀（CHAIN_GAP 秒内连续击杀）
      relics: this.relics.summary(), // 遗物贡献（触发次数 / 加成）
      resonance: { ...this.resonance.tiers }, // 结束时各元素共鸣阶数
      resonanceText: this.resonance.tiersText(),
      path: this.upgrades.history.slice(), // 构筑路径（ES-REPORT-02）
      discoveries: this.codex.found.map((f) => f.name), // 本局图鉴新发现
      research: this.lastResearch,          // 本局研究经验（endRun 时发）
      character: this.character.summary(),  // 角色机制统计（ES-CHAR-01）
      perf: DEBUG_PANEL ? { ...this.perf.summary(), picks: { ...this.picks } } : null, // 性能汇总（只在测试版）
      endless: this.run.endless ? { time: Math.floor(this.run.time - this.run.endlessAt), chests: this.run.endlessChests, gold: this.run.endlessGold, pendGold: this.run.endlessPendGold || 0, mat: { ...(this.run.endlessMat || {}) }, firsts: this.endlessFirstNames(), next: this.nextTierInfo(), shifts: this.shift.on ? this.shift.passed : 0 } : null,
      resumed: !!this.resumeSnap, // 继续上一局时只统计恢复之后的部分
    };
  }

  // 结算页写的「下一档」：第几分钟、还差多少秒、给什么（没配奖励 text 是空的）
  nextTierInfo() {
    const t = EndlessRewards.nextTier(this.run);
    return { k: t.k, at: t.at, every: TIER_EVERY, left: Math.ceil(t.left), text: [EndlessRewards.matText(t.add || {}), t.first && t.first.name].filter(Boolean).join(' · ') };
  }

  // 用技能点换基础属性（ES-POTION-01）：HUD 的「强化」打开，和事件 / 遗物同一套卡片；换完一次还有得换就接着开，点「先留着」收起
  openPotions() {
    const po = this.potions;
    po.again = false;
    if (!po.canSpend || this.run.over || !this.player.alive) return;
    this.scene.pause();
    this.scene.launch('LevelUp', {
      choices: po.cards(),
      title: '强 化',
      subtitle: `用 1 个技能点换一次，这一局有效（还有 ${po.n} 点）`,
      onPick: (c) => {
        if (c.stat && po.spend(c.stat)) po.again = po.canSpend;
        this.scene.stop('LevelUp');
        this.scene.resume();
      },
    });
  }

  // again：开场节奏试验（T-104），攒着的几次接着选，不回战斗
  openLevelUp(again = false) {
    this.keepRun(); // 连着选的时候每选完一次也存：中途被关掉，接着选剩下的几次（T-173）
    if (!again) this.batch = { i: 0, n: this.xp.batch ? this.xp.pending : 1 };
    this.batch.i++;
    this.picks.n++;
    if (!again) { this.picks.pops++; this.picks.at = performance.now(); }
    const choices = this.upgrades.choices(3);
    if (choices.some((c) => c.kind === 'spec')) this.firstTips.want('spec'); // T-055：选卡关掉、游戏继续后再提示
    if (this.run.awakenAt == null && choices.some((c) => c.kind === 'awaken')) this.run.awakenAt = Math.round(this.run.time); // 觉醒出现时间统计
    if (!again) this.scene.pause();
    const data = {
      choices,
      more: this.batch.n > 1 && this.xp.chain ? `连着选：还能选 ${this.batch.n - this.batch.i + 1} 次` : this.batch.n > 1 ? `攒了 ${this.batch.n} 次，这是第 ${this.batch.i} 次` : '',
      draft: this.upgrades, // 刷新 / 锁定 / 放逐 / 跳过（ES-DRAFT-02）
      level: this.run.level - this.xp.pending + 1,
      stored: this.potions.back ? this.potions.n + 1 : 0, // 用存着的技能点选（ES-POTION-01）：标题写还剩几点，跳过 = 先存着
      onPick: (choice) => {
        // 觉醒确认时会重查资格，不生效就不消耗这次升级（下一帧重新出卡）
        if (!this.potions.putBack(choice) && this.upgrades.apply(choice) !== false) {
          this.xp.pending--;
          this.potions.learned(choice);
          this.relics.acts.picked(choices, choice);
        }
        if (this.xp.batch && this.batch.i < this.batch.n && this.xp.pending > 0 && !this.activeTip && !this.potions.collect()) { this.openLevelUp(true); return; }
        this.picks.ms += performance.now() - this.picks.at;
        this.scene.stop('LevelUp');
        this.scene.resume(); // 还有待选升级时，下一帧会再次打开
      },
    };
    if (again) this.scene.get('LevelUp').scene.restart(data);
    else this.scene.launch('LevelUp', data);
  }

  // 逆流沙漏（ES-RELIC-02）：第 4 次选卡，另一张也给
  openSpare() {
    const c = this.relics.acts.nextSpare();
    if (c) this.openCards({ title: '逆流沙漏', subtitle: '这一次两张都给你', cards: [c], pick: (x) => this.upgrades.apply(x) });
  }

  // 一键清场的当前价格
  get clearCost() {
    return Math.round(CLEAR.cost * CLEAR.costGrow ** this.run.clears);
  }

  // 一键清场（花金币）：屏幕内非 Boss 敌人全部消灭，Boss 受最大生命 bossPct 伤害。返回是否成功
  clearScreen() {
    const run = this.run;
    if (run.over || run.clearCd > 0 || !this.player.alive) return false;
    if (!this.trial && !Save.spendGold(this.clearCost)) return false; // 训练场清场不花钱
    run.clears++;
    run.clearCd = CLEAR.cooldown;
    this.blast(Infinity, true);
    return true;
  }

  // 清屏冲击波：radius 内（Infinity = 屏幕内）非 Boss 敌人消灭，Boss 受伤
  blast(radius, bossHit) {
    const p = this.player;
    const view = this.cameras.main.worldView;
    for (const e of [...this.enemies.list]) {
      if (e.dead) continue;
      const inside = radius === Infinity ? view.contains(e.x, e.y) : (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < radius * radius;
      if (!inside) continue;
      if (e.boss) {
        if (bossHit) this.combat.damage(e, e.maxHp * CLEAR.bossPct, { color: '#ffd166' });
        continue;
      }
      e.lastElement = 'light';
      this.combat.kill(e);
    }
    const r = radius === Infinity ? 760 : radius;
    this.combat.flash(p.x, p.y, r * 2.2, HEX.gold, 0.9, 500);
    this.combat.shockwave(p.x, p.y, r, HEX.gold);
    this.combat.shockwave(p.x, p.y, r * 0.6, 0xffffff);
    this.cameras.main.shake(260, 0.01);
  }

  get reviveCost() {
    if (this.trial || this.daily || this.realm) return null; // 秘境、训练场不提供复活（不消耗）；每日挑战不能复活
    return REVIVE.costs[this.run.revives] ?? null; // null = 本局复活次数用完
  }

  // 复活（花金币）：满血 + 清屏冲击波 + 无敌，继续这一局
  revive() {
    const cost = this.reviveCost;
    if (cost === null || !Save.spendGold(cost)) return false;
    const run = this.run;
    const p = this.player;
    run.revives++;
    run.over = false;
    p.alive = true;
    p.hp = p.stats.maxHp;
    p.invuln = REVIVE.invuln;
    p.sprite.clearTint().setAlpha(1);
    Energy.clearDefeat(this); // T-041：复活了就不再待返
    this.scene.stop('GameOver');
    this.hudResult(false);
    this.scene.resume();
    this.blast(REVIVE.clearRadius, false);
    this.fall.rise();
    return true;
  }

  endRun(victory) {
    const run = this.run;
    run.over = true;
    if (!this.trial) {
      this.grantResearch();
      this.noteEndlessBest();
      Save.recordRunStats({ id: run.id, main: this.mainWeapon, stage: this.stageN, victory, time: Math.round(run.time), awakenAt: run.awakenAt ?? null, mode: this.solo ? 'solo' : this.daily ? 'daily' : this.realm ? 'realm' : undefined });
      if (victory) this.quests.up('clears');
      this.quests.flush();
      if (!victory) Atlas.note(this); // 图鉴：倒在谁手里（ES-CODEX-02 试验）
      if (!victory) Energy.markDefeat(this); // T-041：登记待返（结算页被关掉时下次进主菜单补返）
      Save.setRun(null, true); // 这一局结束了（复活会重新开始拍快照）
    }
    if (victory) this.settle(); // 通关立刻结算（解锁下一关、发奖励）
    if (!victory) this.player.sprite.setTint(0x666666).setAlpha(0.6);
    this.time.delayedCall(victory ? 0 : this.fall.show() || GAME_OVER_DELAY, () => {
      this.scene.pause();
      this.hudResult(true); // T-056：结算页下面不露战斗 HUD
      this.scene.launch('GameOver', {
        victory,
        time: run.time,
        kills: run.kills,
        level: run.level,
        gold: run.gold,
        stage: this.stage,
        reward: this.reward,
        legend: this.realm && this.storm && this.storm.domain ? this.storm.legendText() : null, // 秘境结算页多一行（T-174）；主线在战报里看
        loot: run.loot, // 没通关时说明碎片带不走（ES-FARM-01）
        quiz: this.quiz ? this.quiz.result() : null,
        best: !this.trial && Trials.on(run, 'why') ? bestPart(this) : null, // 战后一句话（T-129 试验）
        why: !victory && (this.quiz || (!this.trial && (Trials.on(run, 'why') || this.fall.on))) ? whyDown(this) || (this.fall.on ? this.fall.line() : null) : null,
        book: !this.trial && !this.quiz && Trials.on(run, 'book') ? Book.from(this) : null, // 收藏构筑（ES-BOOK-01 试验）
        replay: !this.trial && !this.quiz ? this.replay.build() : null, // 复盘（ES-REPLAY-01 试验）
        hasNext: victory && !this.daily && !this.quiz && !this.realm, // 每日挑战没有下一关（「再打一次」= 同一天的挑战）
        reviveCost: victory ? null : this.reviveCost,
        wallet: Save.gold,
        report: this.battleReport(),
        onRevive: () => this.revive(),
        onRestart: () => this.restartRun(),
        onNext: () => this.restartRun(this.stageN + 1),
        onMenu: () => this.toMenu(),
        onEndless: victory && !this.trial && !this.daily && !this.realm ? () => this.startEndless() : null, // 无尽模式（ES-MODE-01）；训练场不开
        trial: this.trial,
        energyRefund: victory ? null : Energy.refundAmount(this), // T-013：离开结算页（不再复活）时返还；T-041 按实际可返量
        soloBest: this.solo ? Save.data.soloBest || 0 : undefined, // 独立无尽：结算页显示最佳
        weekBest: this.daily && this.daily.week ? Weekly.peek(this.daily.key, run) : undefined, // 每周风暴：本周最佳（含这一局）
        dailyBest: this.daily && !this.daily.week ? Math.max((Save.data.daily && Save.data.daily.key === this.daily.key && Save.data.daily.best) || 0, Math.floor(run.time)) : undefined, // 每日挑战：今日最佳（含这一局）
      });
    });
  }

  // 结算（真正结束这一局时才发，复活继续的不发）：存活分钟奖励 + 通关奖励（首通 ×2）；记录最好成绩、通关解锁下一关
  settle() {
    this.settleEndless(); // 通关续战：主线在通关时已经结算过，无尽另记一份，这里单独入账
    if (!this.trial) this.energyRefunded = Energy.refund(this) || this.energyRefunded || 0; // T-013：扣过费的主线局最终战败返 5（只一次）
    if (this.settled) return;
    this.settled = true;
    if (this.trial) { // 训练场试用：不发奖励、不记成绩、不解锁
      this.reward = { survive: 0, clear: 0, first: false, total: 0, unlocks: [], stars: 0, trial: true, cores: 0 };
      return;
    }
    this.grantResearch(); // 放弃本局也算（只发还没发过的部分）
    this.quests.flush();
    this.feats.settle();
    if (this.solo) { // 独立无尽：不写主线成绩 / 首通 / 星级 / 解锁，不发主线存活和通关奖励（无尽每分钟奖励已经即时到账）
      this.reward = { survive: 0, clear: 0, first: false, total: 0, unlocks: [], stars: 0, cores: 0, solo: true, best: Save.data.soloBest || 0 };
      Save.setRun(null);
      Save.flush();
      return;
    }
    if (this.daily) { // 每日挑战：不写主线成绩 / 星级 / 解锁，当天第一次通关给固定金币，记当天最好成绩
      const d = this.daily.week ? Weekly.settle(this.daily.key, this.run, Weekly.key(Energy.now())) : Daily.settle(Save, this.daily.key, this.run, Daily.key(Energy.now()));
      this.reward = { survive: 0, clear: d.gold, first: false, total: d.gold, unlocks: [], stars: 0, cores: 0, daily: d };
      Save.setRun(null);
      Save.flush();
      return;
    }
    if (this.realm) { // 秘境：打赢掉一枚核心；局里捡的金币照常
      const got = this.run.victory ? Realm.settle(this.run) : null;
      this.reward = { survive: 0, clear: 0, first: false, total: 0, unlocks: [], stars: 0, cores: 0, realm: got, loot: got && { won: true, got: {}, why: 'realm', mul: 1, rune: got.rune, wait: got.wait, scrap: got.scrap } };
      Save.setRun(null);
      Save.flush();
      return;
    }
    const run = this.run;
    const cleared = !!run.victory;
    const mainsBefore = unlockedMains(Save);
    const stars = cleared ? starsOf(run) : 0; // 3 星评价（ES-STAR-01）
    const starsBefore = (Save.best(this.stageN) && Save.best(this.stageN).stars) || (Save.best(this.stageN) && Save.best(this.stageN).cleared ? 1 : 0);
    const first = Save.record(this.stageN, { time: run.time, kills: run.kills, cleared, stars });
    // 通关解锁的新主武器（结算界面提示）
    const unlocks = unlockedMains(Save).filter((id) => !mainsBefore.includes(id)).map((id) => WEAPONS[id].name);
    // 灾变（ES-DIFF-01）：存活和通关金币按难度点加成
    const calMul = this.calamity.goldMul;
    const survive = Math.round(Math.floor(run.time / 60) * GOLD.perMinute * calMul);
    const clear = cleared ? Math.round(this.stage.reward * (first ? (this.stage.firstClearMul ?? 2) : 1) * calMul) : 0;
    const cores = cleared ? Save.grantFirstClear(this.stageN) : 0; // 首通风暴晶核（D17，前七关一次性）
    const loot = Farm.settle(this); // 元素碎片（ES-FARM-01）：通关才入账
    this.reward = { survive, clear, first, total: survive + clear, unlocks, stars, starsNew: stars > starsBefore, cores, calamity: this.calamity.pts, loot, night: cleared ? Nightmare.win(run.oaths) : null };
    Save.addGold(survive + clear);
    Save.setRun(null);
    Save.flush();
  }

  // 元素研究经验：记账里按元素汇总的有效伤害，只发增量（复活后再结束不重复算）
  grantResearch() {
    const by = this.combat.ledger.byEl;
    const gains = {};
    for (const [el, v] of Object.entries(by)) {
      const g = v - (this.researchGiven[el] || 0);
      if (g > 0) { gains[el] = g; this.researchGiven[el] = v; }
    }
    const res = Research.grant(gains);
    for (const g of Research.claim()) { const r = res.find((x) => x.el === g.el); if (r) r.unlocks.push(g.text); } // 研究奖励（T-128，试验）
    // 合并到本局记录（复活后第二次结算接着加）
    for (const r of res) {
      const old = this.lastResearch.find((x) => x.el === r.el);
      if (old) { old.gain += r.gain; old.to = r.to; old.unlocks.push(...r.unlocks); } else this.lastResearch.push(r);
    }
    return res;
  }

  restartRun(stageN = this.stageN) {
    this.settle();
    this.scene.stop('GameOver');
    this.scene.stop('Hud');
    // T-013：主线重试 / 下一关能量不够 → 回主菜单说明这一局不掉碎片（今天选过「照样开战」就不再问；独立无尽、训练场不耗）
    if (!this.trial && !this.solo && !this.daily && !this.realm && !Energy.canStart(stageN) && !Energy.noAsk) {
      this.scene.start('Menu', { energyShort: stageN });
      return;
    }
    if (!this.trial && !this.solo && !this.daily && !this.realm && Nightmare.asks(stageN) && !Nightmare.data().picks.length) { // 第一次进噩梦 3：回主界面挑规则
      this.scene.start('Menu', { night: stageN });
      return;
    }
    this.scene.restart({ main: this.mainWeapon, stage: stageN, trial: this.trial, training: this.trainArg, kit: this.kitArg || undefined, quiz: this.quizArg || undefined, lab: this.labCfg || undefined, character: this.trial ? this.charArg : undefined, endless: this.solo ? 'solo' : undefined, daily: this.daily ? this.daily.key : undefined, realm: this.realm || undefined });
  }

  // T-056：结算页开 / 关时切换 HUD（HudScene.setResultMode）
  hudResult(on) {
    const hud = this.scene.get('Hud');
    if (hud && hud.setResultMode && (hud.sys.isActive() || hud.sys.isPaused())) hud.setResultMode(on);
  }

  // 结算后回到主菜单（选关、换主武器）
  toMenu() {
    this.settle();
    this.scene.stop('GameOver');
    this.scene.stop('Hud');
    this.scene.start('Menu');
  }

  // 局内暂停菜单的"保存并退出"：保留快照，回主菜单，下次可以继续
  saveAndQuit() {
    if (this.run.over) return;
    if (this.quests) this.quests.flush();
    if (!this.trial) Save.setRun(snapshot(this), true); // 训练场不存快照
    this.scene.stop('LevelUp');
    this.scene.stop('Hud');
    this.scene.start('Menu', this.training ? { stage: this.stageN } : {}); // 训练场：回去还是选着那一关
  }
}
