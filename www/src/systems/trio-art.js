// ES-VFX-TRIO · Codex · 13 组双元素融合画面。只消费真实命中和风柱位置，不参与索敌和伤害。
/**
 * @module M03
 * @feature ES-DUOART-01
 * @owner Codex（画面）；接入与测试 Claude
 * @status REVIEW
 * @contract 只画，不碰索敌、伤害、位置；只用战斗时钟和自己的 hash，不取玩法随机数；三元素终极技不套；贴图随战斗场景关闭放掉
 * @depends systems/element-art, weapons/chain flame guard laser tornado 的绘制钩子
 * @verify tools/test/check-duo-art.mjs
 * @evidence docs/art/fusion-vfx-status.md
 * @completed pending
 */
const {sin,cos,PI,min,max}=Math, tau=2*PI;
const hash=i=>{const n=sin(i*75.731+3)*5729.13;return n-Math.floor(n)};
const clamp=n=>max(0,min(1,n));
function line(c,pts,color,w,a){
 if(a<=0)return;
 c.globalAlpha=min(1,a);c.strokeStyle=color;c.lineWidth=w;c.beginPath();
 for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);c.stroke()
}
function poly(c,pts,color,a){
 c.globalAlpha=clamp(a);c.fillStyle=color;c.beginPath();
 for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);c.closePath();c.fill()
}
function glow(c,x,y,r,color,a,scale=1){
 if(r<=0||a<=0)return;
 c.save();c.translate(x,y);c.scale(1,scale);
 const g=c.createRadialGradient(0,0,0,0,0,r);
 g.addColorStop(0,color);g.addColorStop(.4,color+'77');g.addColorStop(1,color+'00');
 c.globalAlpha=clamp(a);c.fillStyle=g;c.fillRect(-r,-r,r*2,r*2);c.restore()
}
function shard(c,x,y,ang,h,a){
 c.save();c.translate(x,y);c.rotate(ang);let d=h*.19;
 poly(c,[0,0,-d,-h*.34,0,-h,d,-h*.36],'#70baff',a);
 poly(c,[0,0,-d,-h*.34,0,-h],'#e5ffff',a);
 poly(c,[0,0,d,-h*.36,0,-h*.22],'#2472ce',a);
 line(c,[-d,-h*.34,0,-h,d,-h*.36],'#e2ffff',1.1,a);c.restore()
}
function frost(c,e,t,q){
 const a=clamp(1-t/.59),flash=clamp(1-t/.18),k=e.seed;
 const {x,y,x0,y0}=e,dx=x-x0,dy=y-y0,len=Math.hypot(dx,dy);
 const n=max(5,Math.round(len/11)), pts=[];
 c.save();c.translate(x0,y0);c.rotate(Math.atan2(dy,dx));
 for(let j=0;j<=n;j++){
  const s=j/n,v=sin(PI*s)*(hash(j+k)-.5)*min(28,len*.27);
  pts.push(len*s,v);
  if(j>0&&j<n&&j%3===1){
   const m=j%2?1:-1,u=len*s;
   line(c,[u,v,u+5,v+7*m,u+2,v+11*m,u+15,v+21*m],'#91eaff',1.6,a*.85);
   if(q>.5)shard(c,u,v,1.57+m*.76,(10+hash(k+j)*17)*a,a*.87)
  }
 }
 c.globalCompositeOperation='lighter';
 for(const [w,b,col] of [[19,.16,'#255bff'],[9,.32,'#3087ff'],[4,.68,'#51deff'],[1.8,1,'#f1ffff']])
 line(c,pts,col,w*(.81+flash*.51),a*b*(.44+flash*1.25));
 c.restore();
 const size=min(1,t*20+.18)*(.75+a*.25);
 glow(c,x,y,47,'#288bff',.8*a);glow(c,x,y,28,'#abfbff',flash);
 for(let j=0;j<6;j++){
  const r=4+t*22,ang=j*tau/6+k;
  shard(c,x+sin(ang)*r,y-cos(ang)*r,ang,(12+hash(j+k)*16)*size,a);
  if(q>.55)glow(c,x+sin(ang)*(22+t*46),y-cos(ang)*(22+t*46),3,'#b6faff',a)
 }
 glow(c,x,y,28,'#e9ffff',flash,0.105)
}
function venom(c,s,t,q){
 let r=s.radius,k=clamp((s.maxLife-s.life)*4)*clamp(s.life/.35)*(s.dim??1);
 if(k<.01)return;
 c.save();c.translate(s.x,s.y+r*.33);c.scale(r/70,r/70);t+=s.seed;
 const sway=f=>11*sin(t*5+f*4)*f+5*f;
 const spot=(f,a,b=1)=>{let d=(9+f**1.34*59)*b;return [sway(f)+d*cos(a),-138*f+d*.29*sin(a)]};
 glow(c,0,-12,82,'#94db1a',.52*k,.39);
 for(let j=0;j<16;j++){
  let f=(j/16+t*.52)%1,[x,y]=spot(f,t*7+j*5, .7+hash(j)*.6);
  glow(c,x,y,16+37*f,j%3?'#749e12':'#b5e61c',k*.37*sin(PI*f))
 }
 for(let j=0;j<3;j++){
  let prev=null;
  for(let i=0;i<=44;i++){
   const f=i/44,a=f*11-t*9+j*2.09+sin(f*12+t*4+j)*.35,[x,y]=spot(f,a,.85+j*.105);
   if(prev){
    const h=sin(PI*f)**.63,b=(.55+.45*sin(a))*k*h;
    const p=[...prev,x,y];
    line(c,p,'#619414',13*h+.3,b*.58);
    line(c,p,j%2?'#b7ef28':'#6dff93',4*h+.5,b*.9);
    if(j%2)line(c,p,'#fcffad',1.3,b);
   }prev=[x,y]
  }
 }
 for(let i=0;i<(q>.5?24:12);i++){
  const f=(hash(i)*4+t*(.5+hash(i)*.35))%1,a=-t*7+8*i;
  const [x,y]=spot(f,a,1.07+hash(60+i)*.57),d=(1.6+hash(i+44)**3*6)*sin(f*PI)**.45;
  if(d<.2)continue;
  glow(c,x,y,d*2.3,'#baff0d',.47*k);
  c.globalAlpha=k*.84;c.beginPath();c.arc(x,y,d,0,tau);c.fillStyle='#4b780a';c.fill();
  c.lineWidth=1.2;c.strokeStyle='#cfff42';c.stroke();
  line(c,[x-d*.52,y-d*.33,x-d*.13,y-d*.63],'#fffedf',max(1,d*.29),k);
 }
 c.restore()
}
function quake(c,e,t,q){
 const {r,i}=e,fade=clamp((1.12-t)/.71),u=clamp(t/.17),pulse=clamp(1-t/.32);
 c.save();c.translate(e.x,e.y+8);c.scale(1,.83);
 const R=r*(.27+.73*(1-(1-u)**3));
 glow(c,0,0,R*1.24,'#460696',(.5+pulse*.38)*fade);
 glow(c,0,0,R*.85,'#080413',.93*fade);
 for(let j=0;j<9+i*3;j++){
  c.save();c.rotate(j*tau/(9+i*3)+i*1.85);
  let z=j+73*i,d=.9+hash(z)*.2,w=R*d,h=hash(z+7)*.22+.21;
  const arc=[];
  for(let n=0;n<=14;n++){
   const a=n*h/14-.22,l=w*(1+.034*sin(n*1.1+z));
   arc.push(l*cos(a),l*sin(a))
  }
  line(c,arc,'#ac46ff',13,fade*.24);line(c,arc,'#d286ff',4,fade*.8);
  line(c,arc,'#ffdfbd',1.6,fade*(.6+pulse));
  const crack=[w*.43,0,w*.64,5,w*.68,-4,w*.79,-3,w,0,w*1.14,6];
  line(c,crack,'#8620fa',7,fade*.48);
  line(c,crack,j%3?'#d598ff':'#ffc273',1.65,fade);
  if(q>.5)line(c,[w*.68,-4,w*.72,-12,w*.84,-15],'#e1baff',1,fade*.78);
  c.restore();
  const a=j*tau/(9+i*3)+i*1.85,dip=sin(PI*clamp(t/.34));
  let x=w*cos(a),y=w*sin(a);
  glow(c,x,y,24,'#ca54ff',pulse*.96);
  c.save();c.translate(x,y-dip*(18+hash(z)*26));c.rotate(hash(z)*3+t*3);
  let f=fade*(.35+dip*.65),b=4+hash(z+42)*8;
  poly(c,[-b,0,-b*.4,-b,b,-b*.6,b*.66,b,-b*.5,b*.73],'#1d122c',f);
  poly(c,[-b,0,-b*.4,-b,b,-b*.6,0,0],'#c88266',f);
  poly(c,[0,0,b,-b*.6,b*.66,b],'#8146a0',f);
  line(c,[-b,0,-b*.4,-b,b,-b*.6],'#ffda98',1.6,f);c.restore()
 }
 c.restore()
}
function basalt(c,s){
 if(s.t<=0)return;
 const k=clamp((.48-s.t)/.18),u=clamp(s.t/.08);
 const seed=s.x*13.7+s.y*.21;
 const h=(27+hash(seed)*29)*u*(.55+.45*k),w=(11+hash(seed+1)*8)*u;
 c.save();c.translate(s.x,s.y);c.rotate((hash(seed+7)-.5)*.86);
 glow(c,0,-3,w*2.4,'#9e43ff',.88*k,.42);
 poly(c,[-w,0,-w*.71,-h*.66,w*.14,-h,w*.7,-h*.86,w,-h*.35,w*.75,0,0,5],'#251537',k);
 poly(c,[-w,0,-w*.71,-h*.66,w*.14,-h,-w*.1,-h*.56,-w*.45,-h*.1],'#ac694b',k);
 poly(c,[-w*.71,-h*.66,w*.14,-h,w*.7,-h*.86,-w*.1,-h*.56],'#ffbd78',k);
 poly(c,[w*.7,-h*.86,w,-h*.35,w*.75,0,w*.37,-h*.44],'#8041be',k);
 line(c,[-w*.71,-h*.66,w*.14,-h,w*.7,-h*.86],'#ffdfa9',1.6,k);
 line(c,[-w*.1,-h*.56,w*.08,-h*.22,w*.72,0],'#cb86ff',1.4,k);
 line(c,[w*.7,-h*.86,w,-h*.35,w*.75,0],'#efabff',1.7,k);
 c.restore()
}
// ES-VFX-TRIO-B · 虚空雷链、深渊潮汐、冰火两重天。使用战斗时钟，不读取玩法随机数。
function rift(c,e,t,q){
 const {x0,y0,x,y,seed}=e, dx=x-x0,dy=y-y0,d=Math.hypot(dx,dy);
 const k=clamp(1-t/.42),peak=clamp(1-t/.19),age=clamp(t/.5);
 const n=max(4,Math.ceil(d/14)),track=[],other=[];
 c.save();c.translate(x0,y0);c.rotate(Math.atan2(dy,dx));
 for(let i=0;i<=n;i++){
  const f=i/n,h=sin(f*PI),v=h*(hash(seed+i)-.5)*min(36,d*.36);
  const u=d*f;
  track.push(u,v);
  other.push(u,v*.48+h*10*sin(11*f+t*18+seed));
  if(i&&i<n&&q>.5&&hash(i+seed)>.54){
   const a=v>0?1:-1,b=9+hash(seed+i*7)*12;
   const fork=[u,v,u+6,v+a*b*.42,u+2,v+a*b*.66,u+b,v+a*b];
   line(c,fork,'#8b26ff',4,peak*.64);line(c,fork,'#d8c0ff',1.25,k*.85)
  }
 }
 for(const [w,col,b] of [[32,'#5833f0',.18],[18,'#8720fa',.5],[10,'#be5fff',.84],[6,'#160531',1],[3,'#6898ff',1],[1.35,'#ecfbff',1]])
  line(c,track,col,w*(.73+peak*.45),k*b);
 line(c,other,'#b379ff',2,peak*.9);
 c.restore();
 // 落点只收光，不生成吸怪力场。
 const a=sin(PI*clamp(.29+age*.71)),r=22*a;
 if(r<.05)return;
 c.save();c.translate(x,y);c.rotate(.28*sin(seed)-.4);
 glow(c,0,0,r*2.25,'#9a38ff',a);
 c.globalAlpha=clamp(a*1.5);c.fillStyle='#080119';c.beginPath();c.arc(0,0,r*.79,0,tau);c.fill();
 for(let j=0;j<3;j++){
  const seg=[];
  for(let i=0;i<=24;i++){
   const f=i/24,th=t*17+seed+j*2.09+f*2.8;
   const rad=r*(.82+.75*f*f);
   seg.push(cos(th)*rad,sin(th)*rad*.5)
  }
  line(c,seg,'#a243ff',4.5,a*.88);line(c,seg,j?'#e7abff':'#9feaff',1.55,a)
 }
 glow(c,0,0,43,'#acbaff',peak*.65,.09);
 for(let i=0;i<7;i++){
  const h=seed+i*2.4+t*7,rad=r+24*(1-age)*hash(i+seed);
  glow(c,cos(h)*rad,sin(h)*rad*.86,3.2,'#ddbaff',a)
 }
 c.restore()
}
function wash(c,r,t,k,ret,q,seed){
 if(r<6||k<.012)return;
 const dir=ret?-1:1,hue=ret?'#a742ff':'#4ed7ff',mid=ret?'#7432c5':'#2769af';
 const count=q>.55?136:80,edge=[],band=[],foam=[];
 function point(a,l=0){
  const x=a+t*dir*.41+seed;
  const u=r+l+min(1,r/100)*(5*sin(x*7)+3.4*sin(x*13-t*3)+1.4*sin(31*a+t*7)+.8*sin(x*47));
  return [cos(a)*u,sin(a)*u]
 }
 for(let j=0;j<=count;j++){
  const f=j*tau/count;
  edge.push(...point(f));band.push(...point(f,-dir*(21+10*sin(f*5+t*3))));
  foam.push(...point(f,dir*(3+3*sin(f*16-t*8))))
 }
 line(c,edge,mid,42,.2*k);line(c,edge,'#100d37',23,.72*k);
 line(c,band,ret?'#5822bb':'#502695',10,.24*k);
 line(c,edge,hue,10,.48*k);line(c,edge,ret?'#d790ff':'#9aeeff',3.5,.86*k);
 line(c,foam,'#e7fbff',1.45,.48*k);
 // 水幕的背面跟着浪峰拖动，泡沫在卷起的地方短暂聚集。
 for(let j=0;j<(q>.5?12:7);j++){
  const root=j*tau/12+seed+t*.34*dir,phase=(hash(j+seed)+t*1.62)%1;
  const light=sin(phase*PI)*k,d=dir*(ret?38:25);
  const a=root+phase*.16*dir;
  const u=point(a),v=point(a+.13,-d),z=point(a+.32,4*dir);
  c.beginPath();c.moveTo(...u);c.quadraticCurveTo(...v,...z);
  c.quadraticCurveTo(...point(a+.23,-d*.17),...u);
  c.fillStyle=ret?'#9457f1':'#23a5dd';c.globalAlpha=light*.73;c.fill();
  c.beginPath();c.moveTo(...u);c.quadraticCurveTo(...point(a+.095,dir*(19+hash(j)*11)),...z);
  c.quadraticCurveTo(...point(a+.145,-dir*12),...u);
  c.fillStyle=ret?'#c496ff':'#72e6ff';c.globalAlpha=.77*light;c.fill();
  c.beginPath();c.moveTo(...u);c.quadraticCurveTo(...point(a+.13,dir*21),...z);
  c.lineWidth=3.7;c.strokeStyle='#e3fbff';c.globalAlpha=light;c.stroke();
  for(let n=0;n<6;n++){
   const angle=a+.2*hash(j*6+n),size=1+hash(n+82*j)*3.8;
   const [x,y]=point(angle,(6+phase*(7+hash(j+n)*29))*dir);
   glow(c,x,y,size*2,hue,light);
   c.beginPath();c.ellipse(x,y,size,size*.66,angle,0,tau);
   c.fillStyle='#d9faff';c.globalAlpha=light;c.fill()
  }
 }
 for(let i=0;i<(q>.5?26:15);i++){
  const a=tau*hash(i+seed*60)+t*.25*dir;
  const u=(t*2+hash(i*3))%1,alpha=sin(PI*u)*k;
  const pts=[],tip=.1+.28*hash(i+47);
  for(let j=0;j<=14;j++){
   const f=j/14;
   pts.push(...point(a+tip*f,-dir*(4+(1-f)**2*(15+23*u)+3*sin(f*7))))
  }
  line(c,pts,ret?'#8344fa':'#1ea8e8',6,.5*alpha);line(c,pts,'#bcf8ff',1.6,alpha);
  let [x,y]=point(a,dir*(8+24*u));
  glow(c,x,y,5.2,hue,alpha);
  line(c,[x,y,x+cos(a)*2,y+sin(a)*2],'#efffff',2,alpha);
  if(ret){
   let tail=point(a-.18,40*(1-u)+13);
   c.beginPath();c.moveTo(...tail);c.quadraticCurveTo(...point(a-.085,7),...point(a));c.lineWidth=4;c.strokeStyle='#bc87ff';c.globalAlpha=.74*alpha;c.stroke()
  }
 }
}
function tide(c,w,t,q){
 const p=w.ctx.player;
 c.save();c.translate(p.x,p.y);
 w.pool.forEachActive(v=>{
  const u=clamp(v.t/w.def.expandTime);
  wash(c,v.maxR*(1-(1-u)**2),t,min(1,(1-u)*3.6),false,q,v.seq||0);
 });
 for(const b of w.ebbs||[]){
  const f=clamp(b.t/b.C.time),ring=b.C.ring*w.area;
  const r=max(ring,b.r0+(ring-b.r0)*f*f);
  wash(c,r,t,clamp(1+b.t/b.C.delay)*.94,true,q,2);
 }
 c.restore()
}
function steam(c,e,t){
 const k=clamp(1-t/.37),h=e.seed;
 glow(c,e.x,e.y,35,'#ffefcf',k*k*.8,.56);
 for(let j=0;j<4;j++){
  const a=h+j*2.4,d=t*(64+hash(h+j)*55),x=e.x+d*cos(a),y=e.y+d*sin(a)-t*51;
  glow(c,x,y,7+t*46,'#cdf3ff',k*.46);
  if(j%2)shard(c,x,y,a+PI/2,14*k,k*.86)
 }
}
function glacier(c,w,t,q){
 const p=w.ctx.player,L=w.length,H=w.half,a=w.angle;
 c.save();c.translate(p.x,p.y-8);c.rotate(a);c.translate(14,0);
 // 两条不对称的冰流在外焰中交错，冰晶沿射向旋转、溶解。
 for(let side of [-1,1]){
  function path(s,off=0){
   const rot=side*(H*.51*sin(4.75*s-t*5.6)+.065*sin(10*s+t*2.8)+.037*sin(15*s-8*t+side))+off;
   return [L*s*cos(rot),L*s*sin(rot)]
  }
  for(let j=0;j<3;j++){
   let last=path(0),off=(j-1)*.053;
   const steps=q>.5?36:22;
   for(let i=1;i<=steps;i++){
    const s=i/steps,pt=path(s,off+.025*sin(s*18+t*8+j));
    const u=sin(s*PI)**.72,vis=(.72+.28*side*cos(4.75*s-t*5.6))*(.75+.25*sin(s*21-t*19+side));
    const z=[...last,...pt];
    if(j===1){
     line(c,z,'#175ac9',38*u+.1,vis*.74);
     line(c,z,'#54ceff',19*u+.1,vis*.94);
     line(c,z,'#edfaff',5*u+.1,vis)
    }else line(c,z,'#a9eeff',2.2*u+.1,u*vis);
    last=pt
   }
  }
  for(let j=0;j<(q>.5?17:9);j++){
   const f=(hash(13+j*side)+t*(1.14+hash(j)*.72))%1;
   const [x,y]=path(f,side*(hash(j+18)-.5)*.26);
   const k=sin(f*PI);
   glow(c,x,y,20*k,'#70ccff',.68*k);
   shard(c,x,y,PI*.5+side*.4*sin(t*8+j),k*(9+hash(j)*22),k)
  }
 }
 c.restore()
}
// ES-VFX-TRIO-C · 霜风、导流光束、毒蚀岩脊。只用已有的武器、震击与命中状态。
function blizzard(c,s,t,q){
 const r=s.radius,k=clamp((s.maxLife-s.life)*4)*clamp(s.life/.35)*(s.dim??1);
 if(k<.01)return;
 c.save();c.translate(s.x,s.y+r*.31);c.scale(r/70,r/70);t+=s.seed;
 const sweep=(u,a,m=1)=>{
  const radius=(13+55*u**1.4)*m;
  return [radius*cos(a)+u*12*sin(4*t+3*u),-141*u+radius*.32*sin(a)]
 };
 glow(c,0,-9,78,'#459bfd',.62*k,.34);
 for(let j=0;j<10;j++){
  const f=(j/10+t*.54)%1,[x,y]=sweep(f,j*2.4-t*6,.7);
  glow(c,x,y,24+f*33,'#579efe',.4*k*sin(PI*f));
 }
 // 三道弧形雪脊向上生长，粒雪在顶端脱离后落下。
 for(let j=0;j<3;j++){
  let last;
  for(let i=0;i<=36;i++){
   const f=i/36,a=10*f-t*8+j*tau/3,v=sweep(f,a);
   if(i){
    const w=sin(f*PI)**.74,h=(.55+.45*sin(a))*w*k;
    const pts=[...last,...v];
    line(c,pts,'#207def',16*w+.25,h*.7);
    line(c,pts,'#83deff',7*w+.2,h);
    line(c,pts,'#f3feff',2.2*w+.3,h)
   }
   last=v
  }
 }
 for(let j=0;j<(q>.5?34:16);j++){
  const f=(hash(62+j)+t*(.59+.11*hash(j)))%1;
  const a=-t*6+j*2.4+f*4,[x,y]=sweep(f,a,1.05+hash(j*.8)*.53);
  const h=k*sin(PI*f)**.5;
  if(j%3===0)shard(c,x,y,1.56+sin(a)*1.2,12+hash(j)*16,h);
  else line(c,[x,y,x+4*sin(a),y+3],'#e5f9ff',2.4,h);
 }
 for(let j=0;j<(q>.5?12:5);j++){
  const f=(hash(j+6)+t*.86)%1,side=j%2?1:-1;
  let x=side*(56+hash(j)*24+17*sin(f*PI)),y=-140+f*152;
  line(c,[x,y,x-3*side,y+6],'#c8edff',1.85,k*sin(PI*f))
 }
 c.restore()
}
const TONES={ice:'#79caff',fire:'#ff9241',thunder:'#b685ff',water:'#3adcfb',earth:'#ffb767',poison:'#bcf04f'};
function slipstream(c,b,t,q){
 const o=b.outer;if(!o.visible||!b.target)return;
 const len=o.displayWidth,age=t-(b.tintAt??-99),tone=b.flowTints||[];
 const infused=age>=0&&age<.45&&tone.length;
 c.save();c.translate(o.x,o.y);c.rotate(o.rotation);
 const bright='#ffe59b',mint='#58ffd9';
 // 保留原有穿透束，只在真实朝向上叠一层收束风纹。
 for(let j=0;j<(q>.55?10:6);j++){
  const f=(t*1.18+j/(q>.55?10:6)+.04*hash(j*6+98))%1,side=j%2?1:-1;
  const start=10+f*(min(455,len)-10),d=83+hash(j+19)*67;
  const shade=infused?TONES[tone[j%tone.length]]||bright:j%3?mint:bright;
  let prev;
  for(let i=0;i<=13;i++){
   const u=i/13,x=start+u*d;if(x>len)break;
   const y=side*(9+(33+hash(7*j)*26)*(1-u)**1.45)*(1+.13*sin(x*.043-6*t));
   if(prev){
    const a=sin(PI*u)*sin(PI*f)**.44;
    line(c,[...prev,x,y],shade,12,a*.36);
    line(c,[...prev,x,y],shade,4,a*.98);
    line(c,[...prev,x,y],'#f2ffed',1.2,a*.77)
   }
   prev=[x,y]
  }
 }
 for(let side of [-1,1]){
  let last;
  const col=infused?TONES[tone[side<0?0:tone.length-1]]||mint:side<0?bright:mint;
  for(let j=0;j<=40;j++){
   const x=j*min(len,580)/40,y=side*(15+7*sin(.034*x-9*t+side)*sin(x*.012));
   const a=.48+.38*cos(.03*x-11*t+side);
   if(last){
    line(c,[...last,x,y],col,9,a*.22);
    line(c,[...last,x,y],col,2.6,a)
   }
   last=[x,y]
  }
 }
 const u=clamp(age/.4);
 if(infused){
  const x=u*len;
  glow(c,x,0,88,TONES[tone[0]]||bright,.8*sin(PI*u),.26)
 }
 const x=37+3*sin(t*7);
 glow(c,x,0,46,'#e9ffab',.64);
 for(const sign of [-1,1]){
  const y=sign*(14+2*sin(t*7));
  poly(c,[x-14,y,x,y-5,x+18,y,x,y+5],bright,.89);
  line(c,[x-14,y,x,y-5,x+18,y],'#fff9dc',1.7,.98)
 }
 c.restore()
}
function etched(c,s){
 if(s.t<=0)return;
 const k=clamp((.5-s.t)/.18),u=clamp(s.t/.09);
 const seed=s.x*4+s.y*.7,w=(9+hash(seed)*9)*u,h=(29+hash(seed+3)*30)*u*(.52+.48*k);
 c.save();c.translate(s.x,s.y);c.rotate((hash(seed+4)-.5)*.63);
 glow(c,0,-1,w*2.1,'#92e324',.88*k,.48);
 poly(c,[-w,0,-w*.65,-h*.7,0,-h,w*.68,-h*.75,w,.2,0,4],'#28221e',k);
 poly(c,[-w,0,-w*.65,-h*.7,0,-h,-w*.22,-h*.32],'#ae6635',k);
 poly(c,[0,-h,w*.68,-h*.75,-w*.14,-h*.55,-w*.65,-h*.7],'#ffce79',k);
 poly(c,[w*.68,-h*.75,w*.32,-h*.43,w,.2],'#898240',k);
 const vein=[-w*.48,0,w*.21,-h*.25,-w*.18,-h*.39,w*.51,-h*.67];
 line(c,vein,'#7ee227',6,.63*k);line(c,vein,'#edff73',2,k);
 line(c,[-w*.65,-h*.7,0,-h,w*.68,-h*.75],'#ffe09d',1.8,k);
 c.restore()
}
function corrosion(c,e,t,q){
 const u=clamp(t/.18),fade=clamp((.85-t)/.59);
 if(!fade)return;
 c.save();c.translate(e.x,e.y+12);c.scale(1,.82);
 const r=e.r*(.26+.74*(1-(1-u)**3)),n=9+e.i*3;
 for(let j=0;j<n;j++){
  const a=tau*j/n+.47*e.i,seed=e.i*20+j,m=.77+.19*hash(seed);
  c.save();c.rotate(a);
  const x=r*m,v=r*(.042+hash(j)*.095)*(j%2?1:-1);
  const path=[x*(.35+hash(seed+71)*.43),0,x*(.59+.11*hash(seed)),v*.42,x*.72,-v*.14,x*.77,v*.32,x,-v*.24,r*(.93+.12*hash(seed)),v*.56];
  if(j%2)line(c,[x*.77,v*.32,x*.83,v*1.05,x*.95,v*1.4],'#c0f436',1.5,fade);
  line(c,path,'#161309',8,fade*.78);line(c,path,'#78ba24',4.7,fade*.82);line(c,path,'#d3fd4e',1.75,fade);
  glow(c,x,0,28,'#87d321',fade*.59,.7);
  for(let i=0;i<7;i++){
   const z=i/7,b=tau*z/n,r1=r*(.835+.048*sin(5*z+j));
   glow(c,r1*cos(b),r1*sin(b),10+hash(i+j)*13,'#88b918',fade*.44)
  }
  c.restore();
  for(let i=0;i<(q>.5?4:2);i++){
   const f=clamp((t-.024*i)*1.87),h=sin(PI*f);if(h<=.01)continue;
   const rad=x+f*(12+hash(seed+i)*29),b=a+hash(seed+i*3)*.23;
   const xx=rad*cos(b),yy=rad*sin(b)-h*(14+39*hash(seed*2+i)),d=(2+hash(seed+i)*4.6)*h;
   glow(c,xx,yy,d*2.2,'#b6fa28',.67*fade);
   c.fillStyle='#699716';c.strokeStyle='#d4ff58';c.lineWidth=1.3;
   c.beginPath();c.arc(xx,yy,d,0,tau);c.globalAlpha=fade;c.fill();c.stroke();
   line(c,[xx-d*.57,yy-d*.39,xx-d*.15,yy-d*.6],'#ffffcc',1.5,fade)
  }
 }
 c.restore()
}

// ES-VFX-TRIO-D · 直接按火流帧的亮度分层，内外焰共用轮廓与转向历史。
export function fusedFire(tx, ice){
 const name=ice?'frost-heart':'umbra-heart';
 if(tx.exists(name))return name;
 const sheet=tx.get('fire-stream').getSourceImage(), canvas=document.createElement('canvas');
 canvas.width=sheet.width;canvas.height=sheet.height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(sheet,0,0);
 const pixels=ctx.getImageData(0,0,canvas.width,canvas.height), d=pixels.data;
 const lut=ice?[[104,15,10],[221,42,9],[255,106,16],[255,202,85],[255,232,162],[134,219,255],[5,112,254],[40,186,255],[154,245,255]]
              :[[69,9,42],[204,27,34],[255,74,21],[255,139,43],[255,206,129],[225,70,205],[100,29,179],[28,5,63],[7,3,21]];
 const colors=Array.from({length:256},(_,i)=>{
  const f=i*8/255,j=min(7,Math.floor(f));
  return lut[j].map((v,k)=>v+(lut[j+1][k]-v)*(f-j))
 });
 for(let i=0;i<d.length;i+=4){
  if(!d[i+3])continue;
  const x=(i>>2)%canvas.width%256,y=(((i>>2)/canvas.width)|0)%256;
  const energy=.14*d[i]+.59*d[i+1]+.27*d[i+2];
  const core=clamp(1-Math.abs(y-128)/(7+x*.32))*clamp(1.48-x/182);
  const color=colors[min(255,Math.floor(energy+core*(ice?33:62)))];
  d[i]=color[0];d[i+1]=color[1];d[i+2]=color[2];
 }
 ctx.putImageData(pixels,0,0);tx.addSpriteSheet(name,canvas,{frameWidth:256,frameHeight:256});
 return name
}
function flameHeart(c,w,t,q){
 const p=w.ctx.player,L=w.length,ice=w.fused==='ice';
 c.save();c.translate(p.x,p.y-8);c.rotate(w.angle);c.translate(14,0);
 glow(c,22,0,55,ice?'#47cdff':'#f766dd',.84,.52);
 for(let j=0;j<(q>.5?24:12);j++){
  const u=(t*(1.36+.59*hash(j))+hash(97+j))%1,h=sin(PI*u);
  const a=(j%2?1:-1)*w.half*(.13+.62*hash(j+18)+.11*sin(6*u+j));
  const x=L*u*cos(a),y=L*u*sin(a);
  if(ice){
   if(j%3===1)shard(c,x,y,PI*.5+a,5+h*14,.9*h);
   else glow(c,x,y,h*9,'#a0edff',h*.9)
  }else{
   const b=(1-u)*11+4;
   glow(c,x,y,b*1.7,'#e24cff',.58*h);
   line(c,[x-b*1.7,y-1.6*b*sin(a),x,y],'#290632',4*h+.1,h);
   line(c,[x,y,x+3,y+sin(a)*4],'#ffba71',2,h)
  }
 }
 c.restore()
}
function discharge(c,x,y,u,v,k,seed){
 const dx=u-x,dy=v-y,d=Math.hypot(dx,dy)||1,pts=[];
 for(let n=0;n<=12;n++){
  const f=n/12,b=(hash(seed+n)-.5)*sin(PI*f)*min(d*.45,31);
  const a=x+dx*f-dy*b/d,z=y+dy*f+dx*b/d;
  pts.push(a,z);
  if(n===4||n===8)line(c,[a,z,a+9,z-6,a+7,z-10,a+20,z-18],'#ddb4ff',1.5,k*.8)
 }
 for(const [w,color,f] of [[17,'#6321df',.32],[8,'#ab54ff',.7],[3.8,'#c5aaff',.95],[1.8,'#ffffff',1]])line(c,pts,color,w,k*f);
 glow(c,u,v,21,'#bb84ff',k)
}
function stormSpire(c,s,time,q,dark){
 const k=min(1,(s.maxLife-s.life)*4,s.life/.35)*(s.dim??1);
 if(k<=0)return;
 const t=time+s.seed,scale=s.radius/70;
 c.save();c.translate(s.x,s.y+s.radius*.31);c.scale(scale,scale);
 const pulse=dark?0:clamp(1-(time-(s.sparkAt??-10))/.24);
 glow(c,0,-9,82,dark?'#8530f1':'#835cff',k*.7,.34);
 const lean=f=>sin(t*4.5+f*3)*f*12;
 // 由窄到宽的弯曲风壁，暗风中心保持不透光。
 for(let i=0;i<18;i++){
  const f=i/17,r=10+f*f*54;
  glow(c,lean(f),-f*141,r*1.26,dark?'#100220':'#372671',k*.94,.55)
 }
 for(let i=0;i<4;i++){
  let prev;
  for(let j=0;j<=30;j++){
   const f=j/30,a=t*9+i*1.57-11*f,r=(12+f*f*55)*(1+.09*sin(t*5+f*8+i));
   const xy=[lean(f)+cos(a)*r,-140*f+sin(a)*r*.29],h=sin(PI*f)**.46;
   if(prev){
    const pts=[...prev,...xy],z=(.57+.43*sin(a))*k*h;
    line(c,pts,dark?'#4f1196':'#673add',16*h+.1,z*.83);
    line(c,pts,dark?'#b25af7':'#aba1ff',5*h+.2,z*.94);
    line(c,pts,dark?'#ffa7ee':'#deffff',1.45,z*.97);
   }
   prev=xy
  }
 }
 const x=lean(1);
 if(dark){
  c.save();c.translate(x,-136);c.rotate(.13*sin(t*4));c.scale(1,.43);
  glow(c,0,0,94,'#b540f5',k);
  c.globalAlpha=k;c.fillStyle='#070115';c.beginPath();c.arc(0,0,51,0,tau);c.fill();
  for(let j=0;j<4;j++){
   const curl=[];
   for(let i=0;i<=24;i++){
    const u=i/24,a=t*6+j*1.57+u*2.5,d=68-46*u;
    curl.push(cos(a)*d,sin(a)*d);
   }
   line(c,curl,'#681ba6',10,k*.48);
   line(c,curl,'#c661ff',2.6,k*.76)
  }
  glow(c,0,0,36,'#06021c',k);
  for(let i=0;i<5;i++){
   const a=i*1.26+t*6;
   c.strokeStyle=i%2?'#ff91dc':'#c87dff';c.lineWidth=4;c.beginPath();c.arc(0,0,54+sin(a)*3,a,a+1.23);c.stroke()
  }
  c.restore();
  for(let i=0;i<(q>.5?17:8);i++){
   const u=(t*.94+hash(i+1))%1,a=i*2.4+t*3+u*3,d=92-64*u;
   const px=cos(a)*d,py=-22-99*u+sin(a)*d*.31,h=k*sin(PI*u);
   line(c,[px+cos(a-.8)*12,py+sin(a-.8)*8,px,py],'#ca62ff',1.4,h);
   poly(c,[px-5,py,px,py-6,px+5,py+2,px+2,py+5],'#9855ba',h);
   line(c,[px-5,py,px,py-6,px+5,py+2],'#efadff',1.3,h)
  }
 }else{
  for(let j=0;j<8;j++){
   let a=t*4+j*2.4;
   glow(c,x+cos(a)*45,-132+sin(a)*13,42,'#4334ac',.68*k,.63)
  }
  const seed=Math.floor(t*10);
  for(let j=0;j<2;j++){
   const a=t*7+j*PI,xx=x+cos(a)*60,yy=-130+sin(a)*20;
   discharge(c,xx,yy,cos(a+2)*22,-42-j*20,k*(.57+.29*sin(12*t+j)),seed+j*23)
  }
  glow(c,x,-130,65,'#dab3ff',k*(.32+pulse*.55),.48);
  if(pulse>0)discharge(c,x,-130,(s.sparkX-s.x)/scale,(s.sparkY-s.y)/scale-22,pulse*k,seed+12)
 }
 c.restore()
}
function bog(c,w,t,q){
 const patches=[];
 w.pool.forEachActive(f=>patches.push(f));
 // 重叠部分先连成一整块暗沼，再铺液面，避免每一步显示一个圆形贴图。
 for(let layer=0;layer<2;layer++)for(const f of patches){
  const k=min(1,f.life/.6,(f.maxLife-f.life)/.17),r=f.r;
  if(k<=.01)continue;
  const m=f.seed,x=f.x,y=f.y;
  if(!layer){
   glow(c,x,y,r*1.38,'#7725c3',.65*k,.86);
   const pts=[];
   for(let j=0;j<26;j++){
    const a=tau*j/26,d=r*(.82+.15*sin(a*3+m+t*2)+.08*cos(7*a-t*3));
    pts.push(x+d*cos(a),y+.82*d*sin(a))
   }
   poly(c,pts,'#110724',.92*k);
   continue
  }
  const a=t*2+m;
  for(let j=0;j<(q>.5?4:2);j++){
   const theta=j*2.4+m,u=(t*.8+hash(m+j))%1,h=k*sin(PI*u);
   const px=x+r*cos(theta)*(.56+.19*sin(a)),py=y+.51*r*sin(theta)-u*15;
   const d=2+4*hash(j+m);
   glow(c,px,py,d*3.4,'#a4ed26',h*.78);
   c.beginPath();c.arc(px,py,d,0,tau);c.fillStyle='#426516';c.globalAlpha=h;c.fill();
   c.strokeStyle='#d4ff53';c.lineWidth=1.45;c.stroke();line(c,[px-d*.55,py-d*.33,px,py-d*.6],'#f3ffb2',1.5,h)
  }
  const pulse=clamp(f.tickT/w.def.tick);
  glow(c,x,y,r*.73,'#7e21db',k*(.52+pulse*.4),.73);
  // 让稀疏的深色涡眼从软边毒雾中浮现，保留可穿行的地面轮廓。
  const dir=f.uid%2?1:-1;
  for(let j=0;j<4;j++){
   const z=a*.45+1.57*j,off=r*(.39+.22*sin(m+j));
   glow(c,x+off*cos(z),y+.67*off*sin(z),r*(.38+.11*cos(m+j)),j===1?'#bbde23':'#a011dd',k*(j===1?.45:.38),.76)
  }
  if(f.uid%4!==2)continue;
  for(let j=0;j<3;j++){
   let last;
   for(let n=0;n<=20;n++){
    const u=n/20,d=r*(.87-.6*u),th=dir*(a+j*tau/3+u*3.1);
    const v=[x+d*cos(th),y+.65*d*sin(th)],h=k*sin(PI*u);
    if(last){
     line(c,[...last,...v],j===0?'#b0eb2a':'#c451fb',10,h*.48);
     line(c,[...last,...v],j===0?'#e7ff6a':'#ef85ff',3.5,h*.85);
    }
    last=v
   }
  }
  glow(c,x,y,r*.49,'#050019',k,.77)
 }
}

export class TrioArt{
 constructor(g){
  this.g=g;this.events=[];this.serial=0;
  g.events.once('shutdown',()=>{if(this.tex)g.textures.remove(this.key)})
 }
 add(e){
  e.at=this.g.run.time;e.seed=(this.serial++*47)%167;
  if(this.events.length>=96)this.events.shift();
  this.events.push(e)
 }
 draw(winds,q,rocks,abyss,jet,snow,acid,beams,storms,marsh){
  const g=this.g,tm=g.run.time,p=g.player;
  this.events=this.events.filter(e=>tm-e.at<(e.r?1.13:.63));
  if(!marsh&&!storms.length&&!snow.length&&!acid.length&&!beams.length&&!abyss&&!jet&&!winds.length&&!rocks.length&&!this.events.length){this.img?.setVisible(false);return}
  if(!this.tex){
   this.key='trio-art-'+g.sys.settings.key;
   this.tex=g.textures.createCanvas(this.key,760,1300);
   this.img=g.add.image(0,0,this.key).setDepth(23);
  }
  const c=this.tex.context;
  this.img.setDepth(this.events.some(e=>!e.r&&!e.steam)?23:18).setVisible(true).setPosition(p.x,p.y);
  c.clearRect(0,0,760,1300);c.save();c.translate(380-p.x,650-p.y);
  c.lineCap='round';c.lineJoin='round';
  if(abyss)tide(c,abyss,tm,q);
  if(marsh)bog(c,marsh,tm,q);
  if(jet){
   if(jet.previewLegacy)glacier(c,jet,tm,q);
   else flameHeart(c,jet,tm,q)
  }
  for(const s of storms)stormSpire(c,s,tm,q,s.pull>0);
  for(const e of this.events){
   let t=tm-e.at;
   if(e.acid)corrosion(c,e,t,q);else if(e.steam)steam(c,e,t);else if(e.rift)rift(c,e,t,q);else if(e.r)quake(c,e,t,q);else frost(c,e,t,q)
  }
  for(const s of rocks)basalt(c,s);
  for(const s of winds)venom(c,s,tm,q);
  for(const s of snow)blizzard(c,s,tm,q);
  for(const s of acid)etched(c,s);
  for(const b of beams)slipstream(c,b,tm,q);
  c.restore();this.tex.refresh()
 }
}
