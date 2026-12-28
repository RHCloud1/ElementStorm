// 带取证的等待（T-148）：等一件事发生，等不到时说得出是哪一种「不动」。
// 页面里每 0.5 秒报一次现状（画了几帧、局内时间、开着哪些页面），经控制台送到测试进程，最近 40 条留在外面 ——
// 页面主线程卡死时照样看得到最后一条，还会用调试接口把它停下来，取出正卡在哪个函数。
// 判断标准是「还在不在往前走」，不是「等了多久」：机器慢但帧还在画就接着等；帧或局内时间停住 stall 毫秒就立刻报错；另有总上限 hard。
//   page-crashed   页面崩了              page-blocked   主线程没有回应（stack = 卡在哪）
//   test-blocked   测试进程自己卡住了    page-hidden    页面在后台，浏览器不给画
//   loop-stopped   帧不画了              clock-stopped  帧在画，局内时间不走（open = 开着哪些页面，看是暂停、选卡还是结算）
//   not-yet        都在走，条件一直没成立    page-error  页面报了错，条件没成立
/**
 * @module M10
 * @feature ES-WATCH-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只看不改游戏状态；成立时返回用了多久、多少帧；不成立时抛出的错误带 kind 和最近采样
 * @depends window.__ES（GameScene.run、ward）, playwright
 * @verify tools/test/check-watch.mjs
 * @evidence docs/design-v3/ward-timeout.md
 * @completed pending
 */
const TAG = '@@watch ', KEEP = 40, EVERY = 500;

function sampler([tag, every]) {
  const t0 = performance.now();
  setInterval(() => {
    const es = window.__ES;
    if (!es) return;
    const g = es.scene.getScene('Game'), r = g && g.run, w = g && g.ward;
    console.debug(tag + JSON.stringify({
      at: Math.round(performance.now() - t0), frame: es.loop.frame, fps: +es.loop.actualFps.toFixed(1), loop: es.loop.running, hidden: document.hidden,
      open: es.scene.getScenes(true).map((x) => x.sys.settings.key), paused: !!g && g.sys.isPaused(),
      t: r ? +r.time.toFixed(2) : null, over: !!(r && r.over), alive: !!(g && g.player && g.player.alive), hp: g && g.player ? Math.round(g.player.hp) : null,
      ward: w ? { tier: w.tier, still: +w.still.toFixed(2), on: w.on, show: +w.show.toFixed(2) } : null,
    }));
  }, every);
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const within = (p, ms) => Promise.race([p.then((v) => ({ v }), (e) => ({ e })), sleep(ms).then(() => null)]);

/** 在 page.goto 之前装上。clock = 该走的钟：'time' 局内时间（默认），'frame' 只看帧 */
export async function watch(page) {
  const log = [], errors = [];
  let crashed = false, lag = 0, tick = Date.now();
  page.on('console', (m) => { const s = m.text(); if (s.startsWith(TAG)) { log.push({ got: Date.now(), ...JSON.parse(s.slice(TAG.length)) }); if (log.length > KEEP) log.shift(); } });
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  page.on('crash', () => { crashed = true; });
  const beat = setInterval(() => { lag = Math.max(lag, Date.now() - tick - 250); tick = Date.now(); }, 250);
  if (beat.unref) beat.unref();
  await page.addInitScript(sampler, [TAG, EVERY]);
  // 主线程没回应时也能用：先接好，要用时让它停在当前那一行
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Debugger.enable');
  const stack = async () => {
    const got = new Promise((ok) => cdp.once('Debugger.paused', (e) => ok(e.callFrames.slice(0, 8).map((f) => `${f.functionName || '(匿名)'} ${f.url.split('/').slice(-1)[0]}:${f.location.lineNumber + 1}`))));
    cdp.send('Debugger.pause').catch(() => {});
    const r = await within(got, 5000);
    cdp.send('Debugger.resume').catch(() => {});
    return r && r.v ? r.v : [];
  };

  async function until(cond, { arg = null, clock = 'time', stall = 20000, hard = 240000, poll = 100, label = '' } = {}) {
    const t0 = Date.now(), errs0 = errors.length, first = log[log.length - 1] || null;
    lag = 0;
    let mark = '', moved = t0, framed = t0, frame = null, replied = t0, kind = null;
    const src = `!!(${cond.toString()})(${JSON.stringify(arg)})`; // 只带回真假：条件里写 && p.cells 这种会把整个场景搬回来，内存撑爆
    for (;;) {
      const r = crashed ? null : await within(page.evaluate(src), stall);
      if (r) replied = Date.now();
      if (r && r.v) {
        const last = log[log.length - 1] || {};
        return { ms: Date.now() - t0, frames: first && last.frame ? last.frame - first.frame : null, game: first && last.t !== null ? +(last.t - (first.t || 0)).toFixed(2) : null, fps: last.fps ?? null };
      }
      const s = log[log.length - 1], now = Date.now();
      if (s) {
        if (s.frame !== frame) { frame = s.frame; framed = now; }
        const m = clock === 'time' ? `${s.t}` : `${s.frame}`;
        if (m !== mark) { mark = m; moved = now; }
      }
      if (crashed) kind = 'page-crashed';
      else if (!r) kind = lag > stall / 2 ? 'test-blocked' : 'page-blocked';
      else if (now - moved > stall) kind = s && s.hidden ? 'page-hidden' : now - framed > stall ? 'loop-stopped' : 'clock-stopped';
      else if (now - t0 > hard) kind = 'not-yet';
      if (kind) {
        if (kind !== 'page-crashed' && errors.length > errs0) kind = `page-error（${kind}）`;
        const info = { kind, label, waited: now - t0, silent: now - replied, testLag: lag, errors: errors.slice(errs0), stack: kind.includes('page-blocked') ? await stack() : [], last: log.slice(-12) };
        const e = new Error(`WATCH ${kind} ${label}：等了 ${Math.round((now - t0) / 1000)} 秒，最后一条 ${JSON.stringify(s || null)}${info.stack.length ? '，卡在 ' + info.stack.join(' < ') : ''}`);
        e.watch = info;
        throw e;
      }
      await sleep(poll);
    }
  }
  return { until, log, errors };
}
