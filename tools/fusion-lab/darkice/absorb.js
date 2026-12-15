const $=s=>document.querySelector(s),id=n=>$('#'+n)
const data=[
 ['暗 ＋ 冰','A　未融合','满级黑洞在远处聚怪，五枚冰晶留在身旁，拦截靠近的敌人。'],
 ['虚空冰棱','B　现有融合','独立黑洞消失。六枚冰棱环绕，命中冻结，附加最大生命 1.5% 伤害。'],
 ['极寒奇点','C　新稿','奇点持续吸走范围内的飞行道具，坍缩时碎冰。两次展开之间有 0.25 秒空隙。']]
const stage=$('section')
for(let [i,[title,type,desc]] of data.entries()){
 let a=document.createElement('article')
 a.innerHTML='<div class="row"><strong>'+title+'</strong><span>'+type+'</span></div><canvas width=720 height=904></canvas><div class="row"><span class=status></span><span class=metric></span></div><p>'+desc+'</p>'
 a.onclick=()=>focus(i);stage.append(a)
}
const cards=[...stage.children],contexts=cards.map(a=>a.querySelector('canvas').getContext('2d'))
let carry=0,views=[],started=false,paused=false,t=0,last=0,siege=true,slow=false
const {PI,sin,cos,max,min,hypot,atan2}=Math,T=PI*2,cl=x=>max(0,min(1,x)),frac=x=>x-Math.floor(x),rand=i=>frac(sin(i*71.27)*9807.44)
let ctx
window.suction=true;window.field=390
function targetList(){
 return Array.from({length:10},(_,j)=>[Math.cos(j*2.4)*100,-250+Math.sin(j*2.4)*75,12])
}
function salvo(){
 return Array.from({length:48},(_,j)=>{
 let wave=Math.floor(j/8),n=j%8
 return {a:siege?T*n/8+.31*wave:-PI/2+(n-3.5)*.32+.13*sin(wave),speed:205+rand(j+1)*150,start:.13+wave*1.04+.07*(n%2)}
 })
}
id('radius').onchange=e=>{window.field=+e.target.value;id('again').click()}
id('off').onclick=()=>{window.suction=!window.suction;id('off').textContent=suction?'关闭吸弹':'开启吸弹';id('off').classList.toggle('on',!suction);id('again').click()}
function start(){carry=0;t=0;id('clock').textContent='0.00 s';id('bar').style.width='0%';let seed=targetList();for(let v of views)v.reset(seed,salvo());last=performance.now()}
function pause(p){paused=p;id('pause').textContent=p?'继续':'暂停'}
function focus(i){
 let a=cards[i],open=!a.classList.contains('show')
 cards.forEach(x=>x.classList.remove('show'));a.classList.toggle('show',open)
 stage.classList.toggle('zoom',open);id('focus').textContent=open?'三栏对照':'放大新稿'
}
id('focus').onclick=()=>focus(max(0,stage.classList.contains('zoom')?cards.findIndex(c=>c.classList.contains('show')):2))
id('pause').onclick=()=>pause(!paused)
id('again').onclick=()=>{if(started){slow=false;start();pause(false)}}
id('speed').onchange=()=>{slow=false;pause(false)}
for(let name of ['front','around'])id(name).onclick=()=>{siege=name==='around';id('front').classList.toggle('on',!siege);id('around').classList.toggle('on',siege);id('again').click()}
window.onkeydown=e=>{if(e.code==='Space'){e.preventDefault();pause(!paused)}}
function run(dt){t+=dt;for(let v of views)v.advance(t,dt*1000)}
function loop(now){
 let dt=min(.05,max(.001,(now-last)/1000));last=now
 if(!paused){
  if(t>=7.2)start()
  carry+=dt*(slow?.25:Number(id('speed').value))
  while(carry>=1/30){run(1/30);carry-=1/30}
  if(slow&&t>=5.25){slow=false;pause(true)}
  id('bar').style.width=cl(t/7.2)*100+'%';id('clock').textContent=min(7.2,t).toFixed(2)+' s'
 }
 requestAnimationFrame(loop)
}
window.join=(i,v)=>{views[i]=v;if(views.filter(Boolean).length===3){
 started=true;start();id('cover').hidden=true;requestAnimationFrame(loop)
}}
window.paint=(i,src,s)=>{
 let c=ctx=contexts[i]
 c.save();c.drawImage(src,0,86,720,904,0,0,720,904);c.translate(360,554)
 if(i===2&&s.center){
 drawHole(c,s.rt+1,s)
 if(s.rt<1.35&&t>3.4)explosion(c,s)
}
bullets(c,s,i)
 c.restore()
 let text=i===0?'五枚冰晶':i===1?'六枚冰棱':!suction?'未开启吸弹':s.enabled?'引力场展开':'坍缩间隙'
 let a=cards[i];a.querySelector('.status').textContent=text;a.querySelector('.metric').textContent='拦下 '+s.captures.length+'　漏过 '+s.breaches.length
}
function explosion(c,s){
 let age=s.rt+.25
 c.save();c.translate(s.center.x,s.center.y);c.globalCompositeOperation='lighter'
 for(let j=0;j<52;j++){let m=j*2.4,d=(70+rand(j)*168)*(1-Math.exp(-age*5))
 gem(d*cos(m),d*sin(m)+age*age*54,5+rand(j+8)*19,m+PI*.5+age*(rand(j)*4-2),cl(1-age/1.4))}
 c.restore()
}
function bullets(c,s,i){
 c.save();c.globalCompositeOperation='lighter';c.lineCap='round'
 for(let b of s.shots){
 if(b.start>t)continue
 let {x,y,a}=b,dt=t-b.stamp
 if(!b.state)continue
 if(b.state==='miss'){
 if(dt<.25)glow(x,y,58,'#ff1739',cl(1-dt/.25))
 }else if(i===2&&dt<.48){
 let X=x-s.center.x,Y=y-s.center.y,d=hypot(X,Y),start=atan2(Y,X)
 const path=u=>{let p=cl(u),r=d*(1-p**1.53),z=start+p*p*2.3;return [s.center.x+r*cos(z),s.center.y+r*sin(z)]}
 let f=dt/.48,[u,v]=path(f),k=cl((1-f)*4)
 for(let n=0;n<9;n++)line(...path(f-n*.025),...path(f-(n+1)*.025),4-n*.36,'#76efff',k*(1-n/9))
 glow(u,v,22,'#21caff',k);ball(u,v,6,'#b6ffff',k);star(u,v,11,'#d6fdff',k)
 if(dt<.12)glow(x,y,23,b.tint,cl(1-dt/.12))
 if(dt<.09)star(x,y,12*(1-dt/.09),'#dcfcff')
 }
 }
 c.restore()
}
function gem(x,y,h,a,k){
 let c=ctx;c.save();c.translate(x,y);c.rotate(a)
 glow(0,0,h*1.9,'#439bff',k*.49)
 c.globalCompositeOperation='source-over'
 poly([[0,-h],[-h*.39,0],[0,h*.78],[h*.45,0]],'#4487fb',k)
 poly([[0,-h],[-h*.39,0],[0,h*.26]],'#c4fcff',k)
 poly([[0,-h],[.45*h,0],[0,h*.27]],'#6698ff',k)
 poly([[0,h*.78],[.45*h,0],[0,h*.25]],'#9478ff',k)
 c.globalCompositeOperation='lighter'
 line(0,-h,h*.45,0,1.6,'#91edff',k);line(0,-h,0,h*.78,1.3,'#c2edff',k)
 line(-h*.39,0,0,h*.78,1.6,'#98dfff',k);c.restore()
}
function drawHole(c,t,s){
 const {x,y}=s.center,u=t-1,v=t-4.2
 c.save();c.globalCompositeOperation='lighter';c.lineCap='round'
 if(u<0){
  let f=cl((t-.4)/.6)
  for(let j=0;j<12;j++){let q=max(0,f-j*.023);glow(x*q,y*q,31-j*2,'#527bff',.55)}
  gem(x*f,y*f,25,atan2(y,x)+PI/2,1);c.restore();return
 }
 c.translate(x,y)
 let k=cl(u/.35)*(1-cl((u-2.8)/.4)**2),r=159*k
 if(k>0){
  glow(0,0,218*k,'#4932c6',.64)
  for(let j=0;j<32;j++){let a=t*(1.3+rand(j)*1.7)+j*2.4
   ribbon(q=>{let m=a+q*3.5,d=r*(.22+q*(.57+rand(j)*.4));return[d*cos(m),.88*d*sin(m)]},j%3?4:17,j%2?'#4932fa':'#3aafff',k*(j%3?.35:.17),48)}
  c.save();c.rotate(-.38)
  for(let j=0;j<26;j++){let a=t*3.2+j*.24;arc(0,0,r*(.75+.2*rand(j)),a,2.85,1+rand(j)*4,j%3?'#2db5ff':'#a06eff',k*.36,.42)}
  c.restore()
  glow(0,0,r*.68,'#707cff',.93)
  c.globalCompositeOperation='source-over';ball(0,0,r*.365,'#030321',.99);c.globalCompositeOperation='lighter'
  for(let j=0;j<6;j++)arc(0,0,r*.369,t*3+j*1.047,1.84,3,'#9bdaff',k)
  for(let j=0;j<55;j++){let f=frac(rand(j)-t*.59),a=j*2.4-f*4,d=r*(.38+.82*f)
   arc(0,0,d,a,.055+rand(j)*.132,1+rand(j)*2,'#86f4ff',k*.88,.86)}
  c.save();c.rotate(-.38)
  for(let j=0;j<14;j++)arc(0,0,r*(.76+j*.012),0,PI,3,'#4acaff',.22*k,.42)
  c.restore()
  for(let j=0;j<9;j++){let a=j*T/9+u*1.33,d=r*(.91+.12*sin(t*3+j))
   gem(d*cos(a),d*.86*sin(a),k*(18+6*cos(t*4+j)),a+PI*.5,k)}
  for(let j=0;j<7;j++){
   let f=frac(u*.82+j*.37),m=j*2.4+u*.9+f*.7,d=r*(1.26-.92*f),X=d*cos(m),Y=.85*d*sin(m)-68*(1-f)**2
   let z=sin(f*PI)*k
   line(X,Y,X+cos(m)*20,Y+sin(m)*20-31,2.8,'#6ceaff',z*.8)
   gem(X,Y,12*z,m-PI/2,z)
  }
  for(let e of s.targets)if(e.frozen>0){
   let X=e.x-x,Y=e.y-y
   if(hypot(X,Y)>r*.34){gem(X,Y-6,16,atan2(Y,X)+PI/2,.84)}
  }
  let frost=cl((u-1.02)/.86)
  if(frost>0){
   c.save();c.rotate(-u*.45)
   for(let j=0;j<6;j++){c.rotate(PI/3)
    let h=92*frost*k
    line(0,0,0,h,3,'#7eeaff',frost)
    for(let side of [-1,1])for(let m of [.3,.54,.72])line(0,h*m,side*h*.14,h*(m+.17),1.8,'#c8f8ff',frost)
   }c.restore()
   gem(0,0,42*k,u*.54,frost)
  }
  if(u>2.8){glow(0,0,90,'#8dceff',cl((u-2.8)*3));star(0,0,90*cl((u-2.8)*3),'#ffffff')}
 }
 if(v>=0&&v<1.55){
  let a=cl(1-v/1.4),q=1-Math.exp(-v*5)
  glow(0,0,252,'#5faaff',.5*cl(1-v/.51));star(0,0,155*cl(1-v/.37),'#ccffff')
  for(let n=0;n<7;n++)arc(0,0,229*q,n*T/7+t,.86,5*a,'#8ceaff',cl(1-v/.64))
  for(let j=0;j<52;j++){let m=j*2.4,d=(70+rand(j)*168)*q
   let X=d*cos(m),Y=d*sin(m)+v*v*54
   line(X,Y,X*.7,Y*.7,1.8,'#6fdfff',a*a)
   gem(X,Y,5+rand(j+8)*19,m+PI*.5+v*(rand(j)*4-2),a)}
  for(let [X,Y] of s.shards)glow(X-x,Y-y,31,'#7cdaff',.29*cl(1-v/.26))
 }
 c.restore()
}
for(let i=0;i<3;i++){let f=document.createElement('iframe');f.src='stage.html?'+i;id('lab').append(f)}
function line(x,y,X,Y,w,c,a=1){ctx.globalAlpha=cl(a);ctx.lineWidth=w;ctx.strokeStyle=c;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke()}
function ball(x,y,r,c,a=1){ctx.globalAlpha=cl(a);ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,T);ctx.fill()}
function glow(x,y,r,c,a=1){const gr=ctx.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,c);gr.addColorStop(1,c+'00');ball(x,y,r,gr,a)}
function poly(points,c,a=1){ctx.globalAlpha=cl(a);ctx.fillStyle=c;ctx.beginPath();points.forEach(v=>ctx.lineTo(...v));ctx.closePath();ctx.fill()}
function star(x,y,r,c,a=1){for(let j=0;j<4;j++){let u=cos(j*PI/2),v=sin(j*PI/2);poly([[x-v*r*.1,y+u*r*.1],[x+u*r,y+v*r],[x+v*r*.1,y-u*r*.1]],c,a)}}
function ribbon(fn,w,c,a=1,n=25){let p=[],q=[];for(let i=0;i<=n;i++){let k=i/n,[x,y]=fn(k),[u,v]=fn(k+.001),d=w*sin(PI*k)**.7/(hypot(u-x,v-y)||1)*.5;p.push([x+(v-y)*d,y-(u-x)*d]);q.push([x-(v-y)*d,y+(u-x)*d])}poly(p.concat(q.reverse()),c,a)}
function arc(x,y,r,a,len,w,c,alpha=1,sy=1){ribbon(k=>[x+r*cos(a+k*len),y+sy*r*sin(a+k*len)],w,c,alpha)}
