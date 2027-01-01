// 试炼题的走位机器人（check-quiz-2、measure-quiz 共用）：照提示走，真掉血；move = false 就站着不动
/**
 * @module M12
 * @feature ES-QUIZ-03.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只给方向，不改技能和怪；返回过没过、数到几、用了几秒、剩多少血
 * @depends systems/quiz.js, tools/test/lib/sandbox.js
 * @verify tools/test/check-quiz-2.mjs
 * @evidence pending
 * @completed pending
 */
export const open = async (S, id, over = {}) => {
  await S.page.evaluate(async ({ id, over }) => { const { QUIZ } = await import('./src/config/quiz.js'); Object.assign(QUIZ[id], over); }, { id, over });
  await S.start([], { quiz: id });
  await S.page.waitForFunction((id) => window.T.g.quiz && window.T.g.quiz.id === id, id, { timeout: 8000 });
};
export const play = (S, id, move) => S.page.evaluate(({ id, move }) => {
  const { T } = window, { g, p } = T, q = g.quiz, O = { x: 0, y: 0 }; delete p.takeDamage; g.upgrades.recalcPlayer(); p.hp = p.stats.maxHp;
  let ripe = false;
  const dist = (e) => Math.hypot(e.x - p.x, e.y - p.y);
  const at = (l) => ({ x: l.reduce((s, e) => s + e.x, 0) / (l.length || 1), y: l.reduce((s, e) => s + e.y, 0) / (l.length || 1) });
  const go = (x, y, near = 0) => { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); return d <= near || d < 6 ? O : { x: dx / d, y: dy / d }; };
  const first = (l) => l.reduce((m, e) => (!m || dist(e) < dist(m) ? e : m), null);
  const away = (e, k) => { const d = e ? dist(e) : 1e9; return d < k ? { x: (p.x - e.x) / (d || 1), y: (p.y - e.y) / (d || 1) } : O; };
  const way = {
    // 离精英不近不远，小怪贴上来就让开
    light: () => { const e = q.tagged('elite')[0], m = first(q.tagged('mob')); if (m && dist(m) < 90) { const a = away(m, 90); return e && dist(e) > 270 ? go(e.x, e.y) : a; } return !e ? O : dist(e) > 260 ? go(e.x, e.y) : away(e, 170); },
    // 先退着不烧到，等整排挤紧，再迎上去
    fire: () => { const r = q.tagged('row'); if (!r.length) return O; const ds = r.map(dist), c = at(r), wide = Math.max(...r.map((e) => Math.hypot(e.x - c.x, e.y - c.y))); ripe = ripe && q.fireN === q.dir || wide < 130; q.fireN = q.dir; return ripe || q.lit ? (Math.min(...ds) > 110 ? go(c.x, c.y) : away(first(r), 80)) : Math.min(...ds) < 300 ? away(first(r), 300) : O; },
    water: () => { const e = q.tagged('big')[0]; return !e ? O : dist(e) > 130 ? go(e.x, e.y) : away(e, 70); },
    wind: () => { const a = at(q.tagged('A')), b = at(q.tagged('B')), d = Math.hypot(a.x - b.x, a.y - b.y) || 1; return go(a.x + ((a.x - b.x) / d) * 150, a.y + ((a.y - b.y) / d) * 150, 20); },
    // 有犀牛冲过来、震地又没好，就横着让开
    earth: () => { const d = q.tagged('rhino').find((e) => e.dashing && dist(e) < 330 && e.bX * (p.x - e.x) + e.bY * (p.y - e.y) > 0), w = T.w.owned.get('guard'); return d ? (w.pulseT > dist(d) / 620 + 0.15 ? { x: -d.bY, y: d.bX } : O) : away(first(q.tagged('rhino')), 190); },
    // 直着走，快贴上了再走，隔一阵掉头
    poison: () => { const e = first(q.tagged('prey')); return !e || dist(e) > 170 ? O : Math.floor(q.t / 6) % 2 ? { x: 1, y: 0 } : { x: -1, y: 0 }; },
  }[id];
  g.inputCtl.getDirection = () => (move ? way() : O);
  for (let i = 0; i < 60 * 62 && !q.done && !g.run.over; i++) T.go(1 / 60);
  const r = q.done || q.result();
  return { won: r.won, n: q.n, sec: Math.round(q.t), miss: q.miss, hp: Math.round(p.hp), line: r.line };
}, { id, move });
