// 事件美术的复现面板（只在 tools/，不进游戏包）。页面外层控制 iframe 里的正式游戏；tools/test/event-art-shots.mjs 也用同一套动作。
export function makeActions(win) {
  const g = () => win.__ES.scene.getScene('Game');
  const load = (p) => win.eval(`import(new URL('./src/${p}', location.href).href)`);
  const wait = async (fn, ms = 20000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw Error('等待超时'); await new Promise((r) => setTimeout(r, 50)); } };
  const A = {
    kind: 'altar',
    async enter() {
      await wait(() => win.__ES?.scene.getScene('Menu')?.sys.isActive());
      const { Energy } = await load('systems/energy.js');
      Energy.canStart = () => true;
      win.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', seed: 930 });
      await wait(() => g()?.sys.isActive() && g().encounters && win.__ES.scene.isActive('Hud'));
      const gs = g();
      gs.spawner.update = () => {};
      gs.bosses.update = () => {};
      gs.openLevelUp = () => {};
      gs.weapons.owned.get('laser').update = () => {};
      gs.player.takeDamage = () => false;
      const { Save } = await load('systems/save.js');
      Save.setRun = () => {}; // 试玩不留续局
      const up = gs.encounters.update.bind(gs.encounters);
      gs.encounters.update = (dt) => { if (gs.encounters.active) { if (!A.fade) gs.encounters.active.life = Math.max(gs.encounters.active.life, 30); up(dt); } }; // 不自动刷、不自动消失
    },
    // 放在相对玩家 (dx, dy)
    place(dx = 170, dy = -60) {
      const e = g().encounters, p = g().player;
      if (e.active) e.clear();
      e.spawn(A.kind, p.x + dx, p.y + dy);
    },
    async painted(on) { const { EVENT_ART } = await load('systems/event-art/painted.js'); EVENT_ART.painted = on; A.place(); },
    select(kind) { A.kind = kind; A.place(); },
    // 走到离事件点 d 的地方（刚好在触发圈外）
    near(d = 90) { const gs = g(), a = gs.encounters.active; if (a) gs.player.sprite.setPosition(a.x - d, a.y + 6); },
    trigger() { const gs = g(), a = gs.encounters.active; if (a) gs.player.sprite.setPosition(a.x, a.y); },
    reset() { for (const k of ['LevelUp', 'Pause']) if (win.__ES.scene.isActive(k)) win.__ES.scene.stop(k); if (g().sys.isPaused()) g().scene.resume(); A.place(); },
    corner(i) { const c = [[-900, -1300], [900, -1300], [900, 1300], [-900, 1300], [900, 0], [900, 420], [420, 0]][i]; A.place(c[0], c[1]); },
    async fx(id) { const { Settings } = await load('systems/settings.js'); Settings.setFx(id); },
    // 密集敌弹 + 经验晶体 + 普通宝箱，对照辨识度
    crowd() {
      const gs = g(), p = gs.player;
      for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 60 + i * 11; const e = gs.enemies.spawn(i % 3 ? 'slime' : 'crystal', p.x + Math.cos(a) * r + 90, p.y + Math.sin(a) * r, 1e6); e.speed = 0; }
      const b = { count: 6, spread: 1.2, speed: 0.01, damage: 0, radius: 9, color: 0xff6a8a, core: 0xffe0ea };
      for (const e of gs.enemies.list) gs.behaviors.shoot(e, b, 1, 0);
      gs.behaviors.shots.forEach((s, i) => { if (s.life > 0) { s.life = 999; s.x = p.x + Math.cos(i * 1.7) * (50 + i * 5) + 80; s.y = p.y + Math.sin(i * 1.7) * (50 + i * 5); } });
      for (let i = 0; i < 24; i++) { const a = i * 1.9; gs.xp.drop(p.x + Math.cos(a) * (130 + i * 9), p.y + Math.sin(a) * (130 + i * 9), 1 + (i % 12)); }
      gs.pickups.dropChest(p.x + 20, p.y - 190, true);
    },
    gray(on) { win.__ES.canvas.style.filter = on ? 'grayscale(1)' : ''; },
  };
  return A;
}

export function makePanel(frame, panel) {
  const win = () => frame.contentWindow;
  let A = null, gray = false;
  const log = document.createElement('pre');
  const btn = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = async () => { try { if (!A) { A = makeActions(win()); await A.enter(); A.place(); } await fn(); log.textContent = label; } catch (e) { log.textContent = String(e); } }; panel.append(b); };
  btn('进入场景 / 元素祭坛', () => A.select('altar'));
  btn('诅咒宝箱', () => A.select('cursed'));
  btn('切到原画版', () => A.painted(true));
  btn('切到程序版', () => A.painted(false));
  btn('走近（圈外一步）', () => A.near());
  btn('触发', () => A.trigger());
  btn('重置', () => A.reset());
  btn('密集怪、敌弹、经验、普通宝箱', () => A.crowd());
  btn('特效：低', () => A.fx('low'));
  btn('特效：高', () => A.fx('high'));
  btn('灰度 开 / 关', () => A.gray(gray = !gray));
  ['左上', '右上', '右下', '左下', '正右', '右下（按钮旁）', '刚出屏边'].forEach((n, i) => btn('屏外指引 · ' + n, () => A.corner(i)));
  panel.append(log);
}
