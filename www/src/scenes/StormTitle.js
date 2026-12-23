// Codex · M07 · storm-title. Pure presentation, no save writes or gameplay RNG.
import { FONT } from '../config/game.js';
import { Settings } from '../systems/settings.js';
import { Sound } from '../systems/sound.js';

// Draw and repaint the same outline on press so rounded corners survive interaction.
export function panel(s, width, height, fill, opacity, radius = 18) {
  const g = s.add.graphics();
  g.setStrokeStyle = (weight, color, alpha) => {
    g.clear().fillStyle(fill, opacity).fillRoundedRect(-width/2,-height/2,width,height,radius);
    g.lineStyle(weight,color,alpha).strokeRoundedRect(-width/2,-height/2,width,height,radius);
    return g;
  };
  return g;
}

// 画里的活气：法杖星光、日蚀、火光、冰光、闪电、飞尘。标题和主界面共用（主界面 level 小一些），返回停掉它的函数
export function stormAir(s, add, level = 1) {
  const fx = Settings.fxMul;
  const rays = add(s.add.graphics().setBlendMode(Phaser.BlendModes.ADD));
  const glow = (x,y,color,w,h) => add(s.add.image(x,y,'glow').setDisplaySize(w,h)
    .setTint(color).setBlendMode(Phaser.BlendModes.ADD));
  const star = glow(437,589,0xffbc49,175,175);
  const eclipse = glow(360,401,0xff7630,270,200);
  const fire = glow(80,510,0xff5515,350,530);
  const ice = glow(650,480,0x309bff,350,540);
  const dust = add(s.add.graphics().setBlendMode(Phaser.BlendModes.ADD));
  const start = s.time.now;
  const tick = now => {
    const t = (now-start)*.001;
    star.alpha = .65+.34*Math.sin(3*t);
    eclipse.alpha = .17+.11*Math.sin(1.5*t);
    fire.alpha = .19+.09*Math.sin(4*t);
    ice.alpha = .23+.1*Math.cos(2*t);
    rays.clear();
    const phase = t%5.4;
    if (phase < .4 && fx > .4) {
      const a = Math.pow(Math.cos(phase*12),4)*(1-phase/.4);
      for (const k of [1,-1]) {
        let x=360+k*225, y=k>0?210:314;
        for(let i=1;i<13;i++){
          const u=x-k*(9+15*Math.sin(i*22+Math.floor(phase*8))), v=y+11;
          rays.lineStyle(8,0xa841ff,a*.35).lineBetween(x,y,u,v);
          rays.lineStyle(2,0xdddfff,a).lineBetween(x,y,u,v);
          if(i%4===0) rays.lineStyle(1,0xb3aaff,a).lineBetween(u,v,u+k*17,v+21);
          x=u; y=v;
        }
      }
    }
    dust.clear();
    for (let i=0;i<100*fx*level;i++) {
      const k=i%2?1:-1, p=(i*.618+t*(.12+(i%7)*.018))%1;
      const x=360+k*(120+165*Math.sin(p*3.14)+(i*37%115)+15*Math.cos(10*p+i));
      const y=785-620*p+40*Math.sin(i*6+p*8);
      const a=Math.sin(Math.PI*p);
      dust.lineStyle(1+i%3,k>0?0x8feeff:0xffb34b,a).lineBetween(x,y,x+4*Math.cos(p*7+i),y+3+i%8);
    }
    for(let i=0;i<22;i++){
      const angle=t*.9+i*2.4;
      const x=360+Math.cos(angle)*(50+i%4*6),y=401+Math.sin(angle)*17-(x-360)*.24;
      dust.fillStyle(0xffc669,.55+.4*Math.sin(i+t*2)).fillCircle(x,y,1+i%2);
    }
  };
  s.events.on('update',tick);
  const stop = () => { s.events.off('update',tick); s.events.off('shutdown',stop); };
  s.events.once('shutdown',stop);
  return stop;
}

// enter(fast)：标题收起时怎么把下面的界面请出来（主界面自己有一套从四边滑入的动画）
export function showStormTitle(s, enter) {
  const root = s.add.container(0, 0).setDepth(9000);
  const add = o => { root.add(o); return o; };
  const painting = add(s.add.image(360,640,'storm-title').setDisplaySize(720,1280));
  const shield = s.add.zone(360,640,720,1280).setDepth(8999).setInteractive();
  const fx = Settings.fxMul;
  const stopAir = stormAir(s, add);
  const glow = (x,y,color,w,h) => add(s.add.image(x,y,'glow').setDisplaySize(w,h)
    .setTint(color).setBlendMode(Phaser.BlendModes.ADD));
  const label = (y, text, size) => add(s.add.text(360,y,text,{
    fontFamily: '"STKaiti","KaiTi","Songti SC",serif', fontSize:size+'px',fontStyle:'bold',
    color:'#fff3cf', stroke:'#291631',strokeThickness:5,padding:{x:14,y:14}
  }).setOrigin(.5).setShadow(0,4,'#0a0d28',10,true,true));
  const title = label(124,'元 素 风 暴',104);
  const gold = title.context.createLinearGradient(0,24,0,124);
  gold.addColorStop(0,'#fffefa');
  gold.addColorStop(.56,'#fff3c8');
  gold.addColorStop(1,'#ffac46');
  title.setFill(gold);
  label(211,'E L E M E N T   S T O R M',21);
  const trim = add(s.add.graphics());
  for (const sign of [-1,1]) {
    trim.lineStyle(1.6,0xffd783,.9).lineBetween(360+sign*155,211,360+sign*245,211);
    trim.fillStyle(0xffdc95).fillRect(360+sign*155-3,208,6,6);
  }
  const button = add(s.add.container(360,1070));
  const border = s.add.graphics();
  for (const [w,h,color] of [[218,55,0xffdf91],[215,52,0x412449],[207,45,0xffcd6d],[205,43,0xffe1a0]]) {
    border.fillStyle(color).fillRoundedRect(-w,-h,2*w,2*h,h-23);
  }
  for (const x of [-158,158]) {
    border.fillStyle(0x99602d).fillTriangle(x-8,0,x,-14,x+8,0).fillTriangle(x-8,0,x,14,x+8,0);
  }
  button.add([border,s.add.text(0,0,'开始游戏',{fontFamily:FONT,fontSize:'44px',fontStyle:'bold',color:'#412544'}).setOrigin(.5)]);
  const glint = glow(360,1016,0xffda83,155,24);
  const start = s.time.now;
  const tick = now => { glint.x = 360+176*Math.sin((now-start)*.0013); };
  s.events.on('update',tick);
  const stop = () => s.events.off('update',tick);
  s.events.once('shutdown',stop);
  button.setSize(436,110).setInteractive({useHandCursor:true});
  let closing=false;
  s.tapper(button,()=>{
    if(closing) return;
    closing=true;
    Sound.play('pick');
    // Keep the hit shield up until the last row settles. No click-through to a stage.
    const fast = fx < .4 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const move = (target, props, duration, delay=0) => s.tweens.add({
      targets:target, ...props, duration, delay, ease:'Cubic.easeOut',
    });
    const w = painting.scaleX, h = painting.scaleY;
    move(button,{alpha:0,y:fast?1070:1110},150);
    move(glint,{alpha:0},110);
    move(title,{alpha:0,y:fast?124:74},190);
    move(trim,{alpha:0},140);
    move(painting,{scaleX:w*(fast?1:1.09),scaleY:h*(fast?1:1.09)},520);
    if (!fast) {
      const burst = glow(437,589,0xffcb76,90,90);
      move(burst,{displayWidth:880,displayHeight:880,alpha:0},460);
    }
    enter(fast);
    s.tweens.add({targets:root,alpha:0,duration:fast?175:385,delay:fast?0:45,ease:'Sine.easeInOut'});
    s.time.delayedCall(fast?190:720,()=>{
      stop(); stopAir(); s.events.off('shutdown',stop); shield.destroy(); root.destroy();
    });
  });
}

// Fade the landscape into the text column once per texture, including Canvas fallback.
export function landscape(s, index) {
  const key='storm-land-'+index;
  if(!s.textures.exists(key)){
    const tex=s.textures.createCanvas(key,260,126);
    const ctx=tex.context;
    ctx.beginPath();
    ctx.moveTo(18,0);
    ctx.lineTo(260,0);
    ctx.lineTo(260,126);
    ctx.lineTo(18,126);
    ctx.arcTo(0,126,0,108,18);
    ctx.arcTo(0,0,18,0,18);
    ctx.clip();
    ctx.drawImage(s.textures.get('storm-worlds').getSourceImage(),
      index%2*512+4,Math.floor(index/2)*384+38,500,284,0,0,260,126);
    const shade=ctx.createLinearGradient(0,0,260,0);
    shade.addColorStop(0,'#09142600');
    shade.addColorStop(.42,'#09142610');
    shade.addColorStop(.77,'#091426ee');
    shade.addColorStop(1,'#091426');
    ctx.fillStyle=shade;
    ctx.fillRect(0,0,260,126);
    tex.refresh();
  }
  return s.add.image(-199,0,key);
}
