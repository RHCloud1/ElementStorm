// 安全区（Codex hud-v2 §01 / T-024B）：按 canvas 实际投影算出被刘海 / 手势条挡住的逻辑像素。
// 先扣掉 FIT 已留的黑边，再除以显示缩放比。测试可设 window.__ES_SAFE = { top, bottom }（逻辑像素）直接模拟。
import { GAME_HEIGHT } from '../config/game.js';

let probe = null;
function envInsets() {
  if (typeof document === 'undefined') return { top: 0, bottom: 0 };
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
      + 'padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);';
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  return { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
}

// 返回被遮挡的逻辑像素 { top, bottom }
export function safeInsets(game) {
  if (typeof window !== 'undefined' && window.__ES_SAFE) return { top: window.__ES_SAFE.top || 0, bottom: window.__ES_SAFE.bottom || 0 };
  const cv = game && game.canvas;
  if (!cv) return { top: 0, bottom: 0 };
  const r = cv.getBoundingClientRect();
  if (!(r.height > 0)) return { top: 0, bottom: 0 };
  const e = envInsets();
  const k = GAME_HEIGHT / r.height;
  const top = Math.max(0, e.top - r.top) * k;
  const bottom = Math.max(0, e.bottom - (window.innerHeight - r.bottom)) * k;
  return { top: Math.round(top), bottom: Math.round(bottom) };
}

// 超过预留才挪：挪「超出值 + 8」
export const SAFE_RESERVE = { top: 10, stage: 42, endless: 46 };
export function safeShift(inset, reserve) {
  return inset > reserve ? Math.round(inset - reserve + 8) : 0;
}
