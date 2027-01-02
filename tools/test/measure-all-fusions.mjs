// 全部融合同样走法比一遍（T-189 的后续：毒暗是不是太强，手动跑，只量不判定）：冷却不减，4 种走圈快慢，追逐和精英两种打法，和 measure-poison-fire 同一套
// 用法：gh workflow run check.yml --ref 分支 -f only="measure-all-fusions"
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), keys = await S.page.evaluate(async () => { const { PAIRS } = await import('./src/config/fusions.js'); return PAIRS.filter((c) => !c.hidden).map((c) => c.key); });
await S.page.context().browser().close();
globalThis.FORMS = keys.map((k) => ['fuse', k]);
globalThis.SEEDS = [1, 3, 5, 7];
globalThis.CDS = [1];
globalThis.WHERE = ['追逐', '精英'];
await import('./measure-poison-fire.mjs');
