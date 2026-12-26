/* Объёмная карта России на чистом WebGL. Без внешних библиотек, работает и из файла. */
(function () {
'use strict';
var M = window.MAP;
var EXAG = 45;                       // во сколько раз увеличена высота
var BASE = 0.003;                    // на сколько суша приподнята над морем (1 = 1000 км)
var FOV = 35 * Math.PI / 180;
var KW = M.kmW / 1000, KH = M.kmH / 1000, NX = M.nx, NY = M.ny, CH = 128;
var RAD = Math.PI / 180;

/* названия и факты – со страницы атласа 4-10 «Равнины и горы России»; Крым – со страницы 4-19 */
var ITEMS = [
  {k:'vost', n:1, c:'#1f7d33', lab:'Восточно-<br>Европейская<br>равнина', name:'ВОСТОЧНО-ЕВРОПЕЙСКАЯ РАВНИНА', fact:'Холмистая, одна из крупнейших.', side:-1},
  {k:'ural', n:2, c:'#8a4b1c', lab:'Уральские<br>горы', name:'УРАЛЬСКИЕ ГОРЫ', fact:'Невысокие: меньше 2000 метров.', side:1},
  {k:'zap',  n:3, c:'#13756b', lab:'Западно-<br>Сибирская<br>равнина', name:'ЗАПАДНО-СИБИРСКАЯ РАВНИНА', fact:'Самая плоская, много болот.', side:-1},
  {k:'sred', n:4, c:'#c2540a', lab:'Среднесибирское<br>плоскогорье', name:'СРЕДНЕСИБИРСКОЕ ПЛОСКОГОРЬЕ', fact:'Возвышенная равнина с крутыми склонами.', side:-1},
  {k:'kavkaz', n:5, c:'#2152b5', lab:'Кавказ', name:'КАВКАЗ', fact:'Самые высокие горы России. Вершина Эльбрус – 5642 м.', near:'Эльбрус<small>5642 м</small>', side:1},
  {k:'altaj', n:6, c:'#c2540a', lab:'Алтай', name:'АЛТАЙ', fact:'На юге Сибири. Название значит «золотой».', side:1},
  {k:'sayany', n:7, c:'#1f7d33', lab:'Саяны', name:'САЯНЫ', fact:'Горы на юге Сибири.', side:1},
  {k:'kamch', n:8, c:'#c62828', lab:'Камчатка', name:'КАМЧАТКА', fact:'Вулканы: около 30 действующих.', side:-1},
  {k:'krym', n:0, c:'#123f8c', lab:'Крым', name:'КРЫМ', fact:'На Южном берегу Крыма – субтропики.', side:1}
];
var BY = {}; ITEMS.forEach(function (it) { it.p = M.places[it.k]; BY[it.k] = it; });

var $ = function (id) { return document.getElementById(id); };
var canvas = $('gl'), stage = $('stage'), svg = $('lines'), box = $('labels');
$('ex').textContent = EXAG;

/* ---------- высоты ---------- */
var raw = atob(M.h), W1 = NX + 1, H1 = NY + 1;
var H = new Uint16Array(W1 * H1);
for (var i = 0; i < H.length; i++) H[i] = raw.charCodeAt(2 * i) | (raw.charCodeAt(2 * i + 1) << 8);
raw = null; M.h = null;
var rise = 0;
function hy(code, r) { return code ? BASE + (code - 1) * EXAG * 1e-6 * r : 0; }
function heightAt(u, v) {
  if (u < 0 || v < 0 || u > 1 || v > 1) return 0;
  var x = u * NX, y = v * NY, i = Math.min(NX - 1, x | 0), j = Math.min(NY - 1, y | 0), a = x - i, b = y - j, o = j * W1 + i;
  return (hy(H[o], rise) * (1 - a) + hy(H[o + 1], rise) * a) * (1 - b) + (hy(H[o + W1], rise) * (1 - a) + hy(H[o + W1 + 1], rise) * a) * b;
}
function world(uv) { return [(uv[0] - .5) * KW, heightAt(uv[0], uv[1]), (uv[1] - .5) * KH]; }

/* ---------- WebGL ---------- */
var opts = {antialias: true, alpha: true, powerPreference: 'high-performance'};
var gl = canvas.getContext('webgl2', opts), gl2 = !!gl;
if (!gl) gl = canvas.getContext('webgl', opts);
if (!gl) { $('load').textContent = 'Этот браузер не показывает объёмную карту.'; return; }

var VS = 'attribute vec4 a;uniform mat4 m;uniform float rise;varying vec2 t;varying vec3 p;varying float side;' +
  'void main(){float h=a.z>0.5?' + BASE.toFixed(4) + '+(a.z-1.0)*' + (EXAG * 1e-6).toFixed(8) + '*rise:0.0;' +
  'side=0.0;' +
  'float y=h;if(a.w>0.5&&a.w<1.5)y=h-0.03;if(a.w>1.5){y=-0.16;side=1.0;}' +
  't=a.xy;p=vec3((a.x-0.5)*' + KW.toFixed(5) + ',y,(a.y-0.5)*' + KH.toFixed(5) + ');gl_Position=m*vec4(p,1.0);}';
var FS = '#extension GL_OES_standard_derivatives : enable\nprecision highp float;uniform sampler2D tex;varying vec2 t;varying vec3 p;varying float side;' +
  'void main(){vec3 c=texture2D(tex,t).rgb;' +
  '\n#ifdef GL_OES_standard_derivatives\n' +
  'vec3 n=normalize(cross(dFdx(p),dFdy(p)));if(n.y<0.0)n=-n;' +
  'float l=max(dot(n,normalize(vec3(-0.55,0.62,-0.35))),0.0);' +
  'c*=mix(1.0,0.76+0.40*l,smoothstep(0.02,0.35,1.0-n.y));' +
  '\n#endif\n' +
  'if(side>0.02)c=mix(vec3(0.36,0.19,0.10),vec3(0.60,0.34,0.16),smoothstep(-0.16,0.0,p.y));' +
  'gl_FragColor=vec4(c,1.0);}';

if (gl2) {   // тот же код для WebGL 2
  VS = '#version 300 es\n' + VS.replace('attribute', 'in').replace(/varying/g, 'out');
  FS = '#version 300 es\n' + FS.replace('#extension GL_OES_standard_derivatives : enable\n', '')
    .replace('precision highp float;', 'precision highp float;out vec4 frag;').replace(/varying/g, 'in')
    .replace(/#ifdef GL_OES_standard_derivatives|#endif/g, '').replace('texture2D', 'texture').replace('gl_FragColor', 'frag');
} else gl.getExtension('OES_standard_derivatives');

function sh(type, src) {
  var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
var prog, aLoc, uM, uRise, chunks = [], index = {}, texture, texReady = false, lost = false;

function makeIndex(step) {
  var n = CH / step, idx = [], W = CH + 1, base = W * W, i, j;
  for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
    var a = j * step * W + i * step, b = a + step, c = a + step * W, d = c + step;
    idx.push(a, c, b, b, c, d);
  }
  for (var e = 0; e < 4; e++) for (i = 0; i < n; i++) {        // юбки по краям куска
    var k = i * step, k2 = k + step;
    var top = function (q) { return e === 0 ? q : e === 1 ? CH * W + q : e === 2 ? q * W : q * W + CH; };
    var bot = function (q) { return base + e * W + q; };
    idx.push(top(k), bot(k), top(k2), top(k2), bot(k), bot(k2));
  }
  var buf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  return {buf: buf, n: idx.length};
}

function makeChunk(cx, cy) {
  var W = CH + 1, data = new Float32Array((W * W + 4 * W) * 4), o = 0, max = 0, i, j;
  function put(gx, gy, flag) {
    var c = H[gy * W1 + gx];
    data[o++] = gx / NX; data[o++] = gy / NY; data[o++] = c; data[o++] = flag;
    if (c > max) max = c;
  }
  for (j = 0; j < W; j++) for (i = 0; i < W; i++) put(cx * CH + i, cy * CH + j, 0);
  var outer = [cy === 0, cy === NY / CH - 1, cx === 0, cx === NX / CH - 1];
  for (var e = 0; e < 4; e++) for (i = 0; i < W; i++) {
    var gx = e < 2 ? cx * CH + i : cx * CH + (e === 3 ? CH : 0);
    var gy = e < 2 ? cy * CH + (e === 1 ? CH : 0) : cy * CH + i;
    put(gx, gy, outer[e] ? 2 : 1);
  }
  var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return {buf: buf, max: max, x0: (cx * CH / NX - .5) * KW, x1: ((cx + 1) * CH / NX - .5) * KW,
          z0: (cy * CH / NY - .5) * KH, z1: ((cy + 1) * CH / NY - .5) * KH};
}

var img = new Image();
function initGL() {
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  aLoc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(aLoc);
  uM = gl.getUniformLocation(prog, 'm'); uRise = gl.getUniformLocation(prog, 'rise');
  index = {1: makeIndex(1), 2: makeIndex(2), 4: makeIndex(4), 32: makeIndex(32)};
  chunks = [];
  for (var cy = 0; cy < NY / CH; cy++) for (var cx = 0; cx < NX / CH; cx++) chunks.push(makeChunk(cx, cy));
  gl.enable(gl.DEPTH_TEST);
}
function initTexture() {
  texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture);
  var src = img, max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  if (img.width > max) {                      // старый телефон: картинку поменьше
    src = document.createElement('canvas'); src.width = max; src.height = Math.round(img.height * max / img.width);
    src.getContext('2d').drawImage(img, 0, 0, src.width, src.height);
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (gl2) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    var an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  texReady = true;
}

/* ---------- камера ---------- */
var cam = {x: 0, z: 0, d: 14, az: 0, el: 56};
var home = {x: 0, z: 0, d: 14, az: 0, el: 56};
var cw = 390, chh = 540, mvp = new Float32Array(16), eye = [0, 0, 0], basis;
var TY = 0.05;                                  // высота точки, вокруг которой крутим

function setCamera() {
  var el = cam.el * RAD, az = cam.az * RAD, ce = Math.cos(el), se = Math.sin(el);
  var back = [Math.sin(az) * ce, se, Math.cos(az) * ce];          // от цели к камере
  var right = [Math.cos(az), 0, -Math.sin(az)];
  var up = [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]];
  eye = [cam.x + back[0] * cam.d, TY + back[1] * cam.d, cam.z + back[2] * cam.d];
  basis = {r: right, u: up, b: back};
  var f = 1 / Math.tan(FOV / 2), asp = cw / chh, near = Math.max(.03, cam.d * .08), far = cam.d * 4 + 14;
  var A = (far + near) / (near - far), B = 2 * far * near / (near - far);
  var tr = -(right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2]);
  var tu = -(up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2]);
  var tb = -(back[0] * eye[0] + back[1] * eye[1] + back[2] * eye[2]);
  var sx = f / asp;
  for (var c = 0; c < 4; c++) {
    var r = c < 3 ? right[c] : tr, u = c < 3 ? up[c] : tu, b = c < 3 ? back[c] : tb;
    mvp[c * 4] = sx * r; mvp[c * 4 + 1] = f * u; mvp[c * 4 + 2] = A * b + (c === 3 ? B : 0); mvp[c * 4 + 3] = -b;
  }
}
function project(p) {
  var x = mvp[0] * p[0] + mvp[4] * p[1] + mvp[8] * p[2] + mvp[12];
  var y = mvp[1] * p[0] + mvp[5] * p[1] + mvp[9] * p[2] + mvp[13];
  var w = mvp[3] * p[0] + mvp[7] * p[1] + mvp[11] * p[2] + mvp[15];
  return {x: (x / w + 1) / 2 * cw, y: (1 - y / w) / 2 * chh, ok: w > 0};
}
function rayDir(sx, sy) {
  var t = Math.tan(FOV / 2), nx = (sx / cw * 2 - 1) * t * cw / chh, ny = (1 - sy / chh * 2) * t;
  var d = [0, 0, 0], L = 0;
  for (var i = 0; i < 3; i++) { d[i] = basis.r[i] * nx + basis.u[i] * ny - basis.b[i]; L += d[i] * d[i]; }
  L = Math.sqrt(L); return [d[0] / L, d[1] / L, d[2] / L];
}
function groundHit(sx, sy, level) {          // точка на плоскости карты
  var d = rayDir(sx, sy); if (d[1] > -.02) return null;
  var t = ((level || 0) - eye[1]) / d[1]; return [eye[0] + d[0] * t, eye[2] + d[2] * t];
}
function terrainHit(sx, sy) {
  var d = rayDir(sx, sy), top = BASE + 6000 * EXAG * 1e-6;
  if (d[1] > -.001) return null;
  var t = Math.max(0, (top - eye[1]) / d[1]), end = (-0.01 - eye[1]) / d[1];
  var step = Math.max(.004, (end - t) / 900);
  for (; t <= end + step; t += step) {
    var u = (eye[0] + d[0] * t) / KW + .5, v = (eye[2] + d[2] * t) / KH + .5;
    if (eye[1] + d[1] * t <= heightAt(u, v)) return [u, v];
  }
  return null;
}

/* общий вид: вся Россия помещается в кадр */
function fitHome() {
  var keep = {x: cam.x, z: cam.z, d: cam.d, az: cam.az, el: cam.el}, r = rise; rise = 1;
  var pts = M.outline.map(world);
  cam.az = 0; cam.el = chh > cw ? 54 : 44; cam.x = 0; cam.z = 0; cam.d = 20;
  var mx = 14, top = 60, bot = chh - 60;      // поля кадра
  for (var it = 0; it < 30; it++) {
    setCamera();
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    pts.forEach(function (p) { var s = project(p); x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); });
    var k = Math.max((x1 - x0) / (cw - 2 * mx), (y1 - y0) / (bot - top));
    var mid = groundHit((x0 + x1) / 2, (y0 + y1) / 2), c = groundHit(cw / 2, chh * (chh < 340 ? .67 : chh < 430 ? .6 : cw < 500 && chh < 560 ? .56 : .5));   // ниже – место подписям над картой
    cam.x += (mid[0] - c[0]) * .9; cam.z += (mid[1] - c[1]) * .9; cam.d *= Math.pow(k, .8);
  }
  home = {x: cam.x, z: cam.z, d: cam.d, az: 0, el: cam.el};
  rise = r; cam.x = keep.x; cam.z = keep.z; cam.d = keep.d; cam.az = keep.az; cam.el = keep.el; setCamera();
}
function viewOf(it) {
  var p = it.p, asp = cw / chh;
  var d = (p.w / 1000 / 2) / (Math.tan(FOV / 2) * Math.min(asp, 1.15));
  return {x: (p.c[0] - .5) * KW, z: (p.c[1] - .5) * KH, d: d, az: p.az, el: p.el};
}

/* ---------- перелёт ---------- */
var fly = null, spin = 0;
function flyTo(v, ms) {
  var from = {x: cam.x, z: cam.z, d: cam.d, az: cam.az, el: cam.el};
  var daz = ((v.az - cam.az + 540) % 360) - 180;
  var dist = Math.hypot(v.x - cam.x, v.z - cam.z);
  fly = {from: from, to: v, daz: daz, t0: performance.now(), ms: ms || 1600, hop: Math.min(.55, dist / 9)};
  spin = 0; dirty();
}
function stepFly(now) {
  var t = Math.min(1, (now - fly.t0) / fly.ms), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  var a = fly.from, b = fly.to;
  cam.x = a.x + (b.x - a.x) * e; cam.z = a.z + (b.z - a.z) * e;
  cam.d = Math.exp(Math.log(a.d) + (Math.log(b.d) - Math.log(a.d)) * e) * (1 + fly.hop * Math.sin(Math.PI * e));
  cam.az = a.az + fly.daz * e; cam.el = a.el + (b.el - a.el) * e;
  if (t >= 1) { fly = null; return false; }
  return true;
}

/* ---------- рисование ---------- */
var pending = false, riseAnim = null, t00 = performance.now();
function dirty() { if (!pending) { pending = true; requestAnimationFrame(frame); } }
function frame(now) {
  pending = false;
  var more = false;
  if (riseAnim) {
    var t = Math.min(1, Math.max(0, (now - riseAnim.t0) / riseAnim.ms));
    rise = riseAnim.a + (riseAnim.b - riseAnim.a) * (t * t * (3 - 2 * t));
    if (t >= 1) riseAnim = null; else more = true;
  }
  if (!touched && !sel) { cam.az = 7 * Math.sin((now - t00) / 1500); more = true; }
  if (fly) more = stepFly(now) || more;
  else if (spin) { cam.az += spin * .045; more = true; }
  setCamera(); draw(); layout();
  if (more) dirty();
}
function draw() {
  if (lost || !texReady) return;
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(uM, false, mvp); gl.uniform1f(uRise, rise);
  var focal = canvas.height / 2 / Math.tan(FOV / 2), cell = KW / NX;
  for (var i = 0; i < chunks.length; i++) {
    var c = chunks[i];
    var dx = Math.max(c.x0 - eye[0], 0, eye[0] - c.x1), dz = Math.max(c.z0 - eye[2], 0, eye[2] - c.z1);
    var dist = Math.sqrt(dx * dx + dz * dz + eye[1] * eye[1]);
    var ppc = cell * focal / dist;
    var step = c.max === 0 ? 32 : ppc > 1.1 ? 1 : ppc > .42 ? 2 : 4;
    var ix = index[step];
    gl.bindBuffer(gl.ARRAY_BUFFER, c.buf); gl.vertexAttribPointer(aLoc, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ix.buf); gl.drawElements(gl.TRIANGLES, ix.n, gl.UNSIGNED_SHORT, 0);
  }
}

/* ---------- подписи ---------- */
var sel = null, touched = false;
/* место подписи на общем виде: над картой (-1) или под ней (1), ряд, сдвиг от точки */
var SLOT = {vost: [-1, 2, null], sred: [-1, 2, -50], ural: [-1, 1, -30], kamch: [-1, 1, null], zap: [-1, 0, -34],
  kavkaz: [1, 0, 2], altaj: [1, 0, -42], sayany: [1, 0, -20], krym: [-1, 0, -14]};
ITEMS.forEach(function (it) {
  var b = document.createElement('button'); b.type = 'button'; b.className = 'lb'; b.style.setProperty('--c', it.c);
  b.dataset.k = it.k; b.innerHTML = it.lab; b.onclick = function () { stopTour(); select(it); };
  box.appendChild(b); it.el = b;
  if (it.n) {
    it.pin = document.createElement('div'); it.pin.className = 'pin'; it.pin.textContent = it.n;
    it.pin.style.setProperty('--c', it.c); it.pin.dataset.k = it.k; box.appendChild(it.pin);
  }
  var ns = 'http://www.w3.org/2000/svg';
  it.halo = svg.appendChild(document.createElementNS(ns, 'line'));
  it.line = svg.appendChild(document.createElementNS(ns, 'line'));
  it.dot = svg.appendChild(document.createElementNS(ns, 'circle'));
  it.halo.setAttribute('stroke', '#08183f'); it.halo.setAttribute('stroke-width', '3.4'); it.halo.setAttribute('opacity', '.55');
  it.line.setAttribute('stroke', '#fff'); it.line.setAttribute('stroke-width', '1.6');
  it.dot.setAttribute('r', '4.5'); it.dot.setAttribute('fill', it.c); it.dot.setAttribute('stroke', '#fff'); it.dot.setAttribute('stroke-width', '2');
});
function measure() {
  ITEMS.forEach(function (it) { it.el.style.display = ''; it.w = it.el.offsetWidth; it.h = it.el.offsetHeight; });
}
function hide(it) {
  it.el.style.visibility = 'hidden'; it.line.style.display = it.halo.style.display = it.dot.style.display = 'none';
  if (it.pin) { it.pin.style.visibility = 'hidden'; it.pinAt = null; }
}
function norm(deg) { return ((deg % 360) + 540) % 360 - 180; }
function show(it, x, y, a, over) {
  var ring = over && it.k === 'krym';
  it.el.style.visibility = 'visible';
  it.el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  var lx = Math.min(Math.max(a.x, x + 8), x + it.w - 8), ly = a.y > y + it.h ? y + it.h : a.y < y ? y : y + it.h / 2;
  var R = ring ? 11 : over ? 3.6 : 4.5, len = Math.hypot(lx - a.x, ly - a.y) || 1;
  var ex = ring ? a.x + (lx - a.x) / len * R : a.x, ey = ring ? a.y + (ly - a.y) / len * R : a.y;
  [it.line, it.halo].forEach(function (l) {
    l.style.display = ''; l.setAttribute('x1', lx); l.setAttribute('y1', ly); l.setAttribute('x2', ex); l.setAttribute('y2', ey);
  });
  it.dot.style.display = ''; it.dot.setAttribute('cx', a.x); it.dot.setAttribute('cy', a.y);
  it.dot.setAttribute('r', R); it.dot.setAttribute('fill', ring ? 'none' : it.c); it.dot.setAttribute('stroke-width', over ? '1.6' : '2');
}
function overlaps(r, list) {
  return list.some(function (q) { return r.x < q.x + q.w + 4 && r.x + r.w + 4 > q.x && r.y < q.y + q.h + 4 && r.y + r.h + 4 > q.y; });
}
function layout() {
  var scr = M.outline.map(function (uv) { return project(world(uv)); });
  var minY = 1e9, maxY = -1e9, minX = 1e9, maxX = -1e9;
  scr.forEach(function (s) { if (!s.ok) return; minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y); minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); });
  // таблички – только на ровном общем виде: не приближено, не повёрнуто, не сдвинуто
  var wide = !sel && cam.d > home.d * .85 && minY > 24 && maxY < chh - 24 && Math.abs(norm(cam.az)) < 9 &&
    Math.abs(cam.el - home.el) < 14 && Math.hypot(cam.x - home.x, cam.z - home.z) < .8;
  ITEMS.forEach(hide);
  var placed = [], badge = {x: cw - 190, y: chh - 30, w: 190, h: 30};
  if (wide && cw < 500) {
    var rect = [[0, 0], [1, 0], [0, 1], [1, 1], [.5, 0], [.5, 1]].map(function (q) { return project([(q[0] - .5) * KW, 0, (q[1] - .5) * KH]); });
    var mapTop = minY, mapBot = Math.max(rect[2].y, rect[3].y, maxY), rowH = [[0, 0], [0, 0], [0, 0]];
    var low = chh < 430 || cw < 350, list = ITEMS.map(function (it) {
      var sl = SLOT[it.k], a = project(world(it.p.o || it.p.a));
      return {it: it, a: a, i: sl[0] < 0 ? 0 : 1, row: sl[1], x: a.x + (sl[2] === null ? -it.w / 2 : sl[2])};
    }).sort(function (p, q) { return p.a.x - q.a.x; });
    list.forEach(function (o) { rowH[o.row][o.i] = Math.max(rowH[o.row][o.i], o.it.h); });
    var right = {};                                                  // в одном ряду подписи не налезают
    list.forEach(function (o) {
      var key = o.i + '_' + o.row;
      o.x = Math.min(Math.max(o.x, 3, right[key] || 0), cw - o.it.w - 3);
      right[key] = o.x + o.it.w + 5;
    });
    // верхние ряды: мало неба над картой – зазоры меньше, весь столбик ниже, но подписи друг на друга не заезжают
    var lift = chh < 340 ? 6 : 10, gap = chh < 340 ? 3 : low ? 5 : 9, sum = rowH[0][0] + rowH[1][0] + rowH[2][0];
    var gapTop = Math.max(2, Math.min(gap, (mapTop - 3 - lift - sum) / 2));
    var base = Math.max(mapTop - lift, 3 + sum + 2 * gapTop);                 // низ нижнего из верхних рядов
    list.forEach(function (o) {
      var it = o.it, a = o.a, off = 0;
      for (var r = 0; r < o.row; r++) off += rowH[r][o.i] + (o.i === 0 ? gapTop : gap);
      var y = o.i === 0 ? base - off - it.h : Math.min(chh - it.h - 34, mapBot + 8 + off);
      if (a.x > -5 && a.x < cw + 5) show(it, o.x, y, a, true); else hide(it);
    });
    return;
  }
  if (wide) {
    // общий вид: подписи в небе над картой и под ней, горы открыты
    placed.push(badge);
    var order = ITEMS.map(function (it) { return {it: it, a: project(world(it.p.o || it.p.a))}; });
    [-1, 1].forEach(function (side) {
      var row = order.filter(function (o) { return o.it.side === side; }).sort(function (p, q) { return p.a.x - q.a.x; });
      row.forEach(function (o) {
        var it = o.it, a = o.a, best = null;
        var x = Math.min(Math.max(a.x - it.w / 2, 3), cw - it.w - 3);
        // край карты под (над) подписью
        var edge = side < 0 ? 1e9 : -1e9;
        scr.forEach(function (s) { if (s.x > x - 24 && s.x < x + it.w + 24) edge = side < 0 ? Math.min(edge, s.y) : Math.max(edge, s.y); });
        if (Math.abs(edge) > 1e8) edge = side < 0 ? minY : maxY;
        var dxs = [0, -30, 30, -60, 60, -95, 95, -140, 140];
        for (var lv = 0; lv < 8 && !best; lv++) for (var k = 0; k < dxs.length && !best; k++) {
          var r = {x: Math.min(Math.max(x + dxs[k], 3), cw - it.w - 3), y: side < 0 ? edge - 12 - it.h - lv * 26 : edge + 12 + lv * 26, w: it.w, h: it.h};
          if (r.y >= 3 && r.y + r.h <= chh - 3 && !overlaps(r, placed)) best = r;
        }
        if (best && a.x > -5 && a.x < cw + 5) { placed.push(best); show(it, best.x, best.y, a, true); } else hide(it);
      });
    });
    return;
  }
  numbered();
}
/* приблизили или повернули: на точках кружки 1–8, название – у выбранной, Крым подписан всегда */
var PIN = 13;
function onScreen(a, m) { return a.ok && a.x > m && a.x < cw - m && a.y > m && a.y < chh - m; }
function clampX(x, w) { return Math.min(Math.max(x, 4), cw - w - 4); }
function numbered() {
  var boxes = [{x: cw - 190, y: chh - 30, w: 190, h: 30}];          // плашка «высота увеличена»
  function tag(it, a, x, y, over) { show(it, x, y, a, over); boxes.push({x: x, y: y, w: it.w, h: it.h}); }
  if (sel) {
    var a = project(world(sel.p.a));
    if (onScreen(a, 4)) {                                           // подпись встаёт над своей точкой
      var y = 8;
      if (a.y < y + sel.h + 14) y = a.y + 30;
      tag(sel, a, clampX(a.x - sel.w / 2, sel.w), y);
    }
  }
  var kr = BY.krym;
  if (sel !== kr) {
    var k = project(world(kr.p.o || kr.p.a));
    if (onScreen(k, 4)) {                                           // под Крымом – море, регионы открыты
      var half = Math.max(20, .17 * chh / 2 / Math.tan(FOV / 2) / cam.d);   // при приближении отступаем за берег
      var kx = clampX(k.x - kr.w / 2, kr.w), ky = k.y + half;
      if (ky + kr.h > chh - 4 || overlaps({x: kx, y: ky, w: kr.w, h: kr.h}, boxes)) ky = k.y - kr.h - half;
      tag(kr, k, kx, ky);
    }
  }
  var list = [];
  ITEMS.forEach(function (it) {
    if (!it.n || it === sel) return;
    var a = project(world(it.p.o || it.p.a));
    if (onScreen(a, PIN)) list.push({it: it, a: a, x: a.x, y: a.y});
  });
  for (var step = 0; step < 60; step++) {                           // кружки раздвигаем, чтобы не налезали
    list.forEach(function (p, i) {
      for (var j = i + 1; j < list.length; j++) {
        var q = list[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (d < 2 * PIN + 3) {
          if (d < .1) { dx = 1; dy = 0; d = 1; }
          var m = (2 * PIN + 3 - d) / 2 / d;
          p.x -= dx * m; p.y -= dy * m; q.x += dx * m; q.y += dy * m;
        }
      }
      boxes.forEach(function (r) {
        var x0 = r.x - PIN - 2, x1 = r.x + r.w + PIN + 2, y0 = r.y - PIN - 2, y1 = r.y + r.h + PIN + 2;
        if (p.x <= x0 || p.x >= x1 || p.y <= y0 || p.y >= y1) return;
        var min = Math.min(p.x - x0, x1 - p.x, p.y - y0, y1 - p.y);
        if (min === p.x - x0) p.x = x0; else if (min === x1 - p.x) p.x = x1; else if (min === p.y - y0) p.y = y0; else p.y = y1;
      });
      p.x = Math.min(Math.max(p.x, PIN + 2), cw - PIN - 2); p.y = Math.min(Math.max(p.y, PIN + 2), chh - PIN - 2);
    });
  }
  list.forEach(function (p) {
    var it = p.it;
    it.pinAt = {x: p.x, y: p.y};
    it.pin.style.visibility = 'visible';
    it.pin.style.transform = 'translate(' + Math.round(p.x - PIN) + 'px,' + Math.round(p.y - PIN) + 'px)';
    var d = Math.hypot(p.x - p.a.x, p.y - p.a.y);
    if (d > 7) {                                                    // кружок отодвинут – выноска к точке
      var ex = p.x + (p.a.x - p.x) / d * PIN, ey = p.y + (p.a.y - p.y) / d * PIN;
      [it.line, it.halo].forEach(function (l) {
        l.style.display = ''; l.setAttribute('x1', ex); l.setAttribute('y1', ey); l.setAttribute('x2', p.a.x); l.setAttribute('y2', p.a.y);
      });
      it.dot.style.display = ''; it.dot.setAttribute('cx', p.a.x); it.dot.setAttribute('cy', p.a.y);
      it.dot.setAttribute('r', 3.6); it.dot.setAttribute('fill', it.c); it.dot.setAttribute('stroke-width', '1.6');
    }
  });
}

/* ---------- выбор ---------- */
var nums = $('nums'), card = $('card');
ITEMS.filter(function (it) { return it.n; }).forEach(function (it) {
  var b = document.createElement('button'); b.type = 'button'; b.textContent = it.n; b.style.setProperty('--c', it.c);
  b.setAttribute('aria-label', it.name); b.onclick = function () { stopTour(); select(it); };
  nums.appendChild(b); it.num = b;
});
function setCard(it) {
  $('hint').hidden = !!it; $('info').hidden = !it;
  card.style.setProperty('--c', it ? it.c : '#13756b');
  if (it) { $('name').textContent = (it.n ? it.n + '. ' : '') + it.name; $('fact').textContent = it.fact; }
}
function mark(it) {
  if (sel) { sel.el.innerHTML = sel.lab; sel.el.classList.remove('on'); if (sel.num) sel.num.classList.remove('on'); }
  sel = it;
  if (it) { it.el.innerHTML = it.near || it.lab; it.el.classList.add('on'); if (it.num) it.num.classList.add('on'); }
  measure(); setCard(it);
}
function select(it, ms) { touched = true; mark(it); flyTo(viewOf(it), ms); }
function goHome(ms) { touched = true; mark(null); flyTo(home, ms || 1400); }

/* ---------- облёт ---------- */
var tour = null;
function stopTour() {
  if (!tour) return;
  clearTimeout(tour.timer); tour = null; spin = 0; $('bTour').textContent = '▶ Облёт';
}
function startTour() {
  var list = ITEMS.filter(function (it) { return it.n; }), i = 0, me = tour = {};
  $('bTour').textContent = '■ Стоп';
  if (rise < 1) setRise(1);
  (function next() {
    if (tour !== me) return;
    if (i >= list.length) { stopTour(); goHome(2000); return; }
    select(list[i], 2200);
    me.timer = setTimeout(function () {
      spin = i % 2 ? 1 : -1; dirty();
      me.timer = setTimeout(function () { spin = 0; i++; next(); }, 2800);
    }, 2250);
  })();
}
$('bTour').onclick = function () { if (tour) { stopTour(); fly = null; dirty(); } else startTour(); };
$('bHome').onclick = function () { stopTour(); goHome(); };
var up = true;
function setRise(to, ms, delay) {
  up = to > 0; $('bRise').textContent = up ? 'Опустить горы' : 'Поднять горы';
  riseAnim = {a: rise, b: to, t0: performance.now() + (delay || 0), ms: ms || 1400}; dirty();
}
$('bRise').onclick = function () { setRise(up ? 0 : 1); };
$('bSrc').onclick = function () { $('src').hidden = false; };
$('bClose').onclick = function () { $('src').hidden = true; };

/* ---------- пальцы и мышь ---------- */
var pts = new Map(), tap = null, pinch = null;
function local(e) { var r = canvas.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; }
function clampCam() {
  cam.el = Math.min(88, Math.max(16, cam.el));
  cam.d = Math.min(home.d * 1.3, Math.max(.9, cam.d));
  cam.x = Math.min(KW / 2, Math.max(-KW / 2, cam.x));
  cam.z = Math.min(KH / 2, Math.max(-KH / 2, cam.z));
}
function zoomAt(k, sx, sy) {
  var before = groundHit(sx, sy, TY), d0 = cam.d;
  cam.d = Math.min(home.d * 1.3, Math.max(.9, cam.d * k));
  if (before) { var f = 1 - cam.d / d0; cam.x += (before[0] - cam.x) * f; cam.z += (before[1] - cam.z) * f; }
}
function pan(x0, y0, x1, y1) {
  var a = groundHit(x0, y0, TY), b = groundHit(x1, y1, TY);
  if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < cam.d) { cam.x += a[0] - b[0]; cam.z += a[1] - b[1]; }
}
function two() {
  var a = Array.from(pts.values());
  return {x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), ang: Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x)};
}
function touch() {
  stopTour(); fly = null; spin = 0;
  touched = true;
}
canvas.addEventListener('pointerdown', function (e) {
  e.preventDefault(); touch();
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* синтетическое касание */ }
  var p = local(e); p.pan = e.button === 2 || e.shiftKey; pts.set(e.pointerId, p);
  if (pts.size === 1) tap = {x: p.x, y: p.y, t: e.timeStamp};
  else { tap = null; if (pts.size === 2) pinch = two(); }
});
canvas.addEventListener('pointermove', function (e) {
  var o = pts.get(e.pointerId); if (!o) return;
  var p = local(e); p.pan = o.pan; pts.set(e.pointerId, p);
  if (tap && Math.hypot(p.x - tap.x, p.y - tap.y) > 9) tap = null;
  setCamera();
  if (pts.size === 1) {
    if (tap) return;
    if (p.pan) pan(o.x, o.y, p.x, p.y);
    else { cam.az -= (p.x - o.x) * .35; cam.el += (p.y - o.y) * .28; }
  } else if (pts.size === 2 && pinch) {
    var n = two();
    pan(pinch.x, pinch.y, n.x, n.y); setCamera();
    if (n.d > 10 && pinch.d > 10) zoomAt(pinch.d / n.d, n.x, n.y);
    var da = Math.atan2(Math.sin(n.ang - pinch.ang), Math.cos(n.ang - pinch.ang));
    cam.az += da / RAD;
    pinch = n;
  }
  clampCam(); dirty();
});
function release(e) {
  var had = pts.delete(e.pointerId);
  if (pts.size === 2) pinch = two(); else pinch = null;
  if (had && tap && pts.size === 0 && e.type === 'pointerup' && e.timeStamp - tap.t < 600) pick(tap.x, tap.y);
  if (pts.size === 0) tap = null;
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
canvas.addEventListener('wheel', function (e) {
  e.preventDefault(); touch(); setCamera();
  var p = local(e); zoomAt(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .004), p.x, p.y); clampCam(); dirty();
}, {passive: false});
document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

function inside(u, v, poly) {
  var r = false;
  for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    var a = poly[i], b = poly[j];
    if ((a[1] > v) !== (b[1] > v) && u < (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]) + a[0]) r = !r;
  }
  return r;
}
function itemAt(sx, sy) {
  setCamera();
  var best = null, bd = 20;
  ITEMS.forEach(function (it) { if (it.pinAt) { var p = Math.hypot(it.pinAt.x - sx, it.pinAt.y - sy); if (p < bd) { bd = p; best = it; } } });
  if (best) return best;
  bd = 24;
  ITEMS.forEach(function (it) { var a = project(world(it === sel ? it.p.a : it.p.o || it.p.a)), d = Math.hypot(a.x - sx, a.y - sy); if (a.ok && d < bd) { bd = d; best = it; } });
  if (best) return best;
  var hit = terrainHit(sx, sy); if (!hit) return null;
  var order = ['krym', 'kavkaz', 'altaj', 'sayany', 'ural', 'kamch', 'zap', 'sred', 'vost'];
  for (var i = 0; i < order.length; i++) if (inside(hit[0], hit[1], BY[order[i]].p.poly)) return BY[order[i]];
  return null;
}
function pick(sx, sy) { var it = itemAt(sx, sy); if (it) select(it); }

/* ---------- размеры и запуск ---------- */
function resize() {
  cw = stage.clientWidth; chh = stage.clientHeight;
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(chh * dpr);
  svg.setAttribute('viewBox', '0 0 ' + cw + ' ' + chh);
  var atHome = !sel && Math.abs(cam.d - home.d) < .01;
  stage.classList.toggle('small', chh < 430 || cw < 350);   // маленький экран – подписи мельче
  fitHome(); measure();
  if (sel) { var v = viewOf(sel); cam.x = v.x; cam.z = v.z; cam.d = v.d; }
  else if (atHome || !touched) { cam.x = home.x; cam.z = home.z; cam.d = home.d; cam.az = home.az; cam.el = home.el; }
  dirty();
}
canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; });
canvas.addEventListener('webglcontextrestored', function () { lost = false; initGL(); initTexture(); dirty(); });

img.onload = function () {
  try { initGL(); initTexture(); }
  catch (err) { console.error(err); $('load').textContent = 'Не получилось показать карту на этом телефоне.'; return; }
  $('load').hidden = true;
  window.addEventListener('resize', resize);
  cam.d = home.d; resize(); cam.x = home.x; cam.z = home.z; cam.d = home.d; cam.az = home.az; cam.el = home.el;
  setRise(1, 2200, 500);
};
img.onerror = function () { $('load').textContent = 'Не загрузилась картинка карты.'; };
img.src = M.tex;

/* для проверки */
window.__map = {
  cam: cam, project: function (k) { setCamera(); return project(world(BY[k].p.a)); },
  projectUV: function (u, v) { setCamera(); return project(world([u, v])); },
  at: function (x, y) { var it = itemAt(x, y); return it && it.k; },
  state: function () { return {sel: sel && sel.k, rise: rise, flying: !!fly, touring: !!tour, d: cam.d, az: cam.az, el: cam.el, x: cam.x, z: cam.z, home: home.d, cw: cw, ch: chh}; }
};
})();
