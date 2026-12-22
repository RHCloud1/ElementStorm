// 重新生成元素纹理，把火焰序列帧放进截图产物（本机没有浏览器时用 CI 出图）
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const out = process.argv[3] || '.', here = new URL('./_element-textures.mjs', import.meta.url);
fs.copyFileSync(new URL('../art/element-textures.mjs', import.meta.url), here); // playwright 装在 tools/test 下
process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
await import(here.href);
fs.unlinkSync(here);
fs.copyFileSync('www/assets/fx/fire-stream.png', `${out}/fire-stream.png`);
console.log(JSON.stringify({ errors: [] }));
