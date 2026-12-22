// T-102：见 fusion-breakdown.mjs（灼热射线较慢，按场景拆 5 份）
process.env.PAIR = 'fire+light';
process.env.PART = '1/5';
await import('./fusion-breakdown.mjs');
