// Grape vs N cuts. Everything is a pure function of time: renderAt(t).
// The potato pieces are raymarched (box ∩ potato SDF), so every cut face is exact.
import * as THREE from "./three/three.module.min.js";
import * as P from "./plan.js";

const W = 1080, H = 1920;
const PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const hash = (a, b, c, d) => {
  let h = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + d * 191.3) * 43758.5453;
  return h - Math.floor(h);
};

// ------------------------------------------------------------------ GLSL
const COMMON = /* glsl */ `
uniform vec3 uKeyDir, uKeyCol, uFillDir, uFillCol, uRimDir, uRimCol, uSky, uGround;
uniform vec3 uSkinA, uSkinB, uSkinDark, uSkinDust, uFleshCore, uFleshRing, uFleshLight, uSkinInner;
uniform vec3 uGap;
uniform float uY0b;
uniform int uSteps;
uniform int uOne;
#ifndef DEPTH_ONLY
uniform sampler2DShadow uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowOn;
uniform vec2 uShadowSize;
#endif
float hash3(vec3 p){ p=fract(p*0.3183099+vec3(.1,.2,.3)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1.,0.,0.)),f.x),mix(hash3(i+vec3(0.,1.,0.)),hash3(i+vec3(1.,1.,0.)),f.x),f.y),
             mix(mix(hash3(i+vec3(0.,0.,1.)),hash3(i+vec3(1.,0.,1.)),f.x),mix(hash3(i+vec3(0.,1.,1.)),hash3(i+vec3(1.,1.,1.)),f.x),f.y),f.z); }
// one grape: the same formulas as plan.js (numbers from P.SH / P.STEM)
float uOf(float x){ return clamp(x/${P.SH.L.toFixed(4)},-1.,1.); }
float profR(float x){ float u=uOf(x); return ${P.SH.R.toFixed(4)}*sqrt(max(1.-u*u,0.)); }
float lumpF(vec3 p){ return 0.008*sin(p.x*2.3+p.z*1.9+0.4)*sin(p.y*2.7+p.x*1.1); }
float sminF(float a, float b, float k){ float h=clamp(0.5+0.5*(b-a)/k,0.,1.); return b+(a-b)*h-k*h*(1.-h); }
float grapeD(vec3 p){
  float d=(length(vec2(p.y/${P.SH.EY.toFixed(4)},p.z))-profR(p.x))*${P.SH.EY.toFixed(4)};
  return max(d,abs(p.x)-${P.SH.L.toFixed(4)})-lumpF(p);
}
float stemD(vec3 p){
  float h=clamp((p.x-(${P.STEM.x0.toFixed(4)}))/(${(P.STEM.x1 - P.STEM.x0).toFixed(4)}),0.,1.);
  return length(vec3(p.x-(${P.STEM.x0.toFixed(4)}+h*${(P.STEM.x1 - P.STEM.x0).toFixed(4)}),p.y,p.z))-(${P.STEM.r0.toFixed(4)}+h*${(P.STEM.r1 - P.STEM.r0).toFixed(4)});
}
float potatoBase(vec3 p){ return sminF(grapeD(p),stemD(p),0.05)*${P.SH.K.toFixed(2)}; }
// skin relief: smooth, only a faint unevenness
float skinDetail(vec3 p){
  return vnoise(p*18.)*0.0018 + vnoise(p*60.)*0.0008;
}
float potatoD(vec3 p){ return potatoBase(p) + skinDetail(p)*${P.SH.K.toFixed(2)}; }
float sdBox(vec3 p, vec3 h){ vec3 q=abs(p)-h; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.); }
// 0 at the centre, 1 at the skin
float radialRho(vec3 p){
  return length(vec3(p.x/${P.SH.L.toFixed(4)},p.y/${(P.SH.R * P.SH.EY).toFixed(4)},p.z/${P.SH.R.toFixed(4)}));
}
vec3 fleshColor(vec3 p){
  float rho=radialRho(p);
  float n=vnoise(p*5.)*0.6+vnoise(p*14.)*0.4;
  vec3 c=mix(uFleshCore,uFleshRing,smoothstep(0.2,0.85,rho));
  // translucent light centre with faint veins running out of it
  c=mix(c,uFleshLight,(1.-smoothstep(0.0,0.32,rho))*0.7);
  vec3 q=p/vec3(${P.SH.L.toFixed(4)},${(P.SH.R * P.SH.EY).toFixed(4)},${P.SH.R.toFixed(4)});
  float vein=1.-smoothstep(0.0,0.05,abs(sin(atan(q.z,q.y)*5.+atan(q.x,length(q.yz))*3.+n*1.5)));
  c=mix(c,uFleshLight,vein*0.25*smoothstep(0.22,0.45,rho)*(1.-smoothstep(0.75,0.9,rho)));
  c*=0.9+0.2*n;
  float speck=smoothstep(0.9,0.97,vnoise(p*45.));
  c=mix(c,uFleshLight,speck*0.3);
  // pink-purple layer just under the skin
  c=mix(c,uSkinInner,smoothstep(0.94,1.0,rho));
  if(stemD(p)<grapeD(p)) c=vec3(0.42,0.38,0.2)*(0.85+0.3*n);
  return c;
}
vec3 skinColor(vec3 p){
  if(stemD(p)<grapeD(p)+0.004){
    float s=vnoise(p*vec3(2.,18.,18.));
    return mix(vec3(0.16,0.2,0.07),vec3(0.27,0.3,0.12),s);
  }
  vec3 c=mix(uSkinA,uSkinB,vnoise(p*2.5));
  // dusty bloom, in patches
  float bloom=smoothstep(0.3,0.9,vnoise(p*9.)*0.5+vnoise(p*26.)*0.5);
  c=mix(c,uSkinDust,bloom*0.32);
  // darker where the stalk joins
  c=mix(c,uSkinDark,(1.-smoothstep(0.08,0.2,length(p.yz)))*step(p.x,-1.)*0.5);
  c*=0.9+0.2*vnoise(p*60.);
  return c;
}
#ifndef DEPTH_ONLY
float shadowAt(vec3 wp){
  if(uShadowOn<0.5) return 1.;
  vec4 sc=uShadowMatrix*vec4(wp,1.); sc.xyz/=sc.w;
  if(sc.x<0.||sc.x>1.||sc.y<0.||sc.y>1.||sc.z>1.) return 1.;
  vec2 tx=1./uShadowSize; float s=0.;
  for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s+=texture(uShadowMap, vec3(sc.xy+vec2(float(i),float(j))*tx*1.6, sc.z-0.0006));
  return s/9.;
}
vec3 shade(vec3 albedo, vec3 N, vec3 V, vec3 wp, float rough, float specK, float ao){
  const float RPI=0.3183099;
  float sh=shadowAt(wp+N*0.012);
  float shin=mix(180.,10.,rough);
  float norm=(shin+8.)/(8.*3.14159);
  vec3 L1=normalize(uKeyDir); float nl=max(dot(N,L1),0.);
  float sp=pow(max(dot(N,normalize(L1+V)),0.),shin)*norm*specK;
  vec3 col=(albedo*RPI+sp)*uKeyCol*nl*sh;
  vec3 L2=normalize(uFillDir); float nl2=max(dot(N,L2),0.);
  col+=(albedo*RPI)*uFillCol*nl2*mix(1.,ao,0.5);
  vec3 L3=normalize(uRimDir); float nl3=max(dot(N,L3),0.);
  float sp3=pow(max(dot(N,normalize(L3+V)),0.),shin)*norm*specK;
  col+=(albedo*RPI*0.6+sp3)*uRimCol*nl3*mix(1.,ao,0.7);
  float hemi=0.5+0.5*N.y;
  col+=albedo*RPI*mix(uGround,uSky,hemi)*ao;
  float fres=pow(1.-max(dot(N,V),0.),5.);
  col+=mix(uGround,uSky,0.6)*RPI*fres*specK*2.0*ao;
  return col;
}
#endif
`;

const SDF_VS = /* glsl */ `
attribute vec3 aRest; attribute vec3 aHalf; attribute float aGrid; attribute float aShrink; attribute vec3 aSquash;
varying vec3 vLocal;
flat varying vec3 vCamL; flat varying vec3 vFwdL; flat varying float vOrtho;
flat varying vec3 vRest; flat varying vec3 vHalf; flat varying float vGrid; flat varying float vShrink; flat varying vec3 vSquash;
flat varying mat4 vM;
void main(){
  vec3 local=position*aHalf*2.0;
  mat4 M=modelMatrix*instanceMatrix;
  vec4 wp=M*vec4(local,1.);
  mat4 Mi=inverse(M);
  vCamL=(Mi*vec4(cameraPosition,1.)).xyz;
  vec3 fwd=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
  vFwdL=normalize(mat3(Mi)*fwd);
  vOrtho=projectionMatrix[3][3]>0.5?1.:0.;
  vLocal=local; vRest=aRest; vHalf=aHalf; vGrid=aGrid; vShrink=aShrink; vSquash=aSquash; vM=M;
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;

const SDF_FS = /* glsl */ `
uniform mat4 projectionMatrix;
varying vec3 vLocal;
flat varying vec3 vCamL; flat varying vec3 vFwdL; flat varying float vOrtho;
flat varying vec3 vRest; flat varying vec3 vHalf; flat varying float vGrid; flat varying float vShrink; flat varying vec3 vSquash;
flat varying mat4 vM;
float pieceD(vec3 p, out float dp, out float db){
  vec3 r=vRest+p;
  if(vShrink>0.){
    vec3 q=vec3(r.x, r.y-uY0b, r.z)/vSquash+vec3(0.,uY0b,0.);
    dp=potatoBase(q)*min(vSquash.x,min(vSquash.y,vSquash.z))+vShrink;
  } else dp=potatoD(r);
  db=sdBox(p,vHalf);
  return max(dp,db);
}
float pieceD(vec3 p){ float a,b; return pieceD(p,a,b); }
vec3 calcN(vec3 p, float h){
  vec3 n=vec3(0.);
  for(int i=0;i<4*uOne;i++){
    vec3 e=0.5773*(2.0*vec3(float(((i+3)>>1)&1),float((i>>1)&1),float(i&1))-1.0);
    n+=e*pieceD(p+e*h);
  }
  return normalize(n);
}
void main(){
  vec3 rd = vOrtho>0.5 ? vFwdL : normalize(vLocal-vCamL);
  vec3 ro = vLocal;
  vec3 hh=vHalf+0.002;
  vec3 inv=1./rd;
  vec3 t1=(-hh-ro)*inv, t2=(hh-ro)*inv; vec3 tm=max(t1,t2);
  float tExit=min(min(tm.x,tm.y),tm.z);
  float t=0.; bool hit=false; vec3 p=ro;
  for(int i=0;i<uSteps;i++){
    p=ro+rd*t;
    float d=pieceD(p);
    if(d<0.00035+t*0.0004){ hit=true; break; }
    t+=d*0.85;
    if(t>tExit) break;
  }
  if(!hit) discard;
  vec4 wp=vM*vec4(p,1.);
  vec4 clip=projectionMatrix*viewMatrix*wp;
  gl_FragDepth=clamp(0.5*clip.z/clip.w+0.5,0.,1.);
#ifdef DEPTH_ONLY
  gl_FragColor=vec4(1.);
#else
  float dp,db; pieceD(p,dp,db);
  bool skin = dp>=db-0.0002 && vShrink<=0.;
  vec3 n;
  if(skin){
    n=calcN(p,0.0012);
  } else {
    vec3 q=abs(p)/max(vHalf,vec3(1e-4));
    n = q.x>q.y&&q.x>q.z ? vec3(sign(p.x),0.,0.) : q.y>q.z ? vec3(0.,sign(p.y),0.) : vec3(0.,0.,sign(p.z));
    if(vShrink>0.) n=calcN(p,0.002);
  }
  vec3 N=normalize(mat3(vM)*n);
  vec3 V=normalize(cameraPosition-wp.xyz);
  vec3 rp=vRest+p;
  vec3 col;
  if(skin){
    float ao=0.75+0.25*smoothstep(-0.01,0.004,db+0.02);
    col=shade(skinColor(rp),N,V,wp.xyz,0.42,0.22,ao);
  } else if(vShrink>0.){
    float gr=step(0.5,vnoise(rp*70.));
    col=shade(uFleshCore*(0.35+0.4*gr),N,V,wp.xyz,0.7,0.05,0.5);
  } else {
    float depth=max(-potatoBase(rp)/${P.SH.K.toFixed(2)},0.);
    float g = abs(n.x)>0.5 ? uGap.x : abs(n.y)>0.5 ? uGap.y : uGap.z;
    float occl=vGrid*0.72*smoothstep(0.,g*5.+0.015,depth);
    col=shade(fleshColor(rp),N,V,wp.xyz,0.4,0.3*vGrid+0.15,1.-occl);
  }
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#endif
}`;

const CUBE_VS = /* glsl */ `
attribute vec3 aRest; attribute float aGrid;
uniform vec3 uCell;
varying vec3 vRestP; varying vec3 vN; varying vec3 vW; varying vec3 vLN; flat varying float vGrid;
void main(){
  mat4 M=modelMatrix*instanceMatrix;
  vec4 wp=M*vec4(position,1.);
  vRestP=aRest+position*uCell; vN=normalize(mat3(M)*normal); vLN=normal; vW=wp.xyz; vGrid=aGrid;
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;
const CUBE_FS = /* glsl */ `
varying vec3 vRestP; varying vec3 vN; varying vec3 vW; varying vec3 vLN; flat varying float vGrid;
void main(){
  vec3 N=normalize(vN); vec3 V=normalize(cameraPosition-vW);
  float depth=max(-potatoBase(vRestP)/${P.SH.K.toFixed(2)},0.);
  float g = abs(vLN.x)>0.5 ? uGap.x : abs(vLN.y)>0.5 ? uGap.y : uGap.z;
  float occl=vGrid*0.72*smoothstep(0.,g*5.+0.015,depth);
  vec3 col=shade(fleshColor(vRestP),N,V,vW,0.5,0.18,1.-occl);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ------------------------------------------------------------------ canvas textures
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function noise2(seed) {
  const g = (i, j) => hash(i, j, seed, 0.37);
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = g(i, j), b = g(i + 1, j), c = g(i, j + 1), d = g(i + 1, j + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
const woodTex = () =>
  canvasTex(1024, 1024, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    const n1 = noise2(1), n2 = noise2(2), n3 = noise2(3);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const warp = n1(x * 0.004, y * 0.012) * 14 + n2(x * 0.02, y * 0.05) * 2;
        const g = Math.sin((y * 0.11 + warp) * 1.0);
        const ring = Math.pow(0.5 + 0.5 * g, 3);
        const fine = n3(x * 0.3, y * 1.6);
        let r = 160, gg = 124, b = 94;
        const k = 0.78 + 0.16 * (1 - ring) + 0.08 * fine + 0.06 * n1(x * 0.01 + 9, y * 0.01);
        const i = (y * w + x) * 4;
        img.data[i] = r * k; img.data[i + 1] = gg * k * 0.98; img.data[i + 2] = b * k * 0.95; img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
  });
const stoneTex = () =>
  canvasTex(512, 512, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    const n1 = noise2(5), n2 = noise2(6);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = 0.9 + 0.06 * n1(x * 0.02, y * 0.02) + 0.04 * n2(x * 0.2, y * 0.2);
        const i = (y * w + x) * 4;
        img.data[i] = 214 * v; img.data[i + 1] = 204 * v; img.data[i + 2] = 192 * v; img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
  });
const backdropTex = () =>
  canvasTex(1024, 1024, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#3b2a22"); g.addColorStop(0.55, "#5b4232"); g.addColorStop(1, "#7a5a43");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.filter = "blur(26px)";
    const lights = [[0.18, 0.3, 90, "rgba(255,210,150,0.55)"], [0.78, 0.22, 120, "rgba(255,225,180,0.45)"],
      [0.55, 0.45, 70, "rgba(255,190,130,0.35)"], [0.9, 0.55, 60, "rgba(255,200,140,0.3)"], [0.08, 0.6, 80, "rgba(255,200,150,0.3)"],
      [0.38, 0.18, 55, "rgba(255,235,200,0.4)"]];
    for (const [x, y, r, c] of lights) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x * w, y * h, r, 0, 2 * PI); ctx.fill(); }
    // shelf line and soft plants shapes
    ctx.fillStyle = "rgba(40,28,20,0.6)"; ctx.fillRect(0, h * 0.68, w, 26);
    ctx.fillStyle = "rgba(70,90,50,0.45)";
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse(w * (0.12 + i * 0.05), h * 0.62, 40, 70, 0.3 * i, 0, 2 * PI); ctx.fill(); }
    ctx.filter = "none";
  });

// ------------------------------------------------------------------ knife
function makeKnife(env) {
  const g = new THREE.Group();
  const Lb = 5.4, Hb = 1.0;
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(Lb * 0.62, 0);
  s.quadraticCurveTo(Lb * 0.92, 0.02, Lb, Hb * 0.42);
  s.quadraticCurveTo(Lb * 0.86, Hb * 0.98, Lb * 0.62, Hb);
  s.lineTo(0, Hb);
  s.lineTo(0, 0);
  const bladeGeo = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 24 });
  bladeGeo.translate(0, 0, -0.011);
  const steel = new THREE.MeshStandardMaterial({ color: "#e9ecef", metalness: 1, roughness: 0.26, envMap: env, envMapIntensity: 1.0 });
  const blade = new THREE.Mesh(bladeGeo, steel);
  blade.castShadow = true;
  g.add(blade);
  // bright grind line along the edge
  const e = new THREE.Shape();
  e.moveTo(0.05, 0.0); e.lineTo(Lb * 0.62, 0.0); e.quadraticCurveTo(Lb * 0.9, 0.02, Lb * 0.985, Hb * 0.38);
  e.lineTo(Lb * 0.9, Hb * 0.3); e.quadraticCurveTo(Lb * 0.8, 0.12, Lb * 0.6, 0.14); e.lineTo(0.05, 0.14);
  const edgeGeo = new THREE.ShapeGeometry(e, 16);
  const edgeMat = new THREE.MeshStandardMaterial({ color: "#f6f7f8", metalness: 1, roughness: 0.12, envMap: env, side: THREE.DoubleSide });
  for (const z of [0.0175, -0.0175]) { const m = new THREE.Mesh(edgeGeo, edgeMat); m.position.z = z; g.add(m); }
  // bolster
  const bol = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.1), steel);
  bol.position.set(-0.06, 0.62, 0); bol.castShadow = true; g.add(bol);
  // handle (rounded side profile)
  const hs = new THREE.Shape();
  const hx0 = -1.75, hx1 = -0.13, hy0 = 0.36, hy1 = 0.9, rr = 0.2;
  hs.moveTo(hx0 + rr, hy0); hs.lineTo(hx1, hy0 + 0.04); hs.lineTo(hx1, hy1 - 0.02); hs.lineTo(hx0 + rr, hy1);
  hs.quadraticCurveTo(hx0, hy1, hx0, hy1 - rr); hs.lineTo(hx0, hy0 + rr); hs.quadraticCurveTo(hx0, hy0, hx0 + rr, hy0);
  const hGeo = new THREE.ExtrudeGeometry(hs, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4, curveSegments: 12 });
  hGeo.translate(0, 0, -0.08);
  const handle = new THREE.Mesh(hGeo, new THREE.MeshStandardMaterial({ color: "#1d1612", roughness: 0.42, metalness: 0.0, envMap: env, envMapIntensity: 0.6 }));
  handle.castShadow = true; g.add(handle);
  const rivMat = new THREE.MeshStandardMaterial({ color: "#d8dadd", metalness: 1, roughness: 0.2, envMap: env });
  for (const x of [-1.45, -0.95, -0.45]) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.28, 16), rivMat);
    r.rotation.x = PI / 2; r.position.set(x, 0.63, 0); g.add(r);
  }
  return g;
}

// ------------------------------------------------------------------ round preparation (cells, bounds)
function prepRound(R) {
  const { NX, NY, NZ, cx, cy, cz } = R;
  const D = P.DOM;
  const cls = new Uint8Array(NX * NY * NZ); // 0 out, 1 boundary, 2 interior, 3 interior culled
  const idx = (i, j, k) => (i * NZ + j) * NY + k;
  const hd = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
  const cmax = Math.max(cx, cy, cz);
  let nInterior = 0;
  const dists = new Float32Array(NX * NY * NZ);
  for (let i = 0; i < NX; i++)
    for (let j = 0; j < NZ; j++)
      for (let k = 0; k < NY; k++) {
        const x = D.x0 + (i + 0.5) * cx, y = D.y0 + (k + 0.5) * cy, z = D.z0 + (j + 0.5) * cz;
        const d = P.potatoSDF(x, y, z);
        const id = idx(i, j, k);
        dists[id] = d;
        cls[id] = d > hd + 0.02 ? 0 : d < -(hd + 0.02) ? 2 : 1;
        if (cls[id] === 2) nInterior++;
      }
  const cull = nInterior > 40000;
  if (cull) for (let id = 0; id < cls.length; id++) if (cls[id] === 2 && dists[id] / P.SH.K < -2.6 * cmax) cls[id] = 3;
  // column (i,j) layer ranges, slab ranges
  const colK0 = new Int16Array(NX * NZ).fill(-1), colK1 = new Int16Array(NX * NZ).fill(-1);
  for (let i = 0; i < NX; i++)
    for (let j = 0; j < NZ; j++)
      for (let k = 0; k < NY; k++)
        if (cls[idx(i, j, k)]) { const c = i * NZ + j; if (colK0[c] < 0) colK0[c] = k; colK1[c] = k; }
  // suffix unions over z per slab: for slab i and start j: [j0,j1] nonempty z range, [k0,k1]
  const sufZ = [];
  for (let i = 0; i < NX; i++) {
    const arr = new Array(NZ + 1);
    let j0 = -1, j1 = -1, k0 = 1e9, k1 = -1;
    arr[NZ] = null;
    for (let j = NZ - 1; j >= 0; j--) {
      const c = i * NZ + j;
      if (colK0[c] >= 0) { if (j1 < 0) j1 = j; j0 = j; k0 = Math.min(k0, colK0[c]); k1 = Math.max(k1, colK1[c]); }
      arr[j] = j1 < 0 ? null : { j0, j1, k0, k1 };
    }
    sufZ.push(arr);
  }
  // suffix unions over x for the X phase remainder
  const sufX = new Array(NX + 1);
  sufX[NX] = null;
  {
    let i0 = -1, i1 = -1, j0 = 1e9, j1 = -1, k0 = 1e9, k1 = -1;
    for (let i = NX - 1; i >= 0; i--) {
      const s = sufZ[i][0];
      if (s) { if (i1 < 0) i1 = i; i0 = i; j0 = Math.min(j0, s.j0); j1 = Math.max(j1, s.j1); k0 = Math.min(k0, s.k0); k1 = Math.max(k1, s.k1); }
      sufX[i] = i1 < 0 ? null : { i0, i1, j0, j1, k0, k1 };
    }
  }
  // rows (i,k): z range of non-empty cells; per slab prefix over layers (bottom up)
  const rowJ0 = new Int16Array(NX * NY).fill(-1), rowJ1 = new Int16Array(NX * NY).fill(-1);
  for (let i = 0; i < NX; i++)
    for (let k = 0; k < NY; k++)
      for (let j = 0; j < NZ; j++)
        if (cls[idx(i, j, k)]) { const r = i * NY + k; if (rowJ0[r] < 0) rowJ0[r] = j; rowJ1[r] = j; }
  const preK = [];
  for (let i = 0; i < NX; i++) {
    const arr = new Array(NY);
    let k0 = -1, k1 = -1, j0 = 1e9, j1 = -1;
    for (let k = 0; k < NY; k++) {
      const r = i * NY + k;
      if (rowJ0[r] >= 0) { if (k0 < 0) k0 = k; k1 = k; j0 = Math.min(j0, rowJ0[r]); j1 = Math.max(j1, rowJ1[r]); }
      arr[k] = k0 < 0 ? null : { k0, k1, j0, j1 };
    }
    preK.push(arr);
  }
  // final cells for the collapse
  const finals = [];
  for (let i = 0; i < NX; i++)
    for (let j = 0; j < NZ; j++)
      for (let k = 0; k < NY; k++) { const c = cls[idx(i, j, k)]; if (c === 1 || c === 2) finals.push(i, j, k, c); }
  let nB = 0, nI = 0;
  for (let f = 0; f < finals.length; f += 4) finals[f + 3] === 1 ? nB++ : nI++;
  return { cls, idx, colK0, colK1, sufZ, sufX, rowJ0, rowJ1, preK, cull, finals, nB, nI };
}

// ------------------------------------------------------------------ main
export function createScene(stage, variant = "short", hud = null) {
  const rounds = P.buildRounds(variant);
  const total = P.VARIANTS[variant].duration;
  const preps = new Map();
  const prep = (R) => { if (!preps.has(R.idx)) preps.set(R.idx, prepRound(R)); return preps.get(R.idx); };

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#2a1d17");
  const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 100);

  // environment for the steel
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.BoxGeometry(30, 14, 30), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.16, 0.12), side: THREE.BackSide })));
  const panel = (w, h, x, y, z, ry, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0 * k, 0.92 * k, 0.8 * k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = ry; m.lookAt(0, 0, 0); envScene.add(m);
  };
  panel(10, 5, -8, 5, 6, 0, 3.2); panel(6, 3, 9, 4, -4, 0, 1.6); panel(14, 2, 0, 6.9, 0, 0, 2.2); panel(8, 4, 0, 2, -14, 0, 1.2);
  const env = pm.fromScene(envScene, 0.04).texture;

  // lights (the custom food shader uses the same numbers)
  const keyDir = new THREE.Vector3(-3.2, 7, 4.2).normalize();
  const keyCol = new THREE.Color("#ffe6cc"), keyI = 3.6;
  const fillDir = new THREE.Vector3(5, 2.5, 4).normalize(), fillCol = new THREE.Color("#d9e2ff"), fillI = 0.9;
  const rimDir = new THREE.Vector3(1.5, 3.5, -6).normalize(), rimCol = new THREE.Color("#ffd2a6"), rimI = 2.0;
  const sky = new THREE.Color("#fff0dd"), ground = new THREE.Color("#6a4a36"), hemiI = 1.5;
  const key = new THREE.DirectionalLight(keyCol, keyI);
  key.position.copy(keyDir).multiplyScalar(14);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 2, far: 30 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01; key.shadow.radius = 4;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(fillCol, fillI); fill.position.copy(fillDir).multiplyScalar(10); scene.add(fill);
  const rim = new THREE.DirectionalLight(rimCol, rimI); rim.position.copy(rimDir).multiplyScalar(10); scene.add(rim);
  scene.add(new THREE.HemisphereLight(sky, ground, hemiI));

  // set
  const board = (() => {
    const bw = 7.0, bd = 4.6, r = 0.3;
    const s = new THREE.Shape();
    s.moveTo(-bw / 2 + r, -bd / 2); s.lineTo(bw / 2 - r, -bd / 2); s.quadraticCurveTo(bw / 2, -bd / 2, bw / 2, -bd / 2 + r);
    s.lineTo(bw / 2, bd / 2 - r); s.quadraticCurveTo(bw / 2, bd / 2, bw / 2 - r, bd / 2); s.lineTo(-bw / 2 + r, bd / 2);
    s.quadraticCurveTo(-bw / 2, bd / 2, -bw / 2, bd / 2 - r); s.lineTo(-bw / 2, -bd / 2 + r); s.quadraticCurveTo(-bw / 2, -bd / 2, -bw / 2 + r, -bd / 2);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 3, curveSegments: 8 });
    geo.rotateX(-PI / 2); // top face now at y = 0.26 + bevel
    geo.translate(0, -0.3, 0);
    const tex = woodTex();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(0.16, 0.24); tex.rotation = PI / 2;
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0, envMap: env, envMapIntensity: 0.25 }));
    m.receiveShadow = true; m.castShadow = true;
    m.position.z = 0.25;
    return m;
  })();
  scene.add(board);
  const counter = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshStandardMaterial({ color: "#5d514b", map: (() => { const t = stoneTex(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 5); return t; })(), roughness: 0.5, envMap: env, envMapIntensity: 0.3 }));
  counter.rotation.x = -PI / 2; counter.position.y = -0.31; counter.receiveShadow = true; scene.add(counter);
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(34, 20), new THREE.MeshBasicMaterial({ map: backdropTex() }));
  backdrop.position.set(0, 6, -11); scene.add(backdrop);

  // knife
  const knife = makeKnife(env);
  scene.add(knife);

  // food uniforms
  const lin = (c, k) => new THREE.Vector3(c.r * k, c.g * k, c.b * k);
  const col = (hex) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };
  const U = {
    uKeyDir: { value: keyDir }, uKeyCol: { value: lin(keyCol, keyI) },
    uFillDir: { value: fillDir }, uFillCol: { value: lin(fillCol, fillI) },
    uRimDir: { value: rimDir }, uRimCol: { value: lin(rimCol, rimI) },
    uSky: { value: lin(sky, hemiI) }, uGround: { value: lin(ground, hemiI) },
    // deep purple grape skin with a dusty bloom
    uSkinA: { value: col("#2a1236") }, uSkinB: { value: col("#3f1a4a") }, uSkinDark: { value: col("#1e0a1c") },
    uSkinDust: { value: col("#7d7a9c") }, uSkinInner: { value: col("#8c3466") },
    // pale yellow-green flesh
    uFleshCore: { value: col("#d4e68e") }, uFleshRing: { value: col("#bcd86a") }, uFleshLight: { value: col("#eef4c4") },
    uGap: { value: new THREE.Vector3(0.05, 0.05, 0.05) },
    uY0b: { value: P.EXT.y0 },
    uShadowMap: { value: null }, uShadowMatrix: { value: key.shadow.matrix }, uShadowOn: { value: 0 },
    uShadowSize: { value: new THREE.Vector2(4096, 4096) },
    uCell: { value: new THREE.Vector3(0.1, 0.1, 0.1) },
    uSteps: { value: 96 }, uOne: { value: 1 },
  };
  const sdfMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SDF_VS, fragmentShader: COMMON + SDF_FS });
  const sdfDepth = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SDF_VS, fragmentShader: COMMON + SDF_FS, defines: { DEPTH_ONLY: 1 } });
  const cubeMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: CUBE_VS, fragmentShader: COMMON + CUBE_FS });

  // capacities
  let capS = 64, capC = 64;
  for (const R of rounds) { const pr = prep(R); capS = Math.max(capS, pr.nB + R.NX * R.NZ + R.NX * R.NY + R.NX + 16); capC = Math.max(capC, pr.nI + 16); }
  const mkInst = (geo, mat, cap, attrs) => {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.frustumCulled = false; m.castShadow = true; m.count = 0;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const A = {};
    for (const [name, size] of attrs) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); A[name] = a; }
    scene.add(m);
    return { m, A };
  };
  const SD = mkInst(new THREE.BoxGeometry(1, 1, 1), sdfMat, capS, [["aRest", 3], ["aHalf", 3], ["aGrid", 1], ["aShrink", 1], ["aSquash", 3]]);
  SD.m.customDepthMaterial = sdfDepth;
  const CU = mkInst(new THREE.BoxGeometry(1, 1, 1), cubeMat, capC, [["aRest", 3], ["aGrid", 1]]);

  // instance writers
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _ax = new THREE.Vector3();
  const QI = new THREE.Quaternion();
  let nS = 0, nC = 0;
  function addSDF(rx0, ry0, rz0, rx1, ry1, rz1, wx, wy, wz, quat, grid, shrink = 0, sq = null) {
    const i = nS++;
    _p.set(wx, wy, wz); _m.compose(_p, quat || QI, _s); _m.toArray(SD.m.instanceMatrix.array, i * 16);
    const a = SD.A;
    a.aRest.array.set([(rx0 + rx1) / 2, (ry0 + ry1) / 2, (rz0 + rz1) / 2], i * 3);
    a.aHalf.array.set([(rx1 - rx0) / 2, (ry1 - ry0) / 2, (rz1 - rz0) / 2], i * 3);
    a.aGrid.array[i] = grid; a.aShrink.array[i] = shrink;
    a.aSquash.array.set(sq || [1, 1, 1], i * 3);
  }
  function addCube(rx, ry, rz, wx, wy, wz, quat, grid, R) {
    const i = nC++;
    _p.set(wx, wy, wz); _s.set(R.cx * 0.999, R.cy * 0.999, R.cz * 0.999); _m.compose(_p, quat || QI, _s); _s.set(1, 1, 1);
    _m.toArray(CU.m.instanceMatrix.array, i * 16);
    CU.A.aRest.array.set([rx, ry, rz], i * 3); CU.A.aGrid.array[i] = grid;
  }

  // knife orientations
  const QX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), PI / 2);
  const QZ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), PI);
  const QY = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)));
  const QS = [QX, QY, QZ]; // by axis index 0 x, 1 y, 2 z

  // ------------------------------------------------ pieces for a round at local time tl
  function buildPieces(R, tl) {
    const pr = prep(R);
    const S = P.roundState(R, tl);
    const D = P.DOM;
    const { NX, NY, NZ, cx, cy, cz } = R;
    const X0 = (i) => D.x0 + i * cx, Y0r = (k) => D.y0 + k * cy, Z0 = (j) => D.z0 + j * cz;
    const YW = P.Y0;
    // drop
    let dropY = 0, dropQ = null;
    if (tl < 0.55) {
      if (tl < P.DROP_LAND) { const s = tl / P.DROP_LAND; dropY = 3.2 * (1 - s * s); dropQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.3, 0, 1).normalize(), 0.18 * (1 - s)); }
      else dropY = 0.1 * Math.sin((PI * (tl - P.DROP_LAND)) / 0.15) * (tl < P.DROP_LAND + 0.15 ? 1 : 0);
    }
    const cStart = P.collapseStart(R);
    const collapsing = S.allDone && tl >= cStart;
    U.uGap.value.set(Math.max(R.gx, 0.004), Math.max(R.gy, 0.003), Math.max(R.gz, 0.004));
    U.uCell.value.set(R.cx, R.cy, R.cz);
    const dX = [], dZ = [], dY = [];
    for (let i = 0; i < NX; i++) dX.push(P.dispX(R, S, i));
    for (let j = 0; j < NZ; j++) dZ.push(P.dispZ(R, S, j));
    for (let k = 0; k < NY; k++) dY.push(P.dispY(R, S, k));
    const [dxn, dyn, dzn] = S.done;
    const yPhase = S.nc > R.Kx;          // second: horizontal cuts
    const zPhase = S.nc > R.Kx + R.Ky;   // third: front-to-back cuts

    if (collapsing) {
      buildCollapse(R, pr, tl - cStart, dX, dY, dZ, tl);
      return S;
    }
    if (!yPhase) {
      // X phase: slabs + remainder
      for (let i = 0; i < Math.min(dxn, NX); i++) {
        const s = pr.sufZ[i][0]; if (!s) continue;
        addSDF(X0(i), Y0r(s.k0), Z0(s.j0), X0(i + 1), Y0r(s.k1 + 1), Z0(s.j1 + 1),
          (X0(i) + X0(i + 1)) / 2 + dX[i], (Y0r(s.k0) + Y0r(s.k1 + 1)) / 2 + YW + dropY, (Z0(s.j0) + Z0(s.j1 + 1)) / 2, dropQ, 1);
      }
      const s = pr.sufX[dxn];
      if (s) addSDF(X0(s.i0), Y0r(s.k0), Z0(s.j0), X0(s.i1 + 1), Y0r(s.k1 + 1), Z0(s.j1 + 1),
        (X0(s.i0) + X0(s.i1 + 1)) / 2 + dX[Math.min(dxn, NX - 1)], (Y0r(s.k0) + Y0r(s.k1 + 1)) / 2 + YW + dropY, (Z0(s.j0) + Z0(s.j1 + 1)) / 2, dropQ, 1);
      return S;
    }
    if (!zPhase) {
      // Y phase: per slab, horizontal layers cut from the top + remainder below
      const kCut = NY - dyn;
      for (let i = 0; i < NX; i++) {
        const wx = (X0(i) + X0(i + 1)) / 2 + dX[i];
        for (let k = kCut; k < NY; k++) {
          const r = i * NY + k; const j0 = pr.rowJ0[r], j1 = pr.rowJ1[r]; if (j0 < 0) continue;
          addSDF(X0(i), Y0r(k), Z0(j0), X0(i + 1), Y0r(k + 1), Z0(j1 + 1), wx, (Y0r(k) + Y0r(k + 1)) / 2 + YW + dY[k], (Z0(j0) + Z0(j1 + 1)) / 2, null, 1);
        }
        const s = kCut > 0 ? pr.preK[i][kCut - 1] : null;
        if (s) addSDF(X0(i), Y0r(s.k0), Z0(s.j0), X0(i + 1), Y0r(s.k1 + 1), Z0(s.j1 + 1),
          wx, (Y0r(s.k0) + Y0r(s.k1 + 1)) / 2 + YW + dY[s.k1], (Z0(s.j0) + Z0(s.j1 + 1)) / 2, null, 1);
      }
      return S;
    }
    // Z phase: per row (slab i, layer k), cubes cut off from the back + remainder in front
    const ct = R.finale ? colTimes(R) : null;
    if (pr.cull) { if (ct) addSplitCore(R, tl); else addCore(R, 0, 0); }
    for (let i = 0; i < NX; i++)
      for (let k = 0; k < NY; k++) {
        const r = i * NY + k; const j0 = pr.rowJ0[r], j1 = pr.rowJ1[r]; if (j0 < 0) continue;
        const wx = (X0(i) + X0(i + 1)) / 2 + dX[i], wy = (Y0r(k) + Y0r(k + 1)) / 2 + YW + dY[k];
        for (let j = j0; j <= Math.min(j1, dzn - 1); j++) {
          const cl = pr.cls[pr.idx(i, j, k)];
          if (cl === 0 || cl === 3) continue;
          // finale: a column that has been cut free falls straight away
          if (ct && tl > ct[j]) { addFallingCell(R, i, j, k, cl, tl - ct[j], dX, dY, dZ); continue; }
          const wz = (Z0(j) + Z0(j + 1)) / 2 + dZ[j];
          if (cl === 2) addCube(X0(i) + cx / 2, Y0r(k) + cy / 2, Z0(j) + cz / 2, wx, wy, wz, null, 1, R);
          else addSDF(X0(i), Y0r(k), Z0(j), X0(i + 1), Y0r(k + 1), Z0(j + 1), wx, wy, wz, null, 1);
        }
        const a0 = Math.max(j0, dzn);
        if (a0 <= j1) addSDF(X0(i), Y0r(k), Z0(a0), X0(i + 1), Y0r(k + 1), Z0(j1 + 1), wx, wy, (Z0(a0) + Z0(j1 + 1)) / 2 + dZ[Math.min(dzn, NZ - 1)], null, 1);
      }
    return S;
  }

  function addCore(R, f, fy, za = null, zb = null) {
    const pr = prep(R);
    const sh = (2.2 + 2.0 * f) * Math.max(R.cx, R.cy, R.cz);
    const S = R.slump * f;
    const sq = [1 + 0.02 * S, 1 - 0.5 * S, 1 + 0.25 * S];
    const D = P.DOM;
    const x0 = D.x0 * sq[0], x1 = D.x1 * sq[0], z0 = (za ?? D.z0) * sq[2], z1 = (zb ?? D.z1) * sq[2];
    if (z1 - z0 < 1e-4) return;
    const y0 = D.y0, y1 = P.EXT.y0 + (D.y1 - P.EXT.y0) * sq[1];
    addSDF(x0, y0, z0, x1, y1, z1, (x0 + x1) / 2, (y0 + y1) / 2 + P.Y0, (z0 + z1) / 2, null, 0, sh, sq);
  }

  // one cell of the collapsing pile, tc = time since its collapse began
  function addFallingCell(R, i, j, k, cl, tc, dX, dY, dZ) {
    const D = P.DOM, E = P.EXT;
    const { cx, cy, cz } = R;
    const Hh = E.y1 - E.y0;
    const S = R.slump;
    const rx = D.x0 + (i + 0.5) * cx, ry = D.y0 + (k + 0.5) * cy, rz = D.z0 + (j + 0.5) * cz;
    const h = clamp((ry - E.y0) / Hh, 0, 1);
    const r1 = hash(i, j, k, 1), r2 = hash(i, j, k, 2), r3 = hash(i, j, k, 3);
    const zc = rz - P.czOf(rx);
    const ex = rx * 0.06 * S * Math.pow(h, 1.3) + (r1 - 0.5) * 0.28 * S * h;
    const ez = zc * 0.85 * S * Math.pow(h, 1.2) + (r2 - 0.5) * 0.28 * S * h;
    const ey = -(ry - E.y0) * 0.42 * S * Math.pow(h, 0.9);
    const st = r2 * 0.18 + (1 - h) * 0.08, du = 0.42 + 0.25 * h;
    const s = clamp((tc - st) / du, 0, 1);
    const fall = s < 0.7 ? (s / 0.7) ** 2 : 1 - 0.07 * Math.sin((PI * (s - 0.7)) / 0.3);
    const ang = S * h * (0.5 + r3 * 1.3) * Math.min(1, s / 0.7);
    _ax.set(r1 - 0.5, r2 - 0.5, r3 - 0.5).normalize();
    _q.setFromAxisAngle(_ax, ang);
    const wx = rx + dX[i] + ex * fall, wy = ry + P.Y0 + dY[k] * (1 - fall) + ey * fall, wz = rz + dZ[j] + ez * fall;
    const grid = 1 - Math.min(1, s * 1.5);
    if (cl === 2) addCube(rx, ry, rz, wx, wy, wz, _q, grid, R);
    else addSDF(rx - cx / 2, ry - cy / 2, rz - cz / 2, rx + cx / 2, ry + cy / 2, rz + cz / 2, wx, wy, wz, _q, grid);
  }

  // finale: per front-to-back column, time since it was cut free
  const colT = new Map();
  function colTimes(R) {
    if (!colT.has(R.idx)) { const a = []; for (let j = 0; j < R.NZ; j++) a.push(P.colCutTime(R, j)); colT.set(R.idx, a); }
    return colT.get(R.idx);
  }
  // finale core: squashed where the columns have fallen, standing where they have not
  function addSplitCore(R, tl) {
    const ct = colTimes(R);
    let jF = 0;
    while (jF < R.NZ && tl - ct[jF] > 0.35) jF++;
    const zs = P.DOM.z0 + jF * R.cz;
    if (jF > 0) addCore(R, 1, 0, P.DOM.z0, zs);
    if (jF < R.NZ) addCore(R, 0, 0, zs, P.DOM.z1);
  }

  function buildCollapse(R, pr, tc, dX, dY, dZ, tl = 0) {
    const fc = smooth((tc - 0.1) / 0.6);
    const ct = R.finale ? colTimes(R) : null;
    if (pr.cull) { if (ct) addSplitCore(R, tl); else addCore(R, fc, 0); }
    const F = pr.finals;
    for (let f = 0; f < F.length; f += 4) {
      const j = F[f + 1];
      addFallingCell(R, F[f], j, F[f + 2], F[f + 3], ct ? tl - ct[j] : tc, dX, dY, dZ);
    }
  }

  // ------------------------------------------------ knife pose
  const _kp = new THREE.Vector3(), _kq = new THREE.Quaternion();
  function cutPose(R, S, n, phi, rate, out) {
    // pose of the knife for chop n at cycle phase phi (0 lifted, CONTACT at the board)
    const D = P.DOM;
    const axis = n < R.Kx ? 0 : n < R.Kx + R.Ky ? 1 : 2;
    const j = axis === 0 ? n : axis === 1 ? n - R.Kx : n - R.Kx - R.Ky;
    const nd = R.nd[axis];
    const cutIdx = (jj) => Math.min(nd, (jj + 1) * R.m) - 1;
    const posFor = (jj) => {
      const c = cutIdx(Math.max(0, jj));
      if (axis === 0) return D.x0 + (c + 1) * R.cx + (P.dispX(R, S, c) + P.dispX(R, S, c + 1)) / 2;
      if (axis === 2) return D.z0 + (c + 1) * R.cz + (P.dispZ(R, S, c) + P.dispZ(R, S, c + 1)) / 2;
      const kb = R.NY - 1 - c;
      return D.y0 + kb * R.cy + P.dispY(R, S, kb - 1) + R.gy / 2;
    };
    const jLast = Math.ceil(nd / R.m) - 1;
    let pos = posFor(j);
    let travel;
    if (phi < P.CONTACT) travel = (phi / P.CONTACT) ** 2;
    else if (phi < 0.55) travel = 1;
    else {
      const s = (phi - 0.55) / 0.45;
      travel = 1 - smooth(s);
      if (j < jLast) pos = pos + (posFor(j + 1) - pos) * smooth(s);
    }
    const amp = clamp(7 / Math.max(rate, 0.01), 0.28, 1);
    const spreadX = R.gx * R.nd[0] / 2, spreadZ = R.gz * R.nd[2] / 2;
    const topY = P.Y0 + D.y1 + 0.4;
    if (axis === 0) {
      const y = topY * amp * (1 - travel) + 0.005;
      out.pos.set(pos, y, D.z1 + 0.55);
      out.q.copy(QX);
    } else if (axis === 2) {
      const y = topY * amp * (1 - travel) + 0.005;
      out.pos.set(D.x1 + spreadX + 0.5, y, pos);
      out.q.copy(QZ);
    } else {
      const zB = D.z0 - spreadZ - 0.12, zF = D.z1 + spreadZ + 0.15 + 0.6 * amp;
      out.pos.set(D.x1 + spreadX + 0.5, pos + P.Y0, zF + (zB - zF) * travel);
      out.q.copy(QY);
    }
    return out;
  }
  const poseA = { pos: new THREE.Vector3(), q: new THREE.Quaternion() }, poseB = { pos: new THREE.Vector3(), q: new THREE.Quaternion() };
  function placeKnife(R, S, tl) {
    knife.visible = true;
    const q = S.q;
    // phase holds
    for (const b of [R.Kx, R.Kx + R.Ky]) {
      const hs = P.tOfQ(R, b);
      if (Math.abs(q - b) < 1e-9 && tl >= hs && tl <= hs + P.T_HOLD && b > 0 && b < R.K) {
        const f = smooth((tl - hs) / P.T_HOLD);
        cutPose(R, S, b - 1, 0.999, 1, poseA); cutPose(R, S, b, 0, 1, poseB);
        poseA.pos.y += 0.6 * Math.sin(PI * f);
        knife.position.lerpVectors(poseA.pos, poseB.pos, f);
        knife.quaternion.slerpQuaternions(poseA.q, poseB.q, f);
        return;
      }
    }
    if (tl < P.T_IN) {
      cutPose(R, S, 0, 0, 1, poseA);
      const f = smooth((tl - 0.25) / (P.T_IN - 0.25));
      knife.position.copy(poseA.pos).add(_kp.set(3.5, 5, 0).multiplyScalar(1 - f));
      knife.quaternion.copy(poseA.q);
      if (tl < 0.25) knife.visible = false;
      return;
    }
    if (tl > R.cutEnd) {
      cutPose(R, S, R.K - 1, 0.999, 1, poseA);
      const f = smooth((tl - R.cutEnd) / 0.4);
      knife.position.copy(poseA.pos).add(_kp.set(3, 6, 0).multiplyScalar(f));
      knife.quaternion.copy(poseA.q);
      if (f >= 1) knife.visible = false;
      return;
    }
    const n = Math.min(R.K - 1, Math.floor(q));
    cutPose(R, S, n, q - n, S.rate, poseA);
    knife.position.copy(poseA.pos);
    knife.quaternion.copy(poseA.q);
  }

  // ------------------------------------------------ juice: droplets fly off each chop (rounds 1-3), a pure function of time
  const JUICE_N = [14, 7, 3, 0], JUICE_SIZE = [1, 0.8, 0.6, 0], JUICE_G = 12, JUICE_FADE = 0.8;
  const JU = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2),
    new THREE.MeshStandardMaterial({ color: "#dfe9a8", roughness: 0.06, metalness: 0, envMap: env, envMapIntensity: 1.3 }), 900);
  JU.frustumCulled = false; JU.count = 0; JU.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(JU);
  const poseJ = { pos: new THREE.Vector3(), q: new THREE.Quaternion() }, _jp = new THREE.Vector3(), _js = new THREE.Vector3();
  function placeJuice(R, tl) {
    let nj = 0;
    const per = JUICE_N[R.idx] || 0, D = P.DOM, E = P.EXT;
    for (let n = 0; n < R.K && per > 0; n++) {
      const tc = P.tOfQ(R, n + P.CONTACT);
      const age = tl - tc;
      if (age < 0) break;
      if (age > 1.6) continue;
      const S = P.roundState(R, tc);
      cutPose(R, S, n, P.CONTACT, 1, poseJ);
      const axis = n < R.Kx ? 0 : n < R.Kx + R.Ky ? 1 : 2;
      for (let i = 0; i < per && nj < JU.instanceMatrix.count; i++) {
        const h = (c) => hash(R.idx, n, i, c);
        const side = h(1) < 0.5 ? -1 : 1;
        let o, v;
        if (axis === 0) {
          o = [poseJ.pos.x, P.Y0 + E.y1 * (0.2 + 0.6 * h(2)), (h(3) - 0.5) * 1.1];
          v = [side * (0.7 + 1.4 * h(4)), 1.6 + 2.2 * h(5), (h(6) - 0.5) * 1.4];
        } else if (axis === 1) {
          o = [D.x0 + 0.4 + (D.dx - 0.8) * h(2), poseJ.pos.y, D.z1 * (0.5 + 0.4 * h(3))];
          v = [(h(4) - 0.5) * 1.2, 1.0 + 1.6 * h(5), 0.6 + 1.4 * h(6)];
        } else {
          o = [D.x0 + 0.4 + (D.dx - 0.8) * h(2), P.Y0 + E.y1 * (0.2 + 0.6 * h(3)), poseJ.pos.z];
          v = [(h(4) - 0.5) * 1.2, 1.6 + 2.2 * h(5), side * (0.7 + 1.4 * h(6))];
        }
        const r = (0.022 + 0.035 * h(7)) * JUICE_SIZE[R.idx];
        // landing time on the board (y = r)
        const tLand = (v[1] + Math.sqrt(v[1] * v[1] + 2 * JUICE_G * Math.max(0, o[1] - r))) / JUICE_G;
        const a = Math.min(age, tLand);
        _jp.set(o[0] + v[0] * a, o[1] + v[1] * a - 0.5 * JUICE_G * a * a, o[2] + v[2] * a);
        if (age < tLand) {
          const st = 1 + 0.6 * Math.min(1, Math.hypot(v[0], v[1] - JUICE_G * a, v[2]) / 6);
          _js.set(r, r * st, r);
        } else {
          const f = 1 - Math.min(1, (age - tLand) / JUICE_FADE);
          if (f <= 0) continue;
          _jp.y = 0.004; _js.set(r * 1.9 * f, r * 0.22 * f, r * 1.9 * f);
        }
        _m.compose(_jp, QI, _js); _m.toArray(JU.instanceMatrix.array, nj * 16); nj++;
      }
    }
    JU.count = nj; JU.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------ camera
  const target = new THREE.Vector3(0, 1.5, 0.35);
  function placeCamera(t) {
    const f = t / total;
    const Dd = 13.2 - 1.2 * (f * f * (3 - 2 * f)) * 0.5 - 0.6 * f;
    const el = (47 * PI) / 180, az = (24 * PI) / 180;
    camera.position.set(target.x + Dd * Math.cos(el) * Math.sin(az), target.y + Dd * Math.sin(el), target.z + Dd * Math.cos(el) * Math.cos(az));
    camera.lookAt(target);
  }

  // first render to create the shadow map, then hook it into the food shader
  placeCamera(0);
  renderer.render(scene, camera);
  U.uShadowMap.value = key.shadow.map ? key.shadow.map.depthTexture : null;
  U.uShadowOn.value = U.uShadowMap.value ? 1 : 0;

  function renderAt(t) {
    t = clamp(t, 0, total - 1e-4);
    const R = P.roundAt(rounds, t);
    const tl = t - R.start;
    nS = 0; nC = 0;
    const S = buildPieces(R, tl);
    SD.m.count = nS; CU.m.count = nC;
    SD.m.instanceMatrix.needsUpdate = true; CU.m.instanceMatrix.needsUpdate = true;
    for (const a of Object.values(SD.A)) { a.needsUpdate = true; a.clearUpdateRanges(); a.addUpdateRange(0, nS * a.itemSize); }
    for (const a of Object.values(CU.A)) { a.needsUpdate = true; a.clearUpdateRanges(); a.addUpdateRange(0, nC * a.itemSize); }
    SD.m.instanceMatrix.clearUpdateRanges(); SD.m.instanceMatrix.addUpdateRange(0, nS * 16);
    CU.m.instanceMatrix.clearUpdateRanges(); CU.m.instanceMatrix.addUpdateRange(0, nC * 16);
    placeKnife(R, S, tl);
    placeJuice(R, tl);
    placeCamera(t);
    renderer.render(scene, camera);
    if (!U.uShadowOn.value && key.shadow.map) { U.uShadowMap.value = key.shadow.map.depthTexture; U.uShadowOn.value = 1; renderer.render(scene, camera); }
    if (hud) hud(R, S, tl, rounds);
    return { round: R.idx, pieces: nS, cubes: nC };
  }
  return { renderAt, rounds, total };
}
