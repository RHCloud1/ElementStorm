// 发布脚本 android/publish.sh 的检查（ES-RELEASE-01，T-149）：本地临时仓库 + 假的 gh，不联网、不真发。
//   第一次发 / 先打好标签再发 / 同版本同提交（不许、允许覆盖）/ 同版本不同提交 / 附注标签（对得上、对不上）/
//   创建时没权限、断网 / 查发布状态断网 / 查标签断网 / 有发布没标签 / 发的过程中标签被别人占了 / 少一个包 / 摘要里的 SHA-256
//   假 gh 和真的一样：create 不给 --target 时标签落在默认分支上（v0.1.21 就是这样落错的）
// 用法（CI：tools/test/ci.sh，android.yml 打包前也跑）：node check-release.mjs → 打印 JSON（errors 为空即通过）
/**
 * @module M10
 * @feature ES-RELEASE-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头；全程不碰真的远端
 * @depends android/publish.sh, .github/workflows/android.yml, git
 * @verify 本文件
 * @evidence docs/design-v3/release-check.md
 * @completed pending
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const SH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../android/publish.sh');
const errs = [], R = {}, V = 'v9.9.9';
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };

const FAKE = `#!/bin/sh
# 假 gh：状态在 $FAKE/（release = 发过、assets/ = 包、log = 调用记录）
echo "$*" >> "$FAKE/log"
sub=$2 ver=$3; shift 3
case $sub in
view)
  [ "\${FAIL:-}" != view ] || { echo 'error connecting to api.github.com' >&2; exit 1; }
  [ -e "$FAKE/release" ] || { echo 'release not found' >&2; exit 1; } ;;
create)
  [ "\${FAIL:-}" != perm ] || { echo 'HTTP 403: Resource not accessible by integration' >&2; exit 1; }
  [ "\${FAIL:-}" != net ] || { echo 'error connecting to api.github.com' >&2; exit 1; }
  [ ! -e "$FAKE/release" ] || { echo 'a release with the same tag name already exists' >&2; exit 1; }
  to=main; fs=''
  while [ $# -gt 0 ]; do case $1 in --target) to=$2; shift ;; --title|--notes) shift ;; --prerelease) echo 1 > "$FAKE/pre" ;; *.apk) cp "$1" "$FAKE/assets/" ;; esac; shift; done
  [ "\${FAIL:-}" != race ] || git --git-dir="$REMOTE" update-ref "refs/tags/$ver" main
  git --git-dir="$REMOTE" rev-parse -q --verify "refs/tags/$ver" >/dev/null || git --git-dir="$REMOTE" update-ref "refs/tags/$ver" "$(git --git-dir="$REMOTE" rev-parse "$to")"
  touch "$FAKE/release" ;;
upload) for f in "$@"; do case $f in *.apk) cp "$f" "$FAKE/assets/" ;; esac; done ;;
*) echo "假 gh 不认识 $sub" >&2; exit 1 ;;
esac
`;

function world() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'es-release-'));
  const git = (...a) => execFileSync('git', a, { cwd: `${d}/work`, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  for (const k of ['work', 'bin', 'fake/assets', 'dist']) fs.mkdirSync(`${d}/${k}`, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', `${d}/remote.git`]);
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com'); git('config', 'user.name', 'test');
  git('remote', 'add', 'origin', `${d}/remote.git`);
  git('commit', '-q', '--allow-empty', '-m', 'main'); git('push', '-q', 'origin', 'main');
  const main = git('rev-parse', 'HEAD');
  git('checkout', '-q', '-b', 'demo'); git('commit', '-q', '--allow-empty', '-m', 'demo'); git('push', '-q', 'origin', 'demo');
  const demo = git('rev-parse', 'HEAD');
  fs.writeFileSync(`${d}/bin/gh`, FAKE, { mode: 0o755 });
  const pack = (t) => { fs.writeFileSync(`${d}/dist/ElementStorm-9.9.9.apk`, `normal ${t}`); fs.writeFileSync(`${d}/dist/ElementStorm-9.9.9-test.apk`, `test ${t}`); };
  pack('one');
  const run = (mode, sha, env = {}) => {
    const r = spawnSync('sh', [SH, mode, V, sha, `${d}/dist`], { cwd: `${d}/work`, encoding: 'utf8', env: { PATH: `${d}/bin:${process.env.PATH}`, HOME: d, FAKE: `${d}/fake`, REMOTE: `${d}/remote.git`, GITHUB_STEP_SUMMARY: `${d}/summary.md`, NOTES: '说明', ...env } });
    return { code: r.status, err: r.stderr.trim() };
  };
  const calls = () => (fs.existsSync(`${d}/fake/log`) ? fs.readFileSync(`${d}/fake/log`, 'utf8').trim().split('\n').map((l) => l.split(' ')[1]) : []);
  const asset = () => (fs.existsSync(`${d}/fake/assets/ElementStorm-9.9.9.apk`) ? fs.readFileSync(`${d}/fake/assets/ElementStorm-9.9.9.apk`, 'utf8') : null);
  const tag = () => { const r = spawnSync('git', ['--git-dir', `${d}/remote.git`, 'rev-parse', '-q', '--verify', `refs/tags/${V}^{commit}`], { encoding: 'utf8' }); return r.stdout.trim() || null; };
  return { d, git, main, demo, run, pack, calls, asset, tag };
}
const wrote = (w) => w.calls().some((c) => c === 'create' || c === 'upload');
const cases = {
  first(w) { const r = w.run('release', w.demo); A(r.code === 0 && w.tag() === w.demo && w.asset() === 'normal one', `第一次发：标签落在打包的提交，不是默认分支 ${JSON.stringify([r, w.tag(), w.demo])}`); return r; },
  check(w) { const r = w.run('check', w.demo); A(r.code === 0 && !wrote(w) && w.tag() === null, `只看不写 ${JSON.stringify(r)}`); return r; },
  tagged(w) { w.git('tag', V, w.demo); w.git('push', '-q', 'origin', V); const r = w.run('release', w.demo); A(r.code === 0 && w.tag() === w.demo, `先打好标签再发 ${JSON.stringify(r)}`); return r; },
  again(w) { w.run('release', w.demo); w.pack('two'); const r = w.run('release', w.demo); A(r.code === 8 && w.asset() === 'normal one' && !w.calls().includes('upload'), `同版本同提交、没允许：不覆盖 ${JSON.stringify(r)}`); return r; },
  replace(w) { w.run('release', w.demo); w.pack('two'); const r = w.run('release', w.demo, { REPLACE: 'true' }); A(r.code === 0 && w.asset() === 'normal two' && w.tag() === w.demo, `同版本同提交、允许覆盖 ${JSON.stringify(r)}`); return r; },
  other(w) {
    w.run('release', w.main); w.pack('two');
    const r = w.run('release', w.demo, { REPLACE: 'true' }), c = w.run('check', w.demo, { REPLACE: 'true' });
    A(r.code === 4 && c.code === 4 && r.err.includes(w.main) && r.err.includes(w.demo) && w.asset() === 'normal one' && w.tag() === w.main && !w.calls().includes('upload'), `同版本不同提交：停下、写出两个提交，允许覆盖也不行 ${JSON.stringify(r)}`);
    return r;
  },
  note(w) { w.git('tag', '-a', V, w.demo, '-m', '附注'); w.git('push', '-q', 'origin', V); const r = w.run('release', w.demo); A(r.code === 0, `附注标签，提交对得上 ${JSON.stringify(r)}`); return r; },
  noteOther(w) { w.git('tag', '-a', V, w.main, '-m', '附注'); w.git('push', '-q', 'origin', V); const r = w.run('release', w.demo); A(r.code === 4 && r.err.includes(w.main) && !wrote(w), `附注标签，提交对不上 ${JSON.stringify(r)}`); return r; },
  perm(w) { const r = w.run('release', w.demo, { FAIL: 'perm' }); A(r.code === 6 && !w.calls().includes('upload') && w.tag() === null, `创建没权限：不去覆盖 ${JSON.stringify(r)}`); return r; },
  net(w) { const r = w.run('release', w.demo, { FAIL: 'net' }); A(r.code === 6 && !w.calls().includes('upload'), `创建时断网：不去覆盖 ${JSON.stringify(r)}`); return r; },
  viewNet(w) { const r = w.run('release', w.demo, { FAIL: 'view' }); A(r.code === 5 && !wrote(w), `查发布状态断网：不当成没发过 ${JSON.stringify(r)}`); return r; },
  tagNet(w) { w.git('remote', 'set-url', 'origin', `${w.d}/no-such.git`); const r = w.run('release', w.demo); A(r.code === 3 && !w.calls().length, `查标签断网：不当成没有标签 ${JSON.stringify(r)}`); return r; },
  draft(w) { fs.writeFileSync(`${w.d}/fake/release`, ''); const r = w.run('release', w.demo, { REPLACE: 'true' }); A(r.code === 9 && !wrote(w), `有发布没标签：不动它 ${JSON.stringify(r)}`); return r; },
  race(w) { const r = w.run('release', w.demo, { FAIL: 'race' }); A(r.code === 7 && r.err.includes(w.main) && w.tag() === w.main, `发的时候标签被别人占了：报出来，不去挪标签 ${JSON.stringify(r)}`); return r; },
  missing(w) { fs.rmSync(`${w.d}/dist/ElementStorm-9.9.9-test.apk`); const r = w.run('release', w.demo); A(r.code === 10 && !w.calls().length, `少一个包：不发 ${JSON.stringify(r)}`); return r; },
  summary(w) {
    const r = w.run('summary', w.demo), md = fs.readFileSync(`${w.d}/summary.md`, 'utf8'), h = (t) => crypto.createHash('sha256').update(t).digest('hex');
    A(r.code === 0 && !w.calls().length && [V, w.demo, 'ElementStorm-9.9.9.apk', 'ElementStorm-9.9.9-test.apk', h('normal one'), h('test one')].every((x) => md.includes(x)), `摘要：版本、提交、文件名、SHA-256 ${md}`);
    return { code: r.code };
  },
};
for (const [k, f] of Object.entries(cases)) {
  let w;
  try { w = world(); R[k] = f(w); } catch (e) { errs.push(`TEST ${k}: ${e.stack || e}`); }
  if (w) fs.rmSync(w.d, { recursive: true, force: true });
}
const yml = fs.readFileSync(path.resolve(path.dirname(SH), '../.github/workflows/android.yml'), 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
A(!/gh release|--clobber/.test(yml) && /publish\.sh check/.test(yml) && /publish\.sh release/.test(yml) && /publish\.sh summary/.test(yml), 'android.yml 只经过 publish.sh 发布，不自己调 gh release');
console.log(JSON.stringify({ ...R, errors: errs }, null, 1));
if (errs.length) process.exit(1);
