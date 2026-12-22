// 技能板等级色的复现动作（T-099，只在 tools/）。页面和 tools/test/skill-frame-shots.mjs 共用。
export function makeActions(win) {
  const g = () => win.__ES.scene.getScene('Game');
  const load = (p) => win.eval(`import(new URL('./src/${p}', location.href).href)`);
  const wait = async (fn, ms = 20000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw Error('等待超时'); await new Promise((r) => setTimeout(r, 50)); } };
  const A = {
    async enter(endless = false) {
      const sm = win.__ES.scene;
      await wait(() => sm.getScene('Menu')?.sys.isActive() || g()?.sys.isActive() || sm.isPaused('Game'));
      const { Save } = await load('systems/save.js');
      if (!A.setRun) { A.setRun = Save.setRun; Save.setRun = () => {}; } // 试玩不留续局
      A.close();
      for (const k of ['Hud', 'Game', 'Menu']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k);
      sm.start('Game', { stage: 1, main: 'laser', seed: 930, endless: endless ? 'solo' : undefined });
      await wait(() => g()?.sys.isActive() && g().weapons?.owned.size === 1 && sm.isActive('Hud'));
      const gs = g();
      gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.encounters.update = () => {};
      gs.player.takeDamage = () => false;
    },
    // 学到指定等级：走正式的升级入口
    learn(id, level) { const u = g().upgrades; for (let i = 0; i < 9 && g().weapons.levelOf(id) < level; i++) { const c = u.candidates().find((x) => x.kind === 'weapon' && x.id === id); if (!c) break; u.apply(c); } },
    fuse() { const u = g().upgrades, c = u.candidates().find((x) => x.kind === 'fusion'); if (c) u.apply(c); return !!c; },
    spec(active) { const u = g().upgrades, c = u.candidates().find((x) => x.kind === 'spec' && !!x.spec.active === active); if (c) u.apply(c); return !!c; },
    starter(level) { g().weapons.owned.get('laser').level = level; },
    levelUp() { return win.__ES.scene.getScene('LevelUp'); },
    // 正式快照 → 重开读档，看续局后的框色
    async resume() {
      const { snapshot } = await load('systems/run-save.js');
      const snap = JSON.parse(JSON.stringify(snapshot(g())));
      A.close();
      const old = g().weapons, sm = win.__ES.scene;
      sm.stop('Hud');
      sm.stop('Game');
      sm.start('Game', { resume: snap });
      await wait(() => g()?.sys.isActive() && g().weapons && g().weapons !== old && win.__ES.scene.isActive('Hud'));
      await new Promise((r) => setTimeout(r, 600));
    },
    close() { const sm = win.__ES.scene; if (g()?.xp) g().xp.pending = 0; // 没选就关：清掉待选次数，不然马上又弹
      for (const k of ['LevelUp', 'Pause', 'ActiveTip']) if (sm.isActive(k)) sm.stop(k); if (sm.isPaused('Game')) sm.resume('Game'); },
    // 打开正式升级界面；pick = 过滤要摆出来的候选
    async open(pick) {
      A.close();
      const gs = g(), u = gs.upgrades;
      if (pick) { const list = pick(u.candidates()); const old = u.choices; u.choices = () => list; try { gs.xp.pending = 1; gs.openLevelUp(); } finally { u.choices = old; } } else { gs.xp.pending = 1; gs.openLevelUp(); }
      await wait(() => A.levelUp()?.sys.isActive() && A.levelUp().layout?.length);
      await new Promise((r) => setTimeout(r, 700));
    },
    // 同一个元素的五级候选（火）：只摆画面，数据是正式候选改目标等级
    fiveLevels(from = 1) { return A.open((all) => { const c = all.find((x) => x.kind === 'weapon' && x.id === 'flame'); return [from, from + 1, from + 2].filter((l) => l <= 5).map((l) => ({ ...c, level: l, isNew: l === 1 })); }); },
    passives() { return A.open((all) => all.filter((x) => x.kind === 'passive').slice(0, 3)); },
    group() { return A.open((all) => { const pairs = all.filter((x) => x.kind === 'fusion' || x.kind === 'spec'); return [g().upgrades.groupFusion(pairs), ...all.filter((x) => x.kind === 'weapon' || x.kind === 'passive').slice(0, 2)]; }); },
  };
  return A;
}
