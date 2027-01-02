// M06 · Codex · ES-STORM-ART-02 · 七种元素风暴。只读战斗状态，复用 ElementArt 的图层池。
import { Settings } from './settings.js';
import { frac,prand as hash } from './fx-pen.js';
const {sin,cos,PI,floor,min,max,abs,pow,sqrt,hypot}=Math, tau=2*PI;
const sat=x=>min(1,max(0,x)), smooth=x=>sat(x)**2*(3-2*sat(x));
function fill(c,col,a){c.globalAlpha=sat(a);c.fillStyle=col;c.fill()}
function stroke(c,col,w,a){c.globalAlpha=sat(a);c.strokeStyle=col;c.lineWidth=w;c.stroke()}
function path(c,x,y){c.beginPath();c.moveTo(x,y)}
function poly(c,pts,col,a){path(c,...pts[0]);for(let i=1;i<pts.length;i++)c.lineTo(...pts[i]);c.closePath();fill(c,col,a)}
function arc(c,x,y,r,col,w,a,start=0,len=tau){
  c.beginPath();c.arc(x,y,r,start,start+len);stroke(c,col,w,a)
}
function grad(g,...stops){for(let i=0;i<stops.length;i+=2)g.addColorStop(stops[i],stops[i+1]);return g}
function rect(c,x,y,w,h,col,a){c.globalAlpha=sat(a);c.fillStyle=col;c.fillRect(x,y,w,h)}
const halos=new Map();
// T-181 对照用：网址加 ?halo=0 = 原来的放法
export const HALO={ram:new URLSearchParams(globalThis.location?.search).get('halo')!=='0'};
function glow(c,x,y,r,col,f,ry=r){
  if(f<.005||r<.1||ry<.1)return;
  if(!halos.has(col)){
    const z=document.createElement('canvas');z.width=z.height=160;
    const d=z.getContext('2d',{willReadFrequently:HALO.ram}); // 大画布在内存里画，小图也放内存：不然每画一次光晕都要从显存取回来（T-181）
    rect(d,0,0,160,160,grad(d.createRadialGradient(80,80,0,80,80,80),0,col,.18,col+'bb',.48,col+'48',1,col+'00'),1);
    halos.set(col,z)
  }
  c.globalAlpha=sat(f);c.drawImage(halos.get(col),x-r,y-ry,r*2,ry*2)
}
function star(c,x,y,r,a,col='#ffface',h=1.3){
  const d=r*.13;
  poly(c,[[x-r,y],[x-d,y-d],[x,y-h*r],[x+d,y-d],[x+r,y],[x+d,y+d],[x,y+h*r],[x-d,y+d]],col,a)
}
function glyph(c,r,t,k){
  c.save();c.scale(1,.38);
  for(const [rad,w,f] of [[1,2,.8],[.83,1.3,.8],[.65,1.5,.55]])arc(c,0,0,r*rad,'#ffdf86',w,f*k);
  c.rotate(t*.68);
  for(let j=0;j<12;j++){
    c.rotate(PI/6);
    const a=j%3===0;
    poly(c,[[r*.84,0],[r*.93,-3],[r*(a?1.16:1),0],[r*.93,3]],a?'#fffbe6':'#ffce72',k);
    arc(c,0,0,r*1.07,'#fff7d0',2,k*.8,.07,.32)
  }
  c.rotate(-1.24*t);
  for(let j=0;j<2;j++){
    c.rotate(PI/3);path(c,r*.8,0);c.lineTo(-r*.4,-r*.693);c.lineTo(-r*.4,r*.693);c.closePath();stroke(c,'#fff3b6',1.5,k*.82)
  }
  c.restore()
}
// 天穹中开启浮空星门。镜片展开程度来自本束的 hold，换靶独立熄灭。
function light(c,a,v,q){
  const t=a.s.t;
  rect(c,v.x,v.y,v.width,v.height,'#100c29',.39);
  c.globalCompositeOperation='lighter';
  for(let j=0;j<64*q;j++){
    const u=frac(hash(j)+t*(.08+.058*hash(j+8))),x=v.x+hash(j+18)*v.width+13*sin(4*u+j),y=v.bottom-v.height*u;
    star(c,x,y,1+4*hash(j+44),sin(PI*u)*(.55+.38*sin(t*3+j)));
  }
  for(const b of a.s.beams){
    if(!b.e)continue;
    const f=smooth(b.hold/.17),g=smooth(b.hold/a.cfg.rampT),r=(50+22*g)*(.5+.5*f);
    if(!f)continue;
    const H=min(206,max(106,b.y-v.y-128)),Y=-H;
    c.save();c.translate(b.x,b.y);
    const w=21+15*g;
    const beam=grad(c.createLinearGradient(-w*2,0,w*2,0),0,'#ff921100',.32,'#ff981631',.45,'#ffd3589f',.49,'#ffffe9',.51,'#fffffb',.55,'#ffd3589f',.68,'#ff981631',1,'#ff921100');
    rect(c,-2*w,Y,4*w,H,beam,f*(.82+.18*g));
    rect(c,-w*2,v.y-b.y,4*w,max(0,b.y-v.y-H),beam,.17*f);
    for(const side of [-1,1]){
      poly(c,[[side*r*.72,Y],[0,Y],[0,0],[side*6,0]],'#ffb23d',.085*f);
      for(let j=0;j<3;j++){
        const u=frac(t*(1.3+.14*j)+j*.32),x=side*(.3+hash(j+6)*.63)*w;
        path(c,x,Y*(1-u));c.lineTo(x,Y*(1-u*.63));stroke(c,'#fff0a2',1.5,sin(PI*u)*.68*f);
      }
    }
    glow(c,0,0,110+g*50,'#ffa222',.66*f,63);
    glow(c,0,0,44,'#fff6ba',f);
    star(c,0,0,66+24*g,f,'#fffadf',.49);
    c.save();c.scale(1,.55);
    for(let j=0;j<3;j++)arc(c,0,0,46+g*9,'#ffdd78',3,f*.83,t*2+j*tau/3,1.56);
    c.restore();
    c.translate(0,Y);
    glow(c,0,0,r*2.06,'#ffb228',.53*f,r*1.13);
    glyph(c,r,t,f);
    // 棱镜两肩的分光片逐层张开
    for(const side of [-1,1]){
      c.save();c.scale(side,1);
      for(let j=0;j<5;j++){
        const lift=(1-j*.19)*(.48+.52*g), x=r*(.8+.72*lift+.13*sin(j*.8)), y=-r*(.1+.93*lift-.068*j)-4*sin(t*3+j*.8);
        const tip=[x,y],root=[r*.32,-5+j*3],knot=[x-22,y+19-j*1.6];
        poly(c,[root,tip,knot],j%2?'#ffbb50':'#ffeeb1',f*(.27+.31*g));
        path(c,...root);c.lineTo(...tip);stroke(c,'#fff4bf',1.8,f);
      }
      c.restore()
    }
    const d=13+g*5;
    c.globalCompositeOperation='source-over';
    poly(c,[[0,-35],[-d,-7],[0,19],[d,-7]],'#ffb332',f);
    poly(c,[[0,-35],[0,0],[d,-7]],'#fffbe6',f);
    poly(c,[[-d,-7],[0,0],[0,19]],'#fff3ac',f);
    c.globalCompositeOperation='lighter';
    glow(c,0,-4,29,'#ffdf83',.43*f);star(c,0,-4,r*.85,.62*f,'#fff7df',.53);
    c.restore();
  }
}
function water(c,a,v,q){
  const s=a.s,t=s.t,r=a.cfg.R;
  const age=t-(s.linkAt??-3),pulse=sat(1-age/.78);
  rect(c,v.x,v.y,v.width,v.height,'#053449',.29);
  for(let j=0;j<40*q;j++){
    const x=v.x+hash(j)*v.width,y=v.y+hash(j+99)*v.height;
    path(c,x-53,y);c.bezierCurveTo(x-20,y+sin(t*3+j)*30,x+10,y-20,x+55,y+3);
    stroke(c,'#48d9ec',1.5,.08+.055*sin(t*3+j))
  }
  for(const [i,o] of s.pools.entries()){
    const u=smooth((t-o.at)/.4);if(!u)continue;
    c.save();c.translate(o.x,o.y);c.scale(r/105*u,r/105*u);
    glow(c,0,0,142,'#00afca',.52);
    glow(c,0,0,97,'#011831',.98);
    for(let j=0;j<12;j++){
      const w=t*(1.65+.22*sin(j))+i+j*2.4,rad=98-6*(j%5);
      c.save();c.rotate(w);
      const curve=(b,h)=>{
        const d=rad*(1-.79*b)+h*26*sin(PI*b)**1.4+5*sin(12*b+j),th=b*2.3;
        return [d*cos(th),d*sin(th)]
      };
      for(let n=0;n<2;n++){
        path(c,...curve(0,0));
        for(let m=1;m<=19;m++)c.lineTo(...curve(m/19,n?.15:.7));
        for(let m=18;m>=0;m--)c.lineTo(...curve(m/19,0));
        fill(c,n?'#a5fbff':'#018fe0',n?.21:.24)
      }
      arc(c,0,0,rad+4,'#a2fbff',1.6,.6,0,.43);
      c.restore()
    }
    c.globalCompositeOperation='lighter';
    for(let j=0;j<8;j++){
      const w=j*tau/8+t*.86,rad=97+5*sin(w*4+t*3+i);
      arc(c,0,0,rad,'#4adced',3,.55,w,.6);
      for(let m=0;m<3;m++){
        const z=w+.2*m+.04*sin(j+t*6),d=rad+4*sin(t*5+m+j);
        c.beginPath();c.ellipse(d*cos(z),d*sin(z),3+m,1.7,z+PI*.5,0,tau);fill(c,'#cefaff',.82);
      }
    }
    if(pulse>0){
      glow(c,0,0,125,'#52faff',pulse);
      for(let j=0;j<countSpray(q);j++){
        const z=j*2.4,d=(58+56*hash(j))*age*1.58,h=(74+96*hash(j+11))*sin(sat(age*1.4)*PI);
        const x=d*cos(z),y=d*sin(z)*.59-h;
        path(c,0,2);c.quadraticCurveTo(x*.35,y-h*.53,x,y);
        stroke(c,j%2?'#29aeff':'#70ebff',2+hash(j)*6,pulse*.56);
        c.beginPath();c.arc(x,y,2+hash(j+81)*5,0,tau);fill(c,'#eeffff',pulse);
      }
    }
    c.restore();
  }
  const w=s.wave;if(!w)return;
  c.save();c.translate(w.x,w.y);c.rotate(w.a);
  const front=y=>w.d-32*(y/550)**2+9*sin(y*.038+t*7)+5*sin(y*.088-t*11)+3*sin(y*.22+t*10);
  const f=sat(w.d/64)*sat((950-w.d)/175);
  for(let j=0;j<9;j++){
    const d=j*j*2;
    path(c,front(-760)-d,-760);
    for(let y=-755;y<=760;y+=5)c.lineTo(front(y)-d+sin(y*.05+j+t*12)*j*1.6,y);
    stroke(c,['#faffff','#a6faff','#4becff','#0fcced','#009fe5','#087aca','#165b9e','#24afdc','#32aadb'][j],6+j*4,f*(1-j*.105));
  }
  c.globalCompositeOperation='lighter';
  for(let j=0;j<240*q;j++){
    const y=1480*hash(j)-740,x=front(y),u=frac(t*2.45+hash(j+60));
    const d=hash(j+19)*60*u;
    c.beginPath();c.ellipse(x+d,y+17*sin(j)*u,2+hash(j+2)*7,1+hash(j+1)*3,j*.6,0,tau);fill(c,'#d5ffff',f*(1-u));
    if(j%3===0){
      path(c,x,y);c.quadraticCurveTo(x-24,y+23*sin(j),x-140*u,y+27*cos(j+t));stroke(c,'#86f7ff',1+hash(j)*4,.6*f*(1-u));
    }
  }
  c.restore()
}
const countSpray=q=>floor(22*q);
// 火道边缘由余烬标出。落陨在 warn 末端触地，焰舌只在激活的道内出现。
function fire(c,a,v,q,sheet){
  const {s,cfg}=a,t=s.t,b=t-s.hot,lead=sat(1+b/cfg.warn),hot=smooth(b/.13)*smooth((s.turn-t)/.32);
  const u=cos(s.ang),n=sin(s.ang),D=v.centerX*u+v.centerY*n,M=v.centerY*u-v.centerX*n;
  rect(c,v.x,v.y,v.width,v.height,'#260b1a',.29);
  const W=cfg.w;
  for(let i=floor((D-750)/W);i<=floor((D+750)/W);i++){
    if(!a.def.lit(a,i))continue;
    const x=(i+.5)*W;
    c.save();c.rotate(s.ang);c.translate(x,0);
    const tint=grad(c.createLinearGradient(-W*.5,0,W*.5,0),0,a.def.lit(a,i-1)?'#f53a1e69':'#ff2d1711',.09,'#f53a1e69',.48,'#a80e0eac',.91,'#f53a1e69',1,a.def.lit(a,i+1)?'#f53a1e69':'#ff2d1711');
    rect(c,-W/2,M-800,W,1600,tint,.4+.48*hot);
    for(const side of [-1,1]){
      if(a.def.lit(a,i+side))continue;
      for(let m=floor((M-760)/18);m<(M+760)/18;m++){
        const y=m*18;
        path(c,side*(W*.47+4*sin(m*3)),y);
        c.lineTo(side*(W*.47+4*sin(m*3+3)),y+18);
        stroke(c,'#ffad51',2+3*hash(m),(.33+.36*sin(m+t*9)**2)*(1-.55*hot))
      }
    }
    c.restore();
    for(let j=floor((M-810)/183);j<=(M+810)/183;j++){
      const id=i*293+j*17,offset=(hash(id)-.5)*63,y=j*183+hash(id+2)*53;
      const X=(x+offset)*u-y*n,Y=(x+offset)*n+y*u;
      if(X<v.x-155||X>v.right+145||Y<v.y-140||Y>v.bottom+170)continue;
      c.save();c.translate(X,Y);
      glow(c,0,0,110,'#ff4411',.24+.48*hot,86);
      const fall=sat(lead*(1+.28*hash(id+1))-.28*hash(id+1));
      if(b<0){
        c.globalCompositeOperation='lighter';
        const r=19+43*(1-lead);
        c.save();c.scale(1,.56);
        for(let h=0;h<3;h++)arc(c,0,0,r,'#ff9435',3,.8,h*tau/3+t*5,1.7);
        c.restore();glow(c,0,0,50,'#ff7820',lead);
        c.translate(248*(1-fall),-510*(1-fall));c.rotate(.45);const size=.7+.59*hash(id+4);c.scale(size,size);
        const tail=grad(c.createLinearGradient(0,-190,0,10),0,'#ff210000',.58,'#ff481caa',1,'#fff78b');
        for(let h=0;h<7;h++){
          const z=hash(id+h*3)-.5;
          path(c,-15,0);c.bezierCurveTo(-15+z*22,-44,12*sin(h+t*22),-64,z*51,-92-126*hash(h+id));c.quadraticCurveTo(23*z,-55,15,0);c.arc(0,0,15,0,PI);
          fill(c,tail,.16)
        }
        glow(c,0,0,60,'#ff491a',.98);glow(c,0,0,21,'#fff5b1',1);for(let h=0;h<9;h++){const d=frac(t*3+hash(h+id)),z=(hash(h+id+1)-.5)*54;path(c,z,-d*136);c.lineTo(z-1,-d*145-10);stroke(c,'#ffb044',2,(1-d)*.83)}
      }else{
        c.globalCompositeOperation='lighter';
        for(let h=0;h<7;h++){
          const angle=h*2.4+id,x=cos(angle),y=sin(angle);
          path(c,0,0);
          for(let m=1;m<6;m++){
            const d=m*(10+10*hash(id+h)),b=(hash(id+h*9+m)-.5)*23;
            c.lineTo(x*d+y*b,y*d*.82-x*b)
          }
          stroke(c,'#ff380d',6,hot*.39);stroke(c,'#ffae3f',1.7,hot*.8)
        }
        if(b<.33){
          const f=1-b/.33;
          glow(c,0,0,140,'#ff8617',f,105);star(c,0,0,75*f,.87*f);
          for(let h=0;h<12;h++){
            const z=id+h*2.4,r=(1-f)*(44+65*hash(h));
            path(c,cos(z)*r,sin(z)*r);c.lineTo(cos(z)*r*.62,sin(z)*r*.62);stroke(c,'#ffce56',3,f);
          }
        }
        for(let h=0;h<countSpray(q);h++){
          const life=frac(hash(id+h)+t*(.75+.7*hash(h))),xx=(hash(id+3*h)-.5)*121+14*sin(life*4+h),yy=53-193*life;
          path(c,xx,yy);c.lineTo(xx+2,yy-3-9*hash(h));stroke(c,h%3?'#ff8836':'#ffe991',1+2*hash(h),hot*sin(PI*life));
        }
        c.globalCompositeOperation='source-over';
        for(let h=0;h<(q>.7?5:3);h++){
          const phase=frac(t*1.9+hash(id+h+3)),frame=floor(phase*6),row=abs(id+h)%4;
          const size=98+76*hash(id+h)+18*sin(t*13+h),sw=sheet.width/10,sh=sheet.height/4;
          c.save();c.translate((hash(id+h+7)-.5)*112,(hash(id+h+11)-.44)*147);
          c.rotate(1.47+.22*sin(h+id+t*6));c.globalAlpha=sat(hot*(.48+.5*sin(phase*PI)));
          c.drawImage(sheet,frame*sw,row*sh,sw,sh,-size*.88,-size*.38,size,size*.76);c.restore();
        }
      }
      c.restore()
    }
  }
}
const cache=new WeakMap();
// T-171 / T-180：满屏画布的清晰度。高、中两档用原来的 760×1320；特效调到「低」用 380×660，显示时放大回来，只影响这一层背景特效。CANVAS.k 写死一个数 = 对照用（测试）
export const CANVAS={k:null};
const sharp=()=>CANVAS.k||(Settings.fx==='low'?.5:1);
export function celestial(P,A,a,k){
  const gs=A.gs,v=gs.cameras.main.worldView;
  let fx=cache.get(gs);
  if(!fx){
    fx={tex:{},k:1,pending:null};cache.set(gs,fx);
    // 一帧可推进多次逻辑，只上传最后一次可见的画面。
    const paint=()=>{if(fx.pending){render(gs,fx,fx.pending);fx.pending=null}};
    gs.events.on('postupdate',paint);
    gs.events.once('shutdown',()=>{gs.events.off('postupdate',paint);for(const t of Object.values(fx.tex))gs.textures.remove(t.key);cache.delete(gs)});
  }
  // 打到一半换画质：两种清晰度各一张，用到才建，来回切都用同一张
  fx.k=sharp();
  const t=fx.tex[fx.k]||=gs.textures.createCanvas('storm-celestial-'+gs.sys.settings.key+(fx.k===1?'':'-half'),760*fx.k,1320*fx.k);
  fx.pending=a;
  P.art.image(t.key,v.centerX,v.centerY,12).setScale(1/fx.k).setAlpha(k);
}
function render(gs,fx,a){
  const v=gs.cameras.main.worldView,tex=fx.tex[fx.k],c=tex.context;
  c.setTransform(fx.k,0,0,fx.k,0,0);c.clearRect(0,0,760,1320);c.save();c.translate(380-v.centerX,660-v.centerY);
  c.lineCap=c.lineJoin='round';
  const q=Settings.fxMul>.8?1:.55;
  if(a.el==='fire')fire(c,a,v,q,gs.textures.get('fire-lick').getSourceImage());
  if(a.el==='light')light(c,a,v,q);
  if(a.el==='water')water(c,a,v,q);
  if(a.el==='ice')ice(c,a,v,q);
  if(a.el==='wind')wind(c,a,v,q);
  if(a.el==='earth')earth(c,a,v,q);
  if(a.el==='poison')poison(c,a,v,q);
  c.restore();tex.refresh();

}

// 绝寒 · 冰面先分枝，再沿实际命中线生成带有折射面的冰簇。
function crystal(c,x,y,h,w,tilt,f){
  if(h<2||f<=0)return;
  c.save();c.translate(x,y);c.rotate(tilt);
  const top=[0,-h],l=[-w,-h*.69],r=[w,-h*.61],ridge=[-w*.22,-h*.49];
  const foot=[w*.12,3],a=[-w*.75,-4],b=[w*.79,-5];
  poly(c,[a,l,top,r,b,foot],grad(c.createLinearGradient(0,0,0,-h),0,'#173778',.45,'#539df9',.85,'#93fbff',1,'#ffffff'),f);
  poly(c,[l,top,ridge,a],'#275ce5',.59*f);
  poly(c,[top,r,ridge],'#ebffff',.9*f);
  poly(c,[a,ridge,foot],'#a6faff',.65*f);
  poly(c,[foot,ridge,r,b],'#2989c6',.32*f);
  poly(c,[a,[w*.88,-h*.43],[w*.89,-h*.3]],'#edffff',.57*f);
  path(c,...a);c.lineTo(...l);c.lineTo(...top);c.lineTo(...r);c.lineTo(...b);stroke(c,'#dcffff',1.6,f);
  path(c,...top);c.lineTo(...ridge);c.lineTo(...foot);stroke(c,'#e1ffff',1.2,f);
  c.restore()
}
function ice(c,a,v,q){
  const {s,cfg}=a,t=s.t;
  const sheet=grad(c.createRadialGradient(v.centerX,v.centerY,40,v.centerX,v.centerY,740),0,'#005e9940',.72,'#4174b680',1,'#97e5ffa6');
  rect(c,v.x,v.y,v.width,v.height,sheet,smooth(t/.8));
  c.save();c.globalCompositeOperation='lighter';
  for(let i=0;i<16*q;i++){
    const u=i*2.4,d=min(1,t*.77),X=v.centerX,Y=v.centerY;
    let x=X,y=Y;
    for(let j=1;j<=10*d;j++){
      const h=u+(hash(i*81+j)-.5)*.89,r=57+hash(j+i)*55;
      const nx=x+cos(h)*r,ny=y+sin(h)*r;
      path(c,x,y);c.lineTo(nx,ny);stroke(c,'#72c1ff',1.4,.19);
      path(c,x,y);c.lineTo(x+cos(h+.84)*45,y+sin(h+.84)*45);stroke(c,'#bcfaff',1,.21);
      x=nx;y=ny;
    }
  }
  for(let i=0;i<12*q;i++){
    const x=v.x+frac(hash(i)+t*.15)*(v.width+500)-250,y=v.y+v.height*hash(i+19)+35*sin(t+i);
    glow(c,x,y,240,'#74ccff',.21,48+20*sin(i+t))
  }
  c.restore();
  for(const l of s.lines){
    const b=t-l.at-cfg.warn,fade=smooth((1.46-b)/.75),len=cfg.len;
    if(!fade)continue;
    const dx=cos(l.a),dy=sin(l.a),m=31,seed=l.k*51+floor(l.at*11);
    const at=(r,z)=>[l.x+r*dx-z*dy,l.y+r*dy+dx*z];
    const progress=l.hit?1:sat((b+cfg.warn)/cfg.warn);
    const pulse=1-sat(abs(b)*3);
    c.save();c.translate(l.x,l.y);c.rotate(l.a);
    const w=cfg.w;
    rect(c,0,-w,len*progress,2*w,grad(c.createLinearGradient(0,-w,0,w),0,'#338bff00',.5,'#97f7ff',1,'#338bff00'),(.33+pulse*.43)*fade);
    c.restore();
    let last=[l.x,l.y];
    for(let j=1;j<=m*progress;j++){
      const d=j*len/m,pt=at(d,(hash(seed+j)-.5)*19),side=j%2?1:-1;
      path(c,...last);c.lineTo(...pt);stroke(c,'#1b4a99',6,fade*.64);stroke(c,'#d9ffff',2.5,fade);
      const p=at(d+23,w*.92*side);
      path(c,...pt);c.lineTo(...p);stroke(c,'#bcf7ff',1.6,fade*.81);
      if(j%4===1)glow(c,...pt,78,'#6ed7ff',(.24+pulse*.5)*fade);
      last=pt
    }
    if(!l.hit){star(c,...last,23,.86,'#edfeff');continue}
    const clusters=q===1?9:6;
    for(let j=0;j<clusters;j++){
      const h=seed+j*8,z=(j+.52)/clusters,u=b-z*.095;
      const k=smooth(u/.14)*smooth((1.23-u)/.46),height=(55+hash(h)*71)*k;
      const [x,y]=at(len*z,(hash(h+7)-.5)*w*.8);
      const tilt=dx*.48+(hash(h+3)-.5)*.72;
      for(const side of [-1,1,0])crystal(c,x+side*9,y+side*3,height*(side?.48:1),height*(side?.102:.172),tilt+side*.74,fade*.88);
      if(k>0)glow(c,x,y,61,'#c1fcff',k*.62,18);
      if(j%2===0)star(c,x+height*sin(tilt),y-height*cos(tilt),15,k,'#edffff');
      for(let n=0;n<6*q;n++){
        const angle=hash(n+h)*tau,r=35+40*hash(n+h+35),p=sat((u-.66)/.66);
        const xx=x+cos(angle)*r*p,yy=y+sin(angle)*r*p-68*sin(PI*p);
        if(p>0&&p<1)crystal(c,xx,yy,16,5,angle+p*4,sin(PI*p))
      }
    }
  }
  for(let i=0;i<91*q;i++){
    const u=frac(hash(i+5)+t*(.09+.073*hash(i))),x=v.x+hash(i+719)*v.width+sin(i+u*9)*26,y=v.y+u*v.height;
    const h=hash(4+i)*3+1;
    if(i%4===1)glow(c,x,y,h*3.5,'#d6fcff',sin(PI*u)*.55);
    c.beginPath();c.arc(x,y,h,0,tau);fill(c,'#e8ffff',sin(PI*u)*.88)
  }
}
// 飓境 · 长风带、卷起的尘叶和随状态传播的短粒子簇。
function gust(c,points,w,color,f){
  path(c,...points[0]);
  for(let j=1;j<points.length;j++)c.lineTo(...points[j]);
  for(let j=points.length-1;j>=0;j--){
    const [x,y]=points[j],a=points[max(0,j-1)],b=points[min(points.length-1,j+1)];
    const dx=b[0]-a[0],dy=b[1]-a[1],s=w*sin(PI*j/(points.length-1))/(hypot(dx,dy)||1);
    c.lineTo(x-s*dy,y+s*dx)
  }
  fill(c,color,f)
}
function wind(c,a,v,q){
  const {s}=a,t=s.t;
  rect(c,v.x,v.y,v.width,v.height,'#0d4c45',.22);
  c.save();c.translate(v.centerX,v.centerY);c.scale(s.dir,1);
  for(let j=0;j<6;j++){
    const u=frac(t*(.31+.08*hash(j))+j*.384),x=-790+u*1580,y=(j-2.5)*206+sin(t*2+j)*57;
    const alpha=sin(PI*u),r=64+60*hash(j+8)+16*sin(t*3+j),sign=j%2?1:-1;
    glow(c,x,y,340,'#59eecc',.27*alpha,95);
    c.save();c.translate(x,y);c.scale(1,sign*(.56+.19*sin(t*3+j)));c.rotate(.44*sin(t*2.05+j));
    for(let h=0;h<(q===1?6:4);h++){
      const pts=[],shift=h*7+7*sin(t*5+h);
      for(let n=0;n<25;n++){
        const z=n/24;
        pts.push([-675*(1-z),-r+shift+sin(z*6.28-3*t+j)*80*(1-z)+116*(1-z)**2+23*sin(h+t*5)*sin(PI*z)])
      }
      for(let n=0;n<=47;n++){
        const z=n/47,angle=z*PI*(1.95+.85*sin(4*t+j)+.09*h)-PI/2;
        const rad=(r-shift)*(1-z*.92)+9*sin(9*z+t*6+h)*sin(PI*z);
        pts.push([1.5*rad*cos(angle)+(34+46*sin(j+t*5))*z,rad*sin(angle)-31*z])
      }
      gust(c,pts,h%2?3.5:27,h%2?'#d7fff4':'#6be2c7',alpha*(h%2?.76:.24));
      if(h%2===0)for(let m=0;m<8;m++){
        const [px,py]=pts[16+floor(frac(t*1.06+m/8+h*.34)*51)];
        glow(c,px,py,73,'#51e7c4',.14*alpha,50)
      }
      const [bx,by]=pts[25+floor(frac(t*1.36+h*.22)*41)];
      glow(c,bx,by,29,'#bcfff1',alpha*.56)
    }
    c.restore()
  }
  for(let j=0;j<110*q;j++){
    const u=frac(t*(.72+.6*hash(j+44))+hash(j+73)),x=1090*u-545,y=1310*(hash(j+4)-.5)+55*sin(u*6+j)+17*sin(17*u+j);
    const f=sin(PI*u);
    if(j%3===0){
      const pts=[];for(let n=0;n<9;n++)pts.push([x-n*20,y+18*(sin(u*11+j-n*.24)-sin(u*11+j))]);
      gust(c,pts,2+hash(j)*4,'#c8fff2',f*.44);continue
    }
    c.save();c.translate(x,y);c.rotate(u*11+j);c.scale(.52+hash(j)*.63,.31+abs(cos(t*5+j))*.64);
    const col=j%4===1?'#efcf65':'#a2f573';
    path(c,-16,0);c.quadraticCurveTo(-3,-14,16,0);c.quadraticCurveTo(0,15,-16,0);fill(c,col,f*.84);
    poly(c,[[-16,0],[16,0],[-3,6]],'#327551',f*.92);
    path(c,-14,0);c.lineTo(17,0);stroke(c,'#efffc9',1.4,f);
    c.restore()
  }
  c.restore();
  const tint={wet:'#4ebaff',burn:'#ff8128',chill:'#c9fbff',poison:'#c4ff2e'};
  for(const l of s.links){
    const color=tint[l.kind]||'#bdffef',u=sat((t-l.at)*2);
    for(let j=0;j<13*q;j++){
      const z=sat(u*1.4-j*.033),f=sin(PI*z),x=l.x1+(l.x2-l.x1)*z,y=l.y1+(l.y2-l.y1)*z+f*(32*sin(7*z+j)-20);
      glow(c,x,y,21,color,.8*f);star(c,x,y,5+hash(j)*8,f,color)
    }
    glow(c,l.x2,l.y2,68,color,sat((u-.65)*5)*sat((1-u)*6))
  }
}
// 地鸣 · 一次震动对应一个有独立起落的断层面。
function slab(c,x,y,w,h,tilt,seed,f){
  const shape=[[-.94,-.35],[-.35,-.64],[.64,-.53],[1,.04],[.37,.48],[-.7,.3]];
  const base=shape.map(([u,v])=>[x+u*w,y+v*w]);
  const top=shape.map(([u,v],i)=>[x+tilt+u*w*.84,y+v*w*.64-h*(.72+.36*hash(seed+i))]);
  const rock=['#261a21','#472328','#99502b','#492735','#704134','#321c24'];
  for(const j of [0,1,2,5,3,4]){
    const n=(j+1)%6;
    poly(c,[base[j],base[n],top[n],top[j]],rock[j],f);
    path(c,...base[j]);c.lineTo(...top[j]);stroke(c,j===4?'#ffad56':'#b86e42',1.8,f*.83);
  }
  poly(c,top,grad(c.createLinearGradient(x-w,y-h,x+w,y-h),0,'#edb16c',.54,'#ae6942',1,'#613730'),f);
  path(c,...top[0]);for(let i=1;i<6;i++)c.lineTo(...top[i]);c.closePath();stroke(c,'#ffcd85',2,f);
  if(w>15){
    path(c,...base[4]);c.lineTo(x+tilt*.31+w*.18,y-h*.22);
    c.lineTo(x+tilt*.58-w*.17,y-h*.32);c.lineTo(...top[5]);
    stroke(c,'#351215',4,f);stroke(c,'#ff9541',1.7,f);
    path(c,...base[5]);c.lineTo(...base[4]);c.lineTo(...base[3]);
    stroke(c,'#ff7532',5,f*.71);stroke(c,'#ffdd8d',1.8,f)
  }
  poly(c,[top[1],top[2],top[4]],'#ffdb90',.26*f);
  path(c,...top[2]);c.lineTo(x+tilt,y-h*.92);c.lineTo(...top[4]);stroke(c,'#4b2a23',1.8,.76*f)
}
function earth(c,a,v,q){
  const {s,cfg}=a;
  rect(c,v.x,v.y,v.width,v.height,'#482318',.15);
  for(const l of s.ridges){
    const dx=cos(l.a),dy=sin(l.a),age=s.t-l.at,L=60+(cfg.seg[a.lv]-1)*cfg.step+cfg.R;
    const at=(d,z)=>[l.x+dx*d-dy*z,l.y+dy*d+dx*z],fade=sat((2.52-age)/.6);
    const n=floor(41*sat(age/cfg.warn)),seed=floor(l.at*125);
    path(c,...at(25,0));
    for(let i=1;i<=n;i++)c.lineTo(...at(25+(L-25)*i/41,(hash(i+seed)-.5)*26));
    stroke(c,'#170d17',14,fade);stroke(c,'#d54d20',7,fade);stroke(c,'#fff5a5',2.6,fade);
    if(age<cfg.warn)glow(c,...at(L*n/41,0),60,'#ffac29',1);
    const stones=[];
    for(let j=0;j<l.n;j++){
      const b=age-cfg.warn-j*cfg.gap;
      if(b<0)continue;
      const d=60+cfg.step*j,[x,y]=at(d,0),h=seed+37*j,u=smooth(b/.12)*smooth((1.72-b)/.62);
      const r=cfg.R*smooth(b/.12),f=smooth((2.04-b)/.76);
      glow(c,x,y,r*1.54,'#ff671a',f*.77);
      for(let m=0;m<10;m++){
        const w=m*tau/10+hash(h+m)*.55,rr=r*(.73+.39*hash(h+m+2));
        const X=x+rr*cos(w),Y=y+rr*sin(w);
        path(c,x,y);c.lineTo(x+.49*rr*cos(w+.24),y+.49*rr*sin(w+.24));c.lineTo(X,Y);
        stroke(c,'#200e1a',6,f);stroke(c,'#ffb139',2,f);
        if(b<.67){
          const z=b/.67,xx=x+(X-x)*z*1.3,yy=y+(Y-y)*z*1.3-73*sin(PI*z);
          glow(c,X,Y-35*z,44+28*z,'#d59356',.36*sin(PI*z));
          if(m%2===0)slab(c,xx,yy,4+5*hash(h+m),7,3*sin(z*7),m,1-z*z)
        }
      }
      for(const m of [-1,1,0]){
        const [xx,yy]=at(d+10*hash(j+3+m),m*33),H=(m?35:68)+hash(h+2+m)*31;
        stones.push([xx,yy,(m?21:37)*(.54+.46*u),H*u,dx*H*.26*u+m*15,h+m,f])
      }
    }
    stones.sort((a,b)=>a[1]-b[1]);
    for(const st of stones){
      slab(c,...st);glow(c,st[0],st[1]+4,st[2]*1.24,'#ff841e',st[6]*.84,12);
      if(st[2]>18)for(let j=0;j<4;j++){const u=frac(hash(st[5]+j)+s.t*1.2),x=st[0]+(hash(st[5]*4+j)-.5)*82,y=st[1]-u*84;star(c,x,y,3,sin(PI*u)*st[6],"#ffb050")}
    }
  }
}
// 瘟疫 · 沿毒源实际半径建立局部距离场。邻接时平滑相连，避免半透明圆盘层层叠亮。
const oozeBuffers=new WeakMap();
function film(c,v,pools,R,t,q){
  const scale=q<.8?5:3,W=Math.ceil(760/scale),H=Math.ceil(1320/scale);
  let b=oozeBuffers.get(c);
  if(!b||b.W!==W){
    const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d');
    b={ctx,W,field:new Float32Array(W*H),image:ctx.createImageData(W,H)};oozeBuffers.set(c,b)
  }
  const {ctx,field,image}=b,bytes=image.data;
  field.fill(-1);bytes.fill(0);
  const X=v.centerX-380,Y=v.centerY-660;
  for(const o of pools){
    const r=R*(.08+.92*smooth((t-o.at)/.25))*smooth(o.life/.64);if(r<2)continue;
    const x=(o.x-X)/scale,y=(o.y-Y)/scale,s=r/scale,pad=s*1.36;
    for(let j=max(0,floor(y-pad));j<=min(H-1,y+pad);j++){
      const dy=(j-y)/s;
      for(let i=max(0,floor(x-pad));i<=min(W-1,x+pad);i++){
        const dx=(i-x)/s,a=1-sqrt(dx*dx+dy*dy),k=j*W+i;
        const h=max(.3-abs(a-field[k]),0);
        field[k]=max(a,field[k])+h*h/.6
      }
    }
  }
  for(let k=0;k<field.length;k++){
    if(field[k]<-.24)continue;
    const x=(X+k%W*scale)*.055,y=(Y+floor(k/W)*scale)*.055;
    const wave=sin(x*2.8+y+t)+sin(y*3.7-x*.8-t*1.2)+sin(5*x-4*y+t*2);
    const z=field[k]+.032*wave+.064*sin(y*1.36+sin(x*2.7)+t*1.9)*cos(x+t);
    if(z<-.09)continue;
    const edge=pow(sat(1-abs(z)*9),2),vein=pow(sat(.5+.5*sin(23*z+wave*.25+t*1.7)),6);
    const m=4*k;
    bytes[m]=33+edge*194+vein*46+z*25;
    bytes[m+1]=93+edge*203+vein*65+z*53;
    bytes[m+2]=12+edge*60+vein*12;
    bytes[m+3]=sat((z+.09)*10)*(197+edge*58)
  }
  ctx.putImageData(image,0,0);c.globalAlpha=1;c.drawImage(ctx.canvas,X,Y,W*scale,H*scale)
}
function poison(c,a,v,q){
  const {s,cfg}=a,t=s.t;
  rect(c,v.x,v.y,v.width,v.height,'#171825',.15);
  film(c,v,s.pools,cfg.R,t,q);
  for(const o of s.pools){
    const seed=floor(o.x*7+o.y*3),age=t-o.at,f=smooth(o.life/.63);
    const R=cfg.R;
    if(age<.61){
      const u=age/.61;
      glow(c,o.x,o.y,110,'#d8ff39',1-u);
      for(let j=0;j<16*q;j++){
        const z=seed+j*2.4,r=R*(.52+.94*hash(j))*sqrt(u),x=o.x+r*cos(z),y=o.y+r*sin(z)-38*sin(u*PI);
        c.beginPath();c.ellipse(x,y,3+10*(1-u),4,z,0,tau);fill(c,'#caff16',1-u*u)
      }
    }
    for(let j=0;j<6*q;j++){
      const z=seed+j*2.4,r=R*(.39+.55*hash(seed+j));
      const u=frac(t*.43+hash(seed+j*6)),x=o.x+r*cos(z)+u*33*sin(u*6+j),y=o.y+r*sin(z)-105*u;
      glow(c,x,y,27+53*u,'#9bea18',sin(PI*u)*.5*f,33+54*u);
      glow(c,x+6,y-16,21+23*u,'#d8ff46',sin(PI*u)*.24*f)
    }
    for(let j=0;j<12*q;j++){
      const z=j*2.4+seed,r=R*(.23+.79*hash(seed+j));
      const u=frac(t*(.5+.5*hash(j))+hash(seed+17*j));
      const x=o.x+r*cos(z)+6*sin(5*u+j),y=o.y+r*sin(z)-39*u;
      const d=(5+11*hash(seed+j+31))*smooth(u/.33);
      if(u>.82){arc(c,x,y,d*(1+4*(u-.82)),'#e7ff71',2,(1-u)*5*f);continue}
      c.beginPath();c.arc(x,y,d,0,tau);
      fill(c,grad(c.createRadialGradient(x-d*.2,y+d*.18,0,x,y,d+.1),0,'#30500b',.68,'#648013',1,'#d3ff32'),f);
      arc(c,x,y,d,'#dcff52',1.6,f);
      arc(c,x,y,d*.67,'#feffdc',2.5,f,3.55,1.23);
      glow(c,x+d*.48,y+d*.48,d*.72,'#caff23',f)
    }
  }
}
