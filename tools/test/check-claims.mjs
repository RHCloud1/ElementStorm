// 代码完成声明检查（设计指导 §7："建议 CI 检查新增任务编号唯一、DONE 不留占位符、测试路径存在"）。
// 扫描 www/src 和 tools/test 里带 @feature 的 JSDoc 块：
//   - 必须有 @module @feature @owner @status；@status ∈ IN_PROGRESS / REVIEW / DONE
//   - 每个子编号（例如 ES-FORM-01.a）只能出现在一个声明块里
//   - DONE：@evidence / @completed 不能是 pending 或 <占位符>，@owner 不能是占位符
//   - @verify 里写到的 tools/test/*.mjs 文件必须存在
// 纯 Node，不需要浏览器。用法：node tools/test/check-claims.mjs（在仓库根目录）→ 打印 JSON，errors 为空即通过。
/**
 * @module M10
 * @feature ES-BASE-02.a
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读文件、不改代码；声明格式不对就失败
 * @depends 设计指导 §7
 * @verify tools/test/check-claims.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import path from 'node:path';

const roots = ['www/src', 'tools/test'];
const files = [];
const walk = (d) => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.(m?js)$/.test(f.name)) files.push(p);
  }
};
for (const r of roots) if (fs.existsSync(r)) walk(r);

const errors = [];
const claims = [];
const seen = new Map();
const STATUS = new Set(['IN_PROGRESS', 'REVIEW', 'DONE']);
const placeholder = (v) => !v || /^pending\b/i.test(v) || /<[^>]*>/.test(v);
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\/\*\*([\s\S]*?)\*\//g)) {
    const body = m[1];
    if (!/@feature\s/.test(body) || /模板|不代表本次已经实现/.test(body)) continue;
    const line = src.slice(0, m.index).split('\n').length;
    // 标记可以一行一个，也可以写在同一行（"@module M07 @feature ES-X-01 @owner Codex @status REVIEW"）：值到下一个 @标记或行尾为止
    const tag = (k) => {
      const r = body.match(new RegExp(`@${k}\\s+([^@\\n]*)`));
      return r ? r[1].replace(/\s*\*\s*$/, '').trim() : null;
    };
    const c = { file: f, line, module: tag('module'), feature: tag('feature'), owner: tag('owner'), status: tag('status'), verify: tag('verify'), evidence: tag('evidence'), completed: tag('completed') };
    claims.push(c);
    const where = `${f}:${line}`;
    for (const k of ['module', 'feature', 'owner', 'status']) if (!c[k]) errors.push(`${where}：缺少 @${k}`);
    if (c.status && !STATUS.has(c.status)) errors.push(`${where}：@status 只能是 IN_PROGRESS / REVIEW / DONE（现在是 ${c.status}）`);
    for (const id of (c.feature || '').split(/[,，\s]+/).filter(Boolean)) {
      if (!/^ES-[A-Z0-9]+-\d+(\.[a-z0-9]+)?$/.test(id)) errors.push(`${where}：任务编号格式不对 ${id}`);
      if (seen.has(id)) errors.push(`${where}：任务编号 ${id} 重复（另见 ${seen.get(id)}）`);
      else seen.set(id, where);
    }
    if (c.status === 'DONE') {
      if (placeholder(c.evidence)) errors.push(`${where}：DONE 但 @evidence 还是占位`);
      if (placeholder(c.completed)) errors.push(`${where}：DONE 但 @completed 还是占位`);
      if (placeholder(c.owner)) errors.push(`${where}：DONE 但 @owner 还是占位`);
    }
    for (const p of (c.verify || '').match(/tools\/test\/[\w.-]+\.mjs/g) || []) if (!fs.existsSync(p)) errors.push(`${where}：@verify 写的 ${p} 不存在`);
  }
}

const byStatus = {};
for (const c of claims) byStatus[c.status] = (byStatus[c.status] || 0) + 1;
console.log(JSON.stringify({ claims: claims.length, features: seen.size, byStatus, list: claims.map((c) => `${c.feature} [${c.status}] ${c.file}:${c.line}`), errors }, null, 1));
