/** @module M01 @feature ES-FORM-01.a @owner Codex @status REVIEW
 * @contract 原路线保持 mains.js 的顺序，分支仅适用于起始觉醒。
 * @verify tools/test/check-forms.mjs
 */
export const alternatives = {
  flame: [
    { name: '留烬', desc: '每2.4秒留下余烬弧，烧伤越线的敌人。', mods: { emberArc: true }, dmgMul: 1.25 },
    { name: '回燃', desc: '首个向内越线的敌人引爆余烬，向外轰退附近敌人。', mods: { backdraft: true }, dmgMul: 1.2 },
  ],
  guard: [
    { name: '断层', desc: '第三震改为朝敌群推进的三段岩脊，保留前两震。', mods: { ridge: true }, dmgMul: 1.4 },
    { name: '地脊', desc: '末段升起巨岩，重击终点附近的敌人。', mods: { peak: true }, dmgMul: 1.45 },
  ],
  chain: [
    { name: '蓄电', desc: '留下一跳电荷，优先拦截近敌，2 秒后自动释放。', mods: { reserve: true }, dmgMul: 1.3 },
    { name: '回路', desc: '拦截电弧再跳向附近一名敌人，优先潮湿目标。', mods: { relay: true }, dmgMul: 1.2 },
  ],
};

export function pathFor(main, route) {
  return route === 'alternate' ? alternatives[main.id] : main.awaken;
}
