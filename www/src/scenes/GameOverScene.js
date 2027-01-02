// 结算界面：死亡或通关后显示本局数据。通关：下一关 / 再打一次 / 主菜单；失败：复活 / 再来一局 / 主菜单。
// 复活：花金币（每局最多 2 次，价格见 config/economy.js REVIVE），满血 + 清屏冲击波 + 无敌继续这一局。
// 启动参数：{ victory, time, kills, level, gold, stage, reward, hasNext, reviveCost, wallet, onRevive(), onRestart(), onNext(), onMenu() }
import { LEGENDS } from '../config/realms.js';
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { Weekly } from '../systems/weekly.js';
import { openReplay } from './replay-view.js';
import { Sound } from '../systems/sound.js';
import { HEX, CSS } from '../config/palette.js';
import { formatTime } from '../core/math.js';
import { numTotal } from '../core/num.js';
import { STAR_RULES, starText } from '../config/stages.js';
import { MATERIALS } from '../config/endless.js';
import { ENERGY } from '../config/energy.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { shardTex } from '../systems/shard-art.js';
import { runeTex } from '../systems/rune-art.js';
import { runeName, scoreOf, tierOf, elOf } from '../config/runes.js';
import { RES_FRAME } from './SkillBar.js';
import { fit, toast } from './hub-kit.js';
import { Book, BOOK_MAX } from '../systems/book.js';
import { CALAMITY } from '../config/calamity.js';
import { touchPad } from './touch-pad.js';
import { lootOn, best } from '../systems/loot-plan.js';
import { bestBox } from './loot-view.js';

const ADD = Phaser.BlendModes.ADD;

export class GameOverScene extends Phaser.Scene {
  constructor() {
    super('GameOver');
  }

  create(data) {
    this.endlessButton = this.bookButton = null; // 场景重开复用实例
    this.quizInfo = this.bestLine = this.whyLine = this.lootBox = this.tierLine = null;
    if (data.quiz) { this.quizPage(data); return; }
    const cx = GAME_WIDTH / 2;
    Sound.play(data.victory ? 'victory' : 'defeat');
    const accent = data.victory ? HEX.uiAccent : HEX.hp;
    const accentCss = data.victory ? CSS.uiAccent : CSS.hp;

    const backdrop = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.86).setOrigin(0, 0).setAlpha(0);
    this.tweens.add({ targets: backdrop, alpha: 1, duration: 300 });

    const wt = data.reward && data.reward.daily && data.reward.daily.title;
    const rl = data.reward && data.reward.realm; // 秘境（ES-REALM-01）：掉了哪件、目标还差几次
    const notes = [rl && (rl.legend ? `「${LEGENDS[rl.legend].name}」：${LEGENDS[rl.legend].short}` : `想要的「${LEGENDS[rl.aim].name}」没掉，再打赢 ${rl.left} 次${rl.left > 1 ? '内' : ''}必得`), data.legend, data.why, data.best, wt && `拿到称号「${wt}」：在「每周风暴」里戴上`, data.reward && data.reward.night && `拿到称号「${data.reward.night}」：开噩梦 3 时能戴上`].filter(Boolean), up = notes.length > 1 ? 30 : 0; // 战后一句话（T-129 试验）：两行时标题往上让一让
    this.add.image(cx, 380 - up, 'glow').setTint(accent).setBlendMode(ADD).setScale(4, 1.6).setAlpha(0.16);
    this.add.text(cx, 380 - up, data.victory ? '通 关 ！' : '你 倒 下 了', {
      fontFamily: FONT, fontSize: '66px', fontStyle: 'bold', color: accentCss,
    }).setOrigin(0.5).setPadding(30).setShadow(0, 0, accentCss, 24, false, true);
    if (data.stage) {
      this.add.text(cx, data.victory && data.reward && data.reward.stars ? 310 : 300 - up, data.stage.realm ? `秘境 · ${data.stage.title}` : data.stage.solo ? `无尽挑战 · 最佳 ${formatTime(data.soloBest ?? ((data.reward && data.reward.best) || 0))}` : data.weekBest ? `每周风暴 · 本周最佳 ${Weekly.text(data.weekBest)}` : data.stage.daily ? `每日挑战 · 第 ${data.stage.n} 关 · 今日最佳 ${formatTime(data.dailyBest || 0)}` : `第 ${data.stage.n} 关 · ${data.stage.title}`, {
        fontFamily: FONT, fontSize: '28px', color: CSS.uiDim,
      }).setOrigin(0.5);
    }

    // 3 星评价（ES-STAR-01）：通关时在关卡名上面显示星数和每颗星的条件
    if (data.victory && data.reward && data.reward.stars) {
      const st = data.reward.stars;
      this.starLine = this.add.text(cx, 232, starText(st), { fontFamily: FONT, fontSize: '48px', color: CSS.gold }).setOrigin(0.5).setShadow(0, 0, CSS.gold, 12, false, true);
      const conds = STAR_RULES.map((r, i) => `${r.name}${i < st ? ' ✓' : ' ✗'}`).join('　');
      this.add.text(cx, 272, conds + (data.reward.starsNew ? '　· 新纪录' : ''), { fontFamily: FONT, fontSize: '21px', color: CSS.uiDim }).setOrigin(0.5);
    }

    // 战后一句话（T-129 试验）：没有数得准的就不写，不留空行
    notes.forEach((str, i) => {
      const t = this.add.text(cx, 434 - (notes.length - 1 - i) * 28, str, { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: str === data.why ? '#ffb7a8' : '#ffe2a0' }).setOrigin(0.5);
      fit(t, 660);
      if (str === data.why) this.whyLine = t; else this.bestLine = t;
    });

    // 数据面板
    const panelY = 610;
    this.add.rectangle(cx, panelY, 560, 320, HEX.uiPanel, 0.92).setStrokeStyle(2, HEX.uiBorder, 1);
    const rw = data.reward;
    // T-050：无尽待领的定时金币已经记在 run.gold 里但还没进钱包 → 「本局金币」只算已入钱包的那部分，待领单列一行，复活只能用钱包
    const en = data.report && data.report.endless;
    const pend = en && !data.trial && !data.victory ? en.pendGold || 0 : 0;
    const stats = [
      ['存活时间', formatTime(data.time)],
      ['击杀数量', String(data.kills)],
      ['达到等级', String(data.level)],
      data.trial ? ['训练场', '试用不计奖励'] : rw && rw.daily ? ['本局金币', `+${(data.gold || 0) + rw.total}${rw.daily.first ? `（每日首通 ${rw.clear}）` : rw.daily.week ? '' : data.victory ? '（今日奖励已领）' : ''}`] : ['本局金币', rw && rw.clear
        ? `+${(data.gold || 0) + rw.total}（通关 ${rw.clear}${rw.first ? ' 首通×2' : ''}${rw.calamity ? ` 灾变+${Math.round(rw.calamity * CALAMITY.goldPerPoint * 100)}%` : ''}）${rw.cores ? `　晶核 +${rw.cores}` : ''}`
        : `+${(data.gold || 0) - pend}　钱包 ${data.wallet ?? 0}`],
    ];
    this.statTexts = {};
    const loot = this.lootRow(data);
    const rune = loot && loot.rune;
    const hunt = loot && loot.hunt; // 定向刷核心（T-125 试验）
    const step = rune && hunt ? 45 : rune || hunt ? 53 : loot ? 60 : 70, first = rune && hunt ? 3 : rune || hunt ? 2.5 : loot ? 2 : 1.5; // 多了碎片、核心：行距收一点，面板大小不变
    stats.forEach(([k, v], i) => {
      const y = panelY - step * first + i * step;
      const kt = this.add.text(cx - 220, y, k, { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim }).setOrigin(0, 0.5);
      const vt = this.add.text(cx + 220, y, v, {
        fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.uiText,
      }).setOrigin(1, 0.5);
      const maxW = 440 - kt.width - 28; // 标签和数字之间至少留 28（长数字整体缩小）
      if (vt.width > maxW) vt.setScale(maxW / vt.width);
      this.statTexts[k] = vt;
    });
    if (loot) {
      const y = panelY + step * (stats.length - first), row = this.add.container(0, y);
      const kt = this.add.text(cx - 220, 0, '元素碎片', { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim }).setOrigin(0, 0.5);
      row.add(kt);
      const parts = loot.got.flatMap(([el, n]) => [
        this.add.image(0, 0, shardTex(this, el)).setDisplaySize(38, 38).setOrigin(0, 0.5),
        this.add.text(0, 0, `+${n}`, { fontFamily: FONT, fontSize: '32px', fontStyle: 'bold', color: (ELEMENTS[el] || MAIN_ELEMENTS[el]).text || CSS.uiText }).setOrigin(0, 0.5),
      ]);
      if (loot.note) parts.push(this.add.text(0, 0, loot.note, { fontFamily: FONT, fontSize: '22px', color: loot.got.length ? CSS.gold : CSS.uiText }).setOrigin(0, 0.5));
      const w = parts.reduce((sum, o) => sum + o.displayWidth + 8, -8), maxW = 440 - kt.width - 28, k = Math.min(1, maxW / w);
      const box = this.add.container(cx + 220 - w * k, 0, parts).setScale(k);
      let x = 0;
      for (const o of parts) { o.setX(x); x += o.displayWidth + 8; }
      row.add(box);
    }
    // 元素核心（ES-RUNE-01）：图标 + 档位和元素 + 评分；背包满了 / 按玩家的规则分解了要写明
    const coreRow = (label, r, k, tail) => {
      const y = panelY + step * (stats.length + k - first), color = tierOf(r).color;
      const kt = this.add.text(cx - 220, y, label, { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim }).setOrigin(0, 0.5);
      const t = this.add.text(cx + 220, y, `${runeName(r)}　${tail || `${scoreOf(r)} 分`}`, { fontFamily: FONT, fontSize: '27px', fontStyle: 'bold', color: '#' + color.toString(16).padStart(6, '0') }).setOrigin(1, 0.5);
      const room = 440 - kt.width - 62;
      if (t.width > room) t.setScale(room / t.width);
      const img = this.add.image(cx + 220 - t.displayWidth - 30, y, runeTex(this, r.el, r.q)).setDisplaySize(54, 54);
      this.tweens.add({ targets: img, scale: { from: img.scale * 1.7, to: img.scale }, duration: 420, ease: 'Back.easeOut' });
    };
    const tail = (x) => (x.wait ? '背包满，待领取' : x.cut || x.scrap ? '已自动分解' : '');
    if (rune) coreRow('元素核心', rune, 1, tail(loot));
    if (hunt && hunt.rune) coreRow('定向', hunt.rune, rune ? 2 : 1, tail(hunt));
    else if (hunt) {
      const y = panelY + step * (stats.length + (rune ? 2 : 1) - first);
      this.add.text(cx - 220, y, '定向', { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim }).setOrigin(0, 0.5);
      this.add.text(cx + 220, y, `${elOf(hunt.el).name}核心没掉，再赢 ${hunt.left} 次${hunt.left > 1 ? '内' : ''}必得`, { fontFamily: FONT, fontSize: '25px', color: CSS.uiText }).setOrigin(1, 0.5);
    }
    this.lootInfo = loot; // 测试脚本读取

    // 通关解锁了新主武器
    if (rw && rw.unlocks && rw.unlocks.length) {
      this.unlockText = fit(this.add.text(cx, panelY + 190, `解锁起始元素：${rw.unlocks.join('、')}（主界面「技能」里换）`, {
        fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.uiAccent,
      }).setOrigin(0.5).setPadding(10).setShadow(0, 0, CSS.uiAccent, 10, false, true), 640); // 测试脚本读取
    }
    // T-014 无尽待领（定时金币 / 材料 / 首次奖励）：离开本页（不再复活）时入账，复活则接着累计
    // T-050：单独一行写清「待领」和入账时机、不能用于复活；首次奖励有名字时点这一行展开
    // 第一行：图标 + 数量（金币用金币图，材料用 Codex resources-01 图标；风暴之心写全名）；第二行：入账时机 / 首次奖励
    // endlessSummary：两行的纯文字（测试和无图标时用）
    this.endlessFirsts = null;
    this.endlessRow = null;
    if (en && !data.trial && !data.victory) {
      const mat = en.mat || {};
      const keys = Object.keys(MATERIALS).filter((m) => mat[m]);
      const label = (m) => (m === 'heart' ? MATERIALS[m].name : MATERIALS[m].short);
      const got = [`金币 +${pend}`, ...keys.map((m) => `${label(m)} +${mat[m]}`)];
      const firsts = en.firsts && en.firsts.length ? `　·　首次奖励 ${en.firsts.length} 项（点开）` : '';
      const tail = `离开本页时入账，不能用于本局复活${firsts}`;
      this.endlessSummary = `无尽待领　${got.join(' · ')}\n${tail}`;
      const icons = this.textures.exists('hud-resources');
      const row = this.add.container(cx, panelY + 190);
      const parts = [this.add.text(0, 0, '无尽待领', { fontFamily: FONT, fontSize: '23px', color: CSS.gold }).setOrigin(0, 0.5)];
      const item = (tex, frame, text) => {
        if (icons || tex === 'coin') parts.push(this.add.image(0, 0, tex, frame).setDisplaySize(32, 32));
        parts.push(this.add.text(0, 0, text, { fontFamily: FONT, fontSize: '23px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0, 0.5));
      };
      item('coin', undefined, `+${pend}`);
      for (const m of keys) item('hud-resources', RES_FRAME[m], `${icons && m !== 'heart' ? '' : label(m) + ' '}+${mat[m]}`);
      let x = 0;
      parts.forEach((o, i) => { const w = o.type === 'Image' ? 32 : o.width; o.setX(x + (o.type === 'Image' ? 16 : 0)); x += w + (i === 0 ? 18 : o.type === 'Image' ? 6 : 16); });
      x -= 16;
      for (const o of parts) o.x -= x / 2;
      row.add(parts);
      if (x > 680) row.setScale(680 / x); // 数字很大时整行缩小，不折行
      this.endlessRow = row;
      this.endlessLine = this.add.text(cx, panelY + 214, tail, { fontFamily: FONT, fontSize: '21px', color: CSS.gold, align: 'center' }).setOrigin(0.5, 0);
      if (this.endlessLine.width > 680) this.endlessLine.setScale(680 / this.endlessLine.width);
      if (firsts) {
        this.endlessLine.setInteractive({ useHandCursor: true });
        this.endlessLine.on('pointerup', () => this.toggleFirsts(en.firsts));
      }
    } else { this.endlessLine = null; this.endlessSummary = null; }
    // 到了第几档、下一档要什么（ES-LOOT-01 试验，T-145）：没配奖励的档不写
    const nt = this.endlessLine && lootOn() ? en.next : null;
    if (nt && nt.text) {
      this.tierLine = this.add.text(cx, panelY + 260, `${nt.k > 1 ? `到了 ${nt.at - nt.every} 分钟档 · ` : ''}再坚持 ${formatTime(nt.left)} 到 ${nt.at} 分钟：${nt.text}`, { fontFamily: FONT, fontSize: '20px', color: '#c9d6ee' }).setOrigin(0.5);
      fit(this.tierLine, 680);
    }
    // T-013：扣过能量的主线局战败，离开本页（不再复活）时返还
    const er = data.energyRefund;
    const erText = er == null ? null
      : er >= ENERGY.refund ? `离开本页时返还元素能量 +${er}（复活则不返）`
        : er > 0 ? `离开本页时返还元素能量 +${er}（上限 ${ENERGY.max}，复活则不返）`
          : `元素能量已满（上限 ${ENERGY.max}），本局不再返还`;
    this.energyLine = !this.endlessLine && erText
      ? this.add.text(cx, panelY + 196, erText, { fontFamily: FONT, fontSize: '22px', color: '#8fe6ff' }).setOrigin(0.5)
      : null;
    const openedAt = this.time.now;
    // 复活按钮（金色，最显眼）：金币不够时变灰
    let y0 = this.endlessLine ? 944 : 880; // 无尽待领两行：按钮整体下移
    if (data.reviveCost !== null && data.reviveCost !== undefined && data.onRevive) {
      const can = (data.wallet ?? 0) >= data.reviveCost;
      const rb = this.add.container(cx, y0);
      const rg = this.add.image(0, 0, 'glow').setTint(HEX.gold).setBlendMode(ADD).setScale(3.4, 1.2).setAlpha(can ? 0.28 : 0.06);
      const rbg = this.add.rectangle(0, 0, 440, 110, HEX.uiPanel2, 1).setStrokeStyle(3, can ? HEX.gold : HEX.uiBorder, 1);
      const coin = this.add.image(-150, 0, 'coin').setScale(1.4).setAlpha(can ? 1 : 0.4);
      const rl = this.add.text(20, 0, `复活  ${data.reviveCost}`, {
        fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: can ? CSS.gold : CSS.uiDim,
      }).setOrigin(0.5).setPadding(16);
      if (can) rl.setShadow(0, 0, CSS.gold, 12, false, true);
      rb.add([rg, rbg, coin, rl]);
      // 钱包和复活花费分开写；钱包不够但加上待领够的，说明待领不能用
      const wallet = data.wallet ?? 0;
      const note = can ? `钱包 ${wallet} → 复活后 ${wallet - data.reviveCost}`
        : pend > 0 && wallet + pend >= data.reviveCost ? `金币不足：钱包 ${wallet}（待领 ${pend} 离开本页才入账，不能用于复活）` : `金币不足：钱包 ${wallet}`;
      this.reviveNote = this.add.text(0, 72, note, { fontFamily: FONT, fontSize: '21px', color: can ? CSS.uiDim : '#ffb38a' }).setOrigin(0.5);
      if (this.reviveNote.width > 660) this.reviveNote.setScale(660 / this.reviveNote.width);
      rb.add(this.reviveNote);
      rb.setSize(440, 110).setInteractive({ useHandCursor: can });
      let ra = false;
      rb.on('pointerdown', () => { if (can) { ra = true; rb.setScale(0.97); } });
      rb.on('pointerout', () => { ra = false; rb.setScale(1); });
      rb.on('pointerup', () => {
        rb.setScale(1);
        if (!ra || this.time.now - openedAt < 400) return;
        ra = false;
        data.onRevive();
      });
      this.reviveBtn = rb;
      y0 += 150;
    }

    // 按钮：描边胶囊 + 内发光
    const btn = this.add.container(cx, y0);
    const glow = this.add.image(0, 0, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.2, 1.1).setAlpha(0.18);
    const bg = this.add.rectangle(0, 0, 400, 104, HEX.uiPanel2, 1).setStrokeStyle(3, HEX.uiAccent, 1);
    const label = this.add.text(0, 0, data.victory && data.hasNext ? '下一关' : '再来一局', {
      fontFamily: FONT, fontSize: '38px', fontStyle: 'bold', color: CSS.uiAccent,
    }).setOrigin(0.5).setPadding(18).setShadow(0, 0, CSS.uiAccent, 12, false, true);
    btn.add([glow, bg, label]);
    btn.setSize(400, 104).setInteractive({ useHandCursor: true });
    this.tweens.add({ targets: glow, alpha: 0.32, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    let armed = false;
    btn.on('pointerdown', () => { armed = true; btn.setScale(0.97); });
    btn.on('pointerout', () => { armed = false; btn.setScale(1); });
    btn.on('pointerup', () => {
      btn.setScale(1);
      if (!armed || this.time.now - openedAt < 400) return;
      armed = false;
      if (data.victory && data.hasNext && data.onNext) data.onNext();
      else data.onRestart();
    });

    // 本局战报（右上角）：技能输出、反应、受到的伤害、形态数据（设计指导 §4："回路先手击中近敌 12 次"这类可核查的数字）
    this.replayView = this.replayButton = null; // 场景重开复用实例
    if (data.report) {
      const rb2 = this.add.text(GAME_WIDTH - 24, 40, '本局战报 ›', {
        fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.uiAccent,
        backgroundColor: CSS.void, padding: { x: 16, y: 8 },
      }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
      rb2.on('pointerup', () => { if (this.time.now - openedAt >= 400) this.openReport(data.report); });
      touchPad(rb2, 16, data.replay ? 32 : 24, data.replay ? 4 : 24); // 下面还有「复盘」时往上让
      this.reportButton = rb2;
      if (data.replay) { // 复盘（ES-REPLAY-01 试验）：战报下面
        const vb = this.add.text(GAME_WIDTH - 24, 96, '复盘 ›', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.gold, backgroundColor: CSS.void, padding: { x: 16, y: 8 } }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
        vb.on('pointerup', () => { if (this.time.now - openedAt >= 400 && !this.replayView) openReplay(this, data.replay); });
        touchPad(vb, 16, 4, 32);
        this.replayButton = vb;
      }
    }

    // 收藏构筑（ES-BOOK-01 试验，左上角）：记下来以后在 图鉴 → 收藏 里选一套，下一局打 ★
    if (data.book) {
      const bb = this.add.text(24, 40, '☆ 收藏这套', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.gold, backgroundColor: CSS.void, padding: { x: 16, y: 8 } }).setInteractive({ useHandCursor: true });
      touchPad(bb, 16, 24);
      bb.on('pointerup', () => {
        if (this.time.now - openedAt < 400) return;
        const r = Book.add(data.book);
        Sound.play('pick');
        if (r !== 'full') bb.setText('★ 已收藏').disableInteractive();
        toast(this, r === 'full' ? `收藏满了（${BOOK_MAX} 套），先去图鉴「收藏」里删一套` : r === 'same' ? '这一套之前收藏过' : '记下了：图鉴「收藏」里点它，下一局有提示', 140);
      });
      this.bookButton = bb;
    }

    // 次要按钮：通关时"再打一次"，以及"主菜单"（选关、换主武器）
    let y2 = y0 + 125;
    if (data.victory && data.onEndless) {
      this.endlessButton = this.smallButton(cx, y2, '无尽模式 · 继续坚持', () => data.onEndless(), openedAt, '技能和遗物都带着，名额变多'); // ES-MODE-01；第二行写清带走什么（大纲第 13 章）
      y2 += 96;
    }
    if (data.victory && data.hasNext) {
      this.smallButton(cx, y2, '再打一次', () => data.onRestart(), openedAt);
      y2 += 96;
    }
    if (data.onMenu) this.smallButton(cx, y2, '主菜单', () => data.onMenu(), openedAt);

    // 战后只看一枚（ES-LOOT-01 试验，T-141）：核心早就入账了，这里只是拿出来看。通关后接着打无尽，再结算时不重复弹
    const won = data.victory && !data.trial && lootOn() ? data.reward && data.reward.loot : null, top1 = won && !won.shown ? best(won) : null;
    if (top1) {
      won.shown = true;
      this.time.delayedCall(700, () => { this.lootBox = bestBox(this, top1, { onClose: () => { this.lootBox = null; } }); });
    }
  }

  // 试炼题（ES-QUIZ-01）：过没过、为什么、最快用时，再来一次
  quizPage(data) {
    const q = data.quiz, cx = GAME_WIDTH / 2, openedAt = this.time.now, one = (y, str, size, color, bold) => { const t = this.add.text(cx, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color, align: 'center', lineSpacing: 8 }).setOrigin(0.5).setWordWrapWidth(620, true); return t; };
    this.quizInfo = q; // 测试脚本读取
    Sound.play(q.won ? 'victory' : 'defeat');
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.86).setOrigin(0, 0).setInteractive();
    one(330, `试炼 · ${q.name}`, 28, CSS.uiDim);
    one(410, q.won ? '过 了 ！' : '没 过', 66, q.won ? CSS.uiAccent : CSS.hp, true).setPadding(24);
    one(520, q.line, 27, CSS.uiText, true);
    if (data.why) this.whyLine = one(600, data.why, 23, '#ffb7a8', true);
    one(690, q.won ? (q.record ? '新纪录' : `最快 ${q.best} 秒`) : q.tip || q.how, 24, q.won ? CSS.gold : '#cfe0ff');
    this.smallButton(cx, 850, '再来一次', () => data.onRestart(), openedAt);
    this.smallButton(cx, 950, '返回主界面', () => data.onMenu(), openedAt);
  }

  // 碎片这一行写什么（ES-FARM-01）：通关写拿到多少；没通关写带不走、免费次数还在；没有碎片的模式不写
  lootRow(data) {
    if (data.trial) return null;
    const won = data.reward && data.reward.loot, L = data.loot;
    if (won && won.won) {
      const got = Object.entries(won.got).filter(([, n]) => n > 0);
      return { got, note: won.why === 'realm' ? '秘境只掉核心' : won.why === 'none' ? '能量不够，这一局不掉' : won.mul > 1 ? `今日免费 ×${won.mul}` : '', rune: won.rune || null, wait: !!won.wait, cut: won.scrap, hunt: won.hunt || null };
    }
    if (data.victory || !L || L.done || !L.mul) return null;
    return { got: [], note: L.why === 'free' ? '通关才能带走，今天的免费还在' : '通关才能带走' };
  }

  // T-050：首次奖励名字（无尽待领那一行点开 / 再点收起）
  toggleFirsts(names) {
    if (this.endlessFirsts) { this.endlessFirsts.destroy(); this.endlessFirsts = null; return; }
    const cx = GAME_WIDTH / 2;
    const y = this.endlessRow ? this.endlessRow.y - 24 : this.endlessLine.y - 16;
    const c = this.add.container(0, 0).setDepth(20);
    const t = this.add.text(cx, y, `首次奖励（离开本页时一起入账）\n${names.join('\n')}`, { fontFamily: FONT, fontSize: '22px', color: CSS.uiText, align: 'center', lineSpacing: 6 }).setOrigin(0.5, 1);
    const bg = this.add.rectangle(cx, y + 8, Math.min(680, t.width + 48), t.height + 32, HEX.uiPanel2, 0.98).setOrigin(0.5, 1).setStrokeStyle(2, HEX.gold, 0.8).setInteractive();
    bg.on('pointerup', () => this.toggleFirsts(names));
    c.add([bg, t]);
    this.endlessFirsts = c;
  }

  /**
   * 本局战报浮层：点任意处关闭。
   * @module M07
   * @feature ES-BAL-02.b
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 只显示 GameScene.battleReport() 给的数字，不自己计算倍率；数字都来自记账（systems/ledger.js），不写死
   * @depends M04/Ledger.summary, M03/formStats
   * @verify tools/test/check-ledger.mjs（report）
   * @evidence pending
   * @completed pending
   */
  openReport(r) {
    const cx = GAME_WIDTH / 2;
    const layer = [];
    const shade = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.95).setOrigin(0, 0).setInteractive();
    layer.push(shade);
    const k = numTotal; // 伤害合计也按显示的数写（ES-NUM-02）
    const lines = [];
    lines.push(['本局战报', 'title']);
    if (r.resumed) lines.push(['（继续上一局：只统计恢复之后的部分）', 'dim']);
    lines.push([`总有效伤害 ${k(r.total)}　溢出 ${k(r.overkill)}　击杀 ${r.kills}`, 'head']);
    lines.push(['技能输出（有效伤害 · 占比 · 击杀）', 'sub']);
    for (const row of r.rows.slice(0, 8)) {
      lines.push([`${row.name}　${k(row.eff)} · ${Math.round(row.share * 100)}% · ${row.kills}${row.over > row.eff * 0.3 ? `　溢出 ${k(row.over)}` : ''}`, 'row']);
    }
    const reacts = Object.entries(r.reactions).sort((a, b) => b[1] - a[1]);
    if (reacts.length) {
      lines.push(['元素反应', 'sub']);
      lines.push([reacts.slice(0, 8).map(([n, c]) => `${n} ${c}`).join('　'), 'row']);
    }
    lines.push(['受到的伤害', 'sub']);
    lines.push([`碰撞 ${k(r.taken.contact)}　弹幕 ${k(r.taken.shot)}　Boss 技能 ${k(r.taken.skill)}${r.taken.other ? `　其他 ${k(r.taken.other)}` : ''}（${r.taken.hits} 次）`, 'row']);
    if (r.forms.length) {
      lines.push(['技能和主动', 'sub']);
      for (const f of r.forms) lines.push([f, 'row']);
    }
    /**
     * 构筑分析（设计指导 v2 §19 特色 5）：每分钟伤害、最高连锁、共鸣阶数、遗物贡献、构筑路径（最后 14 步）。
     * 「新发现组合」等图鉴（ES-CODEX-01）、「历史构筑收藏」等存档字段做好以后再加。内容超出屏幕时整体缩小。
     * @module M07
     * @feature ES-REPORT-02
     * @owner Claude（主要开发者，直接推 main）
     * @status REVIEW
     * @contract 只显示 battleReport() 给的数据；每分钟伤害来自记账 perMin，构筑路径来自 UpgradeSystem.history
     * @depends M04/Ledger.perMin, M13/events.bestChain, M12/relics.summary, M03/resonance, M02/history
     * @verify tools/test/check-build.mjs（report）
     * @evidence pending
     * @completed pending
     */
    lines.push(['构筑分析', 'sub']);
    if (r.perMin && r.perMin.length) lines.push([`每分钟伤害　${r.perMin.map(k).join(' · ')}`, 'row']);
    if (r.character && r.character.text) lines.push([`角色 ${r.character.name}　${r.character.text}`, 'row']);
    lines.push([`最高连锁击杀 ${r.bestChain || 0}${r.resonanceText ? `　${r.resonanceText}` : ''}`, 'row']);
    if (r.relics && r.relics.length) {
      lines.push([`遗物　${r.relics.map((x) => `${x.name}${x.triggers ? `（触发 ${x.triggers}）` : x.bonus ? `（+${Math.round(x.bonus * 100)}%）` : ''}`).join(' · ')}`, 'row']);
    }
    if (r.path && r.path.length) {
      const fmt = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      const steps = r.path.filter((p) => p.kind !== 'skip' && p.kind !== 'heal');
      const shown = steps.length > 14 ? steps.slice(-14) : steps;
      lines.push([`构筑路径${steps.length > 14 ? `（最后 14 步，共 ${steps.length}）` : ''}　${shown.map((p) => `${fmt(p.t)} ${p.name}`).join(' → ')}`, 'dim']);
    }
    if (r.discoveries && r.discoveries.length) lines.push([`新发现　${r.discoveries.slice(0, 10).join(' · ')}${r.discoveries.length > 10 ? ` 等 ${r.discoveries.length} 项` : ''}`, 'row']);
    if (r.research && r.research.length) {
      const name = (el) => ({ fire: '火', water: '水', wind: '风', thunder: '电', ice: '冰', poison: '毒', earth: '土', light: '光', void: '暗' })[el] || el;
      const rs = [...r.research].sort((a, b) => b.gain - a.gain).slice(0, 5);
      lines.push([`元素研究　${rs.map((x) => `${name(x.el)} +${k(x.gain)}${x.to > x.from ? `（Lv${x.from}→${x.to}）` : ''}`).join(' · ')}`, 'row']);
      const un = r.research.flatMap((x) => x.unlocks);
      if (un.length) lines.push([`研究解锁　${un.join(' · ')}`, 'head']);
    }
    if (r.endless) {
      const e = r.endless;
      lines.push([`无尽模式　坚持 ${Math.floor(e.time / 60)}:${String(e.time % 60).padStart(2, '0')} · 宝箱 ${e.chests}${e.shifts ? ` · 顶住 ${e.shifts} 考` : ''}`, 'head']);
      // T-014：定时金币 / 材料 / 首次奖励在离开本页（不再复活）时入账
      const mat = e.mat || {};
      const got = [`定时金币 +${e.pendGold ?? e.gold}`, ...Object.keys(MATERIALS).filter((m) => mat[m]).map((m) => `${MATERIALS[m].name} +${mat[m]}`)];
      lines.push([`无尽收获　${got.join(' · ')}（离开结算页时入账）`, 'row']);
      if (e.firsts && e.firsts.length) lines.push([`首次达成　${e.firsts.join('、')}`, 'row']);
    }
    if (r.perf) {
      const p = r.perf;
      lines.push([`性能（测试版）　帧 P95 ${p.frameP95}ms · 逻辑 P95 ${p.logicP95}ms（最大 ${p.logicMax}）· 卡顿 ${p.spikes} 次 · 同屏最多 ${p.peakEnemies} 只 · 反应预算截断 ${p.reactionSkipped} · 对象池丢弃 ${p.drops}`, 'dim']);
      if (p.picks && p.picks.n) lines.push([`选卡（测试版）　升级选了 ${p.picks.n} 次 · 弹出来 ${p.picks.pops} 次 · 一共停了 ${Math.round(p.picks.ms / 1000)} 秒`, 'dim']);
    }
    const box = this.add.container(0, 0);
    layer.push(box);
    let y = 120;
    const style = {
      title: { fontSize: '40px', fontStyle: 'bold', color: CSS.uiAccent },
      head: { fontSize: '26px', fontStyle: 'bold', color: CSS.uiText },
      sub: { fontSize: '24px', fontStyle: 'bold', color: CSS.gold },
      row: { fontSize: '24px', color: CSS.uiText },
      dim: { fontSize: '20px', color: CSS.uiDim },
    };
    for (const [text, kind] of lines) {
      if (kind === 'sub') y += 14;
      const t = this.add.text(kind === 'title' ? cx : 40, y, text, {
        fontFamily: FONT, ...style[kind], wordWrap: { width: GAME_WIDTH - 80, useAdvancedWrap: true }, lineSpacing: 4,
      }).setOrigin(kind === 'title' ? 0.5 : 0, 0);
      box.add(t);
      y += t.height + 10;
    }
    // 内容太长：整体按比例缩小放得下（从顶部居中缩）
    const room = GAME_HEIGHT - 110;
    if (y > room) {
      const s = room / y;
      box.setScale(s).setX((GAME_WIDTH * (1 - s)) / 2);
      y = room;
    }
    this.reportScale = box.scaleX;
    layer.push(this.add.text(cx, Math.min(GAME_HEIGHT - 50, y + 30), '点任意处返回', { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim }).setOrigin(0.5));
    this.reportLines = lines.map((l) => l[0]);
    shade.on('pointerup', () => layer.forEach((o) => o.destroy()));
  }

  smallButton(x, y, text, fn, openedAt, sub = '') {
    const b2 = this.add.container(x, y);
    const bg2 = this.add.rectangle(0, 0, 320, 76, HEX.uiPanel, 0.9).setStrokeStyle(2, HEX.uiBorder, 1);
    const l2 = this.add.text(0, 0, text, { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim }).setOrigin(0.5);
    b2.add([bg2, l2]);
    if (sub) { l2.setY(-13).setFontSize(26); b2.add(this.add.text(0, 20, sub, { fontFamily: FONT, fontSize: '19px', color: CSS.uiDim }).setOrigin(0.5)); }
    b2.setSize(340, 84).setInteractive({ useHandCursor: true });
    let armed2 = false;
    b2.on('pointerover', () => bg2.setStrokeStyle(2, HEX.uiAccent, 1));
    b2.on('pointerdown', () => { armed2 = true; b2.setScale(0.97); });
    b2.on('pointerout', () => { armed2 = false; b2.setScale(1); bg2.setStrokeStyle(2, HEX.uiBorder, 1); });
    b2.on('pointerup', () => {
      b2.setScale(1);
      if (!armed2 || this.time.now - openedAt < 400) return;
      armed2 = false;
      fn();
    });
    return b2;
  }
}
