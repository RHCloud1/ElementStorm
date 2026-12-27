// 只放大能点的范围，样子不动（T-137）：360 宽的手机上一个游戏像素只有半个屏幕像素，字按钮常常只有二十几像素高，容易点空。
// touchPad(文字或图片, 左右各加, 上加, 下加)；容器直接改 setSize 就行，不用它。
/**
 * @module M11
 * @feature ES-PHONE-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只改热区；屏幕上能点的东西在 360 宽的手机上不小于 40 像素
 * @depends Phaser 输入热区
 * @verify tools/test/check-phone.mjs
 * @evidence pending
 * @completed pending
 */
export function touchPad(o, x, top, bottom = top) {
  if (!o.input) o.setInteractive({ useHandCursor: true });
  o.input.hitArea = new Phaser.Geom.Rectangle(-x, -top, o.width + x * 2, o.height + top + bottom);
  o.input.customHitArea = true; // 改字的时候别把热区改回去
  return o;
}
