const $=s=>document.querySelector(s),stage=$('section'),bar=$('input'),views=[],cards=[],cs=[]
let t=0,level=5,move=false,paused=false,ready=false,last=0,carry=0,ctx
const {sin,cos,min,max,PI,hypot}=Math,T=2*PI,cl=x=>max(0,min(1,x)),rand=n=>{let x=sin(n*17.784)*13415;return x-Math.floor(x)}
function focus(i){
 let on=!cards[i].classList.contains('open')
 cards.forEach((a,j)=>a.classList.toggle('open',on&&i===j));stage.classList.toggle('focus',on)
 $('#zoom').textContent=on?'四栏对照':'放大专精'
}
$('#zoom').onclick=()=>focus(stage.classList.contains('focus')?cards.findIndex(a=>a.classList.contains('open')):3)
for(let i=0;i<4;i++){
 let a=document.createElement('article')
 a.innerHTML='<div class=row><strong></strong><b>'+(i%2?'叠浪新稿':'当前版本')+'</b></div><canvas width=720 height=676></canvas><div class=row><span class=status></span><span class=hits></span></div><p></p>'
 a.onclick=()=>focus(i);stage.append(a);cards.push(a);cs.push(a.querySelector('canvas').getContext('2d'))
}
for(let l=1;l<=5;l++){let b=document.createElement('button');b.textContent='Lv.'+l;b.onclick=()=>{level=l;reset()};$('#levels').append(b)}
function pause(p){paused=p;$('#pause').textContent=p?'继续':'暂停'}
window.raw=false
$('#raw').onclick=()=>{window.raw=!window.raw;reset()}
function reset(){
 $('#raw').textContent=window.raw?'恢复每浪一次':'复现原版判定'
 $('#raw').classList.toggle('on',window.raw)
 $('#msg').textContent=window.raw?'原版判定开启 · 仅旧版两栏按当前代码结算。水波重叠时可能重复命中，显示金标靶本轮实际触发次数。':'对照条件 · 四栏都按每道浪对每只怪仅命中一次计算。原版重叠水波可能重复命中，可切换复现。'
 let single=level<3,n=single?1:level<5?2:3
 document.querySelectorAll('#levels button').forEach((b,i)=>b.classList.toggle('on',i===level-1))
 $('#fixed').classList.toggle('on',!move);$('#move').classList.toggle('on',move)
 $('#note').textContent=single?'留潮 · 看第 1 和第 2 轮，同一目标头顶的水滴会破裂。':'叠浪 · 每个敌人独立计算命中次数，专精固定为满级。'
 cards.forEach((a,i)=>{
 a.querySelector('strong').textContent=i<2?'普通水 · Lv.'+level:'专精水 · 满级'
 a.querySelector('p').textContent=['每轮 '+n+' 道水波，伤害与击退保持一致。',single?'首浪留水滴，下一轮再中破滴，造成 130% 伤害。漏一轮清空。':n===2?'同轮再中升至 130%，第二浪推开。':'同轮连中升至 130%、170%，第三浪推开。','末浪后 0.45 秒补一道近浪，范围 65%，伤害 50%。','同轮三次命中后，近浪引爆水滴，由 50% 升至 100%。范围仍为 65%。'][i]
 })
 if(!ready)return
 t=carry=0;for(let v of views)v.reset(level,move);last=performance.now();pause(false)
}
$('#fixed').onclick=()=>{move=false;reset()};$('#move').onclick=()=>{move=true;reset()}
$('#pause').onclick=()=>pause(!paused);$('#replay').onclick=reset
window.onkeydown=e=>{if(e.code==='Space'){e.preventDefault();pause(!paused)}}
function step(){t+=1/30;for(let v of views)v.advance(t,1000/30)}
function clock(){bar.value=t*100;$('#clock').textContent=t.toFixed(2)+' s'}
bar.oninput=()=>{if(!ready)return;let goal=bar.value/100;if(goal<t)reset();pause(true);while(t<goal-.016)step();if(!t)step();clock()}
function loop(now){
 carry+=paused?0:cl((now-last)/1000)*Number($('#speed').value);last=now
 carry=min(.1,carry)
 while(carry>=1/30){if(t>=7.999){reset();break}step();carry-=1/30}
 clock();requestAnimationFrame(loop)
}
window.join=(i,v)=>{views[i]=v;if(views.filter(Boolean).length===4){ready=true;reset();requestAnimationFrame(loop)}}
reset()
function ball(x,y,r,c,f=1){ctx.globalAlpha=cl(f);ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,T);ctx.fill()}
function glow(x,y,r,c,f){let g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,c);g.addColorStop(1,c+'00');ball(x,y,r,g,f)}
function ribbon(fn,w,c,f,n=30){
 let p=[],q=[]
 for(let j=0;j<=n;j++){let k=j/n,[x,y]=fn(k),[a,b]=fn(k+.001),r=sin(k*PI)**.67*w*.5/(hypot(a-x,b-y)||1);p.push([x+(b-y)*r,y-(a-x)*r]);q.push([x-(b-y)*r,y+(a-x)*r])}
 ctx.globalAlpha=cl(f);ctx.fillStyle=c;ctx.beginPath();for(let v of p.concat(q.reverse()))ctx.lineTo(...v);ctx.fill()
}
function wave(w){
 let u=w.t/.55,r=w.maxR*(1-(1-u)**2),n=w.seq,f=cl((1-u)*3)*cl(u*9),aqua=n===4?'#66ffe7':n===3?'#5cefff':'#47baff'
 glow(0,0,r+20,aqua,.08*f)
 for(let j=0;j<8;j++){
 let phase=j*T/8+n*.48+u*.38
 function pt(k,h=0){let a=phase+k*.91,d=r+h+3*sin(10*a+u*8)+2*sin(21*a-u*5)+n*1.3*sin(6*a+w.round+u*4);return [d*cos(a),d*sin(a)]}
 ribbon(k=>pt(k,-9),26+7*n,aqua,.25*f)
 ribbon(k=>pt(k,-3),6+n*3,aqua,.74*f)
 ribbon(k=>pt(k),2+n,'#e3ffff',f)
 for(let m=0;m<n*3;m++){
 let seed=j*33+m+3,q=rand(seed),h=rand(seed+9)*29-20
 ribbon(k=>pt(q*.74+.24*k,h-sin(k*PI)*7),1+q*4,'#d9ffff',.8*f,12)
 let [x,y]=pt(q,9+u*rand(seed+3)*(17+n*10));ball(x,y,1+q*3,'#bdffff',f)
 }
 if(n>=3){
 let a=phase+.47
 ribbon(k=>{let d=r-8-k*23+sin(k*5)*n*4,b=a+.45*k;return [d*cos(b),d*sin(b)]},n*2,'#acffff',f*.92)
 }
 }
}
function drop(x,y,r,f){
 ctx.save();ctx.translate(x,y);ctx.scale(r,r);glow(0,0,2.5,'#29cbff',f*.75)
 ctx.globalAlpha=f;ctx.beginPath();ctx.moveTo(0,-1.7);ctx.bezierCurveTo(-.62,-.6,-1,.05,-.87,.43);ctx.bezierCurveTo(-.5,1.6,1.3,1,.87,-.14);ctx.closePath()
 ctx.fillStyle='#168bf2';ctx.fill();ctx.strokeStyle='#93ffff';ctx.lineWidth=.16;ctx.stroke();ball(-.32,.06,.21,'#fff',f);ctx.restore()
}
window.paint=(i,src,s)=>{
 let c=ctx=cs[i],modern=i%2,hero=s.targets[0],a=cards[i]
 c.save();c.drawImage(src,0,302,720,676,0,0,720,676);c.translate(360,338)
 c.globalCompositeOperation='lighter'
 if(modern)for(let w of s.waves)wave(w)
 for(let h of s.events){
 let age=t-h.at,f=cl(1-age/.52)
 if(!modern||h.n<2||!f)continue
 let boom=h.n===4||(i===1&&level<3&&h.n===2)
 glow(h.x,h.y,boom?76:38,boom?'#37fdda':'#29aaff',f*.7)
 for(let j=0;j<(boom?18:7);j++){
 let angle=j*2.4,d=(1-f*f)*(24+rand(j)*35)*(boom?1.55:1),x=h.x+d*cos(angle),y=h.y+d*sin(angle)+age*age*140-age*(boom?220:85)
 ribbon(k=>[x-k*d*.26*cos(angle),y-k*d*.27*sin(angle)+k*10],boom?6:4,'#92ffff',f,7)
 ball(x,y,1+rand(j+1)*4,'#edffff',f)
 }
 }
 c.globalCompositeOperation='source-over'
 if(modern)for(let e of s.targets)if(e.mark>t)drop(e.x,e.y-36+3*sin(t*6+e.x),e===hero?13:9,cl((e.mark-t)*6))
 if(hero){
 c.fillStyle='#ffcf66';c.globalAlpha=1;c.beginPath();c.moveTo(hero.x-8,hero.y+28);c.lineTo(hero.x+8,hero.y+28);c.lineTo(hero.x,hero.y+19);c.fill()
 }
 for(let h of s.events)if(h.hero){
 let age=t-h.at;c.globalAlpha=cl((.72-age)*4)
 c.font='bold 34px system-ui';c.textAlign='center';c.lineWidth=7;c.strokeStyle='#051424';c.fillStyle=h.ratio>1||h.n===4?'#80fff2':'#fff'
 let txt=Math.round(h.ratio*100)+'%',y=h.y-60-age*135
 c.strokeText(txt,h.x,y);c.fillText(txt,h.x,y)
 }
 c.restore()
 let name=!s.last?'准备':s.last.echo?'专精近浪':i===1&&level<=2?(hero.mark>t?'水滴留存':s.history[0]===130?'破滴':'首浪'):'第 '+s.last.seq+' 浪'
 a.querySelector('.status').textContent=name
 a.querySelector('.hits').textContent=window.raw&&!modern?s.history.length+' 次命中':s.history.join(' › ')||'—'
 a.dataset.repeats=s.duplicates
}
for(let i=0;i<4;i++){let f=document.createElement('iframe');f.src='stage.html?'+i;$('#lab').append(f)}
