"use client";

import { useEffect, useRef } from "react";

// The light ribbons of the Totient hero, as one WebGL pass: silver light on
// black. The box around it decides its size and where it fades out.
const FS = `precision highp float;
uniform vec2 R;uniform float T,B;uniform vec2 P;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec2 rib(vec2 p,float base,float amp,float k,float sp,float tw,float wd,float sd,float a,float b){
 float x=p.x;
 float y=base+amp*sin(k*x+sp*T+sd)+.45*amp*sin(2.3*k*x-.7*sp*T+1.7*sd)-.22*x;
 float q=(x-P.x)/.5; y+=(P.y-y)*exp(-q*q)*B*.55;
 float f=abs(cos(tw*x+.35*T+sd)), w=wd*(.08+.92*f);
 float d=abs(p.y-y), aa=1.5/R.y;
 float body=(1.-smoothstep(w-aa,w+aa,d));
 float edge=1.6*(1.-f)*(1.-smoothstep(0.,aa+.0012,abs(d-w)));
 float cr=d/(w*.4+aa); float core=f*exp(-cr*cr)*.9;
 float glow=exp(-d/(1.1*w+.006))*.09;
 float c=mix(a,b,.5+.5*sin(x*1.4+T*.18+sd));
 float under=exp(-pow((p.y-y+w*1.1)/(w*1.5+.01),2.))*(1.-body);
 return vec2(c*(body*(.1+.5*f*f)+edge+core+glow),under*(.35+.65*f));}
void main(){
 vec2 uv=gl_FragCoord.xy/R; vec2 p=(gl_FragCoord.xy-.5*R)/R.y;
 vec2 c=rib(p,.22,.05,2.2,.35,2.6,.036,0.,.78,1.)
  +rib(p,.15,.06,1.8,.28,3.4,.026,1.7,.42,.78)
  +rib(p,.29,.05,2.6,.41,2.1,.018,3.1,.58,.42)
  +rib(p,.08,.10,1.5,.22,1.8,.012,4.4,1.,.58)
  +rib(p,.33,.04,3.0,.50,4.1,.009,5.9,.78,.42);
 float l=c.x*.85*mix(.25,1.,smoothstep(0.,.85,uv.x))*smoothstep(-.42,.02,p.y);
 float hy=p.y-(.2-.22*p.x); l+=.02+.066*exp(-hy*hy/.09);
 l=clamp((l*(2.51*l+.03))/(l*(2.43*l+.59)+.14),0.,1.);
 vec3 col=vec3(l)+(h(gl_FragCoord.xy)-.5)*.018;
 gl_FragColor=vec4(col,1.);}`;

export default function Ribbon() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const root = cv?.parentElement;
    const gl = cv?.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!cv || !root || !gl) return;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(pr, n);
    const [uR, uT, uB, uP] = [u("R"), u("T"), u("B"), u("P")];

    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let t = 4;
    let last = performance.now();
    let raf = 0;
    let seen = true;
    const ptr = { x: 0.3, y: 0.2 };
    const to = { x: 0.3, y: 0.2 };
    let bend = 0.2;
    let inside = false;

    const draw = () => {
      gl.uniform1f(uT, t);
      gl.uniform1f(uB, bend);
      gl.uniform2f(uP, ptr.x, ptr.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const frame = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      const e = 1 - Math.exp(-4 * dt);
      ptr.x += (to.x - ptr.x) * e;
      ptr.y += (to.y - ptr.y) * e;
      bend += ((inside ? 0.7 : 0.2) - bend) * e;
      draw();
      go();
    };
    const go = () => {
      if (!raf && !still && seen && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const size = () => {
      const r = root.getBoundingClientRect();
      const d = Math.min(Math.min(devicePixelRatio || 1, 2), Math.sqrt(2.6e6 / Math.max(1, r.width * r.height)));
      cv.width = Math.max(1, Math.round(r.width * d));
      cv.height = Math.max(1, Math.round(r.height * d));
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform2f(uR, cv.width, cv.height);
      draw();
    };
    const move = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      to.x = ((e.clientX - r.left) / r.width - 0.5) * (r.width / r.height);
      to.y = 0.5 - (e.clientY - r.top) / r.height;
      inside = true;
    };
    const leave = () => {
      inside = false;
    };
    const vis = () => {
      last = performance.now();
      go();
    };
    const io = new IntersectionObserver((es) => {
      seen = es[0].isIntersecting;
      vis();
    });
    const ro = new ResizeObserver(size);
    io.observe(root);
    ro.observe(root);
    if (!still) {
      root.addEventListener("pointermove", move, { passive: true });
      root.addEventListener("pointerleave", leave);
      document.addEventListener("visibilitychange", vis);
    }
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" />;
}
