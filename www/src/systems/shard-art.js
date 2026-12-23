// 元素碎片图标（ES-FARM-01）：一簇三根晶柱，颜色取自元素色（浅色受光面、本色、深色背光面 + 深描边 + 高光），运行时画一次存成贴图。
// 战斗掉落、HUD、研修、主界面共用。原画到位后换成图集即可，shardTex 的调用处不用动。
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';

const S = 96;
const INK = 'rgb(18,11,38)';

const css = (a, b, k) => `rgb(${[16, 8, 0].map((n) => Math.round(((a >> n) & 255) * (1 - k) + ((b >> n) & 255) * k)).join(',')})`;

export function shardTex(scene, el) {
  const key = 'shard-' + el;
  if (scene.textures.exists(key)) return key;
  const base = (ELEMENTS[el] || MAIN_ELEMENTS[el]).color;
  const t = scene.textures.createCanvas(key, S, S), c = t.context;
  c.lineJoin = 'round';
  const poly = (pts) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
  // 一根晶柱：底边中点 (x, y)，朝 lean 方向斜，高 h、半宽 w
  const prism = (x, y, h, w, lean) => {
    c.save();
    c.translate(x, y);
    c.rotate(lean);
    const top = [0, -h], l = [-w, -h * 0.68], m = [w * 0.18, -h * 0.6], r = [w, -h * 0.7];
    const lb = [-w * 0.72, 0], mb = [w * 0.12, h * 0.07], rb = [w * 0.72, -h * 0.02];
    poly([top, r, rb, mb, lb, l]);
    c.lineWidth = 7;
    c.strokeStyle = INK;
    c.stroke();
    for (const [pts, fill] of [
      [[top, l, m], css(base, 0xffffff, 0.72)],
      [[top, m, r], css(base, 0xffffff, 0.3)],
      [[l, m, mb, lb], css(base, 0xffffff, 0.12)],
      [[m, r, rb, mb], css(base, 0x120b26, 0.42)],
    ]) { poly(pts); c.fillStyle = fill; c.fill(); }
    poly([[-w * 0.62, -h * 0.6], [-w * 0.3, -h * 0.57], [-w * 0.26, -h * 0.14], [-w * 0.5, -h * 0.16]]);
    c.fillStyle = 'rgba(255,255,255,.55)';
    c.fill();
    c.restore();
  };
  prism(34, 82, 44, 11, -0.42);
  prism(64, 82, 50, 12, 0.4);
  prism(48, 86, 76, 17, 0.02);
  t.refresh();
  return key;
}
