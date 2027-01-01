// M06 · Codex · ES-STORM-ART · 只读风暴状态，所有细节按战斗时钟采样。
// 低画质减少装饰，不省略落点、预告、目标或状态传播。
import { prand as rand, frac } from './fx-pen.js';
import { Settings } from './settings.js';
const { PI, cos, sin, min, max, floor, hypot } = Math, tau = 2 * PI;
const sat = n => max(0, min(1,n));
const count = n => Settings.fxMul > .8 ? n : Math.ceil(n*.5);
function shard(P,x,y,w,h,dx,k,ice) {
  const base=[x,y+3], peak=[x+dx,y-h], l=[x-w,y-h*.19], r=[x+w,y-h*.31];
  const fold=[x+dx*.36,y-h*.34];
  P.rear().poly([l,peak,fold,base],ice?0x235699:0x633028,k)
   .poly([base,fold,peak,r],ice?0x77cffa:0xe68946,k)
   .poly([base,l,fold,r],ice?0x3069be:0x44202a,k*.78);
  P.floor().line(...l,...peak,2,ice?0x9bdcff:0xff8136,k)
   .line(...peak,...fold,2,ice?0xffffff:0xffdd9c,k);
}
function thunder(P,A,{s,cfg},k){
  for(const h of s.hits){
    const {x,y}=h, age=s.t-h.at, f=sat(1-age/.7)*k, seed=floor(x+y);
    P.rear().glow(x,y,cfg.R*1.65,0x8a49ff,.88*f);
    for(let j=0;j<count(7);j++){
      const a=j*2.4+rand(seed), d=cfg.R*(.6+.5*rand(j+seed))*sat(age*11);
      const bx=x+d*.52*cos(a+.32), by=y+d*.52*sin(a+.32);
      P.floor().line(x,y,bx,by,3,0xb47cff,f).line(bx,by,x+d*cos(a),y+d*sin(a),1.7,0xe3ccff,f);
      P.add().ball(x+d*cos(a),y+d*sin(a)-age*68,2.6,0xf7ddff,f);
    }
    P.add().star(x,y,48*f,0xffefff,f).glow(x,y,68,0xb384ff,f*.6);
  }
  for(const l of s.nets){
    const f=k*sat(1-(s.t-l.at)*2),dx=l.x2-l.x1,dy=l.y2-l.y1,d=hypot(dx,dy)||1;
    let x=l.x1,y=l.y1;
    for(let j=1;j<=9;j++){
      const q=j/9,b=(rand(j+floor(l.x1)+floor(s.t*13))-.5)*23*sin(q*PI);
      const u=l.x1+dx*q-dy*b/d,v=l.y1+dy*q+dx*b/d;
      P.floor().line(x,y,u,v,9,0x8544ff,.24*f).line(x,y,u,v,2.5,0xdfbbff,f);
      x=u;y=v;
    }
  }
}
function ice(P,A,{s,cfg:c},k){
  const v=A.gs.cameras.main.worldView;
  for(let j=0;j<count(54);j++){
    const u=frac(rand(j)+s.t*(.086+rand(j+13)*.09));
    const x=v.x+v.width*rand(j+66)+24*sin(u*8+j), y=v.y+u*v.height;
    P.add().ball(x,y,1+2*rand(13+j),0xdbfaff,.65*k*sin(PI*u));
  }
  for(const l of s.lines){
    const age=s.t-l.at,b=age-c.warn, u=cos(l.a),v=sin(l.a),f=k*sat((2.2-b)/1.2);
    const pos=(d,o)=>[l.x+d*u-o*v,l.y+d*v+o*u];
    const L=c.len*(l.hit?1:sat(age/c.warn));
    P.floor().line(l.x,l.y,...pos(L,0),c.w*1.6,0x3598ff,.09*f)
      .line(l.x,l.y,...pos(L,0),3,0xb9efff,.88*f);
    const n=count(16);
    for(let j=0;j<n;j++){
      const q=(j+.45)/n,d=c.len*q;
      if(d>L) break;
      const side=rand(j+36)>.5?1:-1, r=c.w*(.35+.6*rand(j+6));
      const [x,y]=pos(d,r*side*.62);
      P.floor().line(...pos(d-16,0),...pos(d+12,r*side),2,0xadfaff,.8*f);
      if(!l.hit)continue;
      const up=sat((b-.08*q)*11),h=(16+55*rand(j+16))*up*sat(f*2);
      shard(P,x,y,6+h*.13,h,side*12+u*11,f,true);
      if(j%3===0)P.rear().glow(x,y-15,82,0x55dfff,.27*f);
      P.add().star(x+14*sin(j+b),y-h-60*b,6,0xf4ffff,f*sat(1-b));
    }
  }
}
function eclipse(P,A,{s,left},k){
  if(s.done || !s.h)return;
  const {x,y,t}=s,R=s.h,r=R*.285*(.4+.6*sat(left/.9));
  P.art.floor.fillStyle(0x02010a,k).fillCircle(x,y,r);
  for(let i=0;i<count(13);i++){
    const a=t*.53+i*2.4,h=rand(i+33);
    P.floor().ribbon(q=>{
      const w=a+q*(1.7+h),d=R*(.99-q*.68);
      return [x+d*cos(w),y+d*sin(w)];
    },4+16*h,0x8956ff,.095*k,14);
  }
  P.rear().save().translate(x,y).rotate(-.33);
  for(let side=0;side<2;side++){
    if(side)P.rear().ball(0,0,r*1.025,0x090318,k).ball(0,0,r*.97,0x02010a,k)
      .ring(0,0,r,4,0xffbbff,k).ring(0,0,r*1.04,9,0x9f48ff,.44*k);
    for(let j=0;j<6;j++){
      const d=r*(1.58+j*.166),w=q=>PI*(q+side-1);
      P.ribbon(q=>[d*cos(w(q)),d*.24*sin(w(q))-(side?0:r*.69*sin(PI*q)**4)],
        r*(j===2?.093:.042),[0x6421a7,0xeb51ff,0xffdbff,0xed66ff,0xc449ff,0x8055ff][j],(.72+.21*sin(t*4+j))*k,28);
    }
  }
  P.restore();
  for(let j=0;j<count(34);j++){
    const u=frac(rand(j)+t*(.25+.14*rand(j+7))),a=j*2.4+u*2.9,d=R*(1-u*.71);
    P.floor().ribbon(q=>[x+d*cos(a+.13*q),y+d*sin(a+.13*q)],2+rand(j)*3,0xe7aeff,k*sin(PI*u),5);
  }
}

function fire(P,A,a,k){
  const {s,cfg:c}=a,v=A.gs.cameras.main.worldView,u=cos(s.ang),n=sin(s.ang);
  const mid=v.centerX*u+v.centerY*n,M=v.centerY*u-v.centerX*n,L=hypot(v.width,v.height)*.5;
  const hot=sat((s.t-s.hot)/.22)*sat((s.turn-s.t)/.36),w=c.w;
  for(let i=floor((mid-L)/w);i<=floor((mid+L)/w);i++){
    if(!a.def.lit(a,i))continue;
    const x=(i+.5)*w;
    P.floor().save().rotate(s.ang).translate(x,M);
    P.line(0,-L,0,L,w,0xff4110,k*(.06+.14*hot));
    for(const sign of [-1,1]){
      P.line(sign*w*.5,-L,sign*w*.5,L,2,0xffae5d,k*.55);
      for(let j=0;j<6;j++){
        const y=L*(2*j/6-1),d=L/3;
        P.ribbon(q=>[sign*w*.45+6*sin(q*8+s.t*5+j),y+q*d],6,0xff8f26,.73*k,10);
      }
    }
    P.restore();
    if(!hot)continue;
    for(let j=0;j<count(25);j++){
      const h=rand(i*31+j),t=frac(s.t*.83+rand(j+112)),y=M+L*(2*rand(j+32)-1);
      const d=x+(h-.5)*w*.84,b=d*u-y*n,z=d*n+y*u;
      const f=k*sin(PI*t)*hot,H=(55+h*70)*hot;
      const tongue=q=>[b+q*(14*sin(s.t*5+j+q*4)+21*n),z-q*H];
      P.floor().ribbon(tongue,26,0xff4012,.72*f,9).ribbon(q=>tongue(q*.69),11,0xffb021,f,7);
      P.rear().glow(b,z,54,0xff6715,.56*f);
      P.add().ball(b+19*sin(4*t+j),z-H*t*1.45,2.8,0xffcc65,f);
    }
  }
}
function pool(P,o,r,t,f,id,toxic){
  const tint=toxic?0xa6ff30:0x55ccff, core=toxic?0xe8ff89:0xe0ffff;
  P.art.floor.fillStyle(toxic?0x304311:0x063362,.62*f).fillCircle(o.x,o.y,r*.95);
  P.rear().glow(o.x,o.y,r*1.36,tint,.29*f);
  for(let j=0;j<4;j++){
    const phi=t*(toxic?.28:.77)+id+j*PI/2;
    const edge=q=>{
      const a=phi+1.74*q,d=r*(.9+(toxic?.115:.05)*sin(a*5-t*2)+(toxic?.08:.035)*cos(7*a+t+id));
      return [o.x+d*cos(a),o.y+d*sin(a)];
    };
    P.floor().ribbon(edge,9,tint,.72*f,13).ribbon(edge,2.4,core,.9*f,13);
    const [x,y]=edge(.33);
    P.add().ball(x,y,2.7,core,f);
  }
  if(toxic) for(let j=0;j<9;j++){const a=j*2.4+id;P.floor().ball(o.x+r*cos(a),o.y+r*sin(a),3+5*rand(j),tint,.46*f)}
  if(!toxic){
    for(let j=0;j<2;j++){
      const u=frac(.6*t+j*.5+id);
      P.floor().ring(o.x,o.y,r*u,2.8,core,.58*f*(1-u));
    }
    return;
  }
  for(let j=0;j<count(7);j++){
    const u=frac(t*(.55+.4*rand(j))+rand(j+id)),a=rand(j+id+7)*tau;
    const d=r*.72*rand(j+id*9),x=o.x+d*cos(a),y=o.y+d*sin(a)-u*30;
    const b=4+9*u,h=f*sin(PI*u);
    P.rear().ball(x,y,b,0x73bb12,.3*h).ring(x,y,b,2,tint,.9*h)
      .ball(x-b*.3,y-b*.4,b*.25,core,h);
    if(j<3)P.rear().glow(x+sin(6*u)*15,y-65*u,35+20*u,tint,.34*h);
  }
}
function poison(P,A,{s,cfg},k){
  s.pools.forEach((o,i)=>pool(P,o,cfg.R,s.t,k*sat((s.t-o.at)/.28)*sat(o.life),i+7,true));
}
function water(P,A,{s,cfg},k){
  const t=s.t, flash=sat(1-(t-(s.linkAt??-1))*2);
  s.pools.forEach((o,i)=>{
    const next=s.pools[(i+1)%s.pools.length],f=k*sat((t-o.at)/.32);
    pool(P,o,cfg.R,t,f,i,false);
    if(next!==o)for(let j=0;j<2;j++){
      P.floor().ribbon(q=>[o.x+(next.x-o.x)*q+11*sin(q*15+t*5+j*3),
        o.y+(next.y-o.y)*q+12*cos(q*15+t*5+j*3)],6+flash*9,j?0x47afff:0x90ffff,(.45+flash*.42)*f,17);
    }
  });
  const w=s.wave;if(!w)return;
  const u=cos(w.a),n=sin(w.a),f=k*sat(w.d/80)*sat((950-w.d)/190);
  const front=(q,d)=>{
    const y=1100*(q-.5),x=w.d-d-66*(2*q-1)**2+11*sin(q*30+t*8)+5*sin(q*70-t*9);
    return [w.x+u*x-n*y,w.y+n*x+u*y];
  };
  for(let j=0;j<4;j++)P.floor().ribbon(q=>front(q,j*13),j===0?10:32,
    [0xeaffff,0x52dbff,0x288dff,0x1950de][j],f*(.93-.2*j),44);
  for(let i=0;i<count(42);i++){
    const a=frac(rand(i)+t*2),[x,y]=front(rand(i+21),-a*38);
    P.add().ball(x,y,1+rand(i)*4,0xe0ffff,f*sin(a*PI));
  }
}
const carry={burn:0xff8043,poison:0xc4ff37,wet:0x4bbfff,chill:0xeaffff};
function wind(P,A,{s},k){
  const v=A.gs.cameras.main.worldView,t=s.t;
  for(let i=0;i<count(25);i++){
    const u=frac(rand(i+17)+t*(.36+.41*rand(i))),y=v.y+v.height*rand(i+65);
    const x=v.centerX+s.dir*(u-.5)*(v.width+780),L=155+rand(i+8)*310,h=sin(u*PI)*k;
    const gust=q=>[x-s.dir*L*q,y+42*sin(5*q+4*t+i)+q*34];
    P.floor().ribbon(q=>{const [a,b]=gust(q);return [a,b+17*sin(q*5+i)]},4,0x4ef7cb,.45*h,14).ribbon(gust,14,0x54ffc4,.35*h,15).ribbon(q=>gust(.82*q),2,0xd5ffff,.8*h,11);
    const [b,z]=gust(.08);
    P.rear().glow(b,z,49,0x70ffcb,.37*h)
      .ribbon(q=>[b+32*q*s.dir,z-13*q+6*sin(q*PI)],12,0xadff85,h,6);
  }
  for(const l of s.links){
    const u=sat((s.t-l.at)*2);
    for(let j=0;j<6;j++){
      const q=sat(u*1.35-j*.066);
      const x=l.x1+(l.x2-l.x1)*q,y=l.y1+(l.y2-l.y1)*q-28*sin(PI*q);
      P.add().ball(x,y,6-j*.8,carry[l.kind]??0xcaffff,k*sin(q*PI));
    }
  }
}
function earth(P,A,{s,cfg:c,lv},k){
  for(const l of s.ridges){
    const u=cos(l.a),v=sin(l.a),t=s.t-l.at;
    const len=(60+(c.seg[lv]-1)*c.step+c.R)*sat(t/c.warn);
    const at=(d,o)=>[l.x+u*d-v*o,l.y+v*d+u*o];
    P.floor().ribbon(q=>at(q*len,8*sin(q*32)),8,0xff953c,k*sat(2.5-t),27);
    for(let j=0;j<l.n;j++){
      const b=t-c.warn-j*c.gap;if(b<0)continue;
      const [x,y]=at(60+j*c.step,0),f=k*sat((2-b)/.8),up=sat(b*9)*f;
      P.rear().glow(x,y,c.R*1.4,0xff731a,.64*up);
      for(let i=0;i<count(7);i++){
        const a=i*2.4+j,d=c.R*sat(b*7);
        P.floor().line(x,y,x+d*cos(a),y+d*sin(a),2.4,0xffbb64,f*sat(1-b));
        const z=1.6*b;
        if(z<1)P.rear().ball(x+d*z*cos(a),y+d*z*sin(a)-140*z*(1-z),5*up,0xd88c4a,f);
      }
      for(const side of [-1,1,0])shard(P,x+side*24,y+8,up*22,up*(side?43:89),u*20+side*17,f,false);
    }
  }
}
function light(P,A,{s,cfg:c},k){
  const top=A.gs.cameras.main.worldView.y-50;
  for(const b of s.beams){
    if(!b.e)continue;
    const {x,y}=b,g=sat(b.hold/c.rampT),f=k*sat(b.hold/.15),r=24+g*17;
    P.rear().glow(x,y,r*3.6,0xffc040,.73*f);
    for(let j=0;j<5;j++){
      P.floor().line(x,top,x,y,r*[2.8,1.9,1.2,.7,.25][j],j<3?0xffab30:0xfff6c7,[.06,.09,.14,.26,.8][j]*f);
    }
    P.add().star(x,y,r*1.32,0xfff6c8,f).glow(x,y,r*1.8,0xffcd65,.76*f);
    for(let j=0;j<6;j++){
      const a=s.t*1.75+j*PI/3,d=frac(s.t*.66+rand(j));
      P.floor().arc(x,y,r,a,.66,3,0xffe8a2,f,.8,6);
      P.add().star(x+r*cos(a),y-280*d,4+5*g,0xfffacc,f*sin(d*PI));
    }
  }
}
export const spectrum={thunder,ice,void:eclipse,fire,water,wind,earth,poison,light};
