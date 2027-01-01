// 启动场景：加载 www/assets/sprites/ 下的贴图（由 tools/art/build.py 生成），然后进入游戏。
// 换外部素材时保持文件名（key）不变即可。
import { GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { CSS, HEX } from '../config/palette.js';

export const SPRITE_KEYS = [
  'ground', 'fog', 'vignette', 'light', 'shadow', 'logo',
  'ground_marsh', 'ground_lava', 'ground_ice', 'ground_storm', 'ground_blight', 'ground_abyss',
  'player', 'player_core', 'slime', 'bat', 'golem', 'tidejelly', 'magmafiend', 'chest', 'coin',
  'beetle', 'leech', 'toad', 'imp', 'exploder', 'wolf', 'crystal', 'wisp', 'gargoyle', 'flea', 'rhino', 'skate', 'fluff', 'stove', 'needler', 'carrier', 'larva', 'priest', 'stalker',
  'spider', 'shroom', 'shade', 'eyeling', 'frostwitch', 'stormlord', 'broodmother', 'voideye',
  'glow', 'orb', 'spark', 'ember', 'ring', 'gem',
  'wave', 'blade', 'shard', 'beam', 'bloom', 'tornado',
  'item_magnet', 'item_shield', 'item_heal', 'item_bomb', 'spike', 'iceblock', 'boulder',
  'vortex', 'icearray', 'rain',
];

import { loadHudAssets } from './SkillBar.js';
import { loadEventArt } from '../systems/event-art/painted.js';
import { loadWorldArt } from '../config/world-art.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    this.load.image('storm-title', 'assets/storm-title.png');
    this.load.image('storm-worlds', 'assets/storm-worlds.png');
    // 简单的加载条
    const w = 360;
    const x = (GAME_WIDTH - w) / 2;
    const y = GAME_HEIGHT / 2;
    this.add.rectangle(x, y, w, 6, HEX.uiBorder).setOrigin(0, 0.5);
    const bar = this.add.rectangle(x, y, 1, 6, HEX.uiAccent).setOrigin(0, 0.5);
    this.add.text(GAME_WIDTH / 2, y - 40, '元素风暴', {
      fontFamily: 'sans-serif', fontSize: '40px', color: CSS.uiText,
    }).setOrigin(0.5);
    this.load.on('progress', (p) => { bar.width = Math.max(1, w * p); });

    for (const key of SPRITE_KEYS) this.load.image(key, `assets/sprites/${key}.png`);
    // ES-VFX-09.b · tools/art/element-textures.mjs 离线生成，运行时不做逐像素计算。
    for (const key of ['ice-prism', 'frost-lace', 'frost-script', 'venom-pearl', 'venom-mist']) {
      this.load.image(key, `assets/fx/${key}.png`);
    }
    this.load.spritesheet('fire-stream', 'assets/fx/fire-stream.png', { frameWidth: 256, frameHeight: 256 });
    this.load.spritesheet('fire-lick', 'assets/fx/fire-lick.png', { frameWidth: 88, frameHeight: 88 }); // 余火：4 种 × 10 格烧尽（tools/art/fire_lick.py）
    this.load.spritesheet('venom-splash', 'assets/fx/venom-splash.png', { frameWidth: 128, frameHeight: 128 });
    // 战斗栏 v3（T-024A，Codex docs/art/hud-v3）：九元素图集 3×3（每格 192）、火焰旋风原画、框 / 角标 SVG（按 2 倍显示尺寸栅格化）
    loadHudAssets(this);
    loadEventArt(this);
    // T-034：主角 / 史莱姆 / 蝙蝠 / 三种甲虫 / 精英皇冠新贴图（Codex world-01 / 02）
    loadWorldArt(this);
  }

  create() {
    this.scene.start('Menu');
  }
}
