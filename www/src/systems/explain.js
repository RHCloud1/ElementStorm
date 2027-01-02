// 结算的一句话说明（T-129，试验玩法 why）：最管用的一件事 + 倒下的原因。只写这一局数得出来的，数不准或不明显就不写。
/**
 * @module M07
 * @feature ES-REPORT-03
 * @owner Claude（主要开发者，直接推 main；设计 Codex 第 14 章）
 * @status REVIEW
 * @contract 只读记账、拦弹 / 截冲计数、构筑路径和最近挨打记录，不自己估算；伤害只按记账里的来源算一份，不把协助再加进去；
 *           续局的记账从续局开始 → 句首写「继续以后」；没有明显的一件事返回 null，界面不留空行
 * @depends M04/Ledger, M06/player.hurtLog, M02/UpgradeSystem.history, systems/shotblock, M05/behaviors.stats
 * @verify tools/test/check-quiz.mjs（explain）
 * @evidence pending
 * @completed pending
 */
import { ENEMIES } from '../config/enemies.js';

export const EXPLAIN = { share: 0.3, shots: 30, cuts: 8, window: 8, main: 0.45, spread: 4, times: 30 }; // 占比、拦弹、截冲到多少才值得说；看倒下前几秒；一种来源占多少才算主因；反应平均多打中几只、至少传了几次才值得说

/**
 * 反应帮着多打中了几只（大纲第 05 章「潮湿让这次电击多命中 6 个目标，数字取自日志」）
 * @module M07
 * @feature ES-REPORT-04
 * @owner Claude（设计 Codex 第 05 章）
 * @status REVIEW
 * @contract 数字只来自 ledger.spread；平均数去掉零头（只少说不多说）；跟着试验 why；不改反应的结算
 * @depends systems/reactions.js, M04/Ledger.spread
 * @verify tools/test/check-why-spread.mjs
 * @evidence pending
 * @completed pending
 */
const SPREAD_SAY = {
  conduct: (n) => `怪身上湿着，每次传导平均多电到 ${n} 只`,
  swirl: (n) => `风把怪身上的状态吹开，平均每次沾到旁边 ${n} 只`,
  toxic: (n) => `火点着怪身上的毒，平均每次炸到旁边 ${n} 只`,
  overload: (n) => `火碰上电，平均每次炸到旁边 ${n} 只`,
};

const clock = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;

// 最管用的一件事
export function bestPart(gs) {
  const s = gs.combat.ledger.summary(), pre = gs.resumeSnap ? '继续以后，' : '', out = [];
  const top = s.rows[0];
  if (top && s.total > 0 && top.share >= EXPLAIN.share && !/·其他$/.test(top.name)) {
    const made = gs.upgrades.history.find((h) => h.kind === 'fusion' && h.name === top.name);
    out.push([top.share / EXPLAIN.share, `「${top.name}」${made ? `${clock(made.t)} 合成后` : ''}打掉 ${Math.round(top.share * 100)}% 的伤害，打死 ${top.kills} 只`]);
  }
  const shots = gs.shotsBlocked || 0, cuts = (gs.behaviors.stats && gs.behaviors.stats.dashCut) || 0;
  if (shots >= EXPLAIN.shots) out.push([shots / EXPLAIN.shots, `一共拦下 ${shots} 发子弹`]);
  if (cuts >= EXPLAIN.cuts) out.push([cuts / EXPLAIN.cuts, `一共截停 ${cuts} 次突进`]);
  for (const [id, r] of Object.entries(gs.combat.ledger.spread)) {
    const avg = Math.floor(r.n / r.times);
    if (r.times >= EXPLAIN.times && avg >= EXPLAIN.spread) out.push([avg / EXPLAIN.spread, SPREAD_SAY[id](avg)]);
  }
  if (!out.length) return null;
  out.sort((a, b) => b[0] - a[0]);
  return pre + out[0][1];
}

// 倒下的原因：最后几秒里掉的血，哪一种来源占得最多
export function whyDown(gs) {
  const log = gs.player.hurtLog, end = gs.run.time, last = log.filter((h) => end - h.t <= EXPLAIN.window);
  const sum = last.reduce((a, h) => a + h.n, 0);
  if (!sum) return null;
  const by = {};
  for (const h of last) { const k = `${h.from || ''}|${h.kind}`; by[k] = (by[k] || 0) + h.n; }
  const [k, n] = Object.entries(by).sort((a, b) => b[1] - a[1])[0], [from, kind] = k.split('|');
  if (!from || n / sum < EXPLAIN.main) return null;
  const how = { contact: '撞的', shot: /自爆$/.test(from) ? '炸的' : '的子弹打的', skill: '的技能打的' }[kind];
  if (!how) return null;
  const has = (el) => [...gs.weapons.owned.values()].some((w) => w.hasElement && w.hasElement(el));
  const dash = kind === 'contact' && Object.values(ENEMIES).some((d) => d.name === from && d.behavior && d.behavior.type === 'charger');
  const tip = kind === 'shot' && !/自爆$/.test(from) && !has('ice') ? '。带上冰能拦子弹' : dash && !has('earth') ? '。带上土能截停突进' : '';
  return `最后 ${EXPLAIN.window} 秒掉的血，${Math.round((n / sum) * 100)}% 是${from}${how}${tip}`;
}
