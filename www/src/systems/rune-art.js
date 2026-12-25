// 元素核心图标（ES-RUNE-01）：六边形的石头，边框是档位颜色（白绿蓝紫橙），里面是元素色的光和元素徽记；档位越高，框上的尖角越多。
// 运行时画一次存成贴图，原画到位后换成图集即可，runeTex 的调用处不用动。
import { elOf, TIERS } from '../config/runes.js';
import { HUD_ELEMENT_FRAME } from '../scenes/SkillBar.js';

const S = 160, C = S / 2;
const INK = 'rgb(18,11,38)';
const mix = (a, b, k) => `rgb(${[16, 8, 0].map((n) => Math.round(((a >> n) & 255) * (1 - k) + ((b >> n) & 255) * k)).join(',')})`;

export function runeTex(scene, el, q) {
  const key = `rune-${el}-${q}`;
  if (scene.textures.exists(key)) return key;
  const base = elOf(el).color, rim = TIERS[q - 1].color;
  const t = scene.textures.createCanvas(key, S, S), c = t.context;
  c.lineJoin = 'round';
  const hex = (r) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 - Math.PI / 2; c.lineTo(C + Math.cos(a) * r, C + Math.sin(a) * r); } c.closePath(); };
  // 尖角：绿 2 个（上下），蓝 4 个（四角），紫、橙 6 个，橙色的更长
  const spikes = [[], [0, 3], [1, 2, 4, 5], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5]][q - 1], len = q === 5 ? 78 : 73;
  for (const i of spikes) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2, p = (r, d) => [C + Math.cos(a + d) * r, C + Math.sin(a + d) * r];
    c.beginPath();
    c.moveTo(...p(54, -0.24));
    c.lineTo(...p(len, 0));
    c.lineTo(...p(54, 0.24));
    c.closePath();
    c.lineWidth = 6;
    c.strokeStyle = INK;
    c.stroke();
    c.fillStyle = mix(rim, 0xffffff, 0.35);
    c.fill();
  }
  const metal = c.createLinearGradient(0, C - 62, 0, C + 62);
  metal.addColorStop(0, mix(rim, 0xffffff, 0.55));
  metal.addColorStop(0.45, mix(rim, 0x120b26, 0.08));
  metal.addColorStop(1, mix(rim, 0x120b26, 0.5));
  hex(62);
  c.lineWidth = 7;
  c.strokeStyle = INK;
  c.stroke();
  c.fillStyle = metal;
  c.fill();
  hex(50);
  c.lineWidth = 4;
  c.stroke();
  const glow = c.createRadialGradient(C, C + 6, 4, C, C, 52);
  glow.addColorStop(0, mix(base, 0xffffff, 0.35));
  glow.addColorStop(0.55, mix(base, 0x120b26, 0.35));
  glow.addColorStop(1, mix(base, 0x120b26, 0.8));
  c.fillStyle = glow;
  c.fill();
  c.save();
  hex(50);
  c.clip();
  const f = scene.textures.getFrame('hud-elements', HUD_ELEMENT_FRAME[el] ?? 0);
  if (f) c.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, C - 38, C - 38, 76, 76);
  c.fillStyle = 'rgba(255,255,255,.14)'; // 上半面一道反光
  c.beginPath();
  c.moveTo(0, 0); c.lineTo(S, 0); c.lineTo(S, C - 26); c.lineTo(0, C - 4);
  c.closePath();
  c.fill();
  c.restore();
  t.refresh();
  return key;
}
