const $=s=>document.querySelector(s),id=n=>$('#'+n)
const data=[
 ['水 ＋ 毒','A　未融合','水波推开敌人，移动时在脚下铺毒。两招各自生效。'],
 ['腐沼','B　现有融合','毒沼更宽、留存更久，附带潮湿。原地不动时不产生新毒沼。'],
 ['蚀潮','C　第二版','水波命中处留下毒潭，每轮最多四处。下次浪头冲过时，毒潭炸开，卷成扇形毒浪。']]
const stage=$('section')
for(let [i,[title,type,desc]] of data.entries()){
 let a=document.createElement('article')
 a.innerHTML='<div class="row"><strong>'+title+'</strong><span>'+type+'</span></div><canvas width=720 height=904></canvas><div class="row"><span class=status></span><span class=metric></span></div><p>'+desc+'</p>'
 a.onclick=()=>focus(i);stage.append(a)
}
const cards=[...stage.children],contexts=cards.map(a=>a.querySelector('canvas').getContext('2d'))
let carry=0,views=[],started=false,paused=false,t=0,last=0,siege=false,slow=false
const {PI,sin,cos,max,min,hypot,atan2}=Math,T=PI*2,cl=x=>max(0,min(1,x)),frac=x=>x-Math.floor(x),rand=i=>frac(sin(i*71.27)*9807.44)
let ctx
window.spread=true
function targetList(){return Array.from({length:18},(_,i)=>{
 if(i>=12){let u=i*T/6+.48+.23*sin(i*7);return [300*cos(u),300*sin(u),0]}
 let a=i*2.4,d=176+rand(i+8)*132
 return [d*cos(a),d*sin(a),43+rand(i+2)*22]
})}
id('seed').onclick=()=>{window.spread=!window.spread;id('seed').textContent=spread?'关闭二次扩散':'开启二次扩散';id('again').click()}
function start(){carry=0;t=0;id('clock').textContent='0.00 s';id('bar').style.width='0%';for(let v of views)v.reset(targetList(),siege);last=performance.now()}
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
  if(t>=8.0)start()
  carry+=dt*(slow?.25:Number(id('speed').value))
  while(carry>=1/30){run(1/30);carry-=1/30}
  if(slow&&t>=5.25){slow=false;pause(true)}
  id('bar').style.width=cl(t/8.0)*100+'%';id('clock').textContent=min(8.0,t).toFixed(2)+' s'
 }
 requestAnimationFrame(loop)
}
window.join=(i,v)=>{views[i]=v;if(views.filter(Boolean).length===3){
 started=true;start();id('cover').hidden=true;requestAnimationFrame(loop)
}}
function bubble(x,y,r,f){
 glow(x,y,r*2,'#caff26',f*.5);ball(x,y,r,'#cbff41',f);ball(x,y-r*.12,r*.83,'#36682a',f);ball(x-r*.28,y-r*.45,r*.24,'#ffffcf',f)
}
function foam(x,y,r,angle,len,f,lime){
 const fn=(k,h=0)=>{let a=angle+k*len,d=r+5*sin(9*a+t*5)+3*sin(19*a-t*7)+2*sin(31*a+t*2)+h
 return [x+cos(a)*d,y+sin(a)*d]}
 ribbon(k=>fn(k,-14),42,lime?'#78f20e':'#00eccd',.24*f,48)
 ribbon(k=>fn(k,-5),17,lime?'#b1ed17':'#0adeeb',.58*f,48)
 ribbon(k=>fn(k),5,lime?'#f1ffaf':'#eaffff',f,48)
 for(let j=0;j<8;j++){
 let q=rand(j+angle)*.8,h=rand(j*5+angle)*32-20
 ribbon(k=>fn(q+k*.2,h-13*sin(k*3)),1+4*rand(j+77),j%2?'#defffe':'#aeff56',.84*f)
 let [a,b]=fn(q,12+rand(j+9)*22)
 if(j%3===0)bubble(a,b,2+rand(j+1)*5,f)
 else ball(a,b,1+rand(j)*3,'#e2ffff',f)
 }
}
window.paint=(i,src,s)=>{
 let c=ctx=contexts[i];c.save();c.drawImage(src,0,188,720,904,0,0,720,904)
 if(i===2){
 c.translate(360-s.x,452-s.y)
 for(let p of s.pools){
 let age=t-p.start,f=cl(age*7)*cl((3.85-age)*1.6)*(p.spent?cl(1-(t-p.spent)/.28):1)
 let seed=p.a*7+p.id
 c.save();c.translate(p.x,p.y);c.rotate(p.a+sin(seed));c.scale(p.r/46,p.r/36)
 glow(0,0,80,'#9be905',.43*f)
 let fn=k=>{let a=k*T,r=39+7*sin(a*3+seed)+5*cos(a*5+p.a)+3*sin(a*9-t*2)+2*cos(a*15+t*3);return [cos(a)*r,sin(a)*r]}
 let pts=Array.from({length:110},(_,n)=>fn(n/110))
 poly(pts,'#345506',.56*f)
 glow(-4,8,47,'#c1fa0a',.49*f)
 for(let j=0;j<8;j++){
 let q=rand(seed+j)
 ribbon(k=>fn((k*.92+j)/8),1+5*q,'#cfff39',f*.87)
 let [x,y]=fn(q),v=frac(age*.85+rand(j+seed*3))
 bubble(x*.82-v*11,y*.82,2+6*sin(v*PI),f*sin(v*PI))
 ball(x*1.31,y*1.31,1+3*q,'#b4e713',f*.8)
 arc(x*.41,y*.41,9+v*9,seed+v*3,3,2,'#c6ff56',f*(1-v)*.68,.56)
 }
 c.restore()
 }
 c.globalCompositeOperation='lighter'
 for(let w of s.waves){
 let f=cl(w.u*9)*cl((1-w.u)*3)
 for(let j=0;j<9;j++){
 let a=j*T/9+w.id*.59+w.u*.38
 foam(w.x,w.y,w.r,a,.79,f*(s.jets.length?.42:.78),false)
 ribbon(k=>[w.x+(w.r-21-25*k)*cos(a+k*.6),w.y+(w.r-21-25*k)*sin(a+k*.6)],6,'#51eedd',f*.46)
 }}
 for(let j of s.jets){
 let u=j.u,f=cl(u*10)*cl((1-u)*4),b=j.width,d=hypot(j.x-j.ox,j.y-j.oy)
 c.save();c.translate(j.x,j.y);c.rotate(j.a)
 let burst=cl(1-u*2.8)
 glow(-d,0,84,'#cfff1b',burst*.84);star(-d,0,50*burst,'#eeff91',burst)
 for(let n=0;n<15;n++){
 let a=n*2.4,r=(22+rand(n)*90)*u*3
 line(-d+cos(a)*r*.55,sin(a)*r*.55,-d+cos(a)*r,sin(a)*r,3,'#edff68',burst)
 }
 let path=(k,h=0)=>{let y=(2*k-1)*b;return [h-.005*y*y+6*sin(k*13+u*9)+4*cos(k*31-u*8)+2*sin(k*58),y]}
 for(let n=0;n<12;n++){
 let q=rand(n+j.a),y=(q*2-1)*b,L=min(d,65+rand(n)*125)
 ribbon(k=>[-.005*y*y-k*L,y*(1-k*.86)+9*sin(k*6+n+u*9)*sin(k*PI)],5+15*q,n%3?'#7dcc06':'#00c89f',f*(.24+.27*q))
 }
 glow(-12,0,b*.96,'#98f512',f*.46)
 for(let [h,width,col,alpha] of [[-17,47,'#589700',.61],[-8,23,'#b4eb06',.79],[0,7,'#edff9f',.96],[7,3,'#73ffdb',.85]]){
 ribbon(k=>path(k,h),width,col,f*alpha,68)
 }
 for(let n=0;n<28;n++){
 let q=rand(n+9*j.a),v=frac(u*2.4+rand(n)),[x,y]=path(q,6+v*42)
 ball(x,y*(1+.28*v),1+3*q,n%3?'#dfff61':'#ffffff',f*(1-v))
 if(n%4===0)bubble(x-16,y,3+5*q,f*(1-v))
 }
 for(let sign of [-1,1]){
 ribbon(k=>[-.005*b*b-24*k+19*sin(k*5),sign*(b*.85+20*sin(k*4))],8,'#daff4a',.9*f)
 }
 c.restore()
 }
 }
 c.restore()
 cards[i].querySelector('.status').textContent=i===2?(s.jets.length?s.jets.length+' 道毒浪':s.pools.length+' 处毒潭'):siege?'绕圈走位':'原地防守'
 cards[i].querySelector('.metric').textContent='染毒 '+s.poisoned+' / 18'
}

for(let i=0;i<3;i++){let f=document.createElement('iframe');f.src='stage.html?'+i;id('lab').append(f)}
function line(x,y,X,Y,w,c,a=1){ctx.globalAlpha=cl(a);ctx.lineWidth=w;ctx.strokeStyle=c;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke()}
function ball(x,y,r,c,a=1){ctx.globalAlpha=cl(a);ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,T);ctx.fill()}
function glow(x,y,r,c,a=1){const gr=ctx.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,c);gr.addColorStop(1,c+'00');ball(x,y,r,gr,a)}
function poly(points,c,a=1){ctx.globalAlpha=cl(a);ctx.fillStyle=c;ctx.beginPath();points.forEach(v=>ctx.lineTo(...v));ctx.closePath();ctx.fill()}
function star(x,y,r,c,a=1){for(let j=0;j<4;j++){let u=cos(j*PI/2),v=sin(j*PI/2);poly([[x-v*r*.1,y+u*r*.1],[x+u*r,y+v*r],[x+v*r*.1,y-u*r*.1]],c,a)}}
function ribbon(fn,w,c,a=1,n=25){let p=[],q=[];for(let i=0;i<=n;i++){let k=i/n,[x,y]=fn(k),[u,v]=fn(k+.001),d=w*sin(PI*k)**.7/(hypot(u-x,v-y)||1)*.5;p.push([x+(v-y)*d,y-(u-x)*d]);q.push([x-(v-y)*d,y+(u-x)*d])}poly(p.concat(q.reverse()),c,a)}
function arc(x,y,r,a,len,w,c,alpha=1,sy=1){ribbon(k=>[x+r*cos(a+k*len),y+sy*r*sin(a+k*len)],w,c,alpha)}
