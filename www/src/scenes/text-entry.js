// 打一行字的小表单（好友的分享码）、把一行字放进剪贴板。Phaser 里不能打字，所以是盖在画面上的网页表单；手机上能长按粘贴。
/**
 * @module M12
 * @feature ES-WEEK-01.entry
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 同时只开一个；返回键（main.js __esBack）关掉；关掉以后不留在页面上
 * @depends scenes/hub-panels.js weeklyPanel
 * @verify tools/test/check-weekly.mjs
 * @evidence pending
 * @completed pending
 */
import { FONT } from '../config/game.js';

const LOOK = `<style>
#es-entry{position:fixed;inset:0;z-index:10;display:flex;justify-content:center;align-items:flex-start;padding:max(18vh,env(safe-area-inset-top)) 16px 16px;box-sizing:border-box;background:rgba(5,8,20,.84)}
#es-entry form{width:100%;max-width:340px;box-sizing:border-box;padding:18px;border:1.5px solid #f0cd8a;border-radius:14px;background:#101830;color:#e8eefc}
#es-entry h2{margin:0 0 14px;font:bold 20px ${FONT};text-align:center;color:#f0c060}
#es-entry input{width:100%;box-sizing:border-box;height:44px;margin:0 0 8px;padding:0 12px;border:1px solid #3a4a78;border-radius:9px;background:#0a1226;color:#fff;font:16px ${FONT};outline:none;user-select:text;-webkit-user-select:text}
#es-entry p{min-height:20px;margin:0 0 10px;font:13px ${FONT};color:#ff9a8a}
#es-entry .row{display:flex;gap:8px}
#es-entry button{flex:1;height:44px;border:0;border-radius:9px;font:bold 16px ${FONT};background:#1c2748;color:#e8eefc}
#es-entry .main{background:linear-gradient(#ffe7a8,#f0b850);color:#412544}
</style>`;

let root = null;
export const TextEntry = {
  get open() { return !!root; },
  close() { if (root) root.remove(); root = null; },
  // go(text) 返回 { ok, message }：没成就把原因写在下面，成了就关掉、把话交给 done
  ask({ title, hint, ok, go, done }) {
    this.close();
    root = document.createElement('div');
    root.id = 'es-entry';
    root.innerHTML = `${LOOK}<form><h2></h2><input name="t" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="120"><p></p><div class="row"><button type="button">关闭</button><button type="submit" class="main"></button></div></form>`;
    const q = (s) => root.querySelector(s), input = q('input');
    q('h2').textContent = title;
    q('[type=submit]').textContent = ok;
    input.placeholder = hint;
    q('[type=button]').onclick = () => this.close();
    q('form').onsubmit = (e) => { e.preventDefault(); const r = go(input.value); if (!r.ok) { q('p').textContent = r.message; return; } this.close(); if (done) done(r); };
    // 点在表单上的事不往下传给游戏
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup']) root.addEventListener(ev, (e) => e.stopPropagation());
    document.body.appendChild(root);
    input.focus();
  },
};

// 放进剪贴板：新接口不行就用老办法。say(成没成)
export function copyText(s, say) {
  const old = () => {
    const a = document.createElement('textarea');
    a.value = s;
    a.style.cssText = 'position:fixed;left:-999px;top:0';
    document.body.appendChild(a);
    a.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* 这个环境不让用剪贴板 */ }
    a.remove();
    say(ok);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(() => say(true), old);
  else old();
}
