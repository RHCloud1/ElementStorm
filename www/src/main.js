// 游戏入口：竖屏 720x1280 设计分辨率，按屏幕等比缩放。
import { GAME_WIDTH, GAME_HEIGHT, COLORS } from './config/game.js';
import { BootScene } from './scenes/BootScene.js';
import { GameScene } from './scenes/GameScene.js';
import { WeaponSelectScene } from './scenes/WeaponSelectScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { PauseScene } from './scenes/PauseScene.js';
import { DebugScene } from './scenes/DebugScene.js';
import { LabScene } from './scenes/LabScene.js';
import { HudScene } from './scenes/HudScene.js';
import { ActiveTipScene } from './scenes/ActiveTipScene.js';
import { SpecPrefScene } from './scenes/SpecPrefScene.js';
import { StudyScene } from './scenes/StudyScene.js';
import { LevelUpScene } from './scenes/LevelUpScene.js';
import { GameOverScene } from './scenes/GameOverScene.js';
import { CodexScene } from './scenes/CodexScene.js';
import { TalentScene } from './scenes/TalentScene.js';
import { CharacterSelectScene } from './scenes/CharacterSelectScene.js';
import { ShopScene } from './scenes/ShopScene.js';
import { RuneScene } from './scenes/RuneScene.js';
import { installSettingsHooks } from './systems/settings.js';
import { Cloud } from './systems/cloud.js';
import { AccountPanel } from './scenes/account-panel.js';

installSettingsHooks(); // 设置：特效强度缩粒子数量、震动开关（systems/settings.js）

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: COLORS.background,
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: { activePointers: 2 },
  render: { antialias: true, powerPreference: 'high-performance' },
  // 数组顺序 = 绘制顺序（后面的盖在前面上）
  scene: [BootScene, MenuScene, WeaponSelectScene, GameScene, HudScene, LevelUpScene, GameOverScene, PauseScene, DebugScene, LabScene, CodexScene, TalentScene, CharacterSelectScene, ActiveTipScene, SpecPrefScene, StudyScene, ShopScene, RuneScene],
});

// 调试/自动化测试用：浏览器控制台可通过 window.__ES 访问游戏实例
window.__ES = game;

// 账号同步（ES-CLOUD-01）：存档要换成云端的 → 先收掉所有正在跑的页面（一局里的快照不会再写进来），换好再回主界面
Cloud.onReplace = (swap, note) => {
  const sm = game.scene, { RUNNING, SHUTDOWN } = Phaser.Scenes;
  const open = sm.scenes.filter((s) => s.sys.settings.status >= RUNNING && s.sys.settings.status < SHUTDOWN);
  for (const s of open) sm.stop(s.sys.settings.key);
  swap();
  if (note) game.registry.set('hub-note', note);
  if (open.length) sm.start('Menu'); // 还在加载：主界面稍后自己会出来
};
Cloud.onChange = () => {
  AccountPanel.refresh();
  const m = game.scene.getScene('Menu');
  if (m && m.sys.isActive() && m.view === 'home') m.refreshAccount();
};
AccountPanel.onNote = (text) => {
  if (Cloud.inRun()) return; // 等回复的时候已经开打了：不留到打完再说
  const shop = game.scene.getScene('Shop'); // 从商城的充值按钮登录的：就在商城说
  if (shop && shop.sys.isActive()) { shop.toast(text); return; }
  game.registry.set('hub-note', text);
  const m = game.scene.getScene('Menu');
  if (m && m.sys.isActive() && m.view === 'home') m.showNote(); // 主界面正在重开：它出来时自己会说
};
Cloud.inRun = () => { const s = game.scene.getScene('Game'); return !!s && s.sys.settings.status >= Phaser.Scenes.START && s.sys.settings.status < Phaser.Scenes.SHUTDOWN; };

// 安卓返回键（android/…/MainActivity.java 调用）：返回 true = 游戏处理了；false = 外壳把 App 切到后台
window.__esBack = () => {
  const sm = game.scene;
  const on = (k) => sm.isActive(k);
  if (AccountPanel.isOpen) { AccountPanel.close(); return true; }
  if (on('Lab')) { sm.getScene('Lab').close(); return true; }
  if (on('Debug')) { sm.getScene('Debug').scene.stop(); sm.getScene('Game').scene.resume(); return true; }
  if (on('Pause')) { sm.getScene('Pause').scene.stop(); sm.getScene('Game').scene.resume(); return true; }
  if (on('LevelUp')) {
    sm.getScene('LevelUp').back(); // 底部面板逐层返回（T-081）；手牌上不做事（必须选或跳过）
    return true;
  }
  if (on('GameOver')) return true; // 必须在界面里选
  if (on('Game')) { sm.getScene('Hud').openPause(); return true; }
  // 局外各页：先关弹窗，再回进来的那一页（ES-HUB-01）
  for (const k of ['Shop', 'CharacterSelect']) {
    if (!on(k)) continue;
    const s = sm.getScene(k);
    if (s.panel) s.closeBuy(); else s.scene.start('Menu');
    return true;
  }
  for (const k of ['Study', 'Rune']) if (on(k)) { sm.getScene(k).back(); return true; }
  if (on('SpecPref')) { const s = sm.getScene('SpecPref'); s.scene.start(s.from); return true; }
  for (const k of ['Codex', 'Talent', 'WeaponSelect']) if (on(k)) { sm.getScene(k).scene.start('Menu'); return true; }
  if (on('Menu')) return sm.getScene('Menu').back();
  return false;
};
