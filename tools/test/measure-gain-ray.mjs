// measure-gain 只量扫出来变少的那几项，8 种站位；另一半在 measure-gain-push
globalThis.SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
globalThis.ONLY = globalThis.ONLY || [['fuse', 'light+poison'], ['spec', 'light', 1], ['lv5', 'void']];
await import('./measure-gain.mjs');
