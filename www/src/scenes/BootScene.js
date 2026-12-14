// 启动场景：加载 www/assets/sprites/ 下的贴图（由 tools/art/build.py 生成），然后进入游戏。
// 换外部素材时保持文件名（key）不变即可。
import { GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { CSS, HEX } from '../config/palette.js';

export const SPRITE_KEYS = [
  'ground', 'fog', 'vignette', 'light', 'shadow', 'logo',
  'ground_marsh', 'ground_lava', 'ground_ice', 'ground_storm', 'ground_blight', 'ground_abyss',
  'player', 'player_core', 'slime', 'bat', 'golem', 'tidejelly', 'magmafiend', 'chest', 'coin',
  'beetle', 'leech', 'toad', 'imp', 'exploder', 'wolf', 'crystal', 'wisp', 'gargoyle',
  'spider', 'shroom', 'shade', 'eyeling', 'frostwitch', 'stormlord', 'broodmother', 'voideye',
  'glow', 'orb', 'spark', 'ember', 'ring', 'gem',
  'wave', 'blade', 'shard', 'beam', 'bloom', 'tornado',
  'item_magnet', 'item_shield', 'item_heal', 'item_bomb', 'spike', 'iceblock', 'boulder',
  'vortex', 'icearray', 'rain',
];

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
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
  }

  create() {
    this.scene.start('Menu');
  }
}
