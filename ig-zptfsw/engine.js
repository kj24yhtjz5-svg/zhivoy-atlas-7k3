/* Живая страница пальцем: панорама с параллаксом + объёмные фигуры (WebGL). Без внешних библиотек. */
(function () {
'use strict';
const C = window.PAGE, TEX = window.TEX;
const $ = s => document.querySelector(s);
const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };
const scene = $('#scene'), world = $('#world'), au = $('#au');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const YAW = .36, PIT = .25;   // фигуры плоские – поворот только до ±21°, мордочки не пропадают

/* маски силуэтов – для точного попадания пальцем и для объёма */
const HM = {};
for (const k in TEX) {
  const t = TEX[k]; const bin = atob(t.hm); const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  HM[k] = a;
}

/* ---------- сцена ---------- */
let VW = 0, VH = 0, S = 1;
const cam = { x: C.start.x, y: C.start.y }, vel = { x: 0, y: 0 };
const tilt = { x: 0, y: 0 };
let glide = null;
const layers = [];   // {e, x, y, w, h, p, ax, ay}

function place(e, x, y, w, h, p, ax, ay) {
  const L = { e, x, y, w, h, p: p || 1, ax: ax == null ? .5 : ax, ay: ay == null ? 1 : ay };
  layers.push(L); world.appendChild(e); return L;
}
C.bg.forEach(b => { const i = new Image(); i.src = b.src; i.className = 'bg'; i.draggable = false; place(i, b.x, b.y, b.w, b.h, 1, 0, 0); });

const items = C.items, byId = {};
items.forEach(it => {
  byId[it.id] = it;
  if (it.kind === 'animal' && it.x != null) {
    const t = TEX[it.tex];
    it.w = it.h * t.w / t.h;
    const box = el('div', 'an'); box.style.zIndex = 10 + Math.round(it.y / 20);
    const sh = el('div', 'shadow', box);
    if (it.noShadow) sh.remove();
    const img = el('img', 'br', box); img.src = t.src; img.draggable = false;
    img.style.animationDelay = (-Math.random() * 4) + 's';
    img.dataset.id = it.id;
    it.layer = place(box, it.x, it.y, it.w, it.h, it.p);
    it.img = img;
  }
  if (it.label) {
    const l = el('button', 'lab' + (it.kind === 'place' ? ' pl' : ''), null, '<b>' + it.name + '</b>');
    l.style.setProperty('--c', it.color); if (it.tag) l.innerHTML = it.tag; l.dataset.id = it.id; l.setAttribute('aria-label', it.name);
    it.lab = l; place(l, it.label.x, it.label.y, 0, 0, it.p, .5, 0);
  }
  if (it.dot) {
    const d = el('button', 'dot'); d.style.setProperty('--c', it.color); d.dataset.id = it.id; d.setAttribute('aria-label', it.name);
    place(d, it.dot.x, it.dot.y, 0, 0, it.p, .5, .5);
    if (it.label) {
      const ln = el('div', 'lead'); ln.style.setProperty('--c', it.color);
      const y1 = it.label.y < it.dot.y ? it.label.y + 30 : it.dot.y, y2 = it.label.y < it.dot.y ? it.dot.y : it.label.y;
      place(ln, it.dot.x, y1, 0, Math.max(0, y2 - y1), it.p, .5, 0);
    }
  }
});
(C.fg || []).forEach(f => {
  const i = new Image(); i.src = f.src; i.className = 'fg' + (f.flip ? ' flip' : ''); i.draggable = false;
  place(i, f.x, f.y, f.w, f.h, f.p, .5, 1);
});

/* мальчики рядом с жирафом: ребёнок считает сам */
if (C.boys) {
  const B = C.boys, t = TEX[B.tex], bh = byId[B.of].h / B.max, bw = bh * t.w / t.h;
  const boys = [];
  for (let i = 0; i < B.max; i++) {
    const b = el('img', 'boy'); b.src = t.src; b.draggable = false; b.dataset.boy = '1';
    b.style.zIndex = 40 + i;
    place(b, B.x, B.y - i * bh, bw, bh, B.p);
    if (i) b.classList.add('off');
    boys.push(b);
  }
  const btn = el('button', 'lab boybtn', null, '<b>+ мальчик</b>'); btn.dataset.boy = '1'; btn.style.setProperty('--c', '#2e8b3d');
  place(btn, B.x, B.y + 12, 0, 0, B.p, .5, 0).keep = byId[B.of].x;
  let n = 1;
  const sign = el('div', 'sign', null, B.text);
  C.addBoy = () => {
    n = n >= B.max ? 1 : n + 1;
    boys.forEach((b, i) => b.classList.toggle('off', i >= n));
    btn.innerHTML = '<b>' + (n >= B.max ? 'ещё раз' : '+ мальчик') + '</b>';
    sign.innerHTML = n >= B.max ? 'Жираф&nbsp;– как ' + B.max + '&nbsp;мальчика!' : B.text;
    sign.classList.toggle('win', n >= B.max);
  };
  place(sign, B.sign.x, B.sign.y, B.sign.w, 0, B.p, .5, 0).keep = byId[B.of].x;
}

function limits() {
  const hw = VW / 2 / S, hh = VH / 2 / S;
  return { x0: hw, x1: Math.max(hw, C.world.w - hw), y0: hh, y1: Math.max(hh, C.world.h - hh) };
}
function resize() {
  VW = scene.clientWidth; VH = scene.clientHeight;
  S = VH / C.viewH;
  S = Math.max(S, VW / C.world.w, VH / C.world.h);
  layers.forEach(L => {
    if (L.w) L.e.style.width = Math.min(L.w * S, L.keep ? VW - 16 : 1e9) + 'px';
    if (L.h) L.e.style.height = (L.h * S) + 'px';
  });
  scene.style.setProperty('--u', S + 'px');
  dirty = true;
}
let dirty = true;
function draw() {
  const lm = limits();
  cam.x = clamp(cam.x, lm.x0, lm.x1); cam.y = clamp(cam.y, lm.y0, lm.y1);
  for (const L of layers) {
    const w = L.w && !L.keep ? L.w * S : L.e.offsetWidth, h = L.h ? L.h * S : L.e.offsetHeight;
    const d = L.p - 1;
    let x = (L.x - cam.x) * L.p * S + VW / 2 - w * L.ax + tilt.x * d * S * 260 + (L.p !== 1 ? tilt.x * S * 6 : 0);
    if (L.keep != null) {                        // плашка задания и кнопка не уезжают за край
      const a = (L.keep - cam.x) * S + VW / 2, on = a > 20 && a < VW - 20;
      L.e.style.visibility = on ? '' : 'hidden';
      x = clamp(x, 8, VW - w - 8);
    }
    const y = (L.y - (C.axis === 'x' ? C.world.h / 2 : cam.y)) * (C.axis === 'x' ? 1 : L.p) * S + VH / 2 - h * L.ay;
    L.e.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
  }
  placeHint();
  if (C.axis === 'xy') {
    const k = (cam.y - lm.y0) / Math.max(1, lm.y1 - lm.y0);
    $('#lvl i').style.top = (k * 100) + '%';
  } else {
    const k = (cam.x - lm.x0) / Math.max(1, lm.x1 - lm.x0);
    $('#pos i').style.left = (k * 100) + '%';
  }
}
function placeHint() {
  const h = $('#hint'); if (!h || h.classList.contains('gone')) return;
  const s = scene.getBoundingClientRect(), r = h.getBoundingClientRect(), hh = r.height, x0 = r.left - 4, x1 = r.right + 4;
  const rects = q => [...scene.querySelectorAll(q)].filter(e => e.style.visibility !== 'hidden')
    .map(e => e.getBoundingClientRect()).filter(b => b.width && b.right > x0 && b.left < x1);
  const signs = rects('.lab,.sign,#lvl button,#pos,.boy:not(.off)'), beasts = rects('.an .br');
  // сначала ищем место без подписей и зверей, если такого нет – хотя бы без подписей
  for (const busy of [signs.concat(beasts), signs])
    for (let top = s.bottom - hh - 8; top > s.top + 18; top -= 4)
      if (!busy.some(b => b.bottom > top - 3 && b.top < top + hh + 3)) { h.style.top = (top - s.top) + 'px'; h.style.bottom = 'auto'; return; }
}
let last = performance.now();
function tick(now) {
  const dt = Math.min(50, now - last); last = now;
  if (glide) {
    const k = 1 - Math.pow(.992, dt);
    cam.x += (glide.x - cam.x) * k; cam.y += (glide.y - cam.y) * k; dirty = true;
    const lm = limits();
    if (Math.abs(clamp(glide.x, lm.x0, lm.x1) - cam.x) + Math.abs(clamp(glide.y, lm.y0, lm.y1) - cam.y) < 4) { const cb = glide.cb; glide = null; if (cb) cb(); }
  } else if (!drag && (Math.abs(vel.x) > .01 || Math.abs(vel.y) > .01)) {
    cam.x += vel.x * dt; cam.y += vel.y * dt;
    const f = Math.pow(.995, dt); vel.x *= f; vel.y *= f; dirty = true;
  }
  if (dirty) { draw(); dirty = false; }
  if (V.open && V.mesh) V.frame(dt);
  requestAnimationFrame(tick);
}

/* ---------- палец и мышь ---------- */
let drag = null;
const hideHint = () => $('#hint').classList.add('gone');
scene.addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false, target: e.target };
  vel.x = vel.y = 0; glide = null;
  try { scene.setPointerCapture(e.pointerId); } catch (_) {}
});
scene.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse' && !drag) {
    const r = scene.getBoundingClientRect(); tilt.x = -((e.clientX - r.left) / r.width - .5) * .5; dirty = true;
    scene.style.cursor = hit(e.clientX, e.clientY, e.target) ? 'pointer' : 'grab';
    return;
  }
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now(), dt = Math.max(8, now - drag.t);
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 9) { drag.moved = true; hideHint(); }
  if (drag.moved) {
    cam.x -= dx / S;                                   // в стороны – тянем картинку
    if (C.axis === 'xy') cam.y += dy / S * 1.5;        // вверх – палец ведёт взгляд вверх
    vel.x = -dx / S / dt; vel.y = C.axis === 'xy' ? dy / S * 1.5 / dt : 0;
    dirty = true;
  }
  drag.x = e.clientX; drag.y = e.clientY; drag.t = now;
});
function end(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (performance.now() - d.t > 90) vel.x = vel.y = 0;
  vel.x = clamp(vel.x, -3, 3); vel.y = clamp(vel.y, -3, 3);
  if (!d.moved && e.type === 'pointerup') { vel.x = vel.y = 0; tap(e.clientX, e.clientY, d.target); }
}
scene.addEventListener('pointerup', end);
scene.addEventListener('pointercancel', end);
scene.addEventListener('wheel', e => {
  e.preventDefault(); hideHint(); glide = null;
  if (C.axis === 'xy') { cam.x += e.deltaX / S; cam.y += e.deltaY / S; } else cam.x += (e.deltaX + e.deltaY) / S;
  dirty = true;
}, { passive: false });
scene.addEventListener('keydown', e => {   // кнопки на сцене с клавиатуры
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  if (e.target.dataset.id) openItem(e.target.dataset.id); else if (e.target.dataset.boy && C.addBoy) C.addBoy();
});
window.addEventListener('deviceorientation', e => { if (e.gamma != null && !drag) { tilt.x = clamp(e.gamma / 45, -.5, .5); dirty = true; } });

function hit(px, py, target) {
  if (target && target.closest) {
    const t = target.closest('.lab,.dot,.boy,.boybtn');
    if (t) return t.dataset.boy ? { boy: true } : { id: t.dataset.id };
  }
  const an = items.filter(i => i.img).sort((a, b) => b.y - a.y);
  for (const it of an) {
    const r = it.img.getBoundingClientRect(), u = (px - r.left) / r.width, v = (py - r.top) / r.height;
    if (u < 0 || v < 0 || u > 1 || v > 1) continue;
    const t = TEX[it.tex], gx = Math.round(u * (t.gw - 1)), gy = Math.round(v * (t.gh - 1));
    for (let j = -4; j <= 4; j += 2) for (let i = -4; i <= 4; i += 2)
      if (HM[it.tex][clamp(gy + j, 0, t.gh - 1) * t.gw + clamp(gx + i, 0, t.gw - 1)]) return { id: it.id };
  }
  return null;
}
function tap(px, py, target) {
  const h = hit(px, py, target);
  if (!h) return;
  hideHint();
  if (h.boy) { if (C.addBoy) C.addBoy(); return; }
  openItem(h.id, { x: px, y: py });
}
function goTo(it, cb) {
  const f = it.focus || (it.x != null ? { x: it.x, y: it.y - it.h / 2 } : it.dot || it.label);
  if (!f) { if (cb) cb(); return; }
  vel.x = vel.y = 0; glide = { x: f.x, y: f.y, cb };
}

/* ---------- карточка ---------- */
const card = $('#card'), stage = $('#stage'), cv = $('#gl'), flat = $('#flat'), cname = $('#cname'), cfact = $('#cfact'), cnote = $('#cnote'), bsnd = $('#bsnd'), bmore = $('#bmore'), tip = $('#tip');
const seen = new Set();
let tipT = 0;
const V = { open: false, mesh: null, yaw: 0, pit: 0, vy: 0, vp: 0, idle: 9e9, t: 0, spin: false };

function play() { if (!au.src) return; au.currentTime = 0; au.play().then(() => bsnd.classList.add('on')).catch(() => {}); }
au.onended = () => bsnd.classList.remove('on');
bsnd.onclick = play;

function say(name, fact, color) { cname.textContent = name; cfact.textContent = fact; cname.style.color = color; }

function openItem(id, from) {
  const it = byId[id];
  hideHint();
  seen.add(id);
  const chip = document.querySelector('.chip[data-id="' + id + '"]'); if (chip) chip.classList.add('seen');
  $('#count').textContent = seen.size + ' из ' + items.length;
  V.open = true; V.mesh = null; V.item = it;
  card.hidden = false; card.dataset.id = id;
  say(it.name, it.fact, it.color);
  cnote.textContent = it.note || ''; cnote.hidden = !it.note;
  bsnd.hidden = !it.snd; bsnd.classList.remove('on');
  bmore.hidden = !it.more;
  if (it.more) { bmore.textContent = it.more.text; bmore.onclick = () => openItem(it.more.id); }
  au.pause();
  if (it.snd) { au.src = it.snd; play(); } else au.removeAttribute('src');
  flat.innerHTML = ''; flat.style.transform = '';
  cv.hidden = it.kind !== 'animal'; flat.hidden = it.kind === 'animal';
  $('#ground').hidden = it.kind !== 'animal';
  clearTimeout(tipT); tip.classList.remove('gone'); tip.textContent = it.kind === 'animal' ? 'крути пальцем' : it.kind === 'map' ? 'нажми на точку на карте' : 'наклоняй пальцем';
  if (it.kind === 'animal') startModel(it);
  else if (it.kind === 'place') { const i = el('img', 'pic', flat); const fit = () => { const k = Math.min(stage.clientWidth * .94 / i.naturalWidth, stage.clientHeight * .95 / i.naturalHeight); i.style.width = i.naturalWidth * k + 'px'; i.style.height = i.naturalHeight * k + 'px'; }; i.onload = fit; i.src = it.pic; i.alt = it.name; }
  else drawMap(it);
  const r = stage.getBoundingClientRect();
  stage.style.transition = 'none';
  stage.style.transformOrigin = from ? (from.x - r.left) + 'px ' + (from.y - r.top) + 'px' : '50% 80%';
  stage.style.transform = 'scale(.15)';
  stage.getBoundingClientRect();
  stage.style.transition = 'transform .45s cubic-bezier(.25,1.35,.5,1)';
  stage.style.transform = 'scale(1)';
}
function closeCard() { card.hidden = true; V.open = false; V.mesh = null; au.pause(); }
$('#back').onclick = closeCard;
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeCard(); $('#zap').hidden = true; } });

function drawMap(it) {
  const M = C.map, NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + M.w + ' ' + M.h); svg.setAttribute('class', 'map');
  const k = M.w / 1000;
  let h = '<image href="' + M.src + '" width="' + M.w + '" height="' + M.h + '"/>';
  h += '<path d="' + M.river + '" fill="none" stroke="#fff" stroke-width="' + 26 * k + '" stroke-linecap="round" stroke-linejoin="round"/>';
  h += '<path d="' + M.river + '" fill="none" stroke="#1450c8" stroke-width="' + 15 * k + '" stroke-linecap="round" stroke-linejoin="round"/>';
  M.marks.forEach((m, i) => {
    h += '<g class="mk" data-i="' + i + '" tabindex="0" role="button" aria-label="' + m.label + '">';
    if (!m.noDot) h += '<circle cx="' + m.x + '" cy="' + m.y + '" r="' + 26 * k + '" fill="' + m.color + '" stroke="#fff" stroke-width="' + 9 * k + '"/>';
    h += '<circle cx="' + m.x + '" cy="' + m.y + '" r="' + 90 * k + '" fill="transparent"/>';
    h += '<text x="' + m.tx + '" y="' + m.ty + '" text-anchor="' + (m.anchor || 'middle') + '" font-size="' + 58 * k + '" font-weight="bold" fill="' + m.color + '" stroke="#fff" stroke-width="' + 14 * k + '" paint-order="stroke">' + m.label + '</text></g>';
  });
  svg.innerHTML = h; flat.appendChild(svg);
}
function markClick(g) {
  const m = C.map.marks[+g.dataset.i];
  say(m.name, m.fact, m.color);
  bmore.hidden = !m.more;
  if (m.more) { bmore.textContent = m.more.text; bmore.onclick = () => openItem(m.more.id); }
}

/* наклон и вращение пальцем */
let td = null;
stage.addEventListener('pointerdown', e => {
  clearTimeout(tipT);
  td = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, rx: 0, ry: 0, mk: e.target.closest && e.target.closest('.mk') };
  V.vy = V.vp = 0; V.idle = 0; V.held = true;
  try { stage.setPointerCapture(e.pointerId); } catch (_) {}
});
stage.addEventListener('pointermove', e => {
  if (!td || e.pointerId !== td.id) return;
  const dx = e.clientX - td.x, dy = e.clientY - td.y; td.x = e.clientX; td.y = e.clientY;
  if (V.mesh) {
    V.yaw = clamp(V.yaw + dx * .007, -YAW, YAW); V.pit = clamp(V.pit + dy * .005, -PIT, PIT);
    V.vy = dx * .007 / 16; V.idle = 0;
    if (Math.abs(e.clientX - td.sx) > 9) tip.classList.add('gone');
  } else if (!flat.hidden) {
    td.ry = clamp(td.ry + dx * .25, -28, 28); td.rx = clamp(td.rx - dy * .2, -22, 22);
    flat.style.transform = 'perspective(900px) rotateX(' + td.rx + 'deg) rotateY(' + td.ry + 'deg)';
  }
});
function tend(e) {
  if (!td || e.pointerId !== td.id) return;
  if (td.mk && e.type === 'pointerup' && Math.hypot(e.clientX - td.sx, e.clientY - td.sy) < 10) markClick(td.mk);
  td = null; V.held = false; V.idle = 0;
  tipT = setTimeout(() => tip.classList.remove('gone'), 2200);
}
stage.addEventListener('pointerup', tend); stage.addEventListener('pointercancel', tend);
stage.addEventListener('keydown', e => { const g = e.target.closest && e.target.closest('.mk'); if (g && (e.key === 'Enter' || e.key === ' ')) markClick(g); });

/* ---------- WebGL: объёмная фигура из плоской картинки ---------- */
const gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
let prog, loc, cache = {};
function initGL() {
  if (!gl) return;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER,
    'attribute vec3 p;attribute vec3 n;attribute vec2 uv;uniform mat3 R;uniform vec2 sc;varying vec2 t;varying vec3 nn;varying float rim;varying float zz;' +
    'void main(){vec3 q=R*p;nn=R*n;t=uv;rim=1.0-abs(n.z);zz=abs(p.z);float w=1.0-q.z/3.2;gl_Position=vec4(q.x*sc.x,q.y*sc.y,-q.z*0.5*w,w);}'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER,
    'precision mediump float;uniform sampler2D s;uniform vec3 ec;uniform float side;varying vec2 t;varying vec3 nn;varying float rim;varying float zz;' +
    'void main(){vec4 c=texture2D(s,t);if(c.a<0.4)discard;vec3 n=normalize(nn);' +
    'float d=max(dot(n,normalize(vec3(-0.45,0.6,0.75))),0.0);float l=0.66+0.48*d;' +
    'float g=pow(max(dot(n,normalize(vec3(-0.25,0.35,1.0))),0.0),24.0)*0.10;' +
    'float a=smoothstep(0.4,0.85,c.a);vec3 col=mix(c.rgb,ec,max(smoothstep(0.2,0.65,rim),1.0-smoothstep(0.0,0.035,zz))*side);gl_FragColor=vec4(min(col*l+g,1.0)*a,a);}'));
  gl.linkProgram(prog); gl.useProgram(prog);
  loc = { p: gl.getAttribLocation(prog, 'p'), n: gl.getAttribLocation(prog, 'n'), uv: gl.getAttribLocation(prog, 'uv'), R: gl.getUniformLocation(prog, 'R'), sc: gl.getUniformLocation(prog, 'sc'), ec: gl.getUniformLocation(prog, 'ec'), side: gl.getUniformLocation(prog, 'side') };
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}
function buildMesh(key) {
  if (cache[key]) return cache[key];
  const t = TEX[key], h = HM[key], gw = t.gw, gh = t.gh, big = Math.max(gw - 1, gh - 1);
  const W = (gw - 1) / big * 2, H = (gh - 1) / big * 2, Z = t.zmax / big * 2;
  const z = (i, j) => h[clamp(j, 0, gh - 1) * gw + clamp(i, 0, gw - 1)] / 255 * Z;
  const data = new Float32Array(gw * gh * 2 * 8);
  let o = 0;
  for (const side of [1, -1]) for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const x = i / (gw - 1) * W - W / 2, y = H / 2 - j / (gh - 1) * H;
    const step = 2 / big;
    const dx = (z(i + 1, j) - z(i - 1, j)) / (2 * step), dy = (z(i, j - 1) - z(i, j + 1)) / (2 * step);
    const nx = -dx, ny = -dy, len = Math.hypot(nx, ny, 1);
    data.set([x, y, side * z(i, j), nx / len, ny / len, side / len, i / (gw - 1), j / (gh - 1)], o); o += 8;
  }
  const idx = [];
  for (let s = 0; s < 2; s++) for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
    const a = s * gw * gh + j * gw + i, b = a + 1, c = a + gw, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const m = { vb, ib, tex, n: idx.length, W, H, ready: false };
  const img = new Image();
  img.onload = () => { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); m.ready = true; };
  img.src = t.src;
  return cache[key] = m;
}
function startModel(it) {
  tip.classList.remove('gone');
  if (!gl) { cv.hidden = true; flat.hidden = false; const i = el('img', 'pic plain', flat); i.src = TEX[it.tex].src; return; }
  V.mesh = buildMesh(it.tex); V.yaw = -.3; V.pit = .06; V.vy = 0; V.idle = 9e9; V.t = 0; V.held = false;
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  cv.width = Math.round(cv.clientWidth * dpr); cv.height = Math.round(cv.clientHeight * dpr);
  gl.viewport(0, 0, cv.width, cv.height);
}
V.frame = function (dt) {
  const m = V.mesh, it = V.item;
  V.t += dt; V.idle += dt;
  if (!V.held) {
    if (Math.abs(V.vy) > .0004) {
      V.yaw += V.vy * dt; V.vy *= Math.pow(.997, dt);
      if (Math.abs(V.yaw) > YAW) { V.yaw = clamp(V.yaw, -YAW, YAW); V.vy = 0; }
    } else if (V.idle > 2500) {
      const goal = Math.sin(V.t / 1100) * .28, k = 1 - Math.pow(.997, dt);
      V.yaw += (goal - V.yaw) * k; V.pit += (.06 - V.pit) * k;
    }
  }
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (!m.ready) return;
  const cy = Math.cos(V.yaw), sy = Math.sin(V.yaw), cp = Math.cos(V.pit), sp = Math.sin(V.pit);
  gl.uniformMatrix3fv(loc.R, false, [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy]);
  const k = Math.min(cv.width / m.W, cv.height / m.H) * .9;
  gl.uniform2f(loc.sc, 2 * k / cv.width, 2 * k / cv.height);
  gl.uniform3fv(loc.ec, TEX[it.tex].edge); gl.uniform1f(loc.side, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.bindTexture(gl.TEXTURE_2D, m.tex);
  gl.enableVertexAttribArray(loc.p); gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(loc.n); gl.vertexAttribPointer(loc.n, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(loc.uv); gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 32, 24);
  gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
};

/* ---------- панель снизу, «Запомни!», уровни ---------- */
const chips = $('#chips');
items.forEach(it => {
  const b = el('button', 'chip', chips, '<span><img alt="" src="' + (it.thumb || (it.tex && TEX[it.tex].src)) + '"></span><em>' + (it.chip || it.name) + '</em>');
  b.dataset.id = it.id; b.style.setProperty('--c', it.color);
  b.onclick = () => {
    hideHint(); closeCard();
    if (it.kind === 'map' || it.x == null && !it.dot) { openItem(it.id); return; }
    // голос разрешается только сразу после нажатия, поэтому карточка открывается без задержки
    goTo(it); openItem(it.id);
  };
});
$('#count').textContent = '0 из ' + items.length;
const foot = chips.parentNode, arrows = [-1, 1].map(d => {
  const b = el('button', 'chmore ' + (d < 0 ? 'l' : 'r'), foot, d < 0 ? '‹' : '›');
  b.setAttribute('aria-label', d < 0 ? 'листать назад' : 'листать дальше');
  b.onclick = () => chips.scrollBy({ left: d * chips.clientWidth * .7, behavior: 'smooth' });
  return b;
});
function chipArrows() {
  arrows[0].hidden = chips.scrollLeft < 8;
  arrows[1].hidden = chips.scrollLeft > chips.scrollWidth - chips.clientWidth - 8;
}
chips.addEventListener('scroll', chipArrows, { passive: true }); window.addEventListener('resize', chipArrows); setTimeout(chipArrows, 0);
$('#bzap').onclick = () => { $('#zap').hidden = false; };
$('#zap').onclick = () => { $('#zap').hidden = true; };
if (C.axis === 'xy') {
  $('#up').onclick = () => { hideHint(); vel.x = vel.y = 0; glide = { x: cam.x, y: cam.y - C.viewH * .55 }; };
  $('#down').onclick = () => { hideHint(); vel.x = vel.y = 0; glide = { x: cam.x, y: cam.y + C.viewH * .55 }; };
}
window.addEventListener('resize', () => { resize(); if (V.open && V.mesh) { const keep = V.yaw; startModel(V.item); V.yaw = keep; } });
initGL(); resize(); draw(); requestAnimationFrame(tick);
window.LIVE = { cam, items, openItem, closeCard, V, limits, draw, look(x, y) { glide = null; vel.x = vel.y = 0; cam.x = x; if (y != null) cam.y = y; draw(); } };
})();
