// check-kite 的挑数模式（SWEEP=1：把 config/enemies.js SPAWN.flank 换几个数都跑一遍）。用法：check.yml only=kite-sweep
process.env.SWEEP = '1';
await import('./check-kite.mjs');
