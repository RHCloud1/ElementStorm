function tile(e, r, big = false) {
  const b = document.createElement("button");
  b.className = "tile";
  b.style.setProperty("--c", tones[r]);
  b.style.setProperty("--el", inks[e]);
  b.innerHTML =
    '<canvas width="' +
    (big ? 800 : 480) +
    '" height="' +
    (big ? 800 : 480) +
    '"></canvas><strong>' +
    (big
      ? rank[r] + " · " + names[e]
      : pair
        ? rank[r]
        : same
          ? names[e]
          : rank[r]) +
    "</strong><em>" +
    (big
      ? "主动技能　" + skills[e]
      : pair
        ? names[e]
        : same
          ? skills[e]
          : names[e]) +
    "</em>";
  const ctx = b.firstChild.getContext("2d");
  ctx.scale(ctx.canvas.width / 512, ctx.canvas.height / 512);
  b.style.setProperty("--order", r * 2 + e - 3);
  const item = { b, e, r, ctx, burst: -10 };
  if (big) {
    hero = item;
    b.onclick = () => {
      item.burst = clock;
      running = true;
      sync();
    };
  } else {
    models.push(item);
    b.onclick = () => openItem(e, r);
  }
  return b;
}
function openItem(e, r) {
  $("#hero").replaceChildren(tile(e, r, true));
  $("#steps").replaceChildren(
    ...rank.map((v, i) => btn(v, r === i, () => openItem(e, i))),
  );
  if (!dialog.open) dialog.showModal();
  hero.burst = clock;
}
$("#close").onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close();
};
function btn(html, on, fn) {
  let b = document.createElement("button");
  b.innerHTML = html;
  b.classList.toggle("on", on);
  b.onclick = fn;
  return b;
}
function render() {
  cycle = 0;
  models = [];
  $("#pair").classList.toggle("on", pair);
  $("section").classList.toggle("pairs", pair);
  $("nav").style.display = pair ? "none" : "";
  $("#prev").hidden = $("#next").hidden = $("#cycle").hidden = pair;
  $("#rank").classList.toggle("on", !same && !pair);
  $("#family").classList.toggle("on", same && !pair);
  $("nav").replaceChildren(
    ...(same ? rank : names).map((v, i) =>
      btn(
        '<b style="color:' + (same ? tones : inks)[i] + '">◆</b>' + v,
        i === (same ? q : el),
        () => {
          if (same) q = i;
          else el = i;
          render();
        },
      ),
    ),
  );
  $("section").classList.toggle("nine", same && !pair);
  if (pair) {
    $("section").replaceChildren(
      ...Array.from({ length: 12 }, (_, j) => tile(j < 6 ? 3 : 4, j % 6)),
    );
    return;
  }
  $("section").replaceChildren(
    ...(same ? names : rank).map((_, i) => (same ? tile(i, q) : tile(el, i))),
  );
}
function step(d) {
  if (same) q = (q + d + 6) % 6;
  else el = (el + d + 9) % 9;
  render();
}
function sync() {
  $("#motion").textContent = running ? "暂停动效" : "播放动效";
  $("#cycle").classList.toggle("on", auto);
  $("#cycle").textContent = auto ? "停止轮播" : "自动轮播";
}
$("#cycle").onclick = () => {
  auto = !auto;
  cycle = 0;
  sync();
};
$("#motion").onclick = () => {
  running = !running;
  sync();
};
$("#next").onclick = () => step(1);
$("#prev").onclick = () => step(-1);
$("#version").onclick = () => {
  old = !old;
  $("#version").textContent = old ? "当前 · 旧版" : "当前 · 新版";
  render();
};
$("#pair").onclick = () => {
  pair = true;
  auto = false;
  sync();
  render();
};
$("#rank").onclick = () => {
  pair = false;
  same = false;
  render();
};
$("#family").onclick = () => {
  pair = false;
  same = true;
  render();
};
document.onkeydown = (ev) => {
  if (dialog.open) return;
  if (ev.key === "ArrowRight") step(1);
  if (ev.key === "ArrowLeft") step(-1);
};
let last = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  if (ms - last < 31) return;
  const d = Math.min(0.08, (ms - last) / 1000);
  last = ms;
  if (running) clock += d;
  if (dialog.open) draw(hero, clock);
  else {
    if (auto && running && (cycle += d) > 4) step(1);
    models.forEach((v) => draw(v, clock));
  }
}
Promise.all(imgs.map((i) => i.decode())).then(() => {
  render();
  requestAnimationFrame(frame);
  window.ready = true;
});
