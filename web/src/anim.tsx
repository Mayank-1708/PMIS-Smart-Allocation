// GSAP + Lottie, loaded on demand as plain script files from /vendor (no bundler needed).
// Pages that never animate with them never download them.

import { useEffect, useRef, useState } from "preact/hooks";
import { reduced } from "./fx.tsx";

const loaded = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  let p = loaded.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => { loaded.delete(src); reject(new Error(`Could not load ${src}`)); };
      document.head.appendChild(s);
    });
    loaded.set(src, p);
  }
  return p;
}

type Win = Window & { gsap?: any; ScrollTrigger?: any; MorphSVGPlugin?: any; lottie?: any };
const w = window as Win;

/** GSAP with ScrollTrigger and MorphSVG registered. */
export async function loadGsap(): Promise<{ gsap: any; ScrollTrigger: any }> {
  await loadScript("/vendor/gsap.min.js");
  await Promise.all([loadScript("/vendor/ScrollTrigger.min.js"), loadScript("/vendor/MorphSVGPlugin.min.js")]);
  w.gsap.registerPlugin(w.ScrollTrigger, w.MorphSVGPlugin);
  return { gsap: w.gsap, ScrollTrigger: w.ScrollTrigger };
}

async function loadLottie(): Promise<any> {
  await loadScript("/vendor/lottie_light.min.js");
  return w.lottie;
}

const jsonCache = new Map<string, Promise<unknown>>();
function animationData(name: string) {
  let p = jsonCache.get(name);
  if (!p) {
    p = fetch(`/lottie/${name}.json`).then((r) => { if (!r.ok) throw new Error(name); return r.json(); });
    p.catch(() => jsonCache.delete(name));
    jsonCache.set(name, p);
  }
  return p;
}

export type LottieName = "success" | "allocated" | "empty" | "loader";

/** A Lottie animation made for PMIS (web/public/lottie).
 *  With reduced motion it shows the last frame (finished state) without playing. */
export function Lottie({ name, size = 120, loop = false, delay = 0, class: cls, fallback }: {
  name: LottieName; size?: number; loop?: boolean; delay?: number; class?: string; fallback?: preact.ComponentChildren;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let anim: any = null;
    let gone = false;
    let timer = 0;
    Promise.all([loadLottie(), animationData(name)]).then(([lottie, data]) => {
      if (gone || !box.current) return;
      const still = reduced();
      anim = lottie.loadAnimation({
        container: box.current, renderer: "svg", loop: loop && !still, autoplay: false,
        animationData: JSON.parse(JSON.stringify(data)), // lottie mutates the data object
        rendererSettings: { preserveAspectRatio: "xMidYMid meet" },
      });
      const start = () => {
        if (gone) return;
        setReady(true);
        if (still) anim.goToAndStop(anim.totalFrames - 1, true);
        else timer = window.setTimeout(() => anim.play(), delay);
      };
      // with inline data Lottie may finish loading inside loadAnimation(), before a listener could be added
      if (anim.isLoaded) start(); else anim.addEventListener("DOMLoaded", start);
    }).catch(() => { /* keep the fallback */ });
    return () => { gone = true; clearTimeout(timer); anim?.destroy(); };
  }, [name, loop]);
  return (
    <div class={`lottie ${cls ?? ""}`} style={{ width: size, height: size }} aria-hidden="true">
      {!ready && fallback}
      <div ref={box} style={{ width: "100%", height: "100%", display: ready ? "block" : "none" }} />
    </div>
  );
}

// ------------------------------------------------------------------ "moment" overlay (allocation complete etc.)
type Moment = { name: LottieName; title: string; text: string };
let setMomentState: ((m: Moment | null) => void) | null = null;
export function showMoment(m: Moment) { setMomentState?.(m); }
export function MomentHost() {
  const [m, setM] = useState<Moment | null>(null);
  useEffect(() => { setMomentState = setM; return () => { setMomentState = null; }; }, []);
  useEffect(() => { if (m) { const t = setTimeout(() => setM(null), 3000); return () => clearTimeout(t); } }, [m]);
  if (!m) return null;
  return (
    <div class="handoff" role="status" onClick={() => setM(null)}>
      <div class="handoff-card moment-card">
        <Lottie name={m.name} size={150} />
        <h3 class="display h3">{m.title}</h3>
        <p class="muted small">{m.text}</p>
      </div>
    </div>
  );
}
