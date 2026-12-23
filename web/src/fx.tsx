// Motion toolkit — native browser APIs only (View Transitions, Web Animations, IntersectionObserver).
// Everything is skipped when the user asks for reduced motion.

import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

export const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ------------------------------------------------------------------ 1. page transitions
/** Run a DOM update inside a view transition when the browser supports it. */
export function withTransition(update: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => unknown };
  if (doc.startViewTransition && !reduced()) {
    // Preact renders on the next microtask: wait a moment so the "after" snapshot shows the new page
    doc.startViewTransition(() => { update(); return new Promise<void>((r) => setTimeout(r, 30)); });
  } else update();
}

// ------------------------------------------------------------------ 2. scroll reveal (global)
/** Elements with class "reveal" fade/slide in when they enter the screen. Call once at start-up. */
export function startReveal() {
  if (reduced() || !("IntersectionObserver" in window)) {
    document.documentElement.classList.add("no-reveal");
    return;
  }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  const scan = (root: ParentNode) => root.querySelectorAll?.(".reveal:not(.in)").forEach((el) => io.observe(el));
  scan(document);
  new MutationObserver((muts) => {
    for (const m of muts) m.addedNodes.forEach((n) => {
      if (n instanceof HTMLElement) { if (n.matches(".reveal:not(.in)")) io.observe(n); scan(n); }
    });
  }).observe(document.body, { childList: true, subtree: true });
}

// ------------------------------------------------------------------ 4. count-up numbers
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Animated number: counts from the previous value (0 on first show) to `target`. */
export function useCountUp(target: number, ms = 900): number {
  const [v, setV] = useState(reduced() ? target : 0);
  const from = useRef(reduced() ? target : 0);
  useEffect(() => {
    if (reduced()) { setV(target); from.current = target; return; }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const val = a + (target - a) * easeOut(t);
      setV(val);
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = target; };
  }, [target]);
  return v;
}

export function CountUp({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const v = useCountUp(value);
  return <span class="num">{v.toFixed(decimals)}</span>;
}

// ------------------------------------------------------------------ 5. FLIP list reordering
/** Children with data-flip="key" glide to their new place whenever `deps` change. */
export function useFlip(container: { current: HTMLElement | null }, deps: unknown[]) {
  const rects = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const el = container.current;
    if (!el) return;
    const items = Array.from(el.querySelectorAll<HTMLElement>("[data-flip]"));
    if (!reduced()) {
      for (const it of items) {
        const prev = rects.current.get(it.dataset.flip!);
        if (!prev) continue;
        const now = it.getBoundingClientRect();
        const dy = prev.top - now.top, dx = prev.left - now.left;
        if (Math.abs(dy) > 1 || Math.abs(dx) > 1) {
          it.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
        }
      }
    }
    rects.current = new Map(items.map((it) => [it.dataset.flip!, it.getBoundingClientRect()]));
  }, deps);
}

// ------------------------------------------------------------------ 6. confetti
const COLORS = ["#e8891c", "#1f7a55", "#1d2f5c", "#f3b25e", "#2f6fd1", "#6b55c9", "#dbefe4"];

export function confetti(origin?: { x: number; y: number }) {
  if (reduced()) return;
  const c = document.createElement("canvas");
  c.className = "confetti";
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  document.body.appendChild(c);
  const ctx = c.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const ox = origin?.x ?? innerWidth / 2, oy = origin?.y ?? innerHeight / 3;
  const parts = Array.from({ length: 160 }, () => {
    const ang = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 9;
    return {
      x: ox, y: oy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 6, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
      r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: COLORS[(Math.random() * COLORS.length) | 0], life: 0,
    };
  });
  const start = performance.now();
  const step = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.28; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t / 2600);
      ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)));
      ctx.restore();
    }
    if (t < 2700) requestAnimationFrame(step); else c.remove();
  };
  requestAnimationFrame(step);
}

// ------------------------------------------------------------------ 7/8. flying elements
/** Clone `el` and fly the clone to `target` (shrinking and fading). Resolves when done. */
export function flyTo(el: Element | null, target: Element | null, opts: { duration?: number; label?: string } = {}): Promise<void> {
  if (!el || !target || reduced()) return Promise.resolve();
  const a = el.getBoundingClientRect(), b = target.getBoundingClientRect();
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.classList.add("fly-ghost");
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.appendChild(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const s = Math.max(0.12, Math.min(0.5, b.width / a.width));
  const anim = ghost.animate([
    { transform: "translate(0,0) scale(1)", opacity: 1, offset: 0 },
    { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 60}px) scale(${(1 + s) / 2}) rotate(-2deg)`, opacity: 0.95, offset: 0.5 },
    { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0, offset: 1 },
  ], { duration: opts.duration ?? 750, easing: "cubic-bezier(.45,.05,.3,1)" });
  return anim.finished.then(() => { ghost.remove(); pulse(target); }).catch(() => ghost.remove());
}

/** Quick "received" pulse on an element. */
export function pulse(el: Element | null) {
  if (!el || reduced()) return;
  (el as HTMLElement).animate([
    { transform: "scale(1)", boxShadow: "0 0 0 0 rgb(232 137 28 / .55)" },
    { transform: "scale(1.04)", boxShadow: "0 0 0 14px rgb(232 137 28 / 0)" },
    { transform: "scale(1)", boxShadow: "0 0 0 0 rgb(232 137 28 / 0)" },
  ], { duration: 600, easing: "ease-out" });
}

/** Remembers which keys were present last render; returns a function telling if a key is new. */
export function useArrivals(keys: (string | number)[]) {
  const seen = useRef<Set<string | number> | null>(null);
  const first = seen.current === null;
  const prev = seen.current ?? new Set(keys);
  // start remembering only once there is data, so the first real load does not count as "arrivals"
  useEffect(() => { if (keys.length || seen.current) seen.current = new Set(keys); }, [keys.join(",")]);
  return (k: string | number) => !first && !prev.has(k);
}

// ------------------------------------------------------------------ 8. seat hand-off overlay
type Handoff = { from: string; to: string[]; title: string };
let setHandoffState: ((h: Handoff | null) => void) | null = null;
export function showHandoff(h: Handoff) {
  if (reduced() || !setHandoffState) return;
  setHandoffState(h);
}
export function HandoffHost() {
  const [h, setH] = useState<Handoff | null>(null);
  useEffect(() => { setHandoffState = setH; return () => { setHandoffState = null; }; }, []);
  useEffect(() => { if (h) { const t = setTimeout(() => setH(null), 3200); return () => clearTimeout(t); } }, [h]);
  if (!h) return null;
  return (
    <div class="handoff" role="status" onClick={() => setH(null)}>
      <div class="handoff-card">
        <span class="eyebrow">{h.title}</span>
        <div class="handoff-row">
          <span class="handoff-who out">{h.from}</span>
          <span class="handoff-track"><i class="handoff-seat" /></span>
          <span class="handoff-who in">{h.to.length ? h.to.join(", ") : "Open seat"}</span>
        </div>
        <span class="tiny muted">{h.to.length ? "The released seat went to the next ranked applicant." : "No waiting applicant qualified for this seat, so it is open again for the admin."}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 10. button ripple (global)
export function startRipple() {
  if (reduced()) return;
  document.addEventListener("pointerdown", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".btn, .choice, .seg button");
    if (!b || (b as HTMLButtonElement).disabled) return;
    const r = b.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2;
    const span = document.createElement("span");
    span.className = "ripple";
    Object.assign(span.style, { width: `${size}px`, height: `${size}px`, left: `${e.clientX - r.left - size / 2}px`, top: `${e.clientY - r.top - size / 2}px` });
    b.appendChild(span);
    span.animate([{ transform: "scale(0)", opacity: 0.35 }, { transform: "scale(1)", opacity: 0 }], { duration: 550, easing: "ease-out" }).finished.then(() => span.remove(), () => span.remove());
  }, { passive: true });
}

/** Wrapper that reveals its children on scroll, with an optional stagger index. */
export function Reveal({ children, i = 0, class: cls, as = "div" }: { children: ComponentChildren; i?: number; class?: string; as?: string }) {
  const Tag = as as any;
  return <Tag class={`reveal ${cls ?? ""}`} style={{ "--i": i }}>{children}</Tag>;
}
