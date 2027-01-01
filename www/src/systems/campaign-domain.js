// ES-DOMAIN-CAMPAIGN · Codex · 主线本地试验，复用原战斗、领域演出与局内存档。
import {Storm,elInfo} from './storm.js';
import {StormArt} from './storm-art.js';
import {ResonanceSystem} from './resonance.js';
import {PRIMARY,primaryTick,primaryEnd} from './domain-rules.js';
import {MODS,modTick} from './domain-mods.js';
import {celestial} from './storm-celestial.js';
import {spectrum} from './storm-spectrum.js';
import {Save} from './save.js';
import {LEGENDS} from '../config/realms.js';
const modes=['智能','手动','自动'];
const names={fire:'火',water:'水',wind:'风',thunder:'电',ice:'冰',poison:'毒',void:'暗',light:'光',earth:'土'};
const flavor={fire:'连环引爆',water:'潮汐推敌',ice:'冻结围攻',thunder:'雷网清场',poison:'毒潭蔓延',void:'吸聚坍缩',earth:'震地断冲',wind:'气流分敌',light:'集火强敌'};
// 首关第一次（T-164）：第一关还没通过时，这一局第一次展开来得早一点，让新玩家见得到。see 以内（差不多整个画面）有怪时每秒充 rate（约 45 秒满），
// 智能释放时 press 就算受压（平时 .62 = 被围紧）；满了 late 秒还没等到，降到 low（身边一只贴近的怪）。身边没怪照样等。手动、自动两档不变；展开过一次就回到平常的规则。数值 REVIEW
export const DEBUT={rate:2.1,see:620,press:.3,late:8,low:.1};
const clamp=v=>Math.max(0,Math.min(1,v));
export class CampaignDomain extends Storm{
  constructor(gs){
    super(gs);
    if(!this.on){this.on=true;this.art=new StormArt(gs);this.listen()}
    this.state='charge';this.domain=true;this.pressure=0;this.timer=0;this.high=0;
    this.d={main:null,sub:null,trait:null,mode:0,known:[],lastElite:0,seen:0};
    this.d.debut=gs.stageN===1&&!gs.resumeSnap&&!Save.best(1)?.cleared; // 进快照：续局接着算
    this.times=[.15,.45,.70].map(k=>Math.round(gs.stage.duration*k));
    this.oldKills=gs.run.kills;this.oldReacts=0;
    this.own=0; // 这一小段里领域自己（含收场后残留的持续伤害）打死的：不给下一次充能（T-165）
    this.legend=LEGENDS[gs.run.legend]||null; // 领域传奇（ES-REALM-01）：潮汐沙漏、永恒刻印
    this.longer=0; // 这一次展开已经多撑了几秒（第二段接着算）
    // 这一局的战绩（T-174，只记不改）：n 展开几次 / sec 一共撑了几秒 / more 沙漏多攒的能量（100 = 多开一次）/ plus 刻印多撑几秒 / hit 几次展开用上了刻印 / cap 到顶以后又打死几只精英
    this.tally={n:0,sec:0,more:0,plus:0,hit:0,cap:0};
    gs.combat.onKill(e=>{this.hold(e);if(e.elite&&!e.extra)this.d.lastElite=gs.run.time;if(e.free||String(e.lastSrc||'').startsWith('风暴 · '))this.own++});
    gs.events.once('shutdown',()=>{primaryEnd(this.act);this.panel?.remove()});
  }
  // 永恒刻印：展开时打死精英，多撑几秒
  hold(e){
    const L=this.legend,a=this.act;
    if(!L?.add||!a||!e.elite||e.extra||e.free)return;
    const k=Math.min(L.add,L.cap-this.longer);
    if(k<=0){this.tally.cap++;return}
    if(!this.longer)this.tally.hit++;
    this.tally.plus+=k;this.longer+=k;a.left+=k;a.dur+=k;
    this.gs.onDiscover?.(L.name+'：多撑 '+k+' 秒')
  }
  note(){}
  // 攒能量；gain = 沙漏的倍数，多出来的那部分记一笔（满了以后白攒的不算）
  fill(n,gain=1){const was=this.charge;this.charge=Math.min(100,was+n);this.tally.more+=(this.charge-was)*(1-1/gain)}
  // 领域传奇这一局起了什么作用：结算页和战报用；没带 = null
  legendText(){
    const L=this.legend,t=this.tally;if(!L)return null;
    const open='展开 '+t.n+' 次，共 '+Math.round(t.sec)+' 秒';
    if(L.gain){const k=Math.floor(t.more/100);return L.name+'：'+open+(k?'，其中约 '+k+' 次是它多攒出来的':'，还没多攒够一次')}
    const idle=t.n-t.hit;
    return L.name+'：'+(t.n?(t.plus?'多撑 '+t.plus+' 秒':'没多撑')+(t.cap?'，到顶后又打死 '+t.cap+' 只精英':'')+(idle?'，'+idle+' 次展开没打死精英':''):'领域还没展开过')
  }
  // 充能自己算（sample / update）；只有「风暴裂隙」（新地图事件）直接充满
  gain(why){if(why==='rift'&&!this.act&&!this.echoWait)this.charge=100}
  // 返回键：选领域时必须选，只吃掉这一下；看释放方式时关掉
  back(){if(!this.panel)return false;if(this.close)this.close();return true}
  say(){}
  cfg(el){
    const v=super.cfg(el);
    return el==='void'?{...v,pull:[350,415,480],R:[440,470,500]}:v
  }
  get phase(){return !this.d.main?0:!this.d.sub?1:!this.d.trait?2:3}
  sample(){
    const g=this.gs,p=g.player,d=this.d;
    for(const w of g.weapons.owned.values())for(const el of ResonanceSystem.elementsOf(w))
      if(PRIMARY[el]&&!d.known.includes(el))d.known.push(el);
    let threat=0,mask=0,boss=false,elite=false;this.near=false;
    for(const e of g.enemies.list){
      if(e.dead||e.hp<=0)continue;
      const x=e.x-p.x,y=e.y-p.y,r=x*x+y*y;
      if(r<DEBUT.see**2)this.near=true;
      if(e.boss&&r<800*800)boss=true;
      if(e.elite&&r<390*390)elite=true;
      if(r>310*310)continue;
      threat+=r<125*125?2.6:r<210*210?1.4:.55;
      mask|=1<<((x>0?1:0)+(y>0?2:0))
    }
    let shots=0;
    for(const list of [g.behaviors.shots,g.bosses.shots])for(const s of list||[])
      if(s.life>0&&(s.x-p.x)**2+(s.y-p.y)**2<210**2)shots++;
    const hurt=clamp((.45-p.hp/p.stats.maxHp)/.3);
    this.pressure=clamp((threat+Math.min(6,shots)*1.2)/16+(mask===15?.2:0)+(elite?.34:0)+(boss?.72:0)+(threat||shots?hurt*.28:0));
    this.fullT=this.charge>=100&&!this.act?(this.fullT||0)+.2:0;
    this.high=this.pressure>=(!d.debut?.62:this.fullT>DEBUT.late?DEBUT.low:DEBUT.press)?this.high+.2:0;
    const reacts=Object.values(g.combat.ledger.reactions).reduce((n,v)=>n+(Number(v)||0),0);
    if(!this.act&&!this.echoWait){
      const extra=Math.max(0,g.run.kills-this.oldKills-this.own)*.032+Math.max(0,reacts-this.oldReacts)*.045;
      const k=this.legend?.gain||1;this.fill(Math.min(.054,extra)*k,k)
    }
    this.oldKills=g.run.kills;this.oldReacts=reacts;this.own=0;
    const at=this.times[this.phase];
    this.due=!!(!g.run.sweep&&at&&d.known.length&&(g.run.time>=at||d.lastElite>=at-12))
  }
  update(dt){
    const g=this.gs,d=this.d;
    if((this.timer-=dt)<=0){this.timer=.2;this.sample()}
    if(this.act){
      const a=this.act;this.tally.sec+=Math.min(dt,a.left);
      this.run(dt);this.art.update(this,dt);
      if(!this.act&&g.player.alive&&a.first&&d.trait==='echo'){
        if(d.main===d.sub)this.echoWait=3;
        else this.launch(d.sub,d.main,7,false)
      }
      return
    }
    if(this.echoWait){
      this.echoWait=Math.max(0,this.echoWait-dt);
      if(!this.echoWait)this.launch(d.main,d.sub,8,false);
      return
    }
    const k=this.legend?.gain||1,base=(1.08+.87*this.pressure)*k,first=d.debut&&this.near?DEBUT.rate:0;
    this.fill(dt*Math.max(base,first),base>=first?k:1);
    if(!d.main||this.charge<100||this.due)return;
    if(this.cast||d.mode===2||(d.mode===0&&this.high>=.6)){
      this.cast=false;
      this.launch(d.main,d.sub,d.trait==='echo'?(d.sub===d.main?8:7):d.trait==='long'?18:d.sub?14:12,true)
    }
  }
  launch(el,sub,dur,first,restore){
    const g=this.gs,tier=sub?this.d.trait?8:7:4;
    this.charge=0;
    if(!restore){this.d.debut=false;if(first){this.longer=0;this.tally.n++}if(this.legend?.dur)dur=Math.round(dur*this.legend.dur)}
    this.begin({el,tier,lv:tier===8?2:tier===7?1:0,dur,lock:restore?.lock??this.strength(tier)},restore?.left);
    const a=this.act;
    a.sub=sub;a.first=first;a.dur=dur;a.left=restore?.left??dur;
    if(restore){if(restore.s&&a.def.load)a.def.load(a,restore.s,g.player);a.s.t=dur-a.left}
    else{
      if(first)g.player.invuln=Math.max(g.player.invuln||0,1.25);
      g.onDiscover?.(PRIMARY[el].name+' · '+(first?'领域展开':el===sub?'再临':'逆转'));
    }
    const raw=a.src.hit.bind(a.src),def=a.def;
    a.modHits=[];
    a.src.hit=(e,...args)=>{if(a.collect&&a.modHits.length<24)a.modHits.push(e);return raw(e,...args)};
    a.def={...def,run:(A,a,dt)=>{
      a.collect=!!sub&&el!==sub;def.run(A,a,dt);a.collect=false;
      primaryTick(g,a,dt,el===sub);
      if(sub&&el!==sub)modTick(g,a,dt,sub)
    },end:(A,a)=>{primaryEnd(a);def.end(A,a)}}
  }
  draw(ports){
    const a=this.act;if(!a)return;
    const P=ports.pen.begin(18),k=Math.min(1,a.left/.8);
    if(a.el==='thunder'||a.el==='void')spectrum[a.el](P,this,a,k);
    else celestial(P,this,a,k)
  }
  saveState(){
    const a=this.act;
    return {domain:{...this.d,known:[...this.d.known]},charge:this.charge,wait:this.echoWait,log:this.log,longer:this.longer,tally:{...this.tally},
      active:a?{...super.saveState().act,dur:a.dur,first:a.first,sub:a.sub}:null}
  }
  loadState(s){
    if(!s?.domain)return;
    this.d=s.domain;this.oldKills=this.gs.run.kills;this.charge=s.charge;this.log=s.log;this.echoWait=s.wait;this.longer=s.longer||0;Object.assign(this.tally,s.tally);
    const a=s.active;if(a)this.launch(a.el,a.sub,a.dur,a.first,a)
  }
  tap(){
    if(!this.gs.sys.isActive()||this.gs.run.over||this.panel)return;
    if(this.act||this.echoWait)return;
    if(this.charge>=100&&this.d.main)this.cast=true;
    else this.settings=true
  }
  choose(){
    const g=this.gs,d=this.d,phase=this.due?this.phase:3;
    this.settings=false;g.inputCtl.reset();g.keepRun();g.scene.pause();
    const shell=this.panel=document.createElement('div');
    shell.className='domain-overlay';
    const title=['觉醒主领域','选择领域共鸣','选择终阶特性','领域释放方式'][phase];
    const helper=['从已学元素中选一个。满能后遇险自动展开，点能量条可抢先释放。','选择同系深化，或让另一种元素附加效果。技能和格子保持不变。','选择一次，本局后续每次展开都生效。','蓄能时点进这里切换模式。满能时点能量条立即展开。'][phase];
    shell.innerHTML='<section><small>元 素 领 域　 /　'+(phase<3?'0'+(phase+1):'设置')+'</small><h2>'+title+'</h2><p>'+helper+'</p><div></div></section>';
    const list=shell.querySelector('div');
    const done=()=>{this.timer=0;shell.remove();this.panel=null;this.close=null;g.inputCtl.reset();g.scene.resume()};
    this.close=phase===3?done:null;
    const add=(name,desc,el,fn)=>{
      const b=document.createElement('button');b.style.setProperty('--c',elInfo(el).text||'#ffe4ab');
      b.innerHTML='<strong>'+name+'</strong><span>'+desc+'</span>';
      b.onclick=()=>{fn();this.due=false;done()};
      list.append(b)
    };
    if(phase<2)for(const el of d.known){
      const p=PRIMARY[el],m=MODS[el];
      if(!phase)add(names[el]+' · '+p.name+'　'+flavor[el],p.desc,el,()=>d.main=el);
      else if(el===d.main)add('纯'+names[el]+' · '+p.name,p.pure,el,()=>d.sub=el);
      else add(names[el]+' · '+m.name,m.desc,el,()=>d.sub=el)
    }
    else if(phase===2){
      add('恒定 · 持续 18 秒','保持当前组合，延长反攻时间。',d.main,()=>d.trait='long');
      add(d.main===d.sub?'再临 · 二次爆发':'逆转 · 主副互换',d.main===d.sub?'持续 8 秒，间隔 3 秒后再展开 8 秒。':PRIMARY[d.main].name+'持续 7 秒，随后换成'+PRIMARY[d.sub].name+'持续 7 秒。',d.sub,()=>d.trait='echo')
    }else modes.forEach((v,i)=>add(v+(i===d.mode?'　✓':''),['满能后留到被围攻或首领逼近。','保留能量，等你点按。','蓄满立即展开。'][i],d.main||d.known[0]||'light',()=>d.mode=i));
    document.body.append(shell)
  }
  gauge(h){
    const a=this.act,d=this.d,el=a?.el||d.main||'light',k=a?clamp(a.left/a.dur):this.charge/100;
    const name=!d.main?'领域蓄能':PRIMARY[el].name+(d.sub?' · '+(d.main===d.sub?'纯系':MODS[a?.sub||d.sub].name):'');
    const side=a?'展开 '+Math.ceil(a.left)+'秒':this.echoWait?'再临 '+Math.ceil(this.echoWait)+'秒':!d.main?Math.max(0,Math.ceil(this.times[0]-this.gs.run.time))+'秒后觉醒':k>=1?'点击展开 · '+modes[d.mode]:(this.pressure>=.62?'加速':modes[d.mode])+' '+Math.floor(k*100)+'%';
    const sig=name+side+Math.floor(k*236);
    if(h.sig===sig)return;h.sig=sig;
    const c=elInfo(el),full=k>=1||!!a;
    h.name.setText(name).setColor(c.text||c.css);h.side.setText(side).setColor(full?'#ffeaab':'#e9eeff');
    const pen=h.g;pen.clear();pen.fillStyle(0x081126,.93).fillRoundedRect(-118,-9,236,18,9);
    if(k>.01)pen.fillStyle(c.color,.95).fillRoundedRect(-116,-7,Math.max(14,232*k),14,7);
    pen.lineStyle(full?3:2,full?0xffe4ac:0x99b9e5,.9).strokeRoundedRect(-118,-9,236,18,9)
  }
}
