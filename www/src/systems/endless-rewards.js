// T-014 无尽时长奖励（Codex D18 §4，docs/design-review-endless.md）：定时金币 + 三种材料 + 首次达成奖励。
//   - 进入无尽时建立独立的结算记录 Save.data.endlessPending（局编号、入口、起点、已记分钟 / 档位、待领数、首次达成），
//     和主线结算分开（通关续战时主线已经结算过，不能拦住无尽）。
//   - 每帧在死亡判断之前按有效时间补齐所有跨过的整分钟和 5 分钟档（同帧死亡也拿得到），达标立刻写盘 + 拍快照。
//     T-039：advance 不自己写盘，由 GameScene.updateEndless 拍完快照后一次写（记录和快照同一次 setItem，同帧死亡由 endRun 清快照时一起写）。
//     兼容旧版写盘中间态（记录比快照多记了几分钟 / 几档）：恢复后重新跨过这些分钟只补本局显示，不再往记录里加、不再掉箱 / 提示。
//   - 复活不重发（已记分钟 / 档位在 run 上，跟快照走）；最终死亡不再复活或确认退出（GameScene.settle）才入账一次。
//   - 关应用不算退出：快照还在就接着打；快照没了（死在结算页时关掉 / 放弃了快照）→ 下次进主菜单或开新局时把孤儿记录入账。
//   - 旧快照（没有档位字段）：定时金币当时已经到账，不补发同一分钟；材料按历史有效时长补记一次。
/**
 * @module M12
 * @feature ES-ENDREW-01
 * @owner Claude（主要开发者，直接推 main；设计 Codex）
 * @status REVIEW
 * @contract 见文件头；数值在 config/endless.js（首测值）
 * @depends GameScene.updateEndless / settle, systems/save, systems/run-save
 * @verify tools/test/check-endless-reward.mjs
 * @evidence pending
 * @completed pending
 */
import { ENDLESS, TIER_EVERY, tierReward, FIRSTS, MATERIALS } from '../config/endless.js';
import { Save } from './save.js';

const EPS = 1e-6;
const KINDS = Object.keys(MATERIALS);

export function minuteGold(k) {
  return Math.min(ENDLESS.goldCap ?? Infinity, ENDLESS.goldBase + ENDLESS.goldGrow * (k - 1));
}

// 本局的结算记录（没有就建；局编号对不上说明是别的局留下的，先入账再建新的）
export function recordFor(run) {
  let rec = Save.data.endlessPending;
  if (rec && rec.runId !== run.id) { settleRecord(rec); rec = null; }
  if (!rec) {
    rec = Save.data.endlessPending = {
      runId: run.id, mode: run.endlessMode || 'continue', startAt: run.endlessAt || 0,
      minutes: run.endlessChests || 0, tiers: run.endlessTier || 0, gold: 0, essence: 0, crystal: 0, heart: 0, firsts: [], settled: false,
    };
    Save.markDirty();
  }
  return rec;
}

/**
 * 按有效时间补齐跨过的整分钟和档位。返回这一帧新达成的 { minutes: [k…], tiers: [{ k, at, add, firsts }] }（没有就 null）。
 * onMinute(k, gold)：每个新整分钟回调一次（宝箱、提示由 GameScene 处理）。
 */
export function advance(run, onMinute) {
  const elapsed = run.time - (run.endlessAt || 0);
  const mins = Math.floor(elapsed / 60 + EPS);
  const tiers = Math.floor(elapsed / (TIER_EVERY * 60) + EPS);
  if (run.endlessTier === undefined) run.endlessTier = 0; // 旧快照：材料按历史时长补记一次
  if (mins <= run.endlessChests && tiers <= run.endlessTier) return null;
  const rec = recordFor(run);
  const recMin = rec.minutes || 0, recTier = rec.tiers || 0; // 记录里已经记过的（旧版写盘中间态会比快照多）
  const got = { minutes: [], tiers: [], restored: 0 };
  while (run.endlessChests < mins) {
    const k = ++run.endlessChests;
    const gold = minuteGold(k);
    run.endlessGold += gold;
    run.endlessPendGold = (run.endlessPendGold || 0) + gold;
    run.gold += gold;
    if (k <= recMin) { got.restored++; continue; } // 记录里已有：只补本局显示
    rec.gold += gold;
    got.minutes.push(k);
    if (onMinute) onMinute(k, gold);
  }
  while (run.endlessTier < tiers) {
    const k = ++run.endlessTier;
    const at = k * TIER_EVERY;
    const add = tierReward(k);
    const pend = run.endlessMat || (run.endlessMat = {});
    for (const m of KINDS) if (add[m]) pend[m] = (pend[m] || 0) + add[m];
    if (k <= recTier) { got.restored++; continue; }
    for (const m of KINDS) if (add[m]) rec[m] += add[m];
    const firsts = [];
    const done = Save.data.endlessFirsts || {};
    if (FIRSTS[at] && !done[at] && !rec.firsts.includes(at)) { rec.firsts.push(at); firsts.push(at); }
    got.tiers.push({ k, at, add, firsts });
  }
  rec.minutes = Math.max(recMin, run.endlessChests);
  rec.tiers = Math.max(recTier, run.endlessTier);
  Save.markDirty(); // 调用方拍完快照后立刻 flush（同一次写盘）
  return got;
}

// 入账（只一次）：金币进钱包，材料进研究院库存，首次奖励记标记（晶核直接发）。返回入账内容（结算页显示）
export function settleRecord(rec) {
  if (!rec || rec.settled) return null;
  rec.settled = true;
  Save.addGold(rec.gold);
  const mat = Save.data.materials || (Save.data.materials = { essence: 0, crystal: 0, heart: 0 });
  for (const m of KINDS) mat[m] = (mat[m] || 0) + (rec[m] || 0);
  const done = Save.data.endlessFirsts || (Save.data.endlessFirsts = {});
  const firsts = [];
  for (const at of rec.firsts) {
    if (done[at]) continue;
    done[at] = Date.now();
    const f = FIRSTS[at];
    if (f && f.cores) Save.data.cores = (Save.data.cores || 0) + f.cores;
    firsts.push(at);
  }
  if (Save.data.endlessPending === rec || (Save.data.endlessPending && Save.data.endlessPending.runId === rec.runId)) Save.data.endlessPending = null;
  Save.flush();
  return { gold: rec.gold, essence: rec.essence, crystal: rec.crystal, heart: rec.heart, firsts };
}

// 别的局留下、已经没法继续的记录（快照没了或换了局）→ 入账。主菜单 / 开新局时调
export function settleOrphan(liveRunId = null) {
  const rec = Save.data.endlessPending;
  if (!rec) return null;
  const snapId = Save.data.run && Save.data.run.run ? Save.data.run.run.id : null;
  if (rec.runId === liveRunId || rec.runId === snapId) return null;
  return settleRecord(rec);
}

// HUD：下一档在几分钟、给什么、还差多少秒
export function nextTier(run) {
  const k = (run.endlessTier || 0) + 1;
  const at = k * TIER_EVERY;
  return { k, at, add: tierReward(k), left: Math.max(0, at * 60 - (run.time - (run.endlessAt || 0))), first: FIRSTS[at] && !(Save.data.endlessFirsts || {})[at] ? FIRSTS[at] : null };
}

export function matText(add) {
  return KINDS.filter((m) => add[m]).map((m) => `${MATERIALS[m].short} ${add[m]}`).join(' · ');
}
