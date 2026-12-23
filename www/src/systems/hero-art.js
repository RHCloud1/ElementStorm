/**
 * 角色的袍子颜色：五个角色共用一张法师原画（w-player），招募的四位只把紫色布料换成自己的颜色，金边、眼睛、胸扣不动。
 * 商城、角色页、主界面底栏、战场都用 heroTex 给的贴图键；以后有单独原画时在这里直接换键。
 * 颜色在 config/characters.js 的 robe：{ hue 目标色相 0～360, sat 饱和度倍率, light 亮度倍率, lift 提亮 }。第一次用到时在内存里转一份，不占安装包。
 * @module M08
 * @feature ES-HUB-01.robe
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只换贴图键，尺寸和原图一样；漫游者 / 没有 robe 的角色用原图；原图没加载到时回退旧主角图
 * @depends M08/config.characters robe, config/world-art player
 * @verify tools/test/check-hub.mjs
 * @evidence pending
 * @completed pending
 */
import { CHARACTERS } from '../config/characters.js';

const SRC = 'w-player';
const clamp1 = (v) => Math.max(0, Math.min(1, v));

export function heroTex(scene, id) {
  const tx = scene.textures;
  if (!tx.exists(SRC)) return 'player';
  const robe = CHARACTERS[id] && CHARACTERS[id].robe;
  if (!robe) return SRC;
  const key = `${SRC}-${id}`;
  if (tx.exists(key)) return key;
  const src = tx.get(SRC).getSourceImage();
  const t = tx.createCanvas(key, src.width, src.height);
  const q = t.context;
  q.drawImage(src, 0, 0);
  const im = q.getImageData(0, 0, src.width, src.height);
  dye(im.data, robe);
  q.putImageData(im, 0, 0);
  t.refresh();
  return key;
}

// 色相离 272°（原画的紫）35° 以内的像素整个换掉，35°～55° 渐变过渡，其他颜色和近似灰黑的不动
function dye(d, { hue, sat = 1, light = 1, lift = 0 }) {
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
    if (c < 0.04) continue;
    const h = 60 * (max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4);
    const w = clamp1((55 - Math.abs(h - 272)) / 20);
    if (!w) continue;
    const l0 = (max + min) / 2, s0 = c / Math.max(0.001, 1 - Math.abs(2 * l0 - 1));
    const l = Math.min(0.97, l0 * light + lift * Math.min(1, l0 * 3)), a = clamp1(s0 * sat) * Math.min(l, 1 - l);
    const ch = (n) => { const k = (n + hue / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    d[i] += (ch(0) * 255 - d[i]) * w;
    d[i + 1] += (ch(8) * 255 - d[i + 1]) * w;
    d[i + 2] += (ch(4) * 255 - d[i + 2]) * w;
  }
}
