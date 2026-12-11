// 占位启动场景（P0）。P1 会替换为 Boot → Menu → Game 的完整流程。
const ELEMENTS = [
  { name: '火', color: 0xff6a2b },
  { name: '水', color: 0x2e8bff },
  { name: '风', color: 0x4fe3a1 },
  { name: '电', color: 0xc77dff },
  { name: '冰', color: 0x8fe3ff },
];

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    const { width, height } = this.scale;
    this.add.text(width / 2, height * 0.35, '元素风暴', {
      fontFamily: 'sans-serif', fontSize: '84px', color: '#ffffff', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.add.text(width / 2, height * 0.35 + 90, 'ElementStorm · 开发中', {
      fontFamily: 'sans-serif', fontSize: '30px', color: '#8a90b0',
    }).setOrigin(0.5);

    ELEMENTS.forEach((el, i) => {
      const x = width / 2 + (i - 2) * 120;
      const y = height * 0.6;
      const orb = this.add.circle(x, y, 40, el.color, 0.9);
      this.add.text(x, y, el.name, { fontFamily: 'sans-serif', fontSize: '34px', color: '#0d0f1a', fontStyle: 'bold' }).setOrigin(0.5);
      this.tweens.add({ targets: orb, scale: 1.15, duration: 700, yoyo: true, repeat: -1, delay: i * 140, ease: 'Sine.easeInOut' });
    });
  }
}
