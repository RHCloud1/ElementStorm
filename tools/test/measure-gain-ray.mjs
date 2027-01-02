// measure-gain 只量光的融合
globalThis.ONLY = ['light+poison', 'earth+light', 'light+wind', 'light+thunder'].map((k) => ['fuse', k]);
await import('./measure-gain.mjs');
