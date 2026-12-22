// 原创战斗纹理。仓库根目录安装测试依赖 playwright 后运行 node tools/art/element-textures.mjs。
// 只在制作时离线烘焙，运行时使用普通 Phaser 图片和序列帧。
import { chromium } from 'playwright';
import fs from 'node:fs';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  const page = await browser.newPage();
  const images = await page.evaluate(() => {
    const { sin, cos, PI, hypot, abs, floor, max, min, exp } = Math;
    const tau = PI * 2, images = {};
    let seed = 712;
    const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    function canvas(w,h=w) {
      const el = document.createElement('canvas');
      el.width = w;
      el.height = h;
      return el.getContext('2d');
    }
    function save(c,key) { images[key] = c.canvas.toDataURL().split(',')[1]; }
    function path(c, pts, fill, stroke, width=1) {
      c.beginPath();
      for (let i=0; i<pts.length; i+=2) c.lineTo(pts[i],pts[i+1]);
      if (fill) { c.closePath(); c.fillStyle=fill; c.fill(); }
      if (stroke) { c.strokeStyle=stroke; c.lineWidth=width; c.stroke(); }
    }
    function glow(c,x,y,r,color) {
      const grad=c.createRadialGradient(x,y,0,x,y,r);
      grad.addColorStop(0,color);grad.addColorStop(1,'transparent');
      c.fillStyle=grad;c.fillRect(x-r,y-r,2*r,2*r);
    }
    function frost(c,key) {
      const out=canvas(512);
      for (const [blur,alpha] of [[13,.96],[4,.84],[0,1]]) {
        out.filter=blur?'blur('+blur+'px)':'none';
        out.globalAlpha=alpha;
        out.drawImage(c.canvas,0,0);
      }
      save(out,key);
    }
    // 冰花：枝脉分叉、透光的矛尖与相邻瓣之间的镂空。
    const ice=canvas(512);
    ice.translate(256,256);
    glow(ice,0,0,212,'#1e8fff85');
    for (let j=0;j<6;j++) {
      ice.rotate(PI/3);
      for (const side of [-1,1]) {
        ice.save();
        ice.scale(side,1);
        path(ice,[0,-33,10,-92,0,-199],side===1?'#3386eeb0':'#8cdeffe0','#d4fbff',2);
        for (const [y,w] of [[61,49],[99,37],[137,23]]) {
          path(ice,[1,-y, w,-y-w*.96, w*.76,-y-w*.5, 5,-y+12],'#429cf6bd','#a2e4ff',2.6);
          path(ice,[9,-y+1,w,-y-w*.96],null,'#efffff',2);
        }
        path(ice,[0,-149,12,-173,0,-214],'#b4eeffcd','#e6fcff',2);
        path(ice,[0,-84,18,-104,14,-92],'#75caff','#95dfff',1.4);
        ice.restore();
      }
      path(ice,[0,-33,0,-209],null,'#f4feff',3.2);
      path(ice,[0,-40,34.64,-20,0,-27],'#73ceff','#cefcff',1.7);
      ice.save();ice.rotate(PI/6);
      path(ice,[0,-105,7,-131,0,-153,-7,-131],'#2474df96','#98dcff',2.8);
      ice.restore();
    }
    frost(ice,'frost-lace');
    const ring=canvas(512);
    ring.translate(256,256);
    for(let j=0;j<6;j++) {
      ring.rotate(PI/3);
      for(const r of [186,215,220]) {
        ring.beginPath();ring.arc(0,0,r,.047,PI/3-.047);
        ring.strokeStyle=r===220?'#7de3ff80':'#adf1ff';ring.lineWidth=r===215?3:1.9;ring.stroke();
      }
      path(ring,[175,0,202,-8,235,0,202,8],'#2461a2','#b7ecff',2.6);
      path(ring,[185,0,202,-3,226,0,202,3],'white');
      for(let i=1;i<=9;i++) {
        ring.save();ring.rotate(i*PI/30);
        const rune = [
          [194,-4,208,-4,201,5,194,-4], [194,-6,202,4,208,-6,194,4],
          [208,5,194,5,201,-6,208,5,208,-6], [194,0,208,0,202,6,198,-6]
        ][(i+j)%4];
        path(ring,rune,null,'#b7edff',2.4);ring.restore();
      }
    }
    frost(ring,'frost-script');
    const gem=canvas(112,176);
    glow(gem,56,84,55,'#3896ffdf');
    gem.translate(56,87);
    for(const side of [-1,1]) {
      gem.save();gem.scale(side,1);
      path(gem,[0,-76,35,-5,0,76],side>0?'#63cdff':'#3376ed','#e7ffff',4);
      path(gem,[0,-76,12,5,30,-6],side>0?'#f0fcff':'#8edfff');
      path(gem,[0,-76,12,5,0,18],'#2461c5','#e4feff',2.5);
      path(gem,[0,18,34,-5,0,76],side>0?'#3688e2':'#bffaff','#f0ffff',2.5);
      path(gem,[0,22,20,11,0,76],side>0?'#64c6ff':'#245bca');
      path(gem,[0,-59,4,1,0,10],'#89edff');
      gem.restore();
    }
    save(gem,'ice-prism');
    // 周期性二维噪声。将采样域沿喷射方向平移一整个周期，首尾连续。
    const field = Array.from({length:4096},()=>random()*2-1);
    function noise(x,y,period=64) {
      const i=floor(x),j=floor(y);
      let u=x-i,v=y-j;
      u=u*u*(3-2*u);v=v*v*(3-2*v);
      const a=i&(period-1),b=(i+1)&(period-1),c=(j&63)*64,d=((j+1)&63)*64;
      return (field[a+c]*(1-u)+field[b+c]*u)*(1-v)+(field[a+d]*(1-u)+field[b+d]*u)*v;
    }
    const sat=x=>min(1,max(0,x));
    const water=canvas(512,256);
    for(let k=0;k<8;k++) {
      const X=64+128*(k%4),Y=k<4?64:192;
      glow(water,X,Y,63,'#9bd90088');
      const pixel=water.getImageData(X-64,Y-64,128,128);
      for(let j=0;j<128;j++)for(let i=0;i<128;i++) {
        const x=(i-64)/64,y=(j-64)/64;
        const f=noise(x*2+3*k,y*2)*.27+noise(x*5,y*5+11*k)*.14+noise(x*11,y*11)*.055;
        const r=hypot(x,y)+f, a=sat((.58-r)*45)*sat((.98-hypot(x,y))*15);
        if(!a) continue;
        const edge=exp(-abs(r-.535)*27), l=sat(.24+edge*.74+f*.8+.24*noise(3*x+k,4*y));
        pixel.data.set([69+144*l,124+130*l,2+32*l,215*a],(j*128+i)*4);
      }
      water.putImageData(pixel,X-64,Y-64);
      for(let i=0;i<19;i++){
        const a=random()*tau,r=35+random()*23;
        water.beginPath();water.arc(X+r*cos(a),Y+r*sin(a),.9+random()**3*4,0,tau);
        water.fillStyle=i%3?'#99d602d9':'#deff40fa';water.fill();
      }
    }
    save(water,'venom-splash');
    const bubble=canvas(64);
    const sphere=bubble.createRadialGradient(28,25,3,32,32,29);
    for(const [p,col] of [[0,'#395e02b5'],[.48,'#547904c8'],[.8,'#aeef0cdf'],[.92,'#e9ff79'],[1,'#a8ef0000']])sphere.addColorStop(p,col);
    bubble.fillStyle=sphere;bubble.fillRect(0,0,64,64);
    bubble.fillStyle='white';bubble.beginPath();bubble.ellipse(21,17,8,4,-.64,0,tau);bubble.fill();
    bubble.fillStyle='#fcffad';bubble.beginPath();bubble.arc(42,47,4,0,tau);bubble.fill();
    save(bubble,'venom-pearl');
    const mist=canvas(128);
    for(let i=0;i<15;i++)glow(mist,42+random()*44,42+random()*44,23+random()*18,'#a5eb142e');
    save(mist,'venom-mist');
    // 火焰序列帧：局部坐标为沿喷口的距离和横向偏移，没有指向屏幕上方的分量。
    const W=256,H=256, sheet=canvas(W*6,H*4);
    const colors=[[113,17,9,0],[212,38,4,130],[254,69,5,227],[255,130,9,248],[255,197,41,255],[255,237,128,255],[255,255,237,255]];
    for(let frame=0;frame<24;frame++){
      const p=sheet.createImageData(W,H),t=frame/24;
      for(let j=2;j<H-2;j++)for(let i=2;i<W-2;i++) {
        const x=i/W,y=j/H*2-1;
        if(abs(y)>x*1.55+.09)continue;
        const p1=noise(x*5-8*t,4*y+9,8), p2=noise(10*x-16*t,9*y+14,16);
        const drift=y+x*(p1*.17+p2*.09);
        const roll=noise(5*x-8*t,drift*5+26,8);
        const fine=noise(11*x-16*t,drift*13+roll*1.8,16);
        const curl=noise(22*x-32*t,drift*25+fine*1.7,32);
        // 根部（靠喷口三成）边缘用噪声打散、慢慢淡出，不留两条直线（负责人 12-24）
        const root=1-sat(x*2.2);
        const v=abs(drift)/(.032+.8*x)+root*(.34*fine+.3*p2);
        const f=(.44*roll+.27*fine+.12*curl+.15*p1)*(.26+1.15*x);
        const heat=1.18-.89*x-.76*v+f-.43*max(0,(x-.67)*3);
        const h=sat(heat)*5.999,b=floor(h),m=h-b;
        const k=(j*W+i)*4;
        for(let n=0;n<4;n++)p.data[k+n]=colors[b][n]*(1-m)+colors[b+1][n]*m;
        p.data[k+3]*=sat(x*16)*sat((.985-hypot(x,y*.53))*14)*sat((1.22-v)*(4-3.2*root))*sat((.98-abs(y))*16);
      }
      sheet.putImageData(p,(frame%6)*W,floor(frame/6)*H);
    }
    save(sheet,'fire-stream');
    return images;
  });
  fs.mkdirSync('www/assets/fx',{recursive:true});
  for(const [name,data] of Object.entries(images))fs.writeFileSync('www/assets/fx/'+name+'.png', Buffer.from(data,'base64'));
} finally { await browser.close(); }
