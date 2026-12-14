// 战斗事件总线（设计指导 v2 §14 Core / EventBus，ES-CORE-02）：遗物、角色、图鉴、成就、战报都靠监听这里的事件生效，
// 不再往 combat / status / player 里塞各自的回调。Combat 每局建一个：combat.bus（gs.bus 是同一个；Phaser 场景自带的 this.events 是另一回事）。
//
// 标准事件（payload 都是新对象，监听方可以留着；没人监听的事件不建 payload，几乎零开销）：
//   cast     { weapon, castId }                         技能施放一次（目前只有调用 newCast() 的技能会发：火 / 土 / 电，其余逐步接入）
//   hit      { e, amount, weapon, element }             技能命中（combat.hit 入口，结算前的伤害）
//   damage   { e, amount, eff, over, element, direct, crit, src }  每次扣血（结算后；eff 实际扣掉的生命，over 溢出）
//   status   { e, kind, src }                           挂上元素状态：burn / wet / shock / chill / poison / stun / blind / knockup
//   freeze   { e, src }                                 冻结（刚冻住的那一下，已经冻着的刷新时间不算）
//   reaction { e, id, name, src }                       元素反应（每次都发，飘字限频不影响）
//   kill     { e, src, chain }                          击杀（同一只怪只发一次；chain = 当前连锁击杀数）
//   chainEnd { count, best }                            连锁击杀结束（CHAIN_GAP 秒内没有新击杀；count ≥ 2 才发）
//   hurt     { amount, kind, hp }                       主角受伤（kind：contact / shot / skill / other）
//
// 防无限连锁（蓝图强调）：
//   1) 递归深度上限 MAX_DEPTH：监听里再触发事件（遗物"击杀时爆炸"→ 爆炸击杀 → 再爆炸……）最多套 MAX_DEPTH 层，超出的丢弃并计数；
//   2) 同帧去重：emit 带 key 时，同一帧里同一 type + key 只发一次（例如同一只怪同一帧被冻两次）；
//   3) 每帧预算 FRAME_BUDGET：一帧里同一种事件最多发这么多次，超出丢弃并计数（满屏几百只怪时保帧率）。
//   监听方自己造成的伤害照常走 combat.hit / damage，不需要特殊处理。
// 监听出错不会中断战斗：错误打到 console.error（CI 会当失败）。
/**
 * @module M13
 * @feature ES-CORE-02
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 标准事件在对应时机各发一次；递归深度、同帧去重、每帧预算三道限制；没人监听时不分配；监听异常不打断结算
 * @depends M04/combat.hit damage kill showReaction, M04/status, M03/WeaponBase.newCast, entities/player.takeDamage
 * @verify tools/test/check-core.mjs（events）
 * @evidence pending
 * @completed pending
 */

export const EVENT_TYPES = ['cast', 'hit', 'damage', 'status', 'freeze', 'reaction', 'kill', 'chainEnd', 'hurt'];
const MAX_DEPTH = 4;
const FRAME_BUDGET = 2000;
const CHAIN_GAP = 1.2; // 秒：两次击杀间隔不超过这个算同一串连锁

export class CombatEvents {
  constructor() {
    this.listeners = Object.create(null); // type -> fn[]
    this.depth = 0;
    this.frame = 0;
    this.seen = new Set();                // 本帧已发过的 type:key
    this.frameCount = Object.create(null); // 本帧每种事件发了几次
    this.counts = Object.create(null);    // 累计：每种事件发了几次（测试 / 调试读取）
    this.dropped = { depth: 0, dedup: 0, budget: 0 };
    this.time = 0;
    this.chain = 0;       // 当前连锁击杀数
    this.bestChain = 0;   // 本局最高连锁
    this.lastKillAt = -1e9;
  }

  // 返回取消监听的函数
  on(type, fn) {
    (this.listeners[type] || (this.listeners[type] = [])).push(fn);
    return () => this.off(type, fn);
  }

  off(type, fn) {
    const list = this.listeners[type];
    if (!list) return;
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }

  // 有没有人监听（调用方先问这个，没人听就不建 payload）
  has(type) {
    const list = this.listeners[type];
    return !!(list && list.length);
  }

  // 返回是否真的发出去了
  emit(type, payload, key) {
    this.counts[type] = (this.counts[type] || 0) + 1;
    const list = this.listeners[type];
    if (!list || !list.length) return false;
    if (this.depth >= MAX_DEPTH) { this.dropped.depth++; return false; }
    if (key !== undefined) {
      const k = type + ':' + key;
      if (this.seen.has(k)) { this.dropped.dedup++; return false; }
      this.seen.add(k);
    }
    const n = (this.frameCount[type] || 0) + 1;
    if (n > FRAME_BUDGET) { this.dropped.budget++; return false; }
    this.frameCount[type] = n;
    payload.type = type;
    payload.depth = this.depth;
    this.depth++;
    try {
      // 拷一份：监听里取消监听不影响这一轮
      const fns = list.length === 1 ? list : list.slice();
      for (let i = 0; i < fns.length; i++) {
        try { fns[i](payload); } catch (err) { console.error('[events] ' + type + ' listener', err); }
      }
    } finally {
      this.depth--;
    }
    return true;
  }

  // 击杀：更新连锁并发 kill（combat.kill 调用；同一只怪 combat 已保证只调一次，这里再按 serial 同帧去重兜底）
  kill(e, src) {
    if (this.time - this.lastKillAt > CHAIN_GAP) this.chain = 0;
    this.chain++;
    this.lastKillAt = this.time;
    if (this.chain > this.bestChain) this.bestChain = this.chain;
    if (this.has('kill')) this.emit('kill', { e, src: src || null, chain: this.chain }, e.serial);
    else this.counts.kill = (this.counts.kill || 0) + 1;
  }

  // 每帧开头调用（GameScene.update）：清同帧去重 / 预算，检查连锁是否结束
  update(dt) {
    this.frame++;
    this.time += dt;
    if (this.seen.size) this.seen.clear();
    for (const k in this.frameCount) this.frameCount[k] = 0;
    if (this.chain > 0 && this.time - this.lastKillAt > CHAIN_GAP) {
      const count = this.chain;
      this.chain = 0;
      if (count >= 2 && this.has('chainEnd')) this.emit('chainEnd', { count, best: this.bestChain });
    }
  }

  // 测试 / 战报用的纯数据
  summary() {
    return { counts: { ...this.counts }, dropped: { ...this.dropped }, bestChain: this.bestChain };
  }
}
