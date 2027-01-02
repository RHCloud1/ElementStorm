/**
 * 「补齐材料」弹窗（ES-MAT-01）：研修、核心重洗缺材料时用晶核补上。负责人 2026-12-26：「材料没有了可以购买」。
 * 价格在 config/economy.js MAT_PRICE；扣款在 Save.buyMats。s.matDialog 给测试脚本和返回键用：{ offer, ok, buy(), close() }。
 * @module M08
 * @feature ES-MAT-01
 * @owner Claude（主要开发者，直接推 main；数值 Codex）
 * @status REVIEW
 * @contract 先写清买什么、花多少，点了才扣；晶核不够不扣，带去商城；连点只成交一次
 * @depends systems/save, config/economy.js, scenes/hub-kit
 * @verify tools/test/check-hub-motion.mjs
 * @evidence pending
 * @completed pending
 */
import { FONT } from '../config/game.js';
import { CSS } from '../config/palette.js';
import { CORES, matOffer } from '../config/economy.js';
import { MATERIALS } from '../config/endless.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { Save } from '../systems/save.js';
import { Sound } from '../systems/sound.js';
import { shardTex } from '../systems/shard-art.js';
import { RES_FRAME } from './SkillBar.js';
import { panel } from './StormTitle.js';
import { tapper, goldButton, dialogFrame, closeText, closeOut, toast } from './hub-kit.js';

const text = (s, x, y, str, size, color, bold = false) => s.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color });

// gaps：{ shard, essence, crystal, heart } 各缺多少；el：碎片是哪个元素；after：买完以后（刷新页面）
export function buyMats(s, el, gaps, after) {
  if (s.matDialog) return;
  Sound.play('pick');
  const offer = matOffer(gaps), short = Math.max(0, offer.cores - Save.cores), n = offer.items.length;
  const h = 350 + n * 84;
  const { layer, cx, top } = dialogFrame(s, h, '补齐材料', { w: 608 });
  offer.items.forEach((it, i) => {
    const y = top + 136 + i * 84, shard = it.key === 'shard';
    layer.add([panel(s, 540, 74, 0x18213f, 0.95, 14).setStrokeStyle(1, 0x55618a, 0.6).setPosition(cx, y),
      (shard ? s.add.image(cx - 232, y, shardTex(s, el)) : s.add.image(cx - 232, y, 'hud-resources', RES_FRAME[it.key])).setDisplaySize(50, 50),
      text(s, cx - 196, y, `${shard ? `${(ELEMENTS[el] || MAIN_ELEMENTS[el]).name}碎片` : MATERIALS[it.key].name} ×${it.n}`, 25, CSS.uiText, true).setOrigin(0, 0.5),
      s.add.image(cx + 178, y, 'hud-resources', RES_FRAME.cores).setDisplaySize(36, 36), text(s, cx + 202, y, String(it.cores), 25, '#c9b8ff', true).setOrigin(0, 0.5)]);
  });
  const y = top + 118 + n * 84;
  // 晶核不够、手上的金币够换：写出来，不然只看得到「去商城」（推算里最常卡的就是结晶，那时金币往往有一大堆）
  const gold = short * CORES.perCore, swap = short > 0 && Save.gold >= gold;
  if (swap) layer.add(text(s, cx, y + 26, `金币也能换：商城里 ${gold} 金币换 ${short} 枚`, 21, CSS.gold).setOrigin(0.5));
  layer.add(text(s, cx, y + (swap ? -4 : 6), short ? `现有 ${Save.cores} 晶核，还差 ${short}` : `现有 ${Save.cores} 晶核，买完剩 ${Save.cores - offer.cores}`, 22, short ? '#ffb38a' : '#c9d6ee').setOrigin(0.5));
  const close = () => { if (!s.matDialog) return; s.matDialog = null; closeOut(s, layer); };
  const buy = () => {
    if (!s.matDialog) return false;
    if (short) { s.scene.start('Shop'); return false; }
    const ok = Save.buyMats(el, gaps);
    close();
    if (!ok) return false;
    Sound.play('coin');
    after();
    toast(s, `材料补齐了，晶核 -${offer.cores}`);
    return true;
  };
  const go = goldButton(s, cx, y + 84, 420, 84, short ? '去商城补晶核' : `购买（${offer.cores} 晶核）`, { size: 31 });
  go.setInteractive({ useHandCursor: true });
  tapper(go, buy);
  layer.add(go);
  closeText(s, layer, cx, top + h - 46, close);
  s.matDialog = { layer, offer, swap, ok: !short, buy, close };
}
