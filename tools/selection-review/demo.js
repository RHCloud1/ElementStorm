import {statDiff} from './src/scenes/LevelUpScene.js';
import {HUD_ELEMENT_FRAME as frames,PASSIVE_ICON as passive} from './src/scenes/SkillBar.js';
import {FUSION_ART_FRAME as fused} from './src/config/fusion-art.js';
import {WEAPONS} from './src/config/weapons.js';
import {Rng} from './src/core/rng.js';
const modern=location.pathname.includes('after'),mode=Number(new URLSearchParams(location.search).get('case'));
const wait=async fn=>{while(!fn())await new Promise(r=>setTimeout(r,25))};
if(modern)document.head.insertAdjacentHTML('beforeend','<link rel="stylesheet" href="selection.css">');
await wait(()=>window.__ES?.scene.getScene('Menu')?.sys.isActive());
const sm=__ES.scene;sm.getScene('Menu').scene.start('Game',{stage:1,main:'laser',trial:true,seed:313});
await wait(()=>sm.getScene('Game')?.weapons&&sm.getScene('Hud')?.sys.isActive());
const g=sm.getScene('Game'),u=g.upgrades,w=g.weapons,p=g.player,l=sm.getScene('LevelUp');
g.spawner.update=()=>{};g.xp.add=()=>{};p.hp=p.stats.maxHp=99999;
const lv=(id,n)=>{while(w.levelOf(id)<n)w.add(id)};
lv('laser',mode>=2?5:3);
if(mode===3){
 lv('voidorb',4);lv('tornado',5);lv('flame',5);lv('guard',5);lv('trail',5);lv('chain',5);
 for(const key of ['fire+wind','earth+poison'])u.apply(u.candidates().find(c=>c.fusion?.key===key));
 for(const kind of ['awaken','spec','triad','affix','passive'])for(let i=0;i<90;i++){let c=u.candidates().find(c=>c.kind===kind);if(!c||u.apply(c)===false)break}
}else{
 lv('flame',mode===1?5:3);lv(mode===1?'tornado':'voidorb',mode===1?5:2);
 if(mode===1)lv('voidorb',3);
}
g.run.level=[8,16,11,72][mode];
const pool=u.candidates(),by=(k,id)=>pool.find(x=>x.kind===k&&x.id===id),pairs=pool.filter(c=>['spec','fusion','triad'].includes(c.kind));
const first=mode===3?u.choices():[mode===1?u.groupFusion(pairs):mode===2?by('awaken','laser'):by('weapon','flame'),by('weapon',mode===1?'voidorb':'orbit'),by('passive','power')];
const root=document.createElement('div');root.id='selection';document.body.append(root);
function scale(){root.style.setProperty('--scale',Math.min(innerWidth/360,innerHeight/640))}
scale();window.addEventListener('resize',scale);
let hand,undo,note,locked,armed,turn=0,until=0;
function startRound(){
 if(!g.sys.isActive()||g.run.over)return;
 Rng.seed(319+turn);g.run.level+=turn?1:0;g.xp.pending=1;
 const original=u.choices; if(!turn)u.choices=()=>first;
 g.openLevelUp();u.choices=original;turn++;
}
const create=l.create.bind(l);
l.create=data=>{
 const done=data.onPick;
 data.onPick=c=>{
   done(c);
   if(modern){root.innerHTML=`<div class="done">✦　${c.kind==='skip'?'已跳过':c.spec?.name||c.name}${c.kind==='weapon'?'　Lv.'+w.levelOf(c.id):''}</div>`}
   g.time.delayedCall(3000,startRound);
 };
 create(data);
 if(!modern)return;
 l.scene.setVisible(false);l.input.enabled=false;
 hand=data.choices;locked=false;undo=null;note='';render();
};
for(let i=0;i<12;i++){let a=i*2.4;let e=g.enemies.spawn(i%3?'slime':'beetle',p.x+Math.cos(a)*225,p.y+Math.sin(a)*225,1);e.hp=e.maxHp=1e6;e.speed=12}
const el=id=>WEAPONS[id]?.element||WEAPONS[id]?.mainElement;
const hues={fire:'#ff9a61',ice:'#8fddff',wind:'#78efcd',void:'#ee98fc',light:'#ffdc8e',earth:'#ffc488',thunder:'#c8a8ff',water:'#77beff',poison:'#c4eb69'};
function icon(id,key,lv){
 let n=key?fused[key]:frames[el(id)],m=key?6:3;
 const file=key==='fire+wind'?'fusion-fire-wind.png':key?'fusions.png':n!=null?'elements.png':passive[id]?'passive-'+passive[id]+'.svg':'base.svg';
 return `<span class="ic" style="background-image:url(assets/hud/${file});${n!=null?'background-size:'+m*100+'%;background-position:'+n%(m)*100/(m-1)+'% '+Math.floor(n/m)*100/(m-1)+'%':''}">${lv?'<i>'+lv+'</i>':''}${file==='base.svg'?'<span style="display:grid;place-items:center;height:100%;font-size:22px">✦</span>':''}</span>`;
}
const art=c=>icon(c.id,c.fusion?.key);
const btn=(action,label,cls='',off=false)=>`<button class="btn ${cls}" data-a="${action}" ${off?'disabled':''}>${label}</button>`;
const row=(action,image,name,sub,go='›')=>`<button class="row" data-a="${action}">${image}<span class="text"><strong>${name}</strong><small>${sub}</small></span><b>${go}</b></button>`;
const title=c=>c.spec?.name||c.triad?.name||c.name;
function tile(c,i){
 let tag=c.isNew?'新技能':'Lv.'+(c.level-1)+' → '+c.level,desc=c.desc,name=c.name,color=hues[el(c.id)]||'#a8d6ff',image=art(c),hint='';
 if(c.pairs){
   const f=c.pairs.filter(x=>x.kind!=='spec'),n=c.pairs.length-f.length;
   name=f.length&&n?'融合或专精':f.length?'元素融合':'元素专精';
   desc=[f.length?'融合 '+f.length+' 种 · 腾出 1 格':'',n?'专精 '+n+' 种 · 强化单个技能':''].filter(Boolean).join('<br>');
   tag='查看 ›';color='#ffcf82';image=art(f[0]||c.pairs[0]);
 }else if(c.kind==='weapon'&&!c.isNew){
   const diff=statDiff(c.id,c.level);if(diff.length)desc=diff.slice(0,2).map(s=>s.replace(/→ (.*)/,'→ <b>$1</b>')).join('<br>');
   if(c.level===5){tag='Lv.4 → 满级';desc=(diff[0]||'')+'<br>'+ (c.id==='voidorb'?'持续吸住敌人，结束时坍缩重创。':c.desc)}
 }else if(c.kind==='weapon'){
   if(c.id==='orbit')desc='环绕的冰锥能减速敌人，<br>还能挡住飞来的子弹。';
   tag='新技能 · 占 1 格';
 }else if(c.kind==='passive'){
   color='#89e5c6';tag=c.isNew?'新被动':'被动 '+tag;hint='不占技能格';
 }else if(c.kind==='awaken'){tag=c.routes?'选方向 ›':'觉醒 '+c.tier;desc=c.routes?'选择一种形态，强化起始技能。':c.desc}
 else if(c.kind==='affix'){tag='词缀'}else if(c.kind==='heal'){tag='回复';color='#ffa3af'}
 const more=c.kind!=='weapon'&&(desc.length>49||c.kind==='affix');
 if(more&&desc.length>49)desc=desc.slice(0,38)+'…';
 const pinned=u.lockKey&&u.lockKey===u.constructor.keyOf(c);
 return `<button class="tile" data-a="choose:${i}" style="--c:${color};animation-delay:${i*46}ms">${image}<span class="body"><span class="head">${name}<em>${more?'详情 ›':pinned?'已保留':tag}</em></span><span class="copy">${desc}${hint?'<small>'+hint+'</small>':''}</span></span></button>`;
}
function render(){
 const st=u.capStatus(),owned=[...w.owned.values()],can=hand.some(c=>u.canUse('lock',c)||u.canUse('banish',c));
 let message=note||(hand.length===1?'只有一项可选，轻点卡片即可获得':st.blocked==='elements'?'本局已学完所有可用元素':st.blocked?'技能格已满，融合可腾出 1 格':'');
 root.innerHTML=`<div class="view ${hand.length===1?'solo':''}"><div class="crown">第 ${g.run.level} 级</div><h1>选择一项强化</h1>
 <button class="load" data-a="load">${owned.map(o=>icon(o.id,o.fusion?.key,o.fusion?'融':o.spec?'精':o.level)).join('')}<span>副技能 <b>${st.slots.join('/')}</b>　›</span></button>
 <div class="stack">${hand.map(tile).join('')}</div>
 <div class="notice">${message}${undo?'<button data-a="undo">撤销</button>':''}</div>
 <footer>${btn('more','更多','',!can)}${btn('roll','换一批　'+u.tools.refresh,'gold',!u.tools.refresh||hand.length===1)}${btn('skip','跳过','quiet')}</footer></div>`;
 until=performance.now()+190;
}
let active=[],page=0;
function close(){root.querySelector('.sheet')?.remove()}
function sheet(h,desc,content,ok='',label='',back='back'){
 close();root.querySelector('.view').insertAdjacentHTML('beforeend',`<div class="sheet"><div class="drawer"><h2>${h}</h2><p>${desc}</p>${content}<footer>${btn(back,'返回')}${ok?btn(ok,label,'gold'):''}</footer></div></div>`);until=performance.now()+130;
}
function list(offset=0){
 page=offset;const a=active.slice(page,page+4),isRoute=active[0].routePick;
 const html=a.map((c,j)=>row('inspect:'+(page+j),art(c),title(c),c.routePick?c.desc:c.spec?({'焚潮':'持续灼烧，伤害逐步提高','长风':'卷入敌人，旋风变大并延长','破阵风暴':'主动推开身边的敌人'}[title(c)]||WEAPONS[c.id].name+' · '+(c.spec.active?'手动释放':'自动生效')):[w.owned.get(c.id)?.fusion?.name||WEAPONS[c.id].name,WEAPONS[c.material].name].join(' + '),c.spec?'专精 ›':isRoute?'觉醒 ›':'融合 ›')).join('');
 sheet(isRoute?'选择觉醒方向':'选择强化方向',isRoute?'本局只能选择一个方向。':'融合腾出一格，专精让单个技能更强。',html+(active.length>4?'<button class="minor" data-a="next">下一页　'+(page/4+1)+' / '+Math.ceil(active.length/4)+'</button>':''));
}
function inspect(i){
 const c=active[i],s=c.spec,f=c.fusion||c.triad;
 const cost=s?'占 1 个专精名额，本局该技能不再参与融合。':f?(w.owned.get(c.id)?.fusion?.name||WEAPONS[c.id].name)+' + '+WEAPONS[c.material].name+'，合成后腾出 1 格。':c.routePick?'本局锁定这个方向。':'';
 const detail=s&&c.forfeits?.length?'将放弃 '+c.forfeits.slice(0,5).join('、')+(c.forfeits.length>5?' 等 '+c.forfeits.length+' 种':''):c.extra||'';
 sheet(title(c),cost,`<div class="row">${art(c)}<span>${c.desc}</span></div><p>${detail}</p>`+(c.fusion?`<button class="minor" data-a="block:${i}">本局屏蔽此配方</button>`:''),'take:'+i,s?'确认专精':f?'确认融合':c.routePick?'确认觉醒':'选择此项',active.length>1?'list':'back');
}
function more(){
 let a=hand.map((c,i)=>[c,i]).filter(([c])=>u.canUse('lock',c)||u.canUse('banish',c));
 sheet('管理本轮卡片','先选一张卡，返回不会消耗次数。',a.map(([c,i])=>row('manage:'+i,art(c),c.name,[u.canUse('lock',c)?'下次保留':'',u.canUse('banish',c)?'本局排除':''].filter(Boolean).join(' / '))).join(''));
}
function remember(text){
 let prev=hand.slice(),tools={...u.tools},banned=new Set(u.banned),blocked=new Set(u.blockedPairs),key=u.lockKey,shown=u.lockShown,rng=Rng.state();
 undo=()=>{hand=prev;Object.assign(u.tools,tools);u.lockKey=key;u.lockShown=shown;u.banned=banned;u.blockedPairs=blocked;Rng.setState(rng);undo=null;note='';render()};note=text;
}
function finish(c,b){
 locked=true;b.classList.add('picked');setTimeout(()=>l.confirm(c.routePick||c),225);
}
function act(b){
 let [a,j]=b.dataset.a.split(':'),i=+j,c=hand[i],d=active[i];
 if(a==='back')close();
 if(a==='more')more();
 if(a==='load'){
   const st=u.capStatus();sheet('当前技能','起始技能不占副技能格。', [...w.owned.values()].map(o=>row('back',icon(o.id,o.fusion?.key),o.triad?.name||o.fusion?.name||o.def.name,o.id===w.starter?'起始技能':o.spec?.name||'副技能',o.fusion?'融合':'Lv.'+o.level)).join('')+`<p>累计元素 ${st.elements.join('/')}　专精 ${st.specs.join('/')}　融合 ${st.fusions.join('/')}</p>`);
 }
 if(a==='roll'){hand=u.refresh()||hand;undo=null;note='已换一批';render()}
 if(a==='skip')finish({kind:'skip',id:'skip',name:'跳过'},b);
 if(a==='choose'){
   if(c.pairs){active=c.pairs;active.length===1?inspect(0):list()}
   else if(c.routes){active=c.routes.map(r=>({id:c.id,name:r.cfg.name,desc:r.cfg.desc,extra:r.next?'二觉 · '+r.next.name+'　'+r.next.desc:'',routePick:{...c,routes:undefined,route:r.id,awaken:r.cfg}}));list()}
   else if(b.innerText.includes('详情')){active=[c];inspect(0)}
   else finish(c,b);
 }
 if(a==='next')list(page+4<active.length?page+4:0);
 if(a==='list')list(page);
 if(a==='inspect')inspect(i);
 if(a==='take')finish(d,b);
 if(a==='manage')sheet(c.name,'只对这张卡生效。', (u.canUse('lock',c)?row('lock:'+i,art(c),'下次保留','刷新或下次升级时仍会出现。','剩 '+u.tools.lock):'')+(u.canUse('banish',c)?row('ban:'+i,art(c),'本局排除','本局不再出现，立即补一张。','剩 '+u.tools.banish):'<p>已学技能的升级不能排除。</p>'),'','','more');
 if(a==='ban'){remember('本局已排除「'+c.name+'」');hand=u.banish(c,hand)||hand;render()}
 if(a==='lock'){remember('已保留「'+c.name+'」');u.lock(c);render()}
 if(a==='block'){remember('已屏蔽「'+d.name+'」配方');hand=u.blockPair(d.fusion,hand)||hand;render()}
 if(a==='undo')undo?.();
}
root.onpointerdown=e=>{const b=e.target.closest('button');armed=b&&!b.disabled&&!locked&&performance.now()>until?{b,x:e.clientX,y:e.clientY,id:e.pointerId}:null};
root.onpointermove=e=>{if(armed&&(Math.hypot(e.clientX-armed.x,e.clientY-armed.y)>10||document.elementFromPoint(e.clientX,e.clientY)?.closest('button')!==armed.b))armed=null};
root.onpointercancel=()=>armed=null;
root.onpointerup=e=>{const z=armed;armed=null;if(z&&Math.hypot(e.clientX-z.x,e.clientY-z.y)<=10&&z.id===e.pointerId&&!locked&&document.elementFromPoint(e.clientX,e.clientY)?.closest('button')===z.b)act(z.b)};
root.onclick=e=>{if(e.detail===0&&e.target.closest('button')&&!locked&&!e.pointerType)act(e.target.closest('button'))};
startRound();
