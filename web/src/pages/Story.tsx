// Landing page: a pinned, scroll-driven story of one allocation run (GSAP ScrollTrigger + MorphSVG).
// The section stays on screen while scrolling plays six scenes. Without GSAP, or with reduced motion,
// the diagram shows its final state and all six captions as a list.

import { useEffect, useRef, useState } from "preact/hooks";
import { loadGsap } from "../anim.tsx";
import { reduced } from "../fx.tsx";

const STUDENTS = [
  { id: "s1", name: "Ananya", meta: "rural · first-time", y: 62 },
  { id: "s2", name: "Rahul", meta: "aspirational district", y: 144 },
  { id: "s3", name: "Fatima", meta: "OBC · first-time", y: 226 },
  { id: "s4", name: "Vikram", meta: "urban", y: 308 },
  { id: "s5", name: "Meera", meta: "first-time", y: 390 },
];
const COMPANIES = [
  { id: "c1", name: "Nimbus", role: "Data Analyst", seats: 1, y: 96 },
  { id: "c2", name: "Kosh FinServ", role: "Fin. Analyst", seats: 1, y: 226 },
  { id: "c3", name: "Arogya", role: "Health Data", seats: 2, y: 356 },
];
const sy = (id: string) => STUDENTS.find((s) => s.id === id)!.y;
const cy = (id: string) => COMPANIES.find((c) => c.id === id)!.y;
// proposals: [line id, student, company, final state]
const LINES: [string, string, string, "kept" | "gone"][] = [
  ["L1", "s1", "c1", "kept"],  // Ananya → Nimbus (kept: best fit + first-time priority)
  ["L2", "s2", "c1", "gone"],  // Rahul → Nimbus (bumped)
  ["L3", "s3", "c3", "kept"],  // Fatima → Arogya
  ["L4", "s4", "c2", "gone"],  // Vikram → Kosh (kept, later declined)
  ["L5", "s5", "c2", "gone"],  // Meera → Kosh (bumped)
  ["L6", "s2", "c3", "kept"],  // Rahul → Arogya (2nd choice, kept)
  ["L7", "s5", "c3", "gone"],  // Meera → Arogya (no seat left)
  ["L8", "s5", "c2", "kept"],  // Meera gets Vikram's released seat
];
const linePath = (s: string, c: string) => {
  const x1 = 262, y1 = sy(s), x2 = 628, y2 = cy(c);
  return `M ${x1} ${y1} C ${x1 + 150} ${y1}, ${x2 - 150} ${y2}, ${x2} ${y2}`;
};

const CAPTIONS = [
  ["Everyone ranks", "Students rank the internships they applied to. Each company has a fixed number of seats."],
  ["Students propose", "Every student proposes to their first choice. Nimbus gets two proposals for one seat; Kosh too."],
  ["Companies keep the best fit", "Each company keeps its best-ranked proposals (AI score + inclusion priority) and bumps the rest."],
  ["Bumped students try again", "Rahul and Meera propose to their next choice. Arogya has two seats: it keeps Fatima and Rahul."],
  ["Stable", "No student and company would both rather be matched to each other. Every seat is filled fairly."],
  ["A seat is released — and refilled", "Vikram declines Kosh. His seat goes straight to the next ranked student, Meera."],
];

// emblem shapes for MorphSVG (all centred in a 60×60 box)
const SHAPES = [
  "M30 6 A24 24 0 1 1 29.9 6 Z",                                   // circle: ranking
  "M30 4 L56 30 L30 56 L4 30 Z",                                     // diamond: proposals
  "M30 6 L54 50 L6 50 Z",                                            // triangle: filtering
  "M8 30 A22 22 0 0 1 52 30 L52 34 A22 22 0 0 1 8 34 Z",            // pill: re-propose
  "M30 4 L37 21 L56 22 L41 34 L46 53 L30 42 L14 53 L19 34 L4 22 L23 21 Z", // star: stable
  "M10 32 L24 46 L52 14 L56 20 L24 56 L4 38 Z",                      // tick: refilled
];

export function AllocationStory() {
  const root = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"loading" | "animated" | "static">(reduced() ? "static" : "loading");

  useEffect(() => {
    if (reduced()) return;
    let ctx: any = null;
    let dead = false;
    loadGsap().then(({ gsap }) => {
      if (dead || !root.current) return;
      setMode("animated");
      ctx = gsap.context(() => {
        const q = (sel: string) => root.current!.querySelectorAll(sel);
        const line = (id: string) => root.current!.querySelector(`#${id}`) as SVGPathElement;
        // ---- initial state
        for (const [id] of LINES) {
          const el = line(id); const len = el.getTotalLength();
          gsap.set(el, { strokeDasharray: len, strokeDashoffset: len, stroke: "#e8891c", opacity: 0 });
        }
        gsap.set(q(".st-student"), { opacity: 0, x: -30 });
        gsap.set(q(".st-company"), { opacity: 0, x: 30 });
        gsap.set(q(".st-seat"), { fill: "#e3e8f3" });
        gsap.set(q(".st-dot"), { fill: "#b8c0d0" });
        gsap.set(q(".st-caption"), { autoAlpha: 0, y: 16 });
        gsap.set(q(".st-badge"), { scale: 0, transformOrigin: "50% 50%" });
        gsap.set("#st-emblem", { morphSVG: SHAPES[0] });

        const tl = gsap.timeline({
          defaults: { ease: "power2.out", duration: 0.6 },
          scrollTrigger: {
            trigger: root.current, pin: true, start: "top top", end: "+=3600", scrub: 0.6,
            // progress dots are updated directly (no Preact re-render while the section is pinned)
            onUpdate: (self: any) => {
              const n = Math.min(5, Math.floor(self.progress * 6));
              root.current?.querySelectorAll(".story-progress i").forEach((el, i) => el.classList.toggle("on", i <= n));
            },
          },
        });
        const cap = (i: number) => {
          tl.to(q(".st-caption")[i], { autoAlpha: 1, y: 0, duration: 0.4 }, `s${i}`);
          if (i > 0) tl.to(q(".st-caption")[i - 1], { autoAlpha: 0, y: -16, duration: 0.3 }, `s${i}`);
          tl.to("#st-emblem", { morphSVG: SHAPES[i], duration: 0.5 }, `s${i}`);
        };
        const draw = (ids: string[], at: string) => {
          tl.set(ids.map(line), { opacity: 1 }, at);
          tl.to(ids.map(line), { strokeDashoffset: 0, duration: 0.8, stagger: 0.12 }, at);
        };
        const color = (ids: string[], c: string, at: string) => tl.to(ids.map(line), { stroke: c, duration: 0.3 }, at);
        const fade = (ids: string[], at: string) => tl.to(ids.map(line), { opacity: 0, duration: 0.4 }, at);
        const dot = (sid: string, c: string, at: string) => tl.to(`#dot-${sid}`, { fill: c, duration: 0.3 }, at);
        const seat = (id: string, c: string, at: string) => tl.to(`#${id}`, { fill: c, scale: 1, duration: 0.3, transformOrigin: "50% 50%" }, at);

        // scene 0: cast enters
        tl.addLabel("s0");
        cap(0);
        tl.to(q(".st-student"), { opacity: 1, x: 0, stagger: 0.1 }, "s0");
        tl.to(q(".st-company"), { opacity: 1, x: 0, stagger: 0.12 }, "s0+=0.2");
        // scene 1: first proposals
        tl.addLabel("s1", "+=0.4");
        cap(1);
        draw(["L1", "L2", "L3", "L4", "L5"], "s1");
        for (const s of ["s1", "s2", "s3", "s4", "s5"]) dot(s, "#e8891c", "s1+=0.4");
        // scene 2: companies keep the best fit
        tl.addLabel("s2", "+=0.5");
        cap(2);
        color(["L1", "L3", "L4"], "#1f7a55", "s2");
        seat("seat-c1-0", "#1f7a55", "s2+=0.1"); seat("seat-c2-0", "#1f7a55", "s2+=0.1"); seat("seat-c3-0", "#1f7a55", "s2+=0.1");
        color(["L2", "L5"], "#c2412d", "s2");
        dot("s2", "#c2412d", "s2"); dot("s5", "#c2412d", "s2");
        for (const s of ["s1", "s3", "s4"]) dot(s, "#1f7a55", "s2+=0.1");
        fade(["L2", "L5"], "s2+=0.5");
        tl.fromTo(["#st-student-s2", "#st-student-s5"], { x: 0 }, { x: -8, duration: 0.08, repeat: 3, yoyo: true, ease: "none" }, "s2+=0.1");
        // scene 3: bumped students propose again
        tl.addLabel("s3", "+=0.5");
        cap(3);
        dot("s2", "#e8891c", "s3"); dot("s5", "#e8891c", "s3");
        draw(["L6", "L7"], "s3");
        color(["L6"], "#1f7a55", "s3+=0.8"); seat("seat-c3-1", "#1f7a55", "s3+=0.8"); dot("s2", "#1f7a55", "s3+=0.8");
        color(["L7"], "#c2412d", "s3+=0.8"); dot("s5", "#c2412d", "s3+=0.8");
        fade(["L7"], "s3+=1.2");
        // scene 4: stable
        tl.addLabel("s4", "+=0.5");
        cap(4);
        tl.to(q(".st-badge"), { scale: 1, duration: 0.5, ease: "back.out(2)" }, "s4");
        tl.to(["L1", "L3", "L4", "L6"].map(line), { strokeWidth: 5, duration: 0.3, yoyo: true, repeat: 1 }, "s4+=0.2");
        // scene 5: Vikram declines; seat refilled with Meera
        tl.addLabel("s5", "+=0.6");
        cap(5);
        tl.to(line("L4"), { opacity: 0.25, strokeDasharray: "6 8", stroke: "#8a93a8", duration: 0.4 }, "s5");
        dot("s4", "#8a93a8", "s5");
        seat("seat-c2-0", "#e8891c", "s5+=0.2");
        tl.to("#st-tag-s4", { opacity: 1, duration: 0.3 }, "s5+=0.2");
        draw(["L8"], "s5+=0.5");
        color(["L8"], "#1f7a55", "s5+=1.2"); seat("seat-c2-0", "#1f7a55", "s5+=1.2"); dot("s5", "#1f7a55", "s5+=1.2");
        tl.to({}, { duration: 0.6 }); // hold the last scene a little
      }, root.current);
    }).catch(() => { if (!dead) setMode("static"); });
    return () => { dead = true; ctx?.revert(); };
  }, []);

  const statik = mode === "static";
  // The outer div belongs to Preact; ScrollTrigger wraps the inner section in its own pin-spacer.
  return (
    <div class="story-host">
    <section class={`story ${statik ? "story-static" : ""}`} ref={root} aria-label="How one allocation run works">
      <div class="wrap story-grid">
        <div class="story-copy">
          <span class="eyebrow">Inside one allocation run</span>
          <div class="story-captions">
            {CAPTIONS.map(([t, s], i) => (
              <div key={t} class="st-caption">
                <span class="story-n">{i + 1}</span>
                <div><h3 class="display h3">{t}</h3><p class="muted">{s}</p></div>
              </div>
            ))}
          </div>
          {!statik && (
            <div class="story-progress" aria-hidden="true">
              {CAPTIONS.map((_, i) => <i key={i} class={i === 0 ? "on" : ""} />)}
              <span class="tiny muted">Keep scrolling</span>
            </div>
          )}
        </div>
        <div class="story-stage">
          <svg viewBox="0 0 900 450" role="img" aria-label="Students on the left proposing to companies on the right">
            <g>{LINES.map(([id, s, c, fin]) => (
              <path key={id} id={id} d={linePath(s, c)} class="st-line"
                style={statik ? { stroke: fin === "kept" ? "#1f7a55" : "transparent", opacity: id === "L4" ? 0.25 : 1, strokeDasharray: id === "L4" ? "6 8" : undefined } : undefined} />
            ))}</g>
            {STUDENTS.map((s) => (
              <g key={s.id} transform={`translate(30 ${s.y - 30})`}><g id={`st-student-${s.id}`} class="st-student">
                <rect width="232" height="60" rx="16" class="st-card" />
                <circle cx="30" cy="30" r="18" class="st-avatar" />
                <text x="30" y="35" class="st-initial">{s.name[0]}</text>
                <text x="58" y="27" class="st-name">{s.name}</text>
                <text x="58" y="45" class="st-meta">{s.meta}</text>
                <circle id={`dot-${s.id}`} cx="214" cy="30" r="7" class="st-dot" style={statik ? { fill: s.id === "s4" ? "#8a93a8" : "#1f7a55" } : undefined} />
                {s.id === "s4" && <text id="st-tag-s4" x="150" y="45" class="st-meta st-declined" style={{ opacity: statik ? 1 : 0 }}>declined</text>}
              </g></g>
            ))}
            {COMPANIES.map((c) => (
              <g key={c.id} transform={`translate(628 ${c.y - 44})`}><g class="st-company">
                <rect width="242" height="88" rx="18" class="st-card st-card-co" />
                <text x="20" y="34" class="st-name">{c.name}</text>
                <text x="20" y="54" class="st-meta">{c.role}</text>
                {Array.from({ length: c.seats }, (_, k) => (
                  <rect key={k} id={`seat-${c.id}-${k}`} x={20 + k * 34} y="62" width="26" height="14" rx="4" class="st-seat" style={statik ? { fill: "#1f7a55" } : undefined} />
                ))}
                <text x="222" y="34" class="st-meta" text-anchor="end">{c.seats} seat{c.seats > 1 ? "s" : ""}</text>
              </g></g>
            ))}
            <g transform="translate(372 6)"><g class="st-badge">
              <rect width="156" height="34" rx="17" fill="#1f7a55" />
              <text x="78" y="22" class="st-badge-text">Stable match</text>
            </g></g>
            <g transform="translate(400 404) scale(.62)"><path id="st-emblem" d={statik ? SHAPES[5] : SHAPES[0]} class="st-emblem" /></g>
          </svg>
        </div>
      </div>
    </section>
    </div>
  );
}
