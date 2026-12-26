'use strict';
(function(){
const A=window.A, C=window.CFG, WATER=C.scene==='water';
const $=s=>document.querySelector(s);
const H0=1254;                                   // высота мира в пикселях исходной картинки
const DPR=Math.min(window.devicePixelRatio||1,2);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const items=C.items, byId={}; items.forEach(i=>byId[i.id]=i);
const got=new Set();
const IM={};
function loadAll(){return Promise.all(Object.keys(A).map(k=>new Promise((ok,no)=>{const m=new Image();m.onload=()=>{IM[k]=m;ok()};m.onerror=no;m.src=A[k]})))}

/* ---------- общие функции WebGL ---------- */
function program(gl,vs,fs){
  const p=gl.createProgram();
  for(const [t,s] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
    const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);
    if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(h));
    gl.attachShader(p,h);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
  const u={},a={};
  for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i<n;i++){const x=gl.getActiveUniform(p,i);const nm=x.name.replace('[0]','');u[nm]=gl.getUniformLocation(p,x.name)}
  for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_ATTRIBUTES);i<n;i++){const x=gl.getActiveAttrib(p,i);a[x.name]=gl.getAttribLocation(p,x.name)}
  return {p,u,a};
}
function texture(gl,img){
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  return t;
}
function attrib(gl,loc,buf,data,size){
  gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,0,0);
}

/* ---------- сцена ---------- */
const cv=$('#cv');
const gl=cv.getContext('webgl',{alpha:false,antialias:true,preserveDrawingBuffer:false});
if(!gl){$('#load').textContent='Этот телефон не показывает объёмную сцену';return}
let W=0,H=0,S=1,T=0;
const view={x:WATER?540:549,v:0,tx:0,ty:0,goal:null};
const BOUNDS=WATER?[0,3300]:[0,1254];
const ZOOM=WATER?1:1.08; let TOP=0;       // пруд крупнее: сверху срезано немного неба
const TEX={};
let pSprite,pBg,pDot,bufP,bufU,bufS,quad;

const VS_SPR='attribute vec2 p;attribute vec2 uv;attribute float sea;uniform vec2 res;varying vec2 v;varying float s;void main(){v=uv;s=sea;gl_Position=vec4(p.x/res.x*2.-1.,1.-p.y/res.y*2.,0.,1.);}';
const FS_SPR='precision mediump float;varying vec2 v;varying float s;uniform sampler2D t;uniform vec3 tint;uniform float mixv;uniform float alpha;void main(){vec4 c=texture2D(t,v);c.rgb*=mix(vec3(1.),vec3(.50,.62,.90),s);c.rgb=mix(c.rgb,tint*c.a,mixv);gl_FragColor=c*alpha;}';
const VS_FULL='attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const HEAD='precision highp float;uniform vec2 size;uniform float dpr;uniform float S;uniform float camX;uniform float t;';
const FS_WATER=HEAD+`
uniform vec3 cols[8];uniform sampler2D surf;
vec3 grad(float y){
 float k[8];k[0]=0.;k[1]=180.;k[2]=330.;k[3]=480.;k[4]=630.;k[5]=780.;k[6]=900.;k[7]=1040.;
 vec3 c=cols[0];
 for(int i=1;i<8;i++){c=mix(c,cols[i],clamp((y-k[i-1])/(k[i]-k[i-1]),0.,1.));}
 return c;}
float mir(float u){return 1.-abs(mod(u,2.)-1.);}
void main(){
 vec2 css=vec2(gl_FragCoord.x/dpr,size.y-gl_FragCoord.y/dpr);
 float wy=css.y/S, wx=(css.x-size.x*.5)/S+camX;
 float sea=smoothstep(2200.,2800.,wx);
 vec3 c=grad(wy);
 vec4 s=texture2D(surf,vec2(mir((wx*.8+camX*.2+t*16.)/540.),clamp(wy/200.+sin(wx*.021+t*1.4)*.02,0.,1.)));
 c=c*(1.-s.a)+s.rgb;
 c*=mix(vec3(1.),vec3(.34,.48,.82),sea*(.55+.45*smoothstep(100.,900.,wy)));
 float x=(css.x/S+camX*.5)-wy*.22;
 float r=sin(x*.0135+sin(t*.31)*2.)*.5+sin(x*.033-t*.55)*.35+sin(x*.0071+t*.2)*.3;
 r=pow(max(r,0.),3.);
 c+=vec3(.20,.38,.34)*r*(1.-smoothstep(120.,1000.,wy))*(1.-sea*.55);
 float cau=sin(wx*.035+sin(wy*.05+t)*1.6+t*.7)*sin(wy*.085-t*.9+sin(wx*.021)*2.);
 c+=vec3(.10,.22,.2)*pow(abs(cau),8.)*smoothstep(760.,1000.,wy);
 gl_FragColor=vec4(c,1.);}`;
const FS_POND=HEAD+`
uniform sampler2D bg;uniform sampler2D mask;uniform sampler2D front;uniform vec2 off;uniform float isFront;uniform float top;
float mir(float u){return 1.-abs(mod(u,2.)-1.);}
vec2 uvw(vec2 q){return vec2(mir(q.x/1254.),clamp(q.y/1254.,.001,.999));}
void main(){
 vec2 css=vec2(gl_FragCoord.x/dpr,size.y-gl_FragCoord.y/dpr);
 vec2 p=vec2((css.x-size.x*.5)/S+camX,css.y/S+top);
 p.y=(p.y-627.)*.972+627.;
 vec2 q=p;
 for(int i=0;i<3;i++){float d=texture2D(mask,uvw(q)).r;q=p+(d-.5)*off;}
 vec3 m=texture2D(mask,uvw(q)).rgb;
 vec2 o=q;
 q.x+=sin(q.y*.23+t*2.2)*3.*m.g+sin(t*1.5+q.y*.021+q.x*.006)*6.*m.b;
 q.y+=sin(q.x*.05+t*1.4)*1.3*m.g+sin(t*1.9+q.x*.03)*2.*m.b;
 vec3 c=texture2D(bg,uvw(q)).rgb;
 if(isFront>.5){float a=texture2D(front,uvw(o)).a;float g=texture2D(front,uvw(o)).r;a*=g;gl_FragColor=vec4(c*a,a);return;}
 float sp=sin(o.x*.075+t*1.8)*sin(o.y*.31-t*2.4)*sin(o.x*.023-o.y*.07+t);
 c+=vec3(.7,.9,1.)*pow(max(sp,0.),5.)*m.g;
 gl_FragColor=vec4(c,1.);}`;
const VS_DOT='attribute vec2 p;attribute vec2 sz;uniform vec2 res;uniform float dpr;varying float al;void main(){al=sz.y;gl_PointSize=sz.x*dpr;gl_Position=vec4(p.x/res.x*2.-1.,1.-p.y/res.y*2.,0.,1.);}';
const FS_DOT='precision mediump float;varying float al;uniform float kind;void main(){vec2 d=gl_PointCoord*2.-1.;float r=length(d);if(r>1.)discard;float a;vec3 c;if(kind<.5){a=smoothstep(.55,.92,r)*(1.-smoothstep(.92,1.,r))+.12;a+=1.-smoothstep(.0,.26,length(d-vec2(-.35,-.4)));c=vec3(.88,.98,1.);}else{a=pow(1.-r,2.);c=vec3(1.,.97,.6);}a=clamp(a*al,0.,1.);gl_FragColor=vec4(c*a,a);}';

function sprite(tex,cols,rows,fn,o){
  o=o||{};
  const n=cols*rows*6,P=new Float32Array(n*2),U=new Float32Array(n*2),E=new Float32Array(n);
  let k=0;
  const put=(u,v)=>{const r=fn(u,v);P[k*2]=r[0];P[k*2+1]=r[1];U[k*2]=o.flip?1-u:u;U[k*2+1]=v;E[k]=r[2]||0;k++};
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const a=i/cols,b=(i+1)/cols,c=j/rows,d=(j+1)/rows;
    put(a,c);put(b,c);put(a,d);put(a,d);put(b,c);put(b,d);
  }
  gl.useProgram(pSprite.p);
  gl.uniform2f(pSprite.u.res,W,H);
  gl.uniform3fv(pSprite.u.tint,o.tint||[0,0,0]);
  gl.uniform1f(pSprite.u.mixv,o.mix||0);
  gl.uniform1f(pSprite.u.alpha,o.alpha==null?1:o.alpha);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(pSprite.u.t,0);
  attrib(gl,pSprite.a.p,bufP,P,2);attrib(gl,pSprite.a.uv,bufU,U,2);attrib(gl,pSprite.a.sea,bufS,E,1);
  gl.drawArrays(gl.TRIANGLES,0,n);
}
function fullscreen(pr){
  gl.useProgram(pr.p);
  gl.uniform2f(pr.u.size,W,H);gl.uniform1f(pr.u.dpr,cv.width/W);gl.uniform1f(pr.u.S,S);gl.uniform1f(pr.u.camX,view.x);gl.uniform1f(pr.u.t,T);
  attrib(gl,pr.a.p,bufP,quad,2);gl.drawArrays(gl.TRIANGLES,0,6);
}
function dots(list,kind){
  if(!list.length)return;
  const P=new Float32Array(list.length*2),Z=new Float32Array(list.length*2);
  list.forEach((d,i)=>{P[i*2]=d[0];P[i*2+1]=d[1];Z[i*2]=d[2];Z[i*2+1]=d[3]});
  gl.useProgram(pDot.p);gl.uniform2f(pDot.u.res,W,H);gl.uniform1f(pDot.u.dpr,cv.width/W);gl.uniform1f(pDot.u.kind,kind);
  attrib(gl,pDot.a.p,bufP,P,2);attrib(gl,pDot.a.sz,bufU,Z,2);
  gl.drawArrays(gl.POINTS,0,list.length);
}

const sx=(wx,f)=>W/2+(wx-view.x)*(f||1)*S;
const seaAt=wx=>clamp((wx-2250)/500,0,1);
let halo=null;                                   // подсветка того, кого выбрали внизу
let glowTex;

/* --- под водой --- */
const bubbles=[];
for(let i=0;i<46;i++)bubbles.push({x:(i*277+90)%3300,y:(i*431)%1100,r:4+(i*7)%11,v:45+(i*13)%60,ph:i});
function swim(f){                                // где сейчас рыба
  const ph=f.x*.013;
  const a=T*f.speed*1.6+ph;
  return {x:f.x+Math.sin(a)*f.range, y:f.y+(f.flat?0:Math.sin(T*.8+ph*2)*14), dir:Math.cos(a)<0?1:-1};
}
function fishBox(f){
  if(f._w==null){const s=swim(f);f._x=s.x;f._y=s.y;f._face=f.flat?1:s.dir;f._w=f.w}
  const w=f.w,h=w*f.ar;
  return {cx:sx(f._x), cy:f._y*S, w:w*S*Math.abs(f._face), h:h*S};
}
function piece(key,x,sc,o){
  const m=IM[key], w=m.width*sc, h=m.height*sc, f=o.f||1, top=(o.bottom||H0+4)-h;
  const l=sx(x+w/2,f)-w*f*S/2*(o.f>1?1/o.f:1/f), wd=w*S;
  const left=sx(x+w/2,f)-wd/2;
  if(left>W+40||left+wd<-40)return;
  sprite(TEX[key],o.cols||6,o.rows||16,(u,v)=>{
    const am=o.sway?o.sway(u,v)*Math.sin(T*1.25+v*5+x*.01)*S:0;
    return [left+u*wd+am, (top+v*h)*S, o.sea==null?seaAt(x+(o.flip?1-u:u)*w):o.sea];
  },o);
}
function drawWater(dt){
  gl.disable(gl.BLEND);
  gl.useProgram(pBg.p);
  gl.uniform3fv(pBg.u.cols,new Float32Array([].concat.apply([],C.cols)));
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,TEX.surf);gl.uniform1i(pBg.u.surf,0);
  fullscreen(pBg);
  gl.enable(gl.BLEND);
  // дальние заросли в дымке
  [[-60,'right2',.42,0],[800,'left2',.4,0],[1500,'right2',.45,0],[2250,'left2',.38,0],[2900,'right2',.4,0]].forEach(p=>{
    const sea=seaAt(p[0]+IM[p[1]].width*p[2]/2);
    piece(p[1],p[0],p[2],{f:.45,flip:!!p[3],cols:12,bottom:1085,tint:[.05,.5-.3*sea,.66-.2*sea],mix:.68,sway:(u,v)=>14*(1-v)*(1-v)});
  });
  // песок
  for(let i=-1;i<8;i++){
    const x=i*505,l=sx(x),wd=505*S;
    if(l>W||l+wd<0)continue;
    sprite(TEX.floor,6,1,(u,v)=>[l+u*wd+(u>.999?.6:0),(1032+v*224)*S,seaAt(x+u*505)],{flip:i&1});
  }
  // водоросли и коряга
  const kelp=(u,v)=>18*Math.pow(1-v,1.3);
  const snag=(u,v)=>16*Math.max(clamp((.2-v)/.2,0,1),clamp((u-.82)/.18,0,1)*(1-v));
  const snagF=(u,v)=>snag(1-u,v);
  // у краёв мира срез картинки не виден; в середине – только зеркальные пары
  piece('right',-12,.86,{flip:true,sway:snagF});
  piece('left2',800,.6,{cols:12,sway:kelp});
  piece('left2',1840,.52,{cols:12,sway:kelp});
  piece('stonesR',800+IM.left.width*.6-105,1.3,{cols:2,rows:2,bottom:H0-22});
  piece('stonesL',800+IM.left.width*.6+40,.9,{cols:2,rows:2,bottom:H0-4});
  piece('stonesL',1840+IM.left.width*.52-150,1.2,{cols:2,rows:2,flip:true,bottom:H0-28});
  piece('stonesR',1840+IM.left.width*.52-20,.9,{cols:2,rows:2,flip:true,bottom:H0-10});
  piece('left',3312-IM.left.width*.62,.62,{flip:true,sway:kelp});
  drawHalo();
  items.forEach(f=>{
    const s=swim(f);
    f._x=s.x;f._y=s.y;
    if(f._face==null)f._face=f.flat?1:s.dir;
    if(!f.flat)f._face+=clamp(s.dir-f._face,-dt*2.6,dt*2.6);
    let face=f._face;if(Math.abs(face)<.12)face=face<0?-.12:.12;
    const w=f.w*S,h=w*f.ar,cx=sx(f._x),cy=f._y*S;
    if(cx+w/2<-20||cx-w/2>W+20)return;
    const ph=f.x*.01,freq=f.id==='som'?3.2:f.id==='akula'?3.8:5.2;
    sprite(TEX[f.id],26,6,(u,v)=>{
      const k=f.flat?0:Math.pow(clamp((u-.28)/.72,0,1),1.7);
      const wave=Math.sin(T*freq-u*4.2+ph);
      const br=f.flat?1+.018*Math.sin(T*1.6):1;
      return [cx+(u-.5)*w*face*(1-.035*k*(1+wave)), cy+(v-.5)*h*br*(1+k*wave*.05)+wave*k*w*.028, seaAt(f._x)*.25];
    });
  });
  // камни на переднем плане – плывут быстрее, даёт глубину
  [['stonesL',470,1.05,0],['stonesR',1360,1.1,0],['stonesL',1760,.95,1],['stonesR',2670,1,1]].forEach(p=>
    piece(p[0],p[1],p[2],{f:1.3,cols:2,rows:2,flip:!!p[3],bottom:H0-6}));
  const list=[];
  bubbles.forEach(b=>{
    b.y-=b.v*dt;if(b.y<60){b.y=1150+(b.ph*37)%90}
    const x=sx(b.x+Math.sin(T*2+b.ph)*9);
    if(x>-20&&x<W+20)list.push([x,b.y*S,Math.max(4,b.r*S*2.2),.75*clamp((b.y-60)/200,0,1)]);
  });
  dots(list,0);
}

/* --- пруд --- */
const off=[0,0];
function pondBox(it){
  const q=it.d-.5;
  return {cx:sx(it.x-q*off[0]), cy:((it.y-q*off[1]-627)/.972+627-TOP)*S, w:it.w*S/.972, h:it.w*it.ar*S/.972};
}
function pondSprite(it){
  const b=pondBox(it);
  if(b.cx+b.w/2<-30||b.cx-b.w/2>W+30)return;
  const ph=it.x*.02, x0=b.cx-b.w/2, y0=b.cy-b.h/2;
  const id=it.id;
  sprite(TEX[id],8,12,(u,v)=>{
    let dx=0,dy=0;const top=1-v;
    if(id==='zubr'){dy=-top*Math.sin(T*1.7+ph)*b.h*.012;dx=(u-.5)*Math.sin(T*1.7+ph)*b.w*.008}
    else if(id==='sterh'){dx=Math.sin(T*1.1+ph)*top*top*b.w*.05}
    else if(id==='lotos'){dy=Math.sin(T*1.6+ph)*b.h*.02;dx=Math.sin(T*1.1+ph)*top*b.w*.02}
    else if(id==='drovosek'){dx=v<.35?Math.sin(T*3+u*9)*(.35-v)*b.w*.02:0}
    else{dx=Math.sin(T*1.5+ph)*top*top*b.w*.045}
    return [x0+u*b.w+dx, y0+v*b.h+dy];
  });
}
function pondPass(front){
  gl.useProgram(pBg.p);
  ['bg','mask','front'].forEach((k,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,TEX[k]);gl.uniform1i(pBg.u[k],i)});
  gl.uniform2f(pBg.u.off,off[0],off[1]);gl.uniform1f(pBg.u.isFront,front?1:0);gl.uniform1f(pBg.u.top,TOP);
  fullscreen(pBg);
}
const pollen=[];
for(let i=0;i<22;i++)pollen.push({x:(i*211)%1500-100,y:420+(i*157)%700,ph:i*1.7});
function drawPond(){
  off[0]=(view.x-627)*.085+view.tx+Math.sin(T*.55)*11;
  off[1]=view.ty+Math.sin(T*.4)*5;
  gl.disable(gl.BLEND);pondPass(false);gl.enable(gl.BLEND);
  items.filter(i=>i.behind).forEach(pondSprite);
  pondPass(true);
  items.filter(i=>!i.behind).forEach(pondSprite);
  drawHalo();
  dots(pollen.map(p=>[sx(p.x+Math.sin(T*.4+p.ph)*60-off[0]*.4),(p.y-TOP+Math.sin(T*.7+p.ph*2)*30)*S,11,.55+.35*Math.sin(T*2+p.ph)]),1);
}

const boxOf=it=>WATER?fishBox(it):pondBox(it);
function drawHalo(){
  if(!halo)return;
  const age=T-halo.t0;
  if(age>4.5){halo=null;return}
  const b=boxOf(halo.it),k=1.35+.12*Math.sin(age*7),r=Math.max(b.w,b.h)*k/2;
  sprite(glowTex,1,1,(u,v)=>[b.cx-r+u*2*r,b.cy-r+v*2*r],{alpha:clamp((4.5-age),0,1)});
}

function resize(){
  const w=cv.clientWidth,h=cv.clientHeight;
  if(!w||!h)return false;
  const pw=Math.round(w*DPR),ph=Math.round(h*DPR);
  if(cv.width!==pw||cv.height!==ph){cv.width=pw;cv.height=ph}
  W=w;H=h;S=H/H0*ZOOM;
  if(!WATER){S=Math.max(S,W/BOUNDS[1]);TOP=H0-H/S}       // в широком окне картинка не повторяется
  gl.viewport(0,0,pw,ph);
  return true;
}
function limits(){
  const half=W/S/2,a=BOUNDS[0]+half,b=BOUNDS[1]-half;
  return a<b?[a,b]:[(BOUNDS[0]+BOUNDS[1])/2,(BOUNDS[0]+BOUNDS[1])/2];
}

let last=0,drag=null,started=0,touched=false;
function frame(ms){
  requestAnimationFrame(frame);
  const dt=Math.min(.05,(ms-last)/1000||.016);last=ms;
  if(!$('#detail').hidden){drawDetail(dt);return}
  T+=dt;
  if(!resize())return;
  const l=limits();
  if(view.goal!=null){
    view.x+=(view.goal-view.x)*Math.min(1,dt*4.5);
    if(Math.abs(view.goal-view.x)<2)view.goal=null;
  }else if(!drag){
    view.x+=view.v*dt;view.v*=Math.pow(.04,dt);
    view.tx*=Math.pow(.2,dt);view.ty*=Math.pow(.2,dt);
  }
  view.x=clamp(view.x,l[0],l[1]);
  if(WATER)drawWater(dt);else drawPond();
  if(WATER)zoneMark();
}

/* ---------- палец ---------- */
function hideHint(){touched=true;$('#hint').classList.add('off')}
cv.addEventListener('pointerdown',e=>{
  cv.setPointerCapture(e.pointerId);
  drag={x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,t:performance.now(),lt:performance.now(),far:0};
  view.v=0;view.goal=null;
});
cv.addEventListener('pointermove',e=>{
  if(!drag)return;
  const now=performance.now(),dx=e.clientX-drag.x,dy=e.clientY-drag.y,dt=Math.max(8,now-drag.lt)/1000;
  drag.far=Math.max(drag.far,Math.hypot(e.clientX-drag.x0,e.clientY-drag.y0));
  view.x-=dx/S;
  view.v=view.v*.4+(-dx/S/dt)*.6;
  view.tx=clamp(view.tx-dx*.35,-55,55);
  view.ty=clamp(view.ty-dy*.3,-30,30);
  drag.x=e.clientX;drag.y=e.clientY;drag.lt=now;
  if(drag.far>12)hideHint();
});
function up(e){
  if(!drag)return;
  const d=drag;drag=null;
  if(performance.now()-d.lt>90)view.v=0;
  view.v=clamp(view.v,-2600,2600);
  if(e.type==='pointerup'&&d.far<12&&performance.now()-d.t<700){
    view.v=0;
    const r=cv.getBoundingClientRect(),it=pick(e.clientX-r.left,e.clientY-r.top);
    if(it){hideHint();openItem(it)}
  }
}
cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
cv.addEventListener('wheel',e=>{e.preventDefault();view.goal=null;view.x+=(e.deltaX+e.deltaY)/S;hideHint()},{passive:false});
addEventListener('keydown',e=>{
  if(e.key==='Escape')closeItem();
  if(e.key==='ArrowRight'){view.goal=clamp(view.x+300,...limits());hideHint()}
  if(e.key==='ArrowLeft'){view.goal=clamp(view.x-300,...limits());hideHint()}
});
const alphaMap={};
function alphaAt(key,u,v){
  if(u<0||v<0||u>=1||v>=1)return false;
  let m=alphaMap[key];
  if(!m){
    const img=IM[key],c=document.createElement('canvas');c.width=160;c.height=Math.max(1,Math.round(160*img.height/img.width));
    const x=c.getContext('2d');x.drawImage(img,0,0,c.width,c.height);
    m=alphaMap[key]={w:c.width,h:c.height,d:x.getImageData(0,0,c.width,c.height).data};
  }
  return m.d[((v*m.h|0)*m.w+(u*m.w|0))*4+3]>60;
}
function pick(px,py){
  const order=WATER?items.slice().reverse():items.filter(i=>!i.behind).concat(items.filter(i=>i.behind));
  for(const it of order){
    const b=boxOf(it);let u=(px-b.cx)/b.w+.5;const v=(py-b.cy)/b.h+.5;
    if(WATER&&it._face<0)u=1-u;
    if(alphaAt(it.id,u,v))return it;
  }
  let best=null,bd=1e9;                          // детский палец: рядом тоже считается
  for(const it of order){
    const b=boxOf(it),ex=Math.max(0,Math.abs(px-b.cx)-b.w/2),ey=Math.max(0,Math.abs(py-b.cy)-b.h/2),d=Math.hypot(ex,ey);
    if(d<16){const c=Math.hypot(px-b.cx,py-b.cy);if(c<bd){bd=c;best=it}}
  }
  return best;
}

/* ---------- зоны, нижний ряд, счёт ---------- */
let zoneNow='';
function zoneMark(){
  const z=view.x>2450?'Морские':'Речные';
  if(z===zoneNow)return;zoneNow=z;
  document.querySelectorAll('#zones button').forEach(b=>b.classList.toggle('on',b.dataset.z===z));
}
function ui(){
  if(WATER)[['Речные','РЕЧНЫЕ',540,''],['Морские','МОРСКИЕ',2980,'sea']].forEach(z=>{
    const b=document.createElement('button');b.type='button';b.textContent=z[1];b.dataset.z=z[0];b.className=z[3];
    // в морской зоне на экране не должен торчать речной сом: левый край – правее его хвоста (2270)
    b.onclick=()=>{hideHint();view.v=0;view.goal=clamp(z[3]?Math.max(z[2],2300+W/S/2):z[2],...limits())};
    $('#zones').appendChild(b);
  });
  $('#lead').textContent=C.lead||'';
  items.forEach(it=>{
    const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',it.name);b.dataset.id=it.id;
    const m=document.createElement('img');m.src=A[it.big||it.id];m.alt=it.name;b.appendChild(m);
    b.onclick=()=>{
      hideHint();view.v=0;
      if(got.has(it.id)){openItem(it);return}
      const wx=WATER?swim(it).x:it.x;
      view.goal=clamp(wx,...limits());halo={it,t0:T};
    };
    $('#tray').appendChild(b);
  });
  count();
  $('#count').onclick=()=>{if(got.size===items.length)showDone()};
  $('#back').textContent=C.back;
}
function count(){
  $('#count').textContent=C.found+' '+got.size+' из '+items.length;
  $('#count').classList.toggle('all',got.size===items.length);
  document.querySelectorAll('#tray button').forEach(b=>b.classList.toggle('got',got.has(b.dataset.id)));
}
let doneShown=false;
function showDone(){
  const d=C.done,el=$('#done');
  el.querySelector('.h').textContent=d.h;el.querySelector('.t').textContent=d.t;
  el.querySelector('.tip').textContent=d.hint;
  const l=el.querySelector('.list');l.textContent='';
  if(d.list){const b=document.createElement('b');b.textContent=d.listh.toUpperCase();l.appendChild(b);d.list.forEach(x=>{const s=document.createElement('span');s.textContent=x;l.appendChild(s)})}
  const bt=el.querySelector('button');bt.textContent=d.btn;bt.onclick=()=>el.hidden=true;
  el.hidden=false;
}

/* ---------- крупный вид: объёмная фигурка из той же картинки ---------- */
const dv=$('#dv');
let dg=null,dp,dbuf,cur=null,mesh=null;
const meshes={};
const YAW=WATER?.3:.45,PIT=WATER?.22:.3;        // фигура плоская: рыбы – до ±17°, чтобы не пропадал глаз
const rot={yaw:0,pitch:0,vy:0,vp:0,age:0,idle:9,drag:null,aimYaw:null};
const VS3='attribute vec3 p;attribute vec3 n;attribute vec2 uv;attribute vec2 uvi;varying vec2 vi;varying float fz;uniform mat3 R;uniform float D;uniform float f;uniform float asp;uniform float k;varying vec2 v;varying vec3 nn;varying vec3 pp;void main(){vec3 q=R*(p*k);v=uv;vi=uvi;fz=abs(n.z);nn=R*n;q.z-=D;pp=q;gl_Position=vec4(q.x*f/asp,q.y*f,q.z*-1.02-.2,-q.z);}';
const FS3='precision mediump float;uniform sampler2D t;varying vec2 v;varying vec2 vi;varying vec3 nn;varying vec3 pp;uniform float side;uniform sampler2D soft;varying float fz;void main(){vec4 c=texture2D(t,v);if(c.a<.45)discard;vec3 col=c.rgb/c.a;vec4 c2=texture2D(t,mix(v,vi,side));if(c2.a>.6)col=c2.rgb/c2.a;vec4 c3=texture2D(soft,vi);if(c3.a>.3)col=mix(col,c3.rgb/c3.a,side*(1.-smoothstep(.35,.85,fz)));vec3 n=normalize(nn);vec3 L=normalize(vec3(-.4,.55,.75));vec3 V=normalize(-pp);float d=max(dot(n,L),0.);float s=pow(max(dot(reflect(-L,n),V),0.),22.);float rim=pow(1.-max(dot(n,V),0.),3.);col=col*(.62+.46*d)+s*.22+rim*vec3(.10,.14,.18);gl_FragColor=vec4(col,1.);}';
function blurred(img){
  const step=(src,w)=>{const c=document.createElement('canvas');c.width=w;c.height=Math.max(2,Math.round(w*src.height/src.width));c.getContext('2d').drawImage(src,0,0,c.width,c.height);return c};
  return step(step(step(img,240),96),40);
}
function buildMesh(key,thick){
  const img=IM[key],big=Math.max(img.width,img.height),N=150;
  const gw=Math.max(8,Math.round(img.width*N/big)),gh=Math.max(8,Math.round(img.height*N/big)),w=gw+1,h=gh+1;
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const x=c.getContext('2d');x.drawImage(img,0,0,w,h);
  const al=x.getImageData(0,0,w,h).data;
  const d=new Float32Array(w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++)d[j*w+i]=(i===0||j===0||i===gw||j===gh||al[(j*w+i)*4+3]<110)?0:1e4;
  const at=(i,j)=>(i<0||j<0||i>=w||j>=h)?0:d[j*w+i];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const k=j*w+i;d[k]=Math.min(d[k],at(i-1,j)+1,at(i,j-1)+1,at(i-1,j-1)+1.41,at(i+1,j-1)+1.41)}
  for(let j=h-1;j>=0;j--)for(let i=w-1;i>=0;i--){const k=j*w+i;d[k]=Math.min(d[k],at(i+1,j)+1,at(i,j+1)+1,at(i+1,j+1)+1.41,at(i-1,j+1)+1.41)}
  const sorted=Array.from(d).filter(v=>v>0).sort((a,b)=>a-b),Dm=Math.max(2,sorted[Math.floor(sorted.length*.96)]||2);
  let z=new Float32Array(w*h);
  for(let k=0;k<w*h;k++){const t=clamp((d[k]-1)/Dm,0,1);z[k]=thick*Dm*Math.pow(t*(2-t),.6)}
  for(let pass=0;pass<3;pass++){
    const o=z.slice();
    for(let j=1;j<gh;j++)for(let i=1;i<gw;i++){const k=j*w+i;if(d[k]>1.5)z[k]=(o[k]*4+o[k-1]+o[k+1]+o[k-w]+o[k+w])/8}
  }
  const u=2/N,pos=[],nor=[],uv=[],uvi=[],idx=[];
  // точка чуть внутри контура – для вида с ребра
  const inner=new Float32Array(w*h*2);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let ci=i,cj=j;
    for(let st=0;st<8&&d[cj*w+ci]<6;st++){
      let bi=ci,bj=cj,bd=d[cj*w+ci];
      for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){const q=at(ci+x,cj+y);if(q>bd){bd=q;bi=ci+x;bj=cj+y}}
      if(bi===ci&&bj===cj){if(bd>0)break;bi=clamp(ci+(i<gw/2?1:-1),0,gw);bj=clamp(cj+(j<gh/2?1:-1),0,gh)}
      ci=bi;cj=bj;
    }
    inner[(j*w+i)*2]=ci/gw;inner[(j*w+i)*2+1]=cj/gh;
  }
  for(const side of [1,-1])for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const k=j*w+i;
    pos.push((i-gw/2)*u,(gh/2-j)*u,side*z[k]*u);
    const gx=((i<gw?z[k+1]:0)-(i>0?z[k-1]:0))/2, gy=((j<gh?z[k+w]:0)-(j>0?z[k-w]:0))/2;
    let nx=-gx,ny=gy,nz=1;const L=Math.hypot(nx,ny,nz);
    nor.push(nx/L,ny/L,side*nz/L);
    uv.push(i/gw,j/gh);
    uvi.push(inner[k*2],inner[k*2+1]);
  }
  for(const base of [0,w*h])for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){
    const a=base+j*w+i,b=a+1,cc=a+w,e=cc+1,k=j*w+i;
    if(al[k*4+3]<20&&al[(k+1)*4+3]<20&&al[(k+w)*4+3]<20&&al[(k+w+1)*4+3]<20)continue;
    idx.push(a,cc,b,b,cc,e);
  }
  let mz=0;for(let k=0;k<w*h;k++)mz=Math.max(mz,z[k]*u);
  const G=dg,mk=(data,type)=>{const bf=G.createBuffer();G.bindBuffer(type,bf);G.bufferData(type,data,G.STATIC_DRAW);return bf};
  return {pos:mk(new Float32Array(pos),G.ARRAY_BUFFER),nor:mk(new Float32Array(nor),G.ARRAY_BUFFER),uv:mk(new Float32Array(uv),G.ARRAY_BUFFER),uvi:mk(new Float32Array(uvi),G.ARRAY_BUFFER),
    idx:mk(new Uint16Array(idx),G.ELEMENT_ARRAY_BUFFER),n:idx.length,tex:texture(G,img),soft:texture(G,blurred(img)),
    hw:gw*u/2,hh:gh*u/2,hz:mz,gw,gh,w,z,u};
}
function initDetail(){
  dg=dv.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true});
  dp=program(dg,VS3,FS3);
}
function openItem(it){
  if(!dg)initDetail();
  cur=it;
  const key=it.big||it.id;
  $('#detail').hidden=false;
  $('#name').textContent=it.name;
  const zn=$('#zone');zn.textContent=WATER?it.zone+' рыбы':'Красная книга';zn.className=WATER?(it.zone==='Морские'?'sea':''):'red';
  $('#fact').textContent=it.fact;
  $('#loupe').hidden=true;$('#dots').textContent='';
  const ex=$('#extra');ex.textContent='';
  const btn=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>fn(b);ex.appendChild(b);return b};
  if(it.parts)it.parts.forEach(p=>btn(p.n,b=>{
    ex.querySelectorAll('button').forEach(q=>q.classList.toggle('on',q===b));
    $('#fact').textContent=p.t;
    const d=$('#dots');d.textContent='';p.p.forEach(uvp=>{const i=document.createElement('i');i._uv=uvp;d.appendChild(i)});
    rot.aimYaw=0;rot.idle=-60;
  }));
  if(it.loupe)btn('Чешуя под лупой',b=>{
    const l=$('#loupe');l.hidden=!l.hidden;b.classList.toggle('on',!l.hidden);
    if(!l.hidden){
      const i=l.querySelector('i'),size=i.clientWidth,img=IM[key],bw=size/it.loupe.frac,bh=bw*img.height/img.width;
      i.style.backgroundImage='url('+A[key]+')';i.style.backgroundSize=bw+'px '+bh+'px';
      i.style.backgroundPosition=(size/2-it.loupe.at[0]*bw)+'px '+(size/2-it.loupe.at[1]*bh)+'px';
      l.querySelector('p').textContent=it.loupe.t;
    }
  });
  if(it.sound){
    const au=it._au||(it._au=new Audio(it.sound));
    const play=()=>{au.currentTime=0;const p=au.play();if(p)p.catch(()=>{})};
    btn('▶ '+it.soundName,play);play();
  }
  mesh=meshes[key]||(meshes[key]=buildMesh(key,it.thick));
  turnShow(true);
  Object.assign(rot,{yaw:-YAW,pitch:.2,vy:0,vp:0,age:0,idle:9,drag:null,aimYaw:null,sway:0});
  got.add(it.id);count();halo=null;
}
function closeItem(){
  if($('#detail').hidden)return;
  $('#detail').hidden=true;
  if(cur&&cur._au)cur._au.pause();
  cur=null;
  if(got.size===items.length&&!doneShown){doneShown=true;showDone()}
}
$('#x').onclick=closeItem;$('#back').onclick=closeItem;
let turnT=0;                                    // подсказка «крути пальцем»: прячется под пальцем и возвращается
function turnShow(on){clearTimeout(turnT);$('.turn').classList.toggle('gone',!on)}
dv.addEventListener('pointerdown',e=>{dv.setPointerCapture(e.pointerId);clearTimeout(turnT);rot.drag={x:e.clientX,y:e.clientY,t:performance.now()};rot.vy=rot.vp=0;rot.aimYaw=null;rot.idle=0});
dv.addEventListener('pointermove',e=>{
  if(!rot.drag)return;
  const now=performance.now(),dt=Math.max(8,now-rot.drag.t)/1000,dx=(e.clientX-rot.drag.x)*.012,dy=(e.clientY-rot.drag.y)*.009;
  rot.yaw=clamp(rot.yaw+dx,-YAW,YAW);rot.pitch=clamp(rot.pitch+dy,-PIT,PIT);rot.vy=clamp(dx/dt,-9,9);rot.vp=clamp(dy/dt,-5,5);
  rot.drag={x:e.clientX,y:e.clientY,t:now};rot.idle=0;turnShow(false);
});
const rup=()=>{if(rot.drag&&performance.now()-rot.drag.t>90)rot.vy=rot.vp=0;rot.drag=null;clearTimeout(turnT);turnT=setTimeout(()=>turnShow(true),2200)};
dv.addEventListener('pointerup',rup);dv.addEventListener('pointercancel',rup);
function drawDetail(dt){
  if(!cur||!mesh)return;
  const w=dv.clientWidth,h=dv.clientHeight;if(!w||!h)return;
  if(dv.width!==Math.round(w*DPR)||dv.height!==Math.round(h*DPR)){dv.width=Math.round(w*DPR);dv.height=Math.round(h*DPR)}
  rot.age+=dt;
  if(!rot.drag){
    rot.idle+=dt;
    rot.yaw+=rot.vy*dt;rot.pitch+=rot.vp*dt;rot.vy*=Math.pow(.12,dt);rot.vp*=Math.pow(.05,dt);
    // вначале разворачивается к ребёнку, потом чуть покачивается
    if(rot.aimYaw!=null||rot.idle>2.5){
      const sway=rot.idle>2.5&&rot.aimYaw==null;
      if(sway)rot.sway=(rot.sway||0)+dt;
      const ay=sway?Math.sin(rot.sway*.9)*YAW*.8:0,ap=sway?.08+Math.sin(rot.sway*.6)*.1:.05;
      const k=Math.min(1,dt*(rot.age<3?4:1.8));
      rot.yaw+=(ay-rot.yaw)*k;rot.pitch+=(ap-rot.pitch)*k;
    }else rot.sway=0;
  }
  rot.pitch=clamp(rot.pitch,-PIT,PIT);
  if(Math.abs(rot.yaw)>YAW){rot.yaw=clamp(rot.yaw,-YAW,YAW);rot.vy=0}
  const asp=w/h,f=1/Math.tan(15*Math.PI/180),m=mesh;
  const rz=Math.max(m.hw,m.hz);
  const D=Math.max(Math.hypot(m.hw*f/asp/.95,m.hw), Math.hypot(m.hh*f/.9,m.hz*1.5), rz*f/asp*.9)+m.hz*.4;
  const pop=Math.min(1,rot.age/.55),k=.25+.75*(1+2.2*Math.pow(pop-1,3)+1.2*Math.pow(pop-1,2));
  const cy=Math.cos(rot.yaw),sy_=Math.sin(rot.yaw),cp=Math.cos(rot.pitch),sp=Math.sin(rot.pitch);
  // R = Rx(pitch)·Ry(yaw), по столбцам
  const R=[cy, sp*sy_, -cp*sy_,  0, cp, sp,  sy_, -sp*cy, cp*cy];
  const G=dg;
  G.viewport(0,0,dv.width,dv.height);G.clearColor(0,0,0,0);G.clear(G.COLOR_BUFFER_BIT|G.DEPTH_BUFFER_BIT);
  G.enable(G.DEPTH_TEST);G.useProgram(dp.p);
  const bind=(loc,buf,n)=>{G.bindBuffer(G.ARRAY_BUFFER,buf);G.enableVertexAttribArray(loc);G.vertexAttribPointer(loc,n,G.FLOAT,false,0,0)};
  bind(dp.a.p,m.pos,3);bind(dp.a.n,m.nor,3);bind(dp.a.uv,m.uv,2);bind(dp.a.uvi,m.uvi,2);
  const se=clamp((Math.abs(Math.sin(rot.yaw))-.5)/.35,0,1);G.uniform1f(dp.u.side,se*se*(3-2*se));
  G.uniformMatrix3fv(dp.u.R,false,R);G.uniform1f(dp.u.D,D);G.uniform1f(dp.u.f,f);G.uniform1f(dp.u.asp,asp);G.uniform1f(dp.u.k,k);
  G.activeTexture(G.TEXTURE1);G.bindTexture(G.TEXTURE_2D,m.soft);G.uniform1i(dp.u.soft,1);
  G.activeTexture(G.TEXTURE0);G.bindTexture(G.TEXTURE_2D,m.tex);G.uniform1i(dp.u.t,0);
  G.bindBuffer(G.ELEMENT_ARRAY_BUFFER,m.idx);G.drawElements(G.TRIANGLES,m.n,G.UNSIGNED_SHORT,0);
  // красные точки строения (окунь)
  document.querySelectorAll('#dots i').forEach(el=>{
    const [a,b]=el._uv,gi=clamp(Math.round(a*m.gw),0,m.gw),gj=clamp(Math.round(b*m.gh),0,m.gh);
    const p=[(a-.5)*m.gw*m.u,(.5-b)*m.gh*m.u,(cp*cy<0?-1:1)*m.z[gj*m.w+gi]*m.u];
    const q=[0,1,2].map(r=>(R[r]*p[0]+R[3+r]*p[1]+R[6+r]*p[2])*k);
    const pz=D-q[2];
    el.style.left=((q[0]*f/asp/pz+1)/2*w)+'px';el.style.top=((1-q[1]*f/pz)/2*h)+'px';
  });
}

/* ---------- запуск ---------- */
loadAll().then(()=>{
  pSprite=program(gl,VS_SPR,FS_SPR);
  pBg=program(gl,VS_FULL,WATER?FS_WATER:FS_POND);
  pDot=program(gl,VS_DOT,FS_DOT);
  bufP=gl.createBuffer();bufU=gl.createBuffer();bufS=gl.createBuffer();
  quad=new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]);
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  (WATER?['left','right','left2','right2','stonesL','stonesR','floor','surf']:['bg','mask','front']).concat(items.map(i=>i.id)).forEach(k=>TEX[k]=texture(gl,IM[k]));
  const g=document.createElement('canvas');g.width=g.height=128;const x=g.getContext('2d'),r=x.createRadialGradient(64,64,10,64,64,64);
  if(WATER){r.addColorStop(0,'rgba(255,240,120,.95)');r.addColorStop(.65,'rgba(255,225,70,.7)');r.addColorStop(1,'rgba(255,225,70,0)');}
  else{r.addColorStop(0,'rgba(255,240,120,0)');r.addColorStop(.5,'rgba(255,240,120,0)');r.addColorStop(.78,'rgba(255,232,80,.85)');r.addColorStop(1,'rgba(255,225,70,0)');}
  x.fillStyle=r;x.fillRect(0,0,128,128);glowTex=texture(gl,g);
  ui();
  $('#load').hidden=true;
  resize();
  const start=view.x;view.x=clamp(start+220,...limits());view.goal=clamp(start,...limits());   // показать, что сцена едет
  requestAnimationFrame(frame);
  setTimeout(()=>$('#hint').classList.add('off'),9000);
  window.LIVE={ready:true,
    pos:id=>{const b=boxOf(byId[id]),r=cv.getBoundingClientRect();return {x:r.left+b.cx,y:r.top+b.cy,w:b.w,h:b.h}},
    view:()=>({x:view.x,limits:limits(),found:got.size,yaw:rot.yaw})};
}).catch(e=>{console.error(e);$('#load').textContent='Не получилось загрузить сцену'});
})();
