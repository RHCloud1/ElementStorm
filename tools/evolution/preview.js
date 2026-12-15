const $ = (s) => document.querySelector(s),
  ui = (s) => $('#' + s),
  [L, R] = [...document.querySelectorAll('canvas')].map((e) => e.getContext('2d'));
const list = [
  ['光', '激光', '破晓', '#ffd074', 'laser', '持续锁定单体，随专注增亮', '三枚聚光晶依次对焦，白金光柱加粗'],
  ['暗', '虚空', '永夜', '#dc91ff', 'voidorb', '虚空球在敌群中展开', '多层物质流内旋，闭合前向核心收缩'],
  [
    '火',
    '烈焰喷射',
    '焚潮',
    '#ff9562',
    'flame',
    '朝向密集敌群喷射扇形火焰',
    '焰心持续升温，白热气流推向焰尖',
  ],
  [
    '水',
    '潮汐环',
    '叠浪',
    '#6bdeff',
    'nova',
    '连续释放三道向外推进的水波',
    '末浪后 0.45 秒，身边再涌起一道护浪',
  ],
  ['冰', '霜棱环', '凝霜', '#99d9ff', 'orbit', '五枚冰晶沿雪花外缘旋转', '晶体拖出霜弧，冰枝向外逐节凝结'],
  [
    '电',
    '连锁闪电',
    '天雷',
    '#cc9aff',
    'chain',
    '电弧在邻近敌人之间传导',
    '末端再延伸两跳，分叉击向不同目标',
  ],
  ['风', '旋风', '长风', '#7de9cb', 'tornado', '两股旋风向前推进', '卷入新目标时，风带加宽并向上延展'],
  ['土', '岩盾', '磐心', '#f1b478', 'guard', '周期震地 · 普通形态无环绕球', '模拟连续受击，三层岩甲依次扣合'],
  [
    '毒',
    '毒沼路径',
    '深蚀',
    '#c1ed5a',
    'trail',
    '走位留下毒液，路径逐渐消退',
    '不规则液面交融，酸泡膨胀后破裂',
  ],
];
let idx = -1,
  auto = false,
  tm = 0,
  last = 0;
window.rate = 1;
window.frozen = false;
const { sin, cos, PI, min, max, hypot, atan2 } = Math,
  T = PI * 2,
  cl = (x) => max(0, min(x, 1)),
  frac = (x) => x - Math.floor(x),
  rand = (i) => frac(sin(i * 97.32) * 23972.126);
let ctx = R;
function line(x, y, X, Y, w, c, a = 1) {
  ctx.globalAlpha = cl(a);
  ctx.lineWidth = w;
  ctx.strokeStyle = c;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(X, Y);
  ctx.stroke();
}
function ball(x, y, r, c, a = 1) {
  ctx.globalAlpha = cl(a);
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, T);
  ctx.fill();
}
function glow(x, y, r, c, a = 1) {
  const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, c);
  gr.addColorStop(1, c + '00');
  ball(x, y, r, gr, a);
}
function poly(points, c, a = 1) {
  ctx.globalAlpha = cl(a);
  ctx.fillStyle = c;
  ctx.beginPath();
  points.forEach((v) => ctx.lineTo(...v));
  ctx.closePath();
  ctx.fill();
}
function star(x, y, r, c, a = 1) {
  for (let j = 0; j < 4; j++) {
    let u = cos((j * PI) / 2),
      v = sin((j * PI) / 2);
    poly(
      [
        [x - v * r * 0.1, y + u * r * 0.1],
        [x + u * r, y + v * r],
        [x + v * r * 0.1, y - u * r * 0.1],
      ],
      c,
      a,
    );
  }
}
function ribbon(fn, w, c, a = 1, n = 25) {
  let p = [],
    q = [];
  for (let i = 0; i <= n; i++) {
    let k = i / n,
      [x, y] = fn(k),
      [u, v] = fn(k + 0.001),
      d = ((w * sin(PI * k) ** 0.7) / (hypot(u - x, v - y) || 1)) * 0.5;
    p.push([x + (v - y) * d, y - (u - x) * d]);
    q.push([x - (v - y) * d, y + (u - x) * d]);
  }
  poly(p.concat(q.reverse()), c, a);
}
function arc(x, y, r, a, len, w, c, alpha = 1, sy = 1) {
  ribbon((k) => [x + r * cos(a + k * len), y + sy * r * sin(a + k * len)], w, c, alpha);
}
function crystal(x, y, r, a, col, lit) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  glow(0, 0, r * 2, col, lit * 0.5);
  poly(
    [
      [0, -r],
      [r * 0.56, 0],
      [0, r],
      [-r * 0.56, 0],
    ],
    '#fff9df',
    lit,
  );
  poly(
    [
      [0, -r * 0.9],
      [r * 0.46, 0],
      [0, r * 0.84],
    ],
    col,
    lit,
  );
  poly(
    [
      [0, -r * 0.8],
      [-r * 0.42, 0],
      [0, r * 0.83],
    ],
    '#a65515',
    lit * 0.7,
  );
  line(-r * 0.4, 0, 0, r * 0.83, 1.7, '#ffffff', lit);
  ctx.restore();
}
function bolt(a, b, t, i) {
  let p = a;
  for (let j = 1; j <= 10; j++) {
    let q = b;
    if (j < 10)
      q = [
        a[0] + ((b[0] - a[0]) * j) / 10 + 21 * (rand(i + j) - 0.5),
        a[1] + ((b[1] - a[1]) * j) / 10 + 21 * (rand(i + j + 21) - 0.5),
      ];
    for (let [w, c, h] of [
      [16, '#812cff', 0.24],
      [6, '#ce71ff', 0.9],
      [2.5, '#fffaff', 1],
    ])
      line(...p, ...q, w, c, h * t);
    p = q;
  }
  glow(...b, 34, '#b563ff', t);
  star(...b, 25, '#ffffff', t);
}
function label(s) {
  if (ctx === L) return;
  if (ui('meter').textContent !== s) ui('meter').textContent = s;
}
function enhance(i, t, g, w, A) {
  let p = g.player,
    xy = (e) => [e.x - p.x, e.y - p.y],
    f = frac(t / 5.4),
    c = ctx;
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  if (i === 6) {
    label('风带扩张');
    w.pool.forEachActive((s) => {
      let [x, y] = xy(s),
        h = cl((s.maxLife - s.life) * 1.6),
        alpha = cl(s.life * 4),
        r = s.radius * (0.82 + h * 0.43);
      c.save();
      c.translate(x, y + 22);
      for (let j = 0; j < 19; j++) {
        let a = t * 8 + j * 2.4,
          u = frac(j * 0.618 + t * 0.78);
        ribbon(
          (k) => {
            let f = u + k * 0.28,
              v = a + k * 4.6,
              l = r * (0.19 + f * 0.91);
            return [l * cos(v) + r * 0.11 * sin(f * 9 + t * 4), -f * r * 1.76 + l * 0.28 * sin(v)];
          },
          j % 3 ? 3 : 14,
          j % 2 ? '#97ffdc' : '#36ebc9',
          alpha * (1 - u * 0.73) * 0.8,
          28,
        );
      }
      for (let j = 0; j < 10; j++) {
        let a = t * 5 + j * 2.4,
          u = frac(t * 0.64 + j * 0.76),
          X = r * (0.68 + u * 0.68) * cos(a),
          Y = -u * r * 2 + 20 * sin(a);
        ribbon((k) => [X + 16 * k, Y + 8 * sin(k * 3 + a)], 6, '#b4f78c', alpha);
      }
      c.restore();
    });
  }
  if (i === 8) {
    label('酸泡 · 侵蚀');
    let j = 0;
    w.pool.forEachActive((s) => {
      let [x, y] = xy(s);
      if (Math.abs(x) > 400 || Math.abs(y) > 350) return;
      let a = cl(s.life * 1.5) * cl((s.maxLife - s.life) * 3),
        k = s.seed || j++;
      let u = frac(rand(k) * 4 + t * 0.7),
        r = (8 + rand(k + 2) * 19) * sin(u * PI) ** 0.62;
      x += sin(k * 21) * 37;
      y += cos(k * 8) * 20 - u * 33;
      glow(x, y, r * 2 + 1, '#baff00', a * 0.24);
      for (let n = 0; n < 2; n++) {
        let f = frac(t * 0.53 + rand(n + k)),
          sx = x + 13 * sin(6 * f + k);
        glow(sx, y - 64 * f, 16 + 24 * f, '#92dc12', 0.14 * a * (1 - f));
        arc(x, y + u * 33, 24 + f * 24, k + n * 3 + f, 1.8, 2, '#cfff20', 0.55 * a, 0.58);
      }
      c.globalCompositeOperation = 'source-over';
      ball(x, y, r, '#435912', a * 0.68);
      ball(x, y, r * 0.88, '#17211b', a * 0.75);
      c.globalCompositeOperation = 'lighter';
      arc(x, y, r, -2.9, 2.5, 2, '#f1ffb8', a);
      arc(x, y, r, 0.4, 2.5, 3, '#baff07', a);
      ball(x - r * 0.36, y - r * 0.44, r * 0.22, '#f6ffef', a);
      if (u > 0.83)
        for (let v = 0; v < 5; v++)
          ball(
            x + cos(v * 5) * (u - 0.83) * 105,
            y - 130 * (u - 0.83) * rand(v + k),
            2,
            '#ceff2b',
            a * (1 - u) * 5,
          );
    });
  }
}
let shift = [
  [-91, 100],
  [-75, 83],
  [-78, 80],
  [0, 13],
  [0, 20],
  [0, 22],
  [0, 85],
  [0, 20],
  [0, -110],
];
window.paint = (id, source, g, w, t, A, side) => {
  if (idx === 9 || list[idx][4] !== id || window.frozen) return;
  if (side !== 'L') ui('status').hidden = true;
  let [x, y] = shift[idx];
  for (let c of side === 'B' ? [L, R] : [side === 'L' ? L : R]) {
    c.save();
    c.fillStyle = '#0e1020';
    c.fillRect(0, 0, 720, 680);
    c.translate(360, 340);
    if (idx === 0 && variant.laser) {
      x = 0;
      y = 0;
    }
    if (idx === 2 && variant.flame && c === R) {
      x = 0;
      y = 0;
    }
    let zoom = [
      variant.laser ? 1 : 1.35,
      1.18,
      idx === 2 && variant.flame && c === R ? 1.62 : 1.36,
      1,
      1.23,
      1.08,
      1.13,
      1.18,
      1,
    ][idx];
    c.scale(zoom, zoom);
    c.translate(x, y);
    c.drawImage(source, -360, -640);
    if (idx === 0 && variant.laser) defend(c, t, variant.laser);
    else if (idx === 1 && c === L) gravity(c, t, g, w);
    else if (c === R) revise(idx, t, g, w, A);
    else if (idx === 4) {
      ctx = c;
      c.globalCompositeOperation = 'lighter';
      c.lineCap = 'round';
      frostSeal(c, w.stats.orbit * g.player.stats.areaMul, t, t - max(w.lastImpact ?? -99, window.pulseAt));
      if (variant.orbit === 2)
        for (let j = 0; j < 3; j++) rank(c, A[j].e.x - g.player.x, A[j].e.y - g.player.y, j === 0);
    }
    c.restore();
  }
};
let frame;
function select(i) {
  window.frostTime = 0;
  window.pulseAt = -99;
  window.iceStart = -99;
  window.iceTime = 0;
  idx = i;
  history.replaceState(null, '', i === 9 ? '#wind' : '#' + list[i][4] + '-' + (variant[list[i][4]] || 0));
  tm = performance.now();
  window.frozen = false;
  ui('pause').textContent = '暂停';
  ui('game').replaceChildren();
  ui('meter').textContent = '';
  ui('target').classList.toggle('play', i === 9);
  for (let [j, b] of [...$('nav').children].entries()) b.classList.toggle('on', j === i);
  ui('wind').classList.toggle('on', i === 9);
  const [el, name, title, color, id, before, after] = list[i] || [
    '风',
    '无护风',
    '回风障',
    '#7de9cb',
    '',
    '同一条路线，记录进入贴身范围的敌人',
    '靠近自动起风 · 每只敌人每轮只弹一次',
  ];
  document.body.style.setProperty('--tone', color);
  ui('old').textContent = name;
  ui('evo').textContent = el + ' · ' + title;
  ui('desc').textContent = before;
  ui('after').textContent = after;
  ui('la').textContent = i === 9 ? '冲阵对照' : '主线 · Lv.5';
  ui('lb').textContent = i === 9 ? '防守分支 · 模拟' : '专精 · 视觉试作';
  ui('note').textContent =
    i === 9
      ? '拖动画面或用 WASD 移动 · 松手停留 · 重播恢复自动冲阵'
      : '← → 切换　空格暂停　·　右侧仅演示特效';
  for (let c of [L, R]) c.clearRect(0, 0, 720, 680);
  ui('status').hidden = i === 9;
  tools(i);
  if (i === 9) {
    resetWind();
    if (!localStorage.getItem('es.wind3.seen') && !ui('guide').open) showGuide();
    return;
  }
  for (let side of [1, 5, 7].includes(i) || i === 4 || (i === 2 && variant.flame) ? ['L', 'R'] : ['B']) {
    frame = document.createElement('iframe');
    frame.width = 720;
    frame.height = 1280;
    frame.src = 'lab.html?' + id + '-' + side + '-' + (variant[id] || 0);
    ui('game').append(frame);
  }
}
list.forEach(([el, n, title, color], i) => {
  let b = document.createElement('button');
  b.innerHTML = '<i style="--el:' + color + '">' + el + '</i>' + (i === 5 ? '天雷' : title);
  b.onclick = () => {
    setAuto(false);
    select(i);
  };
  $('nav').append(b);
});
function setAuto(a) {
  auto = a;
  ui('auto').classList.toggle('on', a);
  ui('auto').textContent = a ? '停止轮播' : '自动轮播';
  tm = performance.now();
}
ui('auto').onclick = () => {
  if (idx === 9) select(0);
  setAuto(!auto);
};
ui('pause').onclick = () => {
  window.frozen = !window.frozen;
  ui('pause').textContent = window.frozen ? '继续' : '暂停';
  tm = performance.now();
};
ui('reset').onclick = () => select(idx);
ui('wind').onclick = () => {
  setAuto(false);
  select(9);
};
ui('speed').onchange = (e) => {
  window.rate = +e.target.value;
};
let keys = new Set(),
  pointer = null,
  manual = false;
window.onkeydown = (e) => {
  if (ui('guide').open) return;
  if (e.code === 'KeyF' && idx === 4 && variant.orbit === 2 && !e.repeat) {
    ui('cast').click();
    return;
  }
  if (e.code === 'KeyF' && idx === 9 && windMode !== 1 && !e.repeat) {
    fireKey();
    return;
  }
  if (e.key === ' ') {
    e.preventDefault();
    ui('pause').click();
  } else if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    setAuto(false);
    select((min(8, idx) + (e.key === 'ArrowLeft' ? 8 : 1)) % 9);
  } else if ('wasd'.includes(e.key.toLowerCase()) && idx === 9) {
    keys.add(e.key.toLowerCase());
    manual = true;
  }
};
window.onkeyup = (e) => keys.delete(e.key.toLowerCase());
window.onblur = () => {
  keys.clear();
  pointer = null;
};
for (let c of [L, R]) {
  let point = (e) => {
    let b = c.canvas.getBoundingClientRect(),
      s = min(b.width / 720, b.height / 680);
    pointer = [(e.clientX - b.left - b.width / 2) / s, (e.clientY - b.top - b.height / 2) / s];
  };
  c.canvas.onpointerdown = (e) => {
    if (idx !== 9) return;
    manual = true;
    c.canvas.setPointerCapture(e.pointerId);
    point(e);
  };
  c.canvas.onpointermove = (e) => {
    if (pointer) point(e);
  };
  c.canvas.onpointerup = c.canvas.onpointercancel = () => (pointer = null);
}
window.pullSteps = [28, 65, 122, 210, 340];
window.darkLevel = 1;
let variant = { guard: 0, orbit: 0 },
  oldMode = false;
const choices = {
  flame: [
    ['焚潮', '保留喷焰，模拟灼烧击杀后向周围爆燃'],
    ['炎衣', '袍摆和肩头燃烧，接触时火焰短暂升高'],
  ],
  nova: [
    ['碎浪', '普通水也有不规则浪沿 · 保留圆形判定'],
    ['回潮', '浪峰到达边缘后回卷，尾浪消散于脚边'],
    ['普通水', '只改三道水波的浪花，范围与原版一致'],
  ],
  orbit: [
    ['冰阵对照', '半透明六芒阵 · 冰晶命中短亮，随后淡出'],
    ['突进穿冰', '橙色突进期间穿过冰阵，结束后恢复受寒'],
    ['寒潮封界', '全场冻结 3 秒 · 精英 1.5 秒 · 首领短暂减速'],
  ],
  guard: [
    ['磐心', '岩甲短亮表示接触减伤，不阻挡怪物和弹道'],
    ['地脊', '第三震改为远端地刺，末端岩峰延迟重击'],
  ],
  chain: [
    ['首领在场', '紫雷优先首领 · 直接命中 ×1.65，周边 ×1.1'],
    ['仅有精英', '多只精英轮流承受天雷'],
    ['仅普通怪', '无高优先目标，天雷分散落下'],
  ],
  tornado: [['长风', '沿用原索敌和风向 · 进攻机制待讨论']],
  laser: [
    ['破晓', '照满 1.8 秒击碎护甲，所有攻击共享 2.4 秒破甲窗口'],
    ['截光 · 环射', '全向优先拦截'],
    ['截光 · 密集', '密集同波'],
  ],
  voidorb: [
    ['普通', '每 0.3 秒损失最大生命 2% · 全额牵引'],
    ['精英', '每 0.3 秒损失最大生命 1% · 半额牵引'],
    ['首领', '每 0.3 秒损失最大生命 0.2% · 15% 牵引'],
  ],
  trail: [['深蚀', '保留上版毒液、酸泡和侵蚀效果']],
};
function button(id, title, act, on) {
  let b = document.createElement('button');
  b.id = id;
  b.textContent = title;
  b.classList.toggle('on', !!on);
  b.onclick = act;
  ui('tools').append(b);
  return b;
}
function tools(i) {
  const root = ui('tools');
  root.replaceChildren();
  if (i === 9) {
    const pair = [
      ['常驻 · 回风障', '主动 · 破阵风暴'],
      ['无护风', '常驻 · 回风障'],
      ['无护风', '主动 · 破阵风暴'],
    ][windMode];
    ui('old').textContent = pair[0];
    ui('evo').textContent = pair[1];
    ui('la').textContent = windMode ? '对照组' : '逐怪冷却';
    ui('lb').textContent = windMode === 1 ? '逐怪冷却' : '手动爆发';
    ui('desc').textContent = windMode
      ? '相同路线 · 红色标记曾贴身的敌人'
      : '常驻环绕 · 橙弧表示这只怪暂时免疫再次弹开';
    ui('after').textContent =
      windMode === 1 ? '每只怪独立计算，其他怪仍会被弹开' : '持续 1.65 秒 · 两次施放间隔 5.5 秒';
    ui('note').textContent = '拖动或 WASD 移动　·　点击破阵或按 F　·　红光表示曾贴身';
    button('route', scenario ? '原地被围 ⇄' : '直线冲阵 ⇄', () => {
      scenario = 1 - scenario;
      select(9);
    });
    button('tutorial', '▷ 学习演示', showGuide);
    button('cast', 'F · 破阵', fireKey);
    return;
  }
  let key = list[i][4],
    v = variant[key] || 0,
    ops = choices[key];
  if (!ops[v]) v = variant[key] = 0;
  ui('evo').textContent = list[i][0] + ' · ' + ops[v][0];
  ui('after').textContent = ops[v][1];
  ui('lb').textContent =
    i === 5 ? '天雷 · 演出参考' : i === 3 ? '局部备选 · 未推送' : v ? '分支试作' : '第六版 · 视觉试作';
  if (i === 1) {
    ui('evo').textContent = '永夜 · ' + ops[v][0] + '靶';
    ui('lb').textContent = '满级连续吸附';
    ui('desc').textContent = '普通靶 · 每 3.7 秒重置位置和生命';
  }
  if (i === 0) {
    ui('desc').textContent = '普通光 · 持续照射积累专注';
    if (v) {
      ui('old').textContent = '截光 · 0.10 秒';
      ui('evo').textContent = '截光 · 0.22 秒';
      ui('la').textContent = '每秒 10 发';
      ui('lb').textContent = '约 4.5 发 / 秒';
      ui('meter').textContent = '';
    }
  }
  if (i === 1) {
    ui('old').textContent = '普通暗 · Lv.' + darkLevel;
    ui('la').textContent = '吸力 ' + pullSteps[darkLevel - 1];
    ui('desc').textContent = [
      '',
      '小黑洞 · 仅保留暗核与微光',
      '薄雾随核心旋转',
      '浮现第一层倾斜吸积环',
      '吸积环增亮，加入星尘',
      '完整吸积环与内旋物质流',
    ][darkLevel];
    for (let n = 1; n <= 5; n++)
      button(
        'lv' + n,
        'Lv.' + n,
        () => {
          window.darkLevel = n;
          setAuto(false);
          select(1);
        },
        n === darkLevel,
      );
  }
  if (i === 4) {
    ui('old').textContent = '普通冰';
    ui('la').textContent = 'Lv.5';
    ui('desc').textContent = '半透明六芒阵 · 冰晶命中亮起';
  }
  if (i === 4 && v === 0) {
    ui('evo').textContent = '冰 · 凝霜';
    ui('lb').textContent = '专精';
    ui('after').textContent = '同一座冰阵 · 专精增加外缘冷雾';
    button('pulse', '试放震击', () => {
      window.pulseAt = window.frostTime;
    });
  }
  if (i === 7 && !v) ui('after').textContent = '专精受击短暂浮现岩甲，随后淡出 · 不挡弹';
  if (i === 3 && v === 2) ui('lb').textContent = '普通 · 浪沿试作';
  if (ops.length > 1)
    ops.forEach(([title], j) =>
      button(
        'opt' + j,
        title,
        () => {
          variant[key] = j;
          setAuto(false);
          select(i);
        },
        v === j,
      ),
    );
  if (i === 4 && v === 2) {
    ui('desc').textContent = '移动靶 · 金色首领、橙色精英、其余普通';
    ui('lb').textContent = '防守主动 · 32 秒';
    button('cast', 'F · 冻结全场', () => {
      if (!window.frozen && window.iceTime && window.iceTime - window.iceStart >= 32) {
        window.iceStart = window.iceTime;
        ui('cast').disabled = true;
      }
    });
  }
  if (i === 5) ui('evo').textContent = '电 · 天雷';
  ui('note').textContent = '← → 切换元素　空格暂停　·　仅预览，无正式结算';
}
window.hasBurst = () => idx === 2 && !variant.flame;
function revise(i, t, g, w, A) {
  const c = (ctx = R),
    p = g.player,
    xy = (e) => [e.x - p.x, e.y - p.y],
    v = variant[list[i][4]] || 0;
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  if (i === 0) {
    let [x, y] = xy(A[0].e);
    shield(t, x, y, true, c);
  }
  if (i === 1) {
    label('凝聚');
    w.pool.forEachActive((s) => {
      if (s.flying) return;
      let [x, y] = xy(s),
        r = s.halo.displayWidth / 2.6;

      let lost = max(...A.map(({ e }) => 100 * (1 - e.hp / e.maxHp)));
      label(1 + (s.turns || 0) + ' 轮 · 最多 −' + lost.toFixed(1) + '%');
      c.save();
      c.translate(x, y);
      c.rotate(-0.42);
      for (let j = 0; j < 68; j++) {
        let a = j * 2.4 - t * (2.3 + rand(j) * 1.6),
          b = rand(j + 5),
          h = r * (0.72 + 0.47 * b);
        ribbon(
          (u) => {
            let m = a + u * 2.8,
              d = h * (0.29 + 0.71 * u);
            return [d * cos(m), d * sin(m) * (0.76 + 0.12 * b)];
          },
          ((j % 4 ? 4 : 14) * r) / 140,
          j % 3 ? '#9e32eb' : '#ff33ae',
          0.12 + 0.09 * b,
          40,
        );
      }
      for (let j = 0; j < 115; j++) {
        let u = frac(rand(j) * 4 - t * 0.56),
          a = 2.4 * j + 4 * u,
          d = r * (0.36 + u * 0.83);
        arc(0, 0, d, a, 0.022 + rand(j) * 0.12, 1 + rand(j + 11) * 2, '#ef86ff', 0.8, 0.82);
      }
      disk4(c, r, t, false);
      glow(0, 0, r * 0.62, '#fe5acc', 0.65);
      c.globalCompositeOperation = 'source-over';
      ball(0, 0, r * 0.34, '#08000d');
      c.globalCompositeOperation = 'lighter';
      for (let j = 0; j < 6; j++) arc(0, 0, r * 0.345, t * 3 + j * 1.047, 1.94, 2.3, '#ff87dc');
      disk4(c, r, t, true);
      c.restore();
    });
  }
  if (i === 2) {
    if (v === 1) {
      robe(t);
    } else {
      let u = (t + 1) % 2.6,
        idx = Math.floor((t + 1) / 2.6) % A.length,
        [x, y] = xy(A[idx].e);
      label(u < 0.54 ? '击杀爆燃' : '喷射');
      if (u < 0.68) {
        let f = u / 0.68,
          k = 1 - f,
          r = 87 * (1 - k ** 3);
        glow(x, y, 95, '#ff4905', k * 0.8);
        glow(x, y, 54, '#ffdc6a', k * k);
        for (let j = 0; j < 24; j++) {
          let a = j * 2.4,
            d = r * (0.66 + rand(j) * 0.45),
            X = x + d * cos(a),
            Y = y + d * sin(a);
          glow(X, Y, 26 * k + 5, '#fe5805', k * 0.96);
          glow(X, Y, 15 * k + 1, '#ffb537', k * 0.8);
          line(X, Y, X + 16 * k * cos(a), Y + 16 * k * sin(a), 2, '#ffdb71', k);
        }
        for (let h of A) {
          let [X, Y] = xy(h.e);
          if (h !== A[idx] && hypot(X - x, Y - y) < 90 && u > 0.11) glow(X, Y, 35, '#ff680c', 0.7 * k);
        }
      }
    }
  }
  if (i === 3) {
    let z = 1.8 - w.timer - 1.05;
    label(v === 2 ? '普通水' : v ? '潮汐回卷' : '浪花翻卷');
    function foam(r, a, back) {
      if (r < 8 || a < 0.02) return;
      for (let j = 0; j < 9; j++) {
        let b = (j * T) / 9 + 0.23 * sin(3 * t + j) + t * (back ? -0.7 : 0.44);
        for (let n = 0; n < 7; n++) {
          let fn = (u) => {
            let m = b + u * 0.84,
              d =
                r +
                (back ? -1 : 1) *
                  (8 * sin(5 * m + 4 * t) +
                    5 * cos(20 * m - t * 7) +
                    2 * sin(37 * m + t * 11) -
                    n * 4 -
                    12 * sin(PI * u));
            return [d * cos(m), d * sin(m)];
          };
          ribbon(
            fn,
            n === 0 ? 4 : 8,
            n ? (n < 3 ? '#32c5da' : '#177faf') : '#c8f9ff',
            a * (n ? 0.27 : 0.82),
            30,
          );
        }
        for (let n = 0; n < 16; n++) {
          let u = frac(t * 1.5 + rand(n + j * 12)),
            m = b + n * 0.03,
            d = r + 30 * u + 9 * sin(j * 5 + n);
          ball(d * cos(m), d * sin(m), 0.7 + rand(j + n) * 3, '#b3f2ff', a * (1 - u));
        }
      }
    }
    w.pool.forEachActive((s) => foam(s.scaleX * 118, s.alpha * 0.78, false));
    if (v !== 2 && z >= 0 && z < 0.75) {
      foam(v ? 267 * (1 - z / 0.76) : 176 * (1 - (1 - z / 0.75) ** 2), sin((PI * z) / 0.75), !!v);
      if (!v) foam(266 + z * 14, cl(1 - z * 1.55) * 0.6, false);
    }
  }
  if (i === 4) {
    window.frostTime = t;
    const age =
      t - max(w.lastImpact ?? -99, window.pulseAt, t - window.iceStart < 0.72 ? window.iceStart : -99);
    frostSeal(c, w.stats.orbit * p.stats.areaMul, t, age);
    label(v ? '突进示意' : age < 0.59 ? '震击' : '静息');
    for (let j = 0; j < 112; j++) {
      let u = frac(t * 0.39 + rand(j)),
        a = j * 2.4 + 0.3 * t,
        r = 53 + u * 151 + sin(2 * t + a) * 9,
        x = r * cos(a),
        y = r * sin(a);
      glow(x, y, 25 + u * 39, '#79c5ff', sin(PI * u) * 0.14);
    }
    for (const q of w.shards) {
      if (!q.visible) continue;
      let [x, y] = xy(q);
      glow(x, y, 24, '#379fff', 0.43);
      star(x, y, 9, '#e9ffff', 0.73);
    }
    if (v === 2) ice4(c, t, A, xy);
    if (v === 1) {
      let u = t % 3.6,
        f = cl((u - 0.68) / 0.58),
        x = -230 + 412 * f,
        y = 37 + 15 * cos(f * PI),
        charging = u >= 0.68 && u < 1.26;
      label(charging ? '免冰中' : u < 0.68 ? '蓄力' : '免冰结束');
      if (charging) ribbon((k) => [x - 145 * k, y + sin(k * 4) * 6], 29, '#ff8440', 0.9);
      glow(x, y, 37, charging ? '#ff7030' : '#8bcafa', 0.75);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = cl((3.6 - u) * 3);
      c.drawImage(tex.slime, x - 29, y - 29, 58, 58);
      if (u < 1.26) for (let k = 0; k < 3; k++) arc(x, y, 32, (k * T) / 3 + t * 5, 1.9, 3, '#ffaf54');
    }
  }
  if (i === 5) {
    label(
      (w.lastSky === undefined ? '蓄势' : v === 0 ? '首领' : v === 1 ? '精英' : '普通') +
        ' × ' +
        (w.skyCount || 0),
    );
    for (let j of v === 2 ? [] : v ? [9, 12] : [5, 9, 12]) {
      let [x, y] = xy(A[j].e);
      rank(c, x, y, j === 5);
    }
  }
  if (i === 6 || i === 8) enhance(i, t, g, w, A);
  if (i === 7) {
    if (v) {
      label('远端 · 岩峰');
      let z = 3.2 - w.pulseT - 0.6,
        a = -0.76;
      if (t < 1.8) z = -1;
      c.save();
      c.rotate(a);
      for (let j = 0; j < 4; j++) {
        let u = z - [0, 0.09, 0.18, 0.32][j];
        if (u < 0 || u > 0.81) continue;
        let k = cl((0.81 - u) * 3.1),
          x = (j + 1) * 70 + (j === 3 ? 14 : 0);
        for (let n = 0; n < 6; n++) {
          let b = n * 2.4,
            X = x + cos(b) * 41,
            Y = sin(b) * 29;
          line(x, 0, X, Y, 2, '#ff922c', k);
          line(X, Y, X + cos(b - 0.7) * 16, Y + sin(b - 0.7) * 16, 1, '#f87d14', k);
        }
        glow(x, 0, 43, '#ff9c2f', k * 0.59);
        c.save();
        c.translate(x, 0);
        c.rotate(-a);
        c.globalCompositeOperation = 'source-over';
        for (let b = 0; b < 16; b++) {
          let m = b * 2.4,
            d = (18 + rand(b + 7) * 39) * min(1, u * 3),
            X = d * cos(m),
            Y = 0.45 * d * sin(m),
            f = cl(u * 1.9);
          glow(X, Y, 24, '#d99257', 0.21 * k);
          let H = Y - 4 * f * (1 - f) * (12 + rand(b) * 31);
          poly(
            [
              [X - 4, H],
              [X - 1, H - 4],
              [X + 3, H - 2],
              [X + 2, H + 3],
            ],
            '#825232',
            k,
          );
          line(X - 4, H, X - 1, H - 4, 1, '#ffc673', k);
        }
        for (let n = -1; n <= 1; n++) {
          let h =
              (j === 3 ? 81 : 43) *
              (1 + 0.22 * sin(n + j * 2)) *
              min(1, u * 12) *
              k *
              (1 - Math.abs(n) * 0.34),
            X = n * 16;
          poly(
            [
              [X - 12, 6],
              [X + 7 + n * 10, -h],
              [X + 14, 0],
            ],
            '#5e3a2b',
          );
          poly(
            [
              [X - 12, 6],
              [X + 7 + n * 10, -h],
              [X + 3, -h * 0.24],
            ],
            '#d99044',
          );
          poly(
            [
              [X - 12, 6],
              [X + 3, -h * 0.24],
              [X + 14, 0],
              [X - 2, 5],
            ],
            '#452e27',
            k,
          );
          poly(
            [
              [X + 3, -h * 0.24],
              [X + 7 + n * 10, -h],
              [X + 4, -h * 0.44],
            ],
            '#fdb85c',
            k,
          );
          line(X - 12, 6, X + 7 + n * 10, -h, 1.6, '#ffdd97', k);
        }
        c.restore();
      }
      c.restore();
    } else {
      let h = cl(1 - (t % 1.84) / 0.99);
      label(h ? '岩甲受击' : '减伤常驻');
      if (h > 0) {
        let a = t * 0.39;
        for (let j = 0; j < 6; j++) {
          let b = a + (j * T) / 6,
            r = 55 + 11 * h;
          c.save();
          c.rotate(b);
          c.translate(r, 0);
          c.scale(0.72, 0.72);
          glow(0, 0, 39, '#ff9511', h * 0.62);
          c.globalCompositeOperation = 'source-over';
          poly(
            [
              [-13, -25],
              [2, -35],
              [16, 0],
              [4, 31],
              [-14, 22],
              [-7, -2],
            ],
            '#6b4231',
            h,
          );
          poly(
            [
              [2, -35],
              [16, 0],
              [-8, -5],
            ],
            '#d08c45',
            h,
          );
          line(2, -35, 16, 0, 2, '#ffdd85', h);
          line(16, 0, 4, 31, 1.5, '#ffb347', h);
          c.restore();
        }
      }
      glow(0, 8, 55, '#ff931c', h * 0.73);
      for (let j = 0; j < 9; j++) {
        let a = j * 2.4,
          d = 30 + 28 * (1 - h);
        line(d * cos(a), d * sin(a), 1.21 * d * cos(a), 1.21 * d * sin(a), 2, '#ffc980', h);
      }
    }
  }
}
const tex = {};
for (let k of ['ground', 'slime', 'player', 'player_core']) {
  tex[k] = new Image();
  tex[k].src = '../../www/assets/sprites/' + k + '.png';
}
let worlds,
  player,
  time,
  until,
  ready,
  round,
  total,
  autoCast = false,
  windMode = 2,
  windCD = 2.4,
  scenario = 1;
function castWind() {
  if (idx !== 9 || window.frozen || time < ready || windMode === 1) return;
  until = time + 1.65;
  ready = time + 5.5;
  round++;
}
function fireKey() {
  if (!ui('guide').open) castWind();
}
function showGuide() {
  window.frozen = true;
  ui('guide').showModal();
  let m = $('video');
  m.currentTime = 0;
  m.play().catch(() => {});
}
ui('learn').onclick = () => ui('guide').close();
ui('guide').onclose = () => {
  $('video').pause();
  localStorage.setItem('es.wind3.seen', '1');
  select(9);
};

function resetWind() {
  player = { x: 0, y: 0 };
  time = 0;
  ready = 0;
  until = 0;
  round = 0;
  total = 0;
  manual = false;
  pointer = null;
  keys.clear();
  worlds = [0, 1].map(() => ({
    pops: 0,
    contacts: 0,
    touched: new Set(),
    mobs: Array.from({ length: 48 }, (_, i) => ({
      immune: 0,
      x: ((i % 8) - 3.5) * 55 + rand(i) * 18 - 9,
      y: -190 - Math.floor(i / 8) * 73 - rand(i + 6) * 32,
      vx: 0,
      vy: 0,
      stamp: 0,
      flash: 0,
    })),
  }));
  if (scenario)
    for (const W of worlds)
      W.mobs.forEach((e, i) => {
        let a = i * 2.4,
          r = 155 + i * 5.7;
        e.x = cos(a) * r;
        e.y = sin(a) * r;
      });
}
function windSim(dt) {
  time += dt;
  let x = 0,
    y = scenario ? 0 : -1;
  if (manual) {
    [x, y] = pointer || [
      Number(keys.has('d')) - Number(keys.has('a')),
      Number(keys.has('s')) - Number(keys.has('w')),
    ];
  }
  let d = hypot(x, y) || 1;
  if (!pointer || d > 12) {
    player.x += (x / d) * 184 * dt;
    player.y += (y / d) * 184 * dt;
  }
  if (
    autoCast &&
    windMode !== 1 &&
    time >= ready &&
    worlds[1].mobs.some((e) => hypot(e.x - player.x, e.y - player.y) < 146)
  )
    castWind();
  for (let z = 0; z < 2; z++) {
    let { mobs, touched } = worlds[z];
    for (let j = 0; j < mobs.length; j++) {
      let e = mobs[j],
        dx = e.x - player.x,
        dy = e.y - player.y,
        l = hypot(dx, dy) || 0.01;

      let pass = z === 0 ? windMode === 0 : windMode === 1;
      if (pass ? l < 100 && time >= e.immune : z && time < until && l < 138 && e.stamp !== round) {
        e.stamp = round;
        e.flash = 0.26;
        worlds[z].pops++;
        e.immune = time + (pass ? windCD : 1.65);
        let v = pass ? 455 : 1360,
          m = pass ? 235 : 530;
        e.vx = (dx / l) * v - (dy / l) * m;
        e.vy = (dy / l) * v + (dx / l) * m;
        if (x || y) {
          let n = (dx * y - dy * x < 0 ? -1 : 1) * (pass ? 390 : 875);
          e.vx = e.vx * 0.67 + (n * y) / d;
          e.vy = e.vy * 0.67 - (n * x) / d;
        }
      }
      if (l < 39 && !(e.lastHit > time)) {
        e.lastHit = time + 0.8;
        worlds[z].contacts++;
      }
      if (l < 39) touched.add(j);
      let v = l > 31 ? 54 : 0;
      e.x += (e.vx - (dx / l) * v) * dt;
      e.y += (e.vy - (dy / l) * v) * dt;
      e.flash -= dt;
      e.vx *= Math.exp(-5.7 * dt);
      e.vy *= Math.exp(-5.7 * dt);
      for (let k = 0; k < j; k++) {
        let b = mobs[k],
          u = e.x - b.x,
          v = e.y - b.y,
          h = hypot(u, v);
        if (h < 41 && h > 0.01) {
          let m = ((41 - h) * 0.49) / h;
          e.x += u * m;
          e.y += v * m;
          b.x -= u * m;
          b.y -= v * m;
        }
      }
    }
  }
}
function windDraw(c, z) {
  ctx = c;
  let { mobs, touched } = worlds[z],
    pass = z === 0 ? windMode === 0 : windMode === 1,
    active = pass || (z && time < until),
    cd = max(0, ready - time);
  c.save();
  c.fillStyle = '#101227';
  c.fillRect(0, 0, 720, 680);
  c.translate(360, 340);
  if (tex.ground.naturalWidth) {
    c.save();
    c.translate(-player.x, -player.y);
    c.fillStyle = c.createPattern(tex.ground, 'repeat');
    c.fillRect(player.x - 360, player.y - 340, 720, 680);
    c.restore();
  }
  glow(0, 0, 310, active ? '#086256' : '#293255', 0.36);
  if (z || pass) {
    for (let j = 0; j < 14; j++)
      arc(0, 0, pass ? 100 : 138, (j * T) / 14, 0.39, 2, '#85fada', cd ? 0.16 : 0.7);
  }
  for (let [j, e] of mobs.entries()) {
    let x = e.x - player.x,
      y = e.y - player.y;
    if (Math.abs(x) > 405 || Math.abs(y) > 385) continue;
    if (e.flash > 0) {
      glow(x, y, 42, '#47ffdc', 0.77);
      line(x, y, x - e.vx * 0.07, y - e.vy * 0.07, 5, '#bcffea', e.flash * 2);
    }
    if (pass && e.immune > time) {
      let f = (e.immune - time) / windCD;
      arc(x, y, 24, -PI / 2, T * f, 3, '#ffae66', 0.98);
    }
    if (touched.has(j)) glow(x, y, 35, '#ff4946', 0.6);
    c.globalAlpha = 1;
    if (tex.slime.naturalWidth) c.drawImage(tex.slime, x - 27, y - 27, 54, 54);
  }
  if (active) {
    c.save();
    let size = pass ? 0.94 : 1.27;
    c.scale(size, size);
    c.globalCompositeOperation = 'lighter';
    let a = time * (pass ? 4.3 : 7),
      h = pass ? 0.76 : cl((until - time) * 6);
    for (let j = 0; j < 30; j++) {
      let start = a + j * 2.4 + time * rand(j) * 2,
        r = 77 + rand(j) * 40;
      ribbon(
        (u) => {
          let v = start + u * (1.13 + rand(j + 6)),
            l = r + u * 16 + 5 * cos(v * 3);
          return [l * cos(v), l * sin(v)];
        },
        j % 3 ? 3 : 14,
        j % 2 ? '#52f6bf' : '#55dfef',
        h * (j % 3 ? 0.8 : 0.29),
      );
    }
    for (let j = 0; j < 4; j++) {
      let u = a * 0.73 + (j * PI) / 2,
        x = 96 * cos(u),
        y = 96 * sin(u);
      glow(x, y, 40, '#59ffbf', h * 0.48);
      for (let k = 0; k < 10; k++) {
        let b = frac(k * 0.67 + time * 1.5);
        ribbon(
          (q) => {
            let v = b + 0.28 * q,
              l = 4 + v * 22,
              m = a * 2 + k * 1.32 + q * 5;
            return [x + l * cos(m) + 7 * sin(v * 5), y + 23 - v * 48 + l * 0.32 * sin(m)];
          },
          k % 2 ? 5 : 2,
          '#a2ffeb',
          h * (0.86 - b * 0.36),
        );
      }
    }
    for (let j = 0; j < 42; j++) {
      let u = j * 2.4 + a,
        r = 87 + rand(j) * 51;
      arc(0, 0, r, u, 0.12, rand(j) * 5 + 1, j % 3 ? '#87ffce' : '#dcff87', h);
    }
    c.restore();
  }
  c.globalAlpha = 1;
  if (tex.player.naturalWidth) c.drawImage(tex.player, -tex.player.width / 2, -tex.player.height / 2);
  if (z && pass) {
    label('每怪 ' + windCD.toFixed(1) + 's');
  }
  if (z && !pass) {
    let p = active ? (until - time) / 1.65 : 1 - cd / 3.85;
    let el = ui('cast');
    el.disabled = cd > 0 || window.frozen;
    el.textContent = active ? '风暴中' : cd ? '冷却 ' + cd.toFixed(1) + 's' : 'F · 破阵';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(0, 0, 48, -PI / 2, T * p - PI / 2);
    c.strokeStyle = active ? '#91ffe0' : cd ? '#ffb970' : '#77dacf';
    c.stroke();
    label(active ? '起风 ' + (until - time).toFixed(1) + 's' : cd ? '冷却 ' + cd.toFixed(1) + 's' : '已就绪');
  }
  c.fillStyle = '#0b101cee';
  c.beginPath();
  c.roundRect(-223, 271, 446, 45, 22);
  c.fill();
  c.textAlign = 'center';
  c.font = '500 19px system-ui';
  c.fillStyle = z ? '#9effdc' : '#ffb6a4';
  c.fillText(
    '贴身 ' + touched.size + ' 只   ·   弹开 ' + worlds[z].pops + ' 次   ·   ' + time.toFixed(1) + 's',
    0,
    301,
  );
  c.restore();
}
function loop(now) {
  let dt = min(0.06, (now - last) / 1000) * window.rate;
  last = now;
  if (!window.frozen) {
    if (auto && (now - tm) * window.rate > 7000) select((idx + 1) % 9);
    if (idx === 9) {
      if (!manual && !scenario && time > 7 && time >= ready) resetWind();
      while (dt > 0) {
        windSim(min(dt, 0.016));
        dt -= 0.016;
      }
      windDraw(L, 0);
      windDraw(R, 1);
    }
  }
  requestAnimationFrame(loop);
}
function fromHash() {
  let [key, mode] = location.hash.slice(1).split('-');
  if (mode) variant[key] = +mode || 0;
  select(
    key === 'wind'
      ? 9
      : max(
          0,
          list.findIndex((e) => e[4] === key),
        ),
  );
}
window.onhashchange = fromHash;
fromHash();
requestAnimationFrame(loop);

function shield(t, x, y, right, c) {
  let u = t % 4.2,
    z = max(0, u - 1.8);
  label(u < 1.8 ? '聚焦 ' + Math.floor((u / 1.8) * 100) + '%' : '破甲 ' + (4.2 - u).toFixed(1) + 's');
  if (u < 1.8) return;
  c.save();
  for (let n = 0; n < 6 && z < 0.5; n++) {
    let r = 30 + 73 * (1 - (1 - z * 2) ** 3);
    arc(x, y, r, (n * T) / 6 + 0.3 * z, 0.85, 3, '#ffdf8c', cl(1 - z * 2));
  }
  glow(x, y, 125, '#ffc028', cl(1 - 2 * z));
  star(x, y, 90 * cl(1 - 3 * z), '#fffdd4');
  for (let j = 0; j < 24 && z < 0.6; j++) {
    let a = j * 2.4,
      r = (41 + rand(j) * 104) * z * 2;
    line(
      x + r * cos(a),
      y + r * sin(a),
      x + r * 1.22 * cos(a),
      y + r * 1.22 * sin(a),
      2,
      '#ffce67',
      cl(1 - z / 0.6),
    );
  }
  c.translate(x, y);
  c.rotate(0.78);
  star(0, 0, 36 + 5 * cos(t * 8), '#fff3a2');
  c.restore();
}
function robe(t) {
  let flash = cl(1 - (t % 1.82) * 3.4);
  label(flash ? '接触减伤' : '炎衣');
  glow(0, 7, 68 + flash * 25, '#ff3805', 0.43 + flash * 0.37);
  for (let j = 0; j < 32; j++) {
    let side = j % 2 ? 1 : -1,
      u = frac(t * (1.65 + 0.6 * rand(j)) + rand(j + 30)),
      x = side * (10 + rand(j + 90) * 11),
      y = 18 + rand(j + 7) * 9 - 37 * rand(j + 19),
      h = (23 + rand(j + 5) * 42) * (1 + 0.6 * flash);
    let fn = (q) => {
      let m = u * 0.37 + q * 0.7;
      return [x + side * (sin(t * 9 + j + m * 6) * m * 8 + 7 * m), y - m * h];
    };
    let k = sin(PI * u);
    ribbon(fn, 10 + 7 * k, '#f53105', k * 0.48, 15);
    ribbon((q) => fn(q * 0.73), 8, '#ff860a', k * 0.65, 13);
    ribbon((q) => fn(q * 0.41), 3, '#ffe991', k * 0.9, 12);
  }
  for (let j = 0; j < 30; j++) {
    let u = frac(t * 0.92 + rand(j)),
      x = (rand(j + 5) - 0.5) * 66 + sin(4 * t + j) * 10,
      y = 22 - u * 105;
    line(x, y, x + 1, y - 4, 1 + rand(j), '#ffb437', sin(PI * u));
  }
  for (let j = 0; j < 11; j++) {
    let x = j * 2.9 - 14.5;
    ribbon(
      (u) => [x + sin(7 * t + j * 0.55 + u * 3) * 4, -17 - u * (19 + 10 * cos(j + t * 7))],
      9,
      '#ff4906',
      0.72,
    );
    ribbon(
      (u) => [x + cos(8 * t + j * 0.36 + u * 3) * 3, -18 - u * (12 + 6 * sin(j + t * 8))],
      5,
      '#ffaf21',
      0.87,
    );
  }
  for (let j = 0; j < 11; j++) {
    let x = j * 3.5 - 17.5;
    ribbon((u) => [x + sin(t * 11 + j + u * 4) * 3, 23 - u * (13 + 6 * sin(j + t * 8))], 7, '#ff710b', 0.8);
  }
}

function disk4(c, r, t, front) {
  if (r < 2) return;
  c.save();
  let gr = c.createLinearGradient(-r, 0, r, 0);
  for (let [k, col] of [
    [0, '#7417cd'],
    [0.16, '#ed4bca'],
    [0.39, '#ff9ecb'],
    [0.57, '#ffc6db'],
    [0.78, '#d844c3'],
    [1, '#8134ff'],
  ])
    gr.addColorStop(k, col);
  const half = (size, width, col, opacity) => {
    c.beginPath();
    c.ellipse(0, 0, r * size, r * size * 0.24, 0, front ? 0 : PI, front ? PI : T);
    c.strokeStyle = col;
    c.lineWidth = width;
    c.globalAlpha = opacity;
    c.lineCap = 'butt';
    c.stroke();
  };
  for (let j = 0; j < 10; j++) half(0.91, r * (0.24 - j * 0.023), gr, 0.033 + j * 0.007);
  half(0.91, 1.45, gr, 0.68);
  for (let j = 0; j < 19; j++) {
    let v = 0.76 + 0.31 * rand(j + 37),
      a = t * (3.2 + rand(j) * 1.5) + j * 2.4;
    let ink = c.createLinearGradient(-r, 0, r, 0);
    for (let n = 0; n <= 16; n++) {
      let q = n / 8 - 1,
        b = Math.acos(q) * (front ? 1 : -1),
        l = (0.5 + 0.5 * cos(a - b)) ** 5;
      ink.addColorStop(n / 16, 'rgba(255,' + (j % 2 ? 143 : 78) + ',188,' + (0.02 + 0.67 * l) + ')');
    }
    half(v, 1 + rand(j) * 1.5, ink, 0.72);
  }
  c.restore();
}
function rank(c, x, y, boss) {
  let col = boss ? '#ffdd66' : '#ff8856';
  y -= 35;
  poly(
    [
      [x - 12, y - 9],
      [x - 6, y - 3],
      [x, y - 13],
      [x + 6, y - 3],
      [x + 12, y - 9],
      [x + 9, y + 1],
      [x - 9, y + 1],
    ],
    col,
  );
  if (boss) line(x - 10, y + 5, x + 10, y + 5, 3, col);
}
function ice4(c, t, A, xy) {
  window.iceTime = t;
  let age = t - window.iceStart,
    cd = max(0, 32 - age),
    btn = ui('cast');
  btn.disabled = cd > 0;
  btn.textContent = cd ? '冷却 ' + cd.toFixed(1) + 's' : 'F · 冻结全场';
  label(age < 3 ? '冰封 ' + (3 - age).toFixed(1) + 's' : cd ? '恢复中' : '已就绪');
  if (age < 3) {
    let flash = cl(1 - age * 2.5);
    glow(0, 0, 480, '#52bffa', flash * 0.55);
    for (let j = 0; j < 48; j++) {
      let a = j * 2.4,
        d = age * 760 + rand(j) * 30,
        l = 33 + rand(j) * 45;
      if (flash > 0) line(d * cos(a), d * sin(a), (d + l) * cos(a), (d + l) * sin(a), 1.5, '#aaf2ff', flash);
    }
  }
  for (let j = 0; j < A.length; j++) {
    let [x, y] = xy(A[j].e),
      duration = j === 0 ? 1 : j < 3 ? 1.5 : 3;
    if (j < 3) rank(c, x, y, j === 0);
    if (age > duration + 0.34) continue;
    if (!j) {
      glow(x, y, 44, '#40adfc', cl(1 - age));
      continue;
    }
    const f = cl((age - duration) / 0.34),
      k = cl(age * 9) * (1 - f);
    glow(x, y, 49, '#4ebafa', 0.75 * k);
    for (let n = 0; n < 6; n++) {
      let a = (n * T) / 6 - PI / 2,
        b = a + T / 6,
        d = 29 + 42 * f,
        X = x + d * cos(a),
        Y = y + d * sin(a),
        U = x + d * cos(b),
        V = y + d * sin(b);
      poly(
        [
          [X, Y],
          [U, V],
          [x + f * d * cos(a), y + f * d * sin(a)],
        ],
        n % 2 ? '#67dafa' : '#479cfe',
        k * 0.34,
      );
      line(X, Y, U, V, 2, '#acfbff', k);
      line(X, Y, x, y, 1, '#97efff', k * 0.6);
      if (n % 2 === 0) star(X, Y, 8, '#eefaff', k);
    }
  }
}

function frostSeal(c, r, t, age) {
  ctx = c;
  c.save();
  let f = age < 0 ? 0 : cl(1 - age / 0.65) ** 2,
    alpha = 0.29 + 0.026 * sin(t * 2.3) + f * 0.69;
  c.rotate(t * 0.095);
  c.scale(r / 125, r / 125);
  let blue = '#9ddfff',
    white = '#ddfbff';
  glow(0, 0, 144, '#52bcff', 0.08 + f * 0.34);
  c.shadowColor = '#629fda';
  c.shadowBlur = 3 + 5 * f;
  function ring(r, width, opacity) {
    c.beginPath();
    c.arc(0, 0, r, 0, T);
    c.strokeStyle = blue;
    c.lineWidth = width;
    c.globalAlpha = cl(alpha * opacity);
    c.stroke();
  }
  ring(125, 1.75, 1.14);
  ring(112, 1.35, 1);
  ring(62, 1.45, 0.9);
  for (let j = 0; j < 48; j++) {
    c.rotate(T / 48);
    if (j % 4 === 0)
      poly(
        [
          [0, 113],
          [3, 119],
          [0, 124],
          [-3, 119],
        ],
        white,
        alpha,
      );
    else line(0, 114, 0, j % 2 ? 118 : 121, 1.6, blue, alpha * 0.89);
  }
  for (let j = 0; j < 6; j++) {
    c.rotate(PI / 3);
    line(0, -111, 96.1, 55.5, 1.8, blue, alpha * 0.91);
    line(0, -26, 0, -83, 1.9, white, alpha * 1.2);
    for (let side of [-1, 1]) {
      line(0, -39, side * 15, -51, 1.7, white, alpha);
      line(0, -62, side * 10, -71, 1.5, white, alpha);
    }
    poly(
      [
        [0, -97],
        [-4, -83],
        [0, -76],
        [4, -83],
      ],
      blue,
      alpha * 1.25,
    );
    if (f > 0.01) star(0, -111, 13 * f, white, f);
  }
  if (f > 0.01) ring(122 + 64 * (1 - f), 2.6, f * 0.8);
  c.restore();
}
function gravity(c, t, g, w) {
  ctx = c;
  let n = w.level;
  c.save();
  c.globalCompositeOperation = 'lighter';
  w.pool.forEachActive((s) => {
    if (s.flying) return;
    let r = s.halo.displayWidth / 2.6;
    c.save();
    c.translate(s.x - g.player.x, s.y - g.player.y);
    c.rotate(-0.42);
    if (n > 1)
      for (let i = 0; i < n * 4; i++) {
        let a = i * 2.4 - t * (2.3 + rand(i) * 1.6);
        ribbon(
          (u) => {
            let m = a + u * 2.8,
              d = r * (0.32 + 0.7 * u);
            return [d * cos(m), d * sin(m) * 0.84];
          },
          r * 0.046,
          '#cb36fc',
          0.09 + n * 0.026,
        );
      }
    if (n >= 3) disk4(c, r * (n === 3 ? 0.85 : 1), t, false);
    glow(0, 0, r * 0.6, '#e263ff', n * 0.09);
    c.globalCompositeOperation = 'source-over';
    ball(0, 0, r * 0.35, '#090011');
    c.globalCompositeOperation = 'lighter';
    c.beginPath();
    c.arc(0, 0, r * 0.35, 0, T);
    c.strokeStyle = '#ff81ed';
    c.lineWidth = 1.35;
    c.globalAlpha = 0.3 + n * 0.13;
    c.stroke();
    if (n >= 3) disk4(c, r * (n === 3 ? 0.85 : 1), t, true);
    c.restore();
  });
  c.restore();
}
// Both beams receive the same projectiles. Schedule by impact time, independent of frame rate.
function volley(count, period) {
  let shots = Array.from({ length: count }, (_, i) => {
    let born = 0.5 + i * (count === 12 ? 0.19 : 0.071),
      flight = 1.27 + rand(i + 3) * 0.39;
    return { born, hit: born + flight, a: i * 2.399, kill: Infinity, flight };
  });
  let ready = 0;
  for (let i = 0; i < count; i++) {
    let left = shots.filter((s) => s.kill === Infinity && s.hit > ready);
    if (!left.length) break;
    ready = max(ready, min(...left.map((s) => s.born)));
    let threat = left.filter((s) => s.born <= ready).sort((a, b) => a.hit - b.hit)[0];
    threat.kill = ready;
    ready += period;
  }
  return shots;
}
const periods = [0.1, 0.22],
  sets6 = [12, 18].map((n) => periods.map((p) => volley(n, p)));
// M06 / Codex: compare time spent intercepting identical bursts.
function defend(c, t, v) {
  ctx = c;
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  let right = c === R,
    period = periods[+right],
    shots = sets6[v - 1][+right],
    u = t % 5.6,
    ok = 0,
    miss = 0,
    busy = false;
  function ray(x, y, a) {
    for (let [w, col, h] of [
      [29, '#ff970e', 0.12],
      [14, '#ffbb21', 0.31],
      [6, '#ffd456', 0.85],
      [3.25, '#fff9d7', 1],
    ])
      line(0, -14, x, y, w, col, h * a);
    glow(x, y, 34, '#ffd440', a * 0.86);
    star(x, y, 19, '#fffabe', a);
  }
  for (let s of shots) {
    if (u < s.born - 0.26) continue;
    let dx = cos(s.a),
      dy = sin(s.a),
      r = 19 + (227 * (s.hit - min(s.kill, u))) / s.flight,
      x = r * dx,
      y = r * dy;
    if (s.kill <= u) {
      ok++;
      let elapsed = u - s.kill;
      if (elapsed < period) busy = true;
      if (elapsed < min(0.19, period)) {
        let k = 1 - (elapsed / min(0.19, period)) ** 2;
        ray(x, y, k);
        glow(x, y, 55, '#ffb448', k);
        for (let j = 0; j < 9; j++) {
          let a = j * 2.4,
            d = (1 - k) * 37;
          line(
            x + d * cos(a),
            y + d * sin(a),
            x + d * 1.36 * cos(a),
            y + d * 1.36 * sin(a),
            1.7,
            '#fff7ab',
            k,
          );
        }
      }
    } else if (s.hit <= u) {
      miss++;
      glow(0, 0, 88, '#ff1749', cl(1 - (u - s.hit) * 4));
    } else {
      glow(x, y, 26, '#ff165b', 0.85);
      line(x, y, x + dx * 23, y + dy * 23, 5, '#e51951', 0.7);
      ball(x, y, 8, '#ff2754');
      ball(x, y, 4, '#ffb0a8');
    }
  }
  if (!busy) ray(209, -215, 0.97);
  glow(0, -14, 25, '#ffc344', 0.67);
  c.restore();
  let msg = '已拦 ' + ok + ' / ' + shots.length + '　漏过 ' + miss + '　' + (busy ? '拦截中' : '对敌照射');
  let node = ui(right ? 'after' : 'desc');
  if (node.textContent !== msg) node.textContent = msg;
}
