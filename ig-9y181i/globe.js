/* Вход на страницу через настоящий шар: крути Землю, нажми материк – попадаешь в сцену.
   Карта и разметка материков – из «живого глобуса» (window.GLOBE в data.js). */
(function () {
'use strict';
const G = window.GLOBE, C = window.PAGE && window.PAGE.globe;
const root = document.getElementById('globe'), open = document.getElementById('bglobe');
if (!G || !C || !root) { if (open) open.hidden = true; return; }
const wrap = root.querySelector('.gwrap'), cv = root.querySelector('canvas'), say = root.querySelector('.gsay'), skip = root.querySelector('.gskip');
const R = Math.PI / 180, RS = 1.08;
const NAME = { 1: 'Евразия', 2: 'Африка', 3: 'Северная Америка', 4: 'Южная Америка', 5: 'Австралия', 6: 'Антарктида', 7: 'остров',
  11: 'Тихий океан', 12: 'Атлантический океан', 13: 'Индийский океан', 14: 'Северный Ледовитый океан', 15: 'Каспийское море' };
const LABELS = [[1, 80, 50], [2, 19, 9], [3, -101, 50], [4, -60, -10], [5, 134, -25], [6, 0, -82]];
const CENTER = { 2: [19, 4], 4: [-60, -15] };
const START = { 2: [54, 12], 4: [-18, 0] };          // нужный материк виден сбоку – его надо «докрутить»

const gl = cv.getContext('webgl', { antialias: true, premultipliedAlpha: false });
if (!gl) { root.hidden = true; open.hidden = true; return; }
const VS = 'attribute vec2 p;varying vec2 q;void main(){q=p;gl_Position=vec4(p,0.,1.);}';
const FS = 'precision highp float;varying vec2 q;uniform sampler2D tc,ti;uniform vec3 E,Nn,F;uniform float sel,t,rs,px,pr;' +
  'float idAt(vec2 uv){return floor(texture2D(ti,uv).r*255./16.+.5);}' +
  'void main(){vec2 v=q*rs;float r2=dot(v,v);vec4 c;' +
  'if(r2>1.){float a=clamp(1.-(sqrt(r2)-1.)/.07,0.,1.);gl_FragColor=vec4(.45,.7,1.,a*a*.55);return;}' +
  'float z=sqrt(1.-r2);vec3 w=v.x*E+v.y*Nn+z*F;float la=asin(clamp(w.z,-1.,1.)),lo=atan(w.y,w.x);' +
  'vec2 uv=vec2(fract(lo/6.2831853+.5),.5-la/3.1415927);c=texture2D(tc,uv);' +
  'float e=px*2.6/2048.;bool on=abs(idAt(uv)-sel)<.5;' +
  'bool edge=on&&(abs(idAt(uv+vec2(e,0.))-sel)>.5||abs(idAt(uv-vec2(e,0.))-sel)>.5||abs(idAt(uv+vec2(0.,e*2.))-sel)>.5||abs(idAt(uv-vec2(0.,e*2.))-sel)>.5);' +
  'if(edge)c.rgb=vec3(1.,.85,.15);else if(on)c.rgb=mix(c.rgb,vec3(1.,.95,.6),.16+.16*sin(t*4.));' +
  'float rho=sqrt(r2);c.rgb*=clamp(1.08-.32*rho*rho*rho-.06*(v.x-v.y),.6,1.1);' +
  'float a=clamp((1.-rho)*pr,0.,1.);gl_FragColor=vec4(mix(vec3(.45,.7,1.),c.rgb,a),1.);}';
function shader(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; }
const prog = gl.createProgram();
gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
const pa = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(pa); gl.vertexAttribPointer(pa, 2, gl.FLOAT, false, 0, 0);
const U = n => gl.getUniformLocation(prog, n);
gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

let ready = 0, ids = null;
function texture(src, unit, smooth) {
  const tex = gl.createTexture(), im = new Image();
  im.onload = () => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    const f = smooth ? gl.LINEAR : gl.NEAREST;
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (!smooth) { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); ids = { w: im.width, h: im.height, d: x.getImageData(0, 0, im.width, im.height).data }; }
    ready++;
  };
  im.src = src;
}
texture(G.map, 0, true); texture(G.id, 1, false);
gl.uniform1i(U('tc'), 0); gl.uniform1i(U('ti'), 1);

const labels = LABELS.map(([k, lo, la]) => {
  const d = document.createElement('div'); d.className = 'glb' + (k === C.here ? ' here' : '');
  d.innerHTML = NAME[k].replace(' ', '<br>') + (k === C.here ? '<i>нажми!</i>' : '');
  wrap.appendChild(d); return { d, k, lo, la };
});

let lon0 = 0, lat0 = 0, vlon = 0, drag = null, moved = 0, touched = false, fly = null, size = 0, t0 = performance.now(), last = 0, raf = 0;
function basis() {
  const l = lon0 * R, p = lat0 * R;
  return { f: [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)], e: [-Math.sin(l), Math.cos(l), 0], n: [-Math.sin(p) * Math.cos(l), -Math.sin(p) * Math.sin(l), Math.cos(p)] };
}
function proj(lo, la, B) {
  const w = [Math.cos(la * R) * Math.cos(lo * R), Math.cos(la * R) * Math.sin(lo * R), Math.sin(la * R)], d = a => w[0] * a[0] + w[1] * a[1] + w[2] * a[2];
  return [d(B.e), d(B.n), d(B.f)];
}
function fit() {
  const box = root.querySelector('.gbox');
  size = Math.floor(Math.min(box.clientWidth - 8, box.clientHeight - 8, 560));
  wrap.style.width = wrap.style.height = size + 'px';
  const d = Math.min(window.devicePixelRatio || 1, 2); cv.width = cv.height = Math.round(size * d); gl.viewport(0, 0, cv.width, cv.height);
}
const turn = (a, b) => ((b - a + 540) % 360) - 180;
function frame(now) {
  if (root.hidden) { raf = 0; return; }
  const k = Math.min(4, (now - (last || now)) / 16.7); last = now;
  if (fly) {
    const s = 1 - Math.pow(.88, k);
    lon0 += turn(lon0, fly.lo) * s; lat0 += (fly.la - lat0) * s;
    if (Math.abs(turn(lon0, fly.lo)) + Math.abs(fly.la - lat0) < 2.5 && !fly.done) { fly.done = true; fly.then(); }
  } else if (!drag) {
    if (!touched) lon0 = START[C.here][0] + Math.sin((now - t0) / 1600) * 11;
    else { lon0 += vlon * k; vlon *= Math.pow(.94, k); }
  }
  lat0 = Math.max(-70, Math.min(70, lat0));
  const B = basis();
  if (ready === 2) {
    gl.uniform3fv(U('E'), B.e); gl.uniform3fv(U('Nn'), B.n); gl.uniform3fv(U('F'), B.f);
    gl.uniform1f(U('sel'), C.here); gl.uniform1f(U('t'), (now - t0) / 1000); gl.uniform1f(U('rs'), RS);
    gl.uniform1f(U('px'), Math.max(1.5, 2048 / (cv.width / RS) * 1.2)); gl.uniform1f(U('pr'), cv.width / 2 / RS / 1.5);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  const r = size / 2 / RS, c = size / 2;
  labels.forEach(o => {
    const [x, y, z] = proj(o.lo, o.la, B);
    o.d.style.left = (c + x * r) + 'px'; o.d.style.top = (c - y * r) + 'px';
    o.d.style.opacity = z > .3 ? Math.min(1, (z - .3) * 4) : 0;
  });
  raf = requestAnimationFrame(frame);
}
function show() {
  root.hidden = false; root.classList.remove('go');
  lon0 = START[C.here][0]; lat0 = START[C.here][1]; vlon = 0; touched = false; fly = null; t0 = performance.now(); last = 0;
  tell('Покрути Землю пальцем<br>и нажми на <b>' + C.acc + '</b>');
  fit(); if (!raf) raf = requestAnimationFrame(frame);
}
// одна строчная обёртка, чтобы «!» не уезжал на отдельную строку
function tell(t) { say.innerHTML = '<span>' + t + '</span>'; }
function enter() { root.classList.add('go'); setTimeout(() => { root.hidden = true; root.classList.remove('go'); }, 620); }
function goto(k) {
  const to = CENTER[k];
  fly = { lo: to[0], la: to[1], then: () => {
    if (k === C.here) enter();
    else { root.classList.add('go'); setTimeout(() => { location.href = C.other.url + '#scene'; }, 420); }
  } };
}
function idAt(lo, la) {
  if (!ids) return 0;
  const x = Math.floor((((lo / 360 + .5) % 1) + 1) % 1 * ids.w), y = Math.min(ids.h - 1, Math.floor((.5 - la / 180) * ids.h));
  return Math.round(ids.d[(y * ids.w + x) * 4] / 16);
}
function pick(e) {
  const b = cv.getBoundingClientRect(), r = b.width / 2 / RS, X = (e.clientX - b.left - b.width / 2) / r, Y = -(e.clientY - b.top - b.height / 2) / r, r2 = X * X + Y * Y;
  if (r2 > 1) return;
  const B = basis(), z = Math.sqrt(1 - r2), w = [0, 1, 2].map(i => X * B.e[i] + Y * B.n[i] + z * B.f[i]);
  const k = idAt(Math.atan2(w[1], w[0]) / R, Math.asin(w[2]) / R);
  if (!k) return;
  if (k === C.here) { tell('<b>' + NAME[k] + '!</b> Верно!'); goto(k); }
  else if (C.other && k === C.other.id) { tell('Это <b>' + NAME[k] + '</b>. Летим туда!'); goto(k); }
  else tell('Это ' + NAME[k] + '.<br>Найди <b>' + C.acc + '</b>!');
}
wrap.addEventListener('pointerdown', e => {
  if (fly) return;
  drag = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = 0; vlon = 0; touched = true;
  try { wrap.setPointerCapture(e.pointerId); } catch (_) {}
});
wrap.addEventListener('pointermove', e => {
  if (!drag || fly) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y, k = 180 / (size / RS), dt = Math.max(8, performance.now() - drag.t);
  moved += Math.abs(dx) + Math.abs(dy);
  lon0 -= dx * k * .9; lat0 += dy * k * .9; vlon = -dx * k * .9 / dt * 16;
  drag = { x: e.clientX, y: e.clientY, t: performance.now() };
});
wrap.addEventListener('pointerup', e => { if (drag && moved < 10) pick(e); drag = null; if (Math.abs(vlon) < .3) vlon = 0; });
wrap.addEventListener('pointercancel', () => { drag = null; });
skip.onclick = enter;
open.onclick = show;
window.addEventListener('resize', () => { if (!root.hidden) fit(); });
if (location.hash !== '#scene') show(); else root.hidden = true;
window.GLOBUS = { show, get view() { return { lon: lon0, lat: lat0, hidden: root.hidden }; },
  at(lo, la) { const B = basis(), [x, y, z] = proj(lo, la, B), b = cv.getBoundingClientRect(), r = b.width / 2 / RS; return { x: b.left + b.width / 2 + x * r, y: b.top + b.height / 2 - y * r, front: z > 0 }; } };
})();
