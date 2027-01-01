// 试炼题试数值：每题几档，照提示走三局、站着不动两局，只写数不判对错。用法（CI：check.yml only=measure-quiz）：node measure-quiz.mjs [url] [outDir]
/**
 * @module M12
 * @feature ES-QUIZ-04.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 不在全套里；想过的题应该「照提示能过、站着过不了」
 * @depends tools/test/lib/quiz-bot.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { writeFileSync } from 'node:fs';
import { sandbox } from './lib/sandbox.js';
import { open, play } from './lib/quiz-bot.js';
const SETS = {
  light: [{}, { harm: 0.7 }, { minions: 6, harm: 0.6 }, { harm: 1.4 }],
  fire: [{}, { foeHp: 300 }, { foeHp: 300, gap: 75 }, { foeHp: 420, gap: 75, within: 4 }],
  water: [{}, { kb: 0 }, { kb: 0, lv: 2 }, { kb: 0, minions: 3 }],
  wind: [{}, { apart: 1.8 }, { apart: 1.0 }, { lv: 1 }],
  earth: [{}, { harm: 0.5 }, { harm: 0.5, goal: 8 }, { foes: 2, harm: 0.8 }],
  poison: [{}, { pace: 2 }, { apart: 60 }, { pace: 2, apart: 60, harm: 0.7 }],
};
const S = await sandbox(process.argv), R = [];
try {
  for (const [id, sets] of Object.entries(SETS)) for (const set of sets) for (const [move, n] of [[true, 3], [false, 2]]) for (let k = 0; k < n; k++) { await open(S, id, { ...sets.reduce((o, x) => { for (const f of Object.keys(x)) o[f] = undefined; return o; }, {}), ...(await S.page.evaluate(async (id) => { const { QUIZ } = await import('./src/config/quiz.js'); window.__Q = window.__Q || JSON.parse(JSON.stringify(QUIZ)); return window.__Q[id]; }, id)), ...set }); R.push({ id, set, move, ...(await play(S, id, move)) }); }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
writeFileSync(`${S.out}/measure-quiz.json`, JSON.stringify(R));
await S.finish({ games: R.length });
