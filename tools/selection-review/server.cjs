const http=require('http'),fs=require('fs'),path=require('path');
http.createServer((req,res)=>{
const u=new URL(req.url,'http://localhost'),m=u.pathname.match(/^\/(before|after)\/(.*)$/),send=(file,type)=>{res.setHeader('Content-Type',type);fs.createReadStream(path.join(__dirname,file)).pipe(res)};
res.setHeader('Cache-Control','no-store');
if(u.pathname==='/')return send('index.html','text/html;charset=utf-8');
if(m && m[2]==='selection.css')return send('selection.css','text/css');
if(!m)return res.writeHead(404).end();
let root=path.resolve(__dirname,'../../www');
const p=path.resolve(root,m[2]||'index.html');
if(!p.startsWith(root+path.sep)||!fs.statSync(p,{throwIfNoEntry:false})?.isFile())return res.writeHead(404).end();
res.setHeader('Content-Type',({'.js':'text/javascript;charset=utf-8','.html':'text/html;charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.json':'application/json','.ogg':'audio/ogg','.wav':'audio/wav','.webp':'image/webp','.css':'text/css'})[path.extname(p)]||'application/octet-stream');
if(!m[2]&&!u.searchParams.has('raw'))res.end(fs.readFileSync(p,'utf8').replace('</body>','<script type="module">'+fs.readFileSync(path.resolve(__dirname,'demo.js'),'utf8')+'</script></body>'));else fs.createReadStream(p).pipe(res)
}).listen(18752,'127.0.0.1')
