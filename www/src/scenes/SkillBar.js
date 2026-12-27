// 战斗底栏（T-024A，Codex docs/art/hud-v2.md 坐标 + docs/art/hud-v3/README.md 分层）：主线单行四格、无尽双行八格。
// 替换左上旧技能排（HudScene OLD_SKILL_ROW 关掉，代码保留）。只展示，不接点击；数据全部来自运行时：
//   upgrades.capStatus()（模式 / 在场 / 累计 / 专精 / 是否累计满）、weapons.starter、持有顺序、等级、觉醒、专精、融合配方。
// 每格从后到前：base.svg → 元素图（图集一格 / 火焰旋风原画 / 双元素对半拼）→ frame → 角标 → 等级数字。
// 起始技能：frame-starter（圆形暗底代替方形 base），觉醒后 badge-awaken-1 / 2；不显示等级。
// 空格：能学 → slot-empty（加号）；累计元素已满 → slot-locked（暗锁）。
// 只在签名变化时重画（模式、起始、容量、累计、专精类型、融合配方、觉醒、等级都在签名里），静态底板预先画好、对象复用。
import { FONT } from '../config/game.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { FUSION_ATLAS, FUSION_SOLO_ART, FUSION_ART_FRAME } from '../config/fusion-art.js';

// 图集格序（tools/art/hud_assets.py）：0 火 1 水 2 冰 / 3 电 4 风 5 土 / 6 毒 7 光 8 暗
export const RES_FRAME = { essence: 0, crystal: 1, heart: 2, cores: 3 }; // assets/hud/resources.png（Codex resources-01，tools/art/hud_assets.py）
export const HUD_ELEMENT_FRAME = { fire: 0, water: 1, ice: 2, thunder: 3, wind: 4, earth: 5, poison: 6, light: 7, void: 8 };
// 有独立原画的融合（配方键 = 元素按字母排序用 + 连接，和 fusions.js 的 key 一样）：火焰旋风独立图优先，
// 其余 35 种查 T-031 融合图集；都没有才用两个元素图对半拼（占位）
export const HUD_FUSION_ART = FUSION_SOLO_ART;

const SVG_KEYS = ['base', 'frame-normal', 'frame-max', 'frame-fusion', 'frame-special', 'frame-active', 'frame-starter', 'slot-empty', 'slot-locked',
  // T-099 等级色外框（tools/art/level_frames.py 生成）：frame-lv1～5、起始 frame-starter-lv1～5、融合 / 专精红框
  'frame-lv1', 'frame-lv2', 'frame-lv3', 'frame-lv4', 'frame-lv5', 'frame-starter-lv1', 'frame-starter-lv2', 'frame-starter-lv3', 'frame-starter-lv4', 'frame-starter-lv5',
  'frame-fusion-red', 'frame-special-red', 'frame-active-red'];
const LEVEL_FRAMES = true; // false = 换回 Codex hud-v3 的银 / 金 / 青 / 源元素色框
const lvFrame = (inst) => Math.max(1, Math.min(5, inst.level));
const BADGE_KEYS = ['badge-level', 'badge-gold', 'badge-cyan', 'badge-fusion', 'badge-awaken-1', 'badge-awaken-2'];
// 被动图标（Codex hud-v5，四张；其余被动先用文字）：被动 id → 文件名
export const PASSIVE_ICON = { vitality: 'life', power: 'power', area: 'area', haste: 'haste' };

// T-031：融合图标统一入口（配方 key → 图）：火焰旋风独立原画 → 融合图集对应帧 → 两个元素图各取一半（只回退这一个配方）。
// 返回要放进同一格的图片数组（中心在 0,0，边长 d）
export function fusionIcon(scene, key, els, d) {
  const art = FUSION_SOLO_ART[key];
  if (art && scene.textures.exists(art)) return [scene.add.image(0, 0, art).setDisplaySize(d, d)];
  const f = FUSION_ART_FRAME[key];
  const atlas = scene.textures.exists(FUSION_ATLAS.key) && scene.textures.get(FUSION_ATLAS.key);
  if (f !== undefined && atlas && atlas.has(f)) return [scene.add.image(0, 0, FUSION_ATLAS.key, f).setDisplaySize(d, d)];
  const [a, b] = els;
  const half = (k, x) => scene.add.image(0, 0, 'hud-elements', HUD_ELEMENT_FRAME[k] ?? 0).setDisplaySize(d, d).setCrop(x, 0, 96, 192);
  return [half(a, 0), half(b, 96)];
}

// 这一配方现在用的是哪种图（测试读取）：solo / atlas / split
export function fusionIconKind(scene, key) {
  if (FUSION_SOLO_ART[key] && scene.textures.exists(FUSION_SOLO_ART[key])) return 'solo';
  const f = FUSION_ART_FRAME[key];
  return f !== undefined && scene.textures.exists(FUSION_ATLAS.key) && scene.textures.get(FUSION_ATLAS.key).has(f) ? 'atlas' : 'split';
}

export function loadHudAssets(scene) {
  const L = scene.load;
  L.spritesheet('hud-elements', 'assets/hud/elements.png', { frameWidth: 192, frameHeight: 192 });
  L.image('hud-fusion-fire-wind', 'assets/hud/fusion-fire-wind.png');
  L.spritesheet(FUSION_ATLAS.key, 'assets/hud/fusions.png', { frameWidth: FUSION_ATLAS.cell, frameHeight: FUSION_ATLAS.cell });
  L.spritesheet('hud-resources', 'assets/hud/resources.png', { frameWidth: 128, frameHeight: 128 }); // T-047 资源图标：精华 / 结晶 / 风暴之心 / 晶核（StudyScene RES_FRAME）
  // 框按 2 倍显示尺寸栅格化（无尽副格 60 → 128；起始菱形 112 → 256），角标 64×44
  for (const k of SVG_KEYS) L.svg('hud-' + k, `assets/hud/${k}.svg`, k.startsWith('frame-starter') ? { width: 256, height: 256 } : { width: 128, height: 128 });
  for (const k of BADGE_KEYS) L.svg('hud-' + k, `assets/hud/${k}.svg`, k === 'badge-level' ? { width: 64, height: 64 } : { width: 128, height: 88 });
  // T-024B：v4 顶栏、清场胶囊、主动圆钮、摇杆（docs/art/hud-v4，按约 2 倍显示尺寸栅格化）
  const V4 = { stats: [520, 112], kills: [72, 72], coin: [68, 68], pause: [120, 120], 'xp-track': [1376, 52], 'xp-fill': [1152, 24],
    ...Object.fromEntries(['fire', 'water', 'wind', 'thunder', 'ice', 'poison', 'earth', 'light', 'void', 'cd'].map((k) => ['active-' + k, [252, 252]])), // 主角按钮九色（ES-MAIN-01，后七个由冰蓝那张换色）
    'clear-ready': [300, 152], 'clear-off': [300, 152],
    'stick-base': [328, 328], 'stick-cap': [128, 128] };
  for (const [k, [w, h]] of Object.entries(V4)) L.svg('hud4-' + k, `assets/hud/${k}.svg`, { width: w, height: h });
  for (const f of Object.values(PASSIVE_ICON)) L.svg('hud-passive-' + f, `assets/hud/passive-${f}.svg`, { width: 192, height: 192 });
  // 其他融合配方按源元素换色用的 SVG 原文
  L.text('hud-svg-frame-fusion', 'assets/hud/frame-fusion.svg');
  L.text('hud-svg-badge-fusion', 'assets/hud/badge-fusion.svg');
}

// 两种模式的坐标（逻辑像素 720×1280，hud-v2 §01）
export const BAR_LAYOUT = {
  stage: {
    plate: { x: 40, y: 1170, w: 640, h: 68 }, starter: { x: 132, y: 1204, s: 62 }, slot: 50,
    slots: [[244, 1204], [320, 1204], [396, 1204], [472, 1204]], dividers: [190, 528], count: { x: 598, y: [1190, 1218] },
    active: { x: 628, y: 890 }, clear: { x: 625, y: 1010 }, potion: { x: 674, y: 440 },
  },
  endless: {
    plate: { x: 54, y: 1078, w: 612, h: 156 }, starter: { x: 140, y: 1156, s: 112 }, slot: 60,
    slots: [[250, 1120], [330, 1120], [410, 1120], [490, 1120], [250, 1192], [330, 1192], [410, 1192], [490, 1192]],
    dividers: [198, 542], count: { x: 604, y: [1120, 1192] },
    active: { x: 628, y: 822 }, clear: { x: 625, y: 938 }, potion: { x: 674, y: 440 },
  },
};

// T-024B 安全区：底部被挡超过预留时整组（底板 + 清场 / 主动）上移 dy
export function barLayout(mode, dy = 0) {
  const L = BAR_LAYOUT[mode];
  if (!dy) return L;
  const up = ([x, y]) => [x, y - dy];
  return {
    ...L,
    plate: { ...L.plate, y: L.plate.y - dy }, starter: { ...L.starter, y: L.starter.y - dy }, slots: L.slots.map(up),
    count: { ...L.count, y: L.count.y.map((y) => y - dy) }, active: { ...L.active, y: L.active.y - dy }, clear: { ...L.clear, y: L.clear.y - dy },
  };
}

const LV_MAX_COLOR = '#ff9a2e';
const LV_COLOR = '#fff8eb';
const elKey = (def) => def.element || def.mainElement;
const hex6 = (n) => '#' + n.toString(16).padStart(6, '0');
const mix = (a, b, t) => {
  const ch = (c, s) => (c >> s) & 255;
  const m = (s) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t) << s;
  return m(16) | m(8) | m(0);
};
const elColor = (k) => (ELEMENTS[k] || MAIN_ELEMENTS[k] || { color: 0xb7c4dd }).color;

export class SkillBar {
  constructor(scene) {
    this.scene = scene;
    this.mode = null;
    this.sig = '';
    this.slotState = []; // 上一次每格的内容键（学会 / 融合 / 专精时做一次缩放 / 闪光）
    this.objs = [];      // 当前模式的全部显示对象（模式变化时整批重建）
    this.fusionTex = {}; // 配方键 → 换色后的框 / 角标纹理键（异步生成，好了再重画）
    this.slots = [];     // 测试脚本读取：[{ id, kind, badge, level, el, fusion }]
    this.starterInfo = null;
  }

  get layout() { return barLayout(this.mode || 'stage', this.dy || 0); }

  // 每帧调用：签名没变就什么都不做
  update(gs) {
    if (!gs || !gs.weapons || !gs.upgrades) return;
    const w = gs.weapons;
    const st = gs.upgrades.capStatus();
    const main = w.mainInst; // 主角技能被融合用掉后，左边菱形还是它（ES-MAIN-01）
    const list = [...w.owned.values()].filter((i) => i !== main);
    // 超过主线四格的旧存档（D16 之前最多 6 个，不删技能）也用八格排版显示，不藏技能
    const mode = st.endless || Math.max(list.length, st.slots[1]) > BAR_LAYOUT.stage.slots.length ? 'endless' : 'stage';
    let sig = `${mode}|${w.starter}:${main ? main.level + ':' + main.awaken + ':' + (main.spec ? main.spec.key : '') + ':' + (main.fusion ? main.fusion.key : '') + (main === w.kept ? ':kept' : '') : '-'}|${st.slots}|${st.elements}|${st.specs}|${st.blocked}|`;
    for (const i of list) sig += `${i.id}:${i.level}:${i.spec ? i.spec.key : ''}:${i.fusion ? i.fusion.key || i.fusion.name : ''},`;
    sig += Object.keys(this.fusionTex).filter((k) => this.fusionTex[k].ready).join(',');
    const dy = this.shiftFor ? this.shiftFor(mode) : 0;
    sig += `|dy${dy}`;
    if (sig === this.sig) return;
    this.sig = sig;
    if (mode !== this.mode || dy !== this.dy) {
      this.mode = mode;
      this.dy = dy;
      this.slotState = [];
      this.build();
    }
    this.fill(main, list, st);
  }

  clear() {
    for (const o of this.objs) o.destroy();
    this.objs = [];
  }

  // 静态底板 + 空容器（模式变化时一次）
  build() {
    this.clear();
    const sc = this.scene;
    const L = this.layout;
    const P = L.plate;
    const g = sc.add.graphics();
    this.objs.push(g);
    // 八角切角 12，深蓝 #081326 → #142039 竖向渐变（分四条近似），整体 88%
    const c = 12;
    const oct = [[P.x + c, P.y], [P.x + P.w - c, P.y], [P.x + P.w, P.y + c], [P.x + P.w, P.y + P.h - c], [P.x + P.w - c, P.y + P.h], [P.x + c, P.y + P.h], [P.x, P.y + P.h - c], [P.x, P.y + c]].map(([x, y]) => ({ x, y }));
    g.fillStyle(0x0e1a30, 0.88).fillPoints(oct, true);
    const bands = 6;
    for (let i = 0; i < bands; i++) {
      const y0 = P.y + (P.h * i) / bands, y1 = P.y + (P.h * (i + 1)) / bands;
      const inset = (y) => (y < P.y + c ? c - (y - P.y) : y > P.y + P.h - c ? c - (P.y + P.h - y) : 0);
      const xi = Math.max(inset(y0), inset(y1));
      g.fillStyle(mix(0x081326, 0x142039, i / (bands - 1)), 0.5).fillRect(P.x + xi, y0, P.w - 2 * xi, y1 - y0);
    }
    // 外线暖金 2、内暗线 1
    g.lineStyle(2, 0xeac996, 0.95).strokePoints(oct, true, true);
    const inner = oct.map((p) => ({ x: p.x + Math.sign(P.x + P.w / 2 - p.x) * 3, y: p.y + Math.sign(P.y + P.h / 2 - p.y) * 3 }));
    g.lineStyle(1, 0x040915, 0.9).strokePoints(inner, true, true);
    // 分隔金线（两端淡出）+ 中央小四芒星
    for (const x of L.dividers) {
      const n = 8, top = P.y + 8, bot = P.y + P.h - 8;
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const a = Math.sin(Math.PI * (t0 + t1) / 2) * 0.8;
        g.lineStyle(1.5, 0xeac996, a).lineBetween(x, top + (bot - top) * t0, x, top + (bot - top) * t1);
      }
      const cy = P.y + P.h / 2, r = 5;
      g.fillStyle(0xfff2c4, 0.95).fillPoints([{ x, y: cy - r }, { x: x + 1.6, y: cy - 1.6 }, { x: x + r, y: cy }, { x: x + 1.6, y: cy + 1.6 }, { x, y: cy + r }, { x: x - 1.6, y: cy + 1.6 }, { x: x - r, y: cy }, { x: x - 1.6, y: cy - 1.6 }], true);
    }
    // 计数两行
    const cs = { fontFamily: FONT, fontSize: '19px', fontStyle: 'bold', color: '#b7c4dd' };
    this.countEl = sc.add.text(L.count.x, L.count.y[0], '', cs).setOrigin(0.5).setStroke('#040915', 3);
    this.countSp = sc.add.text(L.count.x, L.count.y[1], '', cs).setOrigin(0.5).setStroke('#040915', 3);
    this.objs.push(this.countEl, this.countSp);
    // 主技容器 + 副格容器
    this.starterBox = sc.add.container(L.starter.x, L.starter.y);
    this.slotBoxes = L.slots.map(([x, y]) => sc.add.container(x, y));
    this.objs.push(this.starterBox, ...this.slotBoxes);
  }

  // 元素图：图集一格（d = 显示边长）
  elementImage(k, d) {
    const img = this.scene.add.image(0, 0, 'hud-elements', HUD_ELEMENT_FRAME[k] ?? 0);
    img.setDisplaySize(d, d);
    return img;
  }

  // 融合的元素图（战斗栏；暂停 / 选卡以后也用 fusionIcon）
  fusionImage(inst, d) {
    return fusionIcon(this.scene, inst.fusion.key, inst.fusion.els, d);
  }

  // 融合框 / 角标按两个源元素换色（v3：红青绿只代表火风；其他配方取对应源色）。异步生成，生成前先用原色版
  fusionKeys(inst) {
    const key = inst.fusion.key;
    if (key === 'fire+wind') return { frame: 'hud-frame-fusion', badge: 'hud-badge-fusion' };
    const done = this.fusionTex[key];
    if (done && done.ready) return done;
    if (!done) this.makeFusionTex(key, inst.fusion.els);
    return { frame: 'hud-frame-fusion', badge: 'hud-badge-fusion' };
  }

  makeFusionTex(key, els) {
    const sc = this.scene;
    const rec = { frame: `hud-frame-fusion@${key}`, badge: `hud-badge-fusion@${key}`, ready: false, n: 0 };
    this.fusionTex[key] = rec;
    const grad = (c) => [mix(c, 0xffffff, 0.75), mix(c, 0xffffff, 0.2), mix(c, 0x000000, 0.35), mix(c, 0xffffff, 0.4)].map(hex6);
    const recolor = (src) => {
      if (!src) return null;
      const [r0, r1, r2, r3] = grad(elColor(els[0]));
      const [g0, g1, g2, g3] = grad(elColor(els[1]));
      return src
        .replace(/(<linearGradient id="red"[^>]*>)([\s\S]*?)(<\/linearGradient>)/, (m, a, b, z) => a + `<stop offset="0" stop-color="${r0}"/><stop offset="0.36" stop-color="${r1}"/><stop offset="0.75" stop-color="${r2}"/><stop offset="1" stop-color="${r3}"/>` + z)
        .replace(/(<linearGradient id="green"[^>]*>)([\s\S]*?)(<\/linearGradient>)/, (m, a, b, z) => a + `<stop offset="0" stop-color="${g0}"/><stop offset="0.36" stop-color="${g1}"/><stop offset="0.75" stop-color="${g2}"/><stop offset="1" stop-color="${g3}"/>` + z);
    };
    const add = (texKey, svg, w, h) => {
      if (!svg) return;
      const sized = svg.replace(/width="\d+" height="\d+"/, `width="${w}" height="${h}"`);
      const img = new Image();
      img.onload = () => {
        if (!sc.sys || !sc.textures) return;
        if (!sc.textures.exists(texKey)) sc.textures.addImage(texKey, img);
        if (++rec.n === 2) { rec.ready = true; this.sig = ''; } // 两张都好了 → 下一帧重画
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized);
    };
    add(rec.frame, recolor(sc.cache.text.get('hud-svg-frame-fusion')), 128, 128);
    add(rec.badge, recolor(sc.cache.text.get('hud-svg-badge-fusion')), 128, 88);
  }

  // 一格的内容
  fillSlot(box, inst, S, emptyKind) {
    const sc = this.scene;
    box.removeAll(true);
    const info = { id: null, kind: emptyKind, badge: null, level: null, el: null, fusion: null };
    if (!inst) {
      box.add(sc.add.image(0, 0, emptyKind === 'locked' ? 'hud-slot-locked' : 'hud-slot-empty').setDisplaySize(S, S));
      return info;
    }
    info.id = inst.id;
    info.el = elKey(inst.def);
    const parts = [sc.add.image(0, 0, 'hud-base').setDisplaySize(S, S)];
    const d = S * 0.865;
    let frame, badge = null, lvText = null;
    if (inst.fusion) {
      parts.push(...this.fusionImage(inst, d));
      const k = this.fusionKeys(inst);
      frame = LEVEL_FRAMES ? 'hud-frame-fusion-red' : k.frame; badge = k.badge;
      info.kind = 'fusion'; info.fusion = inst.fusion.key; info.icon = fusionIconKind(sc, inst.fusion.key);
    } else {
      parts.push(this.elementImage(info.el, d));
      if (inst.spec) {
        frame = (inst.spec.active ? 'hud-frame-active' : 'hud-frame-special') + (LEVEL_FRAMES ? '-red' : '');
        badge = inst.spec.active ? 'hud-badge-cyan' : 'hud-badge-gold';
        info.kind = inst.spec.active ? 'active' : 'spec';
      } else {
        const max = inst.level >= 5;
        frame = LEVEL_FRAMES ? 'hud-frame-lv' + lvFrame(inst) : max ? 'hud-frame-max' : 'hud-frame-normal';
        info.kind = max ? 'max' : 'lv' + inst.level;
        info.level = inst.level;
      }
    }
    parts.push(sc.add.image(0, 0, frame).setDisplaySize(S, S));
    info.frame = frame;
    if (badge) {
      parts.push(sc.add.image(0, S * 0.38, badge).setDisplaySize(S * 0.61, S * 0.42));
      info.badge = badge.replace(/^hud-badge-/, '').replace(/@.*/, '');
    } else {
      // 等级角标：直径 0.44S，中心 (0.85S, 0.835S)（相对格子左上）；满级橙字
      const bx = S * 0.35, by = S * 0.335;
      parts.push(sc.add.image(bx, by, 'hud-badge-level').setDisplaySize(S * 0.44, S * 0.44));
      lvText = sc.add.text(bx, by, String(inst.level), { fontFamily: FONT, fontSize: Math.round(S * 0.34) + 'px', fontStyle: 'bold', color: inst.level >= 5 ? LV_MAX_COLOR : LV_COLOR }).setOrigin(0.5);
      parts.push(lvText);
      info.badge = 'level';
    }
    box.add(parts);
    return info;
  }

  fillStarter(main) {
    this.starterInfo = this.drawStarter(this.starterBox, main, this.layout.starter.s);
  }

  // 起始技能图标画进 box（边长 S）；暂停页也用（T-032）
  drawStarter(box, main, S) {
    const sc = this.scene;
    box.removeAll(true);
    if (!main) return null;
    // 圆形暗底代替方形 base
    const parts = [sc.add.circle(0, 0, S * 0.4, 0x070e21, 0.95)];
    if (main.fusion) parts.push(...this.fusionImage(main, S * 0.73)); // 主角技能也能融合：图标换成融合图
    else parts.push(this.elementImage(elKey(main.def), S * 0.73));
    const frame = LEVEL_FRAMES ? 'hud-frame-starter-lv' + lvFrame(main) : 'hud-frame-starter';
    parts.push(sc.add.image(0, 0, frame).setDisplaySize(S, S));
    if (main.awaken > 0) parts.push(sc.add.image(0, S * 0.38, main.awaken >= 2 ? 'hud-badge-awaken-2' : 'hud-badge-awaken-1').setDisplaySize(S * 0.61, S * 0.42));
    else if (main.spec) parts.push(sc.add.image(0, S * 0.38, 'hud-badge-awaken-2').setDisplaySize(S * 0.61, S * 0.42));
    box.add(parts);
    return { id: main.id, frame, awaken: main.awaken || 0, spec: main.spec ? main.spec.key : null, fusion: main.fusion ? main.fusion.key : null, el: elKey(main.def) };
  }

  fill(main, list, st) {
    const L = this.layout;
    this.fillStarter(main);
    const emptyKind = st.blocked === 'elements' ? 'locked' : 'empty';
    const shown = [];
    this.slotBoxes.forEach((box, i) => {
      const inst = list[i];
      if (!inst && i >= st.slots[1]) { box.removeAll(true); shown.push(null); return; }
      const info = this.fillSlot(box, inst, L.slot, emptyKind);
      shown.push(info);
      // 学会：0.92 → 1（140ms）；融合 / 专精：本格闪一次（220ms）。第一次搭建不动
      const key = info.id ? `${info.id}:${info.kind}` : null;
      const prev = this.slotState[i];
      if (prev !== undefined && key && prev !== key) {
        const was = prev && prev.split(':')[0] === info.id;
        if (!was) { box.setScale(0.92); this.scene.tweens.add({ targets: box, scale: 1, duration: 140 }); }
        if (info.kind === 'fusion' || info.kind === 'spec' || info.kind === 'active') {
          const f = this.scene.add.rectangle(0, 0, L.slot, L.slot, 0xffffff, 0.55).setBlendMode(Phaser.BlendModes.ADD);
          box.add(f);
          this.scene.tweens.add({ targets: f, alpha: 0, duration: 220, onComplete: () => f.destroy() });
        }
      }
      this.slotState[i] = key;
    });
    this.slots = shown;
    this.countEl.setText(`元素 ${st.elements[0]}/${st.elements[1]}`).setColor(st.elements[0] >= st.elements[1] ? '#fff8eb' : '#b7c4dd');
    this.countSp.setText(`觉醒 ${st.specs[0]}/${st.specs[1]}`).setColor(st.specs[0] >= st.specs[1] ? '#fff8eb' : '#b7c4dd');
  }

  // 测试脚本：按技能 ID 找格子信息
  slotOf(id) {
    return this.slots.find((s) => s && s.id === id) || null;
  }
}

