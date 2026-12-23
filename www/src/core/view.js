// 屏幕范围：主角永远在屏幕正中，所以「在不在屏幕里」按离主角的距离算，不读镜头（镜头数据要等画面刷新才更新，
// 自动测试一口气推进几十秒时会过期）。瞄准类技能只打屏幕里的怪、刷怪和回收贴着屏幕边，都用这里的函数。
import { GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';

export const HALF_W = GAME_WIDTH / 2;
export const HALF_H = GAME_HEIGHT / 2;

// 目标（中心点）在屏幕里吗；pad > 0 放宽、< 0 收紧（像素）
export function inView(player, o, pad = 0) {
  return Math.abs(o.x - player.x) < HALF_W + pad && Math.abs(o.y - player.y) < HALF_H + pad;
}

// 从主角朝 (ux, uy) 方向走多远碰到屏幕边（往外多留 pad 像素）
export function edgeDist(ux, uy, pad = 0) {
  const ax = Math.abs(ux), ay = Math.abs(uy);
  return Math.min(ax > 1e-6 ? (HALF_W + pad) / ax : Infinity, ay > 1e-6 ? (HALF_H + pad) / ay : Infinity);
}
