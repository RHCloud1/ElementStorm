const cds = [20, 26, 15, 13, 32, 24, 5.5, 17, 15],
  grid = $("#grid");
let worn = 3,
  tier = 5,
  burst = -10;
el = 4;
function color(n, e, r) {
  for (let [k, v] of Object.entries({
    ink: inks[e],
    a: inks[e] + "38",
    tier: tones[r],
    edge: tones[r] + "72",
    wash: tones[r] + "20",
  }))
    n.style.setProperty("--" + k, v);
}
function paint(cv, e, r, t = 0, b = -10) {
  let ctx = cv.getContext("2d"),
    s = cv.width / 512;
  ctx.setTransform(s, 0, 0, s, 0, 0);
  draw({ ctx, e, r, burst: b }, t);
}
function renderGear() {
  color(document.body, el, q);
  $("nav").innerHTML = rank
    .map(
      (n, i) =>
        '<button class="' + (q === i ? "on" : "") + '">' + n + "</button>",
    )
    .join("");
  Array.from($("nav").children).forEach((n, i) => {
    color(n, el, i);
    n.onclick = () => {
      q = i;
      renderGear();
    };
  });
  grid.innerHTML = names
    .map(
      (n, i) =>
        '<button class="' +
        (el === i ? "on" : "") +
        '"><canvas width="224" height="224"></canvas>' +
        n +
        (i === worn && tier === q ? "<b>已装备</b>" : "") +
        "</button>",
    )
    .join("");
  Array.from(grid.children).forEach((n, i) => {
    color(n, i, q);
    paint(n.firstChild, i, q);
    n.onclick = () => {
      el = i;
      renderGear();
    };
  });
  $("#worn").innerHTML =
    '已装备 <canvas width="144" height="144"></canvas><strong style="color:' +
    inks[worn] +
    '">' +
    names[worn] +
    '</strong><em style="color:' +
    tones[tier] +
    '">' +
    rank[tier] +
    "</em><small>" +
    skills[worn] +
    " " +
    cds[worn] +
    "s</small>";
  paint($("#worn canvas"), worn, tier);
  let title = "<h1>" + names[el] + " <em>" + rank[q] + "</em></h1>";
  $("#caption").innerHTML = title;
  $("#details").innerHTML =
    title + "<div>主动 · " + skills[el] + "　 /　冷却 " + cds[el] + " 秒</div>";
  $("#equip").disabled = worn === el && q === tier;
  $("#equip").textContent = $("#equip").disabled ? "已装备" : "换上圣器";
  burst = clock;
}
$("#equip").onclick = () => {
  worn = el;
  tier = q;
  renderGear();
};
$("#drop").onclick = () => {
  dialog.showModal();
  burst = clock;
};
$("#again").onclick = () => {
  burst = clock;
  for (const a of $("dialog canvas").getAnimations()) a.cancel();
  void $("dialog canvas").offsetWidth;
  $("dialog canvas").animate(
    [
      { opacity: 0, transform: "translateY(-60%) scale(.25)" },
      {
        opacity: 1,
        transform: "scale(1.16)",
        filter: "brightness(2.5)",
        offset: 0.45,
      },
      { transform: "none", filter: "none" },
    ],
    800,
  );
};
$("#return").onclick = () => dialog.close();
function loop(ms) {
  requestAnimationFrame(loop);
  if (ms / 1000 - clock < 0.032) return;
  clock = ms / 1000;
  paint(
    $(dialog.open ? "dialog canvas" : ".stage canvas"),
    el,
    q,
    clock,
    burst,
  );
}
Promise.all(imgs.map((i) => i.decode())).then(() => {
  clock = performance.now() / 1000;
  renderGear();
  requestAnimationFrame(loop);
  window.ready = true;
});
