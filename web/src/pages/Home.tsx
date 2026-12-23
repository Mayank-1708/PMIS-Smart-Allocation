// Public landing page.

import { useEffect, useRef, useState } from "preact/hooks";
import { reduced } from "../fx.tsx";
import { AllocationStory } from "./Story.tsx";
import { Icon } from "../icons.tsx";
import { useMe, useTitle } from "../lib.ts";
import { Footer, PublicTopbar } from "../ui.tsx";

const COMPANIES = ["Nimbus", "Kosh FinServ", "Arogya", "Sahyadri"];
const BOARD = [
  { av: "AK", name: "Ananya K.", meta: "B.Tech CSE · rural · first-time", role: "Data Analyst", co: 0, score: 91 },
  { av: "RS", name: "Rahul S.", meta: "BCA · aspirational district", role: "Fin. Analyst", co: 1, score: 86 },
  { av: "FM", name: "Fatima M.", meta: "B.Sc · OBC · first-time", role: "Health Data", co: 2, score: 82 },
  { av: "VP", name: "Vikram P.", meta: "B.E Mech · urban", role: "Plant Ops", co: 3, score: 78 },
];

/** Hero visual: each student "proposes" — a glowing dot flies along a curve from the student to the company,
 *  the seat lights up, and when every seat is filled the match turns stable (green). Then it loops. */
function AllocationBoard() {
  const [step, setStep] = useState(0);
  const [trails, setTrails] = useState<string[]>([]);
  const boardRef = useRef<HTMLDivElement>(null);
  const still = reduced();
  useEffect(() => {
    if (still) { setStep(BOARD.length + 1); return; }
    const t = setInterval(() => setStep((s) => (s >= BOARD.length + 3 ? 0 : s + 1)), 1400);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (step === 0) setTrails([]);
    const i = step - 1;
    const board = boardRef.current;
    if (still || !board || i < 0 || i >= BOARD.length) return;
    const from = board.querySelectorAll<HTMLElement>(".board-row .av")[i];
    const to = board.querySelectorAll<HTMLElement>(".board-company span")[BOARD[i].co];
    if (!from || !to) return;
    const br = board.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const ax = a.left + a.width / 2 - br.left, ay = a.top + a.height / 2 - br.top;
    const bx = b.left + b.width / 2 - br.left, by = b.top + b.height - br.top;
    const d = `M ${ax} ${ay} C ${ax - 70} ${ay - 60}, ${bx - 40} ${by + 90}, ${bx} ${by}`;
    const dot = document.createElement("span");
    dot.className = "board-dot";
    dot.style.setProperty("offset-path", `path("${d}")`);
    board.appendChild(dot);
    const anim = dot.animate([{ offsetDistance: "0%", transform: "scale(.6)" }, { offsetDistance: "100%", transform: "scale(1.2)" }], { duration: 900, easing: "cubic-bezier(.5,0,.3,1)" });
    anim.finished.then(() => dot.remove(), () => dot.remove());
    setTrails((t) => [...t, d]);
  }, [step]);
  const hit = new Set(BOARD.filter((_, i) => step > i).map((b) => b.co));
  const stable = step > BOARD.length;
  return (
    <div style={{ position: "relative" }} class="fade-up d2 parallax">
      <div class="board" ref={boardRef}>
        <svg class="board-trail" aria-hidden="true">{trails.map((d) => <path key={d} d={d} />)}</svg>
        <div class="row between" style={{ marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: ".72rem", letterSpacing: ".14em", textTransform: "uppercase", color: "#9fb0d0", fontWeight: 700 }}>Allocation run</div>
            <div class="display" style={{ fontSize: "1.3rem", color: "#fff" }}>Modified Gale–Shapley</div>
          </div>
          <span class="chip" style={{ background: "rgb(255 255 255 / .1)", color: "#dfe6f4" }}>
            <span class="dot" style={{ background: stable ? "#3fc28a" : "#f0a23b" }} />
            {stable ? "Stable · all seats filled" : "Matching…"}
          </span>
        </div>
        <div class="board-company">{COMPANIES.map((c, i) => <span key={c} class={hit.has(i) ? "hit" : ""}>{c}</span>)}</div>
        {BOARD.map((b, i) => (
          <div key={b.name} class="board-row">
            <span class="av">{b.av}</span>
            <div class="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 650, fontSize: ".9rem", color: "#fff" }}>{b.name}</div>
              <div class="ellipsis" style={{ fontSize: ".74rem", color: "#9fb0d0" }}>{b.meta}</div>
            </div>
            <span class={`seat ${step > i ? (stable ? "ok" : "lit") : ""}`}>
              {step > i ? `${b.role} · ${b.score}%` : "waiting"}
            </span>
          </div>
        ))}
        <div class="row between" style={{ marginTop: 14, fontSize: ".78rem", color: "#9fb0d0" }}>
          <span>Students propose · companies keep the best fit</span>
          <span class="num">{Math.min(step, BOARD.length)}/{BOARD.length} seats</span>
        </div>
      </div>
      <div class="float-card" style={{ left: -26, bottom: -22 }}>
        <span class="ico" data-tone="accepted" style={{ width: 34, height: 34 }}><Icon name="scale" size={17} /></span>
        <div><b>Inclusion priority</b><div class="muted tiny">rural · aspirational · first-time</div></div>
      </div>
      <div class="float-card" style={{ right: -18, top: -20 }}>
        <span class="ico" data-tone="success" style={{ width: 34, height: 34 }}><Icon name="sparkles" size={17} /></span>
        <div><b>Explained scores</b><div class="muted tiny">every point accounted for</div></div>
      </div>
    </div>
  );
}

const FLOW = [
  { n: 1, tone: "navy", title: "Build one profile", text: "Academics, skills, preferences and scheme eligibility (age 21–24, not employed full-time, no master's)." },
  { n: 2, tone: "live", title: "Get ranked matches", text: "Every open internship is scored on skills, semantic fit, ML success prediction, mode, location and sector." },
  { n: 3, tone: "pending", title: "Apply and rank them", text: "Your order of preference becomes the student side of the stable-matching run." },
  { n: 4, tone: "warn", title: "Admin allocates", text: "One click runs Gale–Shapley across all internships, respecting seats and inclusion targets." },
  { n: 5, tone: "done", title: "Company verifies", text: "Interview, verify or reject. A rejected seat is re-allocated to the next best candidate at once." },
  { n: 6, tone: "accepted", title: "Accept one offer", text: "You may hold several offers but accept only one. Decline any you do not want — every released seat goes to the next student." },
];

export function Home() {
  useTitle("");
  const me = useMe();
  const dash = me ? (me.role === "seeker" ? "/student" : me.role === "company" ? "/company" : "/admin") : null;
  return (
    <>
      <div class="scroll-progress" aria-hidden="true" />
      <PublicTopbar />
      <section class="hero">
        <div class="wrap hero-grid">
          <div class="col" style={{ "--gap": "22px" }}>
            <span class="eyebrow fade-up">PM Internship Scheme · smart allocation</span>
            <h1 class="display h1 fade-up d1">The right intern in the right seat — <em>fairly</em>.</h1>
            <p class="lead fade-up d2">
              A matching platform for 12-month internships. Students rank what they want, companies get candidates ranked by
              fit, and a stable-matching engine fills every seat with built-in priority for those who need it most.
            </p>
            <div class="row wrap-row fade-up d3" style={{ "--gap": "12px" }}>
              {dash ? (
                <a class="btn btn-lg btn-accent" href={dash}>Open my dashboard <Icon name="arrowRight" size={18} /></a>
              ) : (
                <>
                  <a class="btn btn-lg btn-accent" href="/signup">I'm a student <Icon name="arrowRight" size={18} /></a>
                  <a class="btn btn-lg btn-ghost" href="/signup"><Icon name="building" size={18} /> I'm a company</a>
                </>
              )}
            </div>
            <div class="trust fade-up d4">
              <span><Icon name="checkCircle" size={16} /> One offer per student</span>
              <span><Icon name="checkCircle" size={16} /> Seats re-allocated instantly</span>
              <span><Icon name="checkCircle" size={16} /> Every score explained</span>
            </div>
          </div>
          <AllocationBoard />
        </div>
      </section>

      <AllocationStory />

      <section class="section" id="how" style={{ paddingTop: 30 }}>
        <div class="wrap">
          <div class="section-head reveal">
            <span class="eyebrow">How it works</span>
            <h2 class="display h2" style={{ marginTop: 8 }}>From profile to offer in six clear steps</h2>
            <p class="muted" style={{ marginTop: 10 }}>Everyone sees where each application stands — no black box, no waiting in the dark.</p>
          </div>
          <div class="grid g3" style={{ "--gap": "18px" }}>
            {FLOW.map((f, i) => (
              <div key={f.n} class="card card-hover flow-step reveal" style={{ "--i": i % 3 }} data-tone={f.tone}>
                <span class="n">{f.n}</span>
                <div><h3 class="h4">{f.title}</h3><p class="muted small" style={{ marginTop: 4 }}>{f.text}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section class="section" style={{ paddingTop: 0 }}>
        <div class="wrap grid g3" style={{ "--gap": "18px" }}>
          {[
            { icon: "graduation", tone: "success", t: "For students", items: ["Ranked internships with a match score", "See exactly why each role fits you", "Drag your preference order", "Live tracker for every application"] },
            { icon: "building", tone: "live", t: "For companies", items: ["Post openings in a minute", "Receive pre-ranked, verified-eligible interns", "Schedule interviews, verify, send offers", "Rejected seats refill automatically"] },
            { icon: "shield", tone: "accepted", t: "For scheme admins", items: ["Ranked candidates per internship", "One-click system-wide allocation", "Inclusion dashboard (rural, SC/ST/OBC/EWS)", "Model insights behind the ranking"] },
          ].map((c, i) => (
            <div key={c.t} class="card card-hover reveal" style={{ "--i": i }} data-tone={c.tone}>
              <span class="ico"><Icon name={c.icon} size={20} /></span>
              <h3 class="display h3" style={{ margin: "14px 0 10px" }}>{c.t}</h3>
              <div class="col" style={{ "--gap": "8px" }}>
                {c.items.map((x) => <div key={x} class="row small" style={{ alignItems: "flex-start" }}><Icon name="check" size={16} class="" /><span>{x}</span></div>)}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section class="section" id="fairness" style={{ paddingTop: 0 }}>
        <div class="wrap">
          <div class="band grid g2 reveal" style={{ "--gap": "36px", alignItems: "center" }}>
            <div class="col" style={{ "--gap": "14px" }}>
              <span class="eyebrow" style={{ color: "#f3b25e" }}>Built for fairness</span>
              <h2 class="display h2" style={{ color: "#fff" }}>Merit decides the order. Policy makes sure no one is left out.</h2>
              <p style={{ color: "#b8c4dc" }}>
                The allocation is stable — no student and company would both prefer each other over what they got — and
                inclusion targets are met inside the matching loop, not patched on afterwards.
              </p>
            </div>
            <div class="grid g2" style={{ "--gap": "12px" }}>
              {[
                ["target", "Skill graph + embeddings", "Synonyms and related skills count, not just exact words."],
                ["layers", "4 ML predictors", "Success, completion, offer acceptance and opportunity gap."],
                ["scale", "Inclusion priority", "First-time, rural, aspirational-district and social category."],
                ["route", "Dynamic re-allocation", "A released seat goes to the next best candidate at once."],
              ].map(([i, t, s]) => (
                <div key={t} class="reveal" style={{ "--i": 2, background: "rgb(255 255 255 / .06)", border: "1px solid rgb(255 255 255 / .08)", borderRadius: 18, padding: 16 }}>
                  <Icon name={i} size={20} />
                  <div style={{ fontWeight: 650, color: "#fff", marginTop: 10 }}>{t}</div>
                  <div style={{ fontSize: ".82rem", color: "#a9b6d0", marginTop: 4 }}>{s}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section class="section" style={{ paddingTop: 0 }}>
        <div class="wrap center col reveal" style={{ alignItems: "center", "--gap": "16px" }}>
          <h2 class="display h2">Ready when you are.</h2>
          <p class="muted">Create an account, fill your profile once, and let the matching do the rest.</p>
          <div class="row" style={{ "--gap": "12px" }}>
            <a class="btn btn-lg" href={dash ?? "/signup"}>{dash ? "Open dashboard" : "Create free account"} <Icon name="arrowRight" size={18} /></a>
            {!dash && <a class="btn btn-lg btn-ghost" href="/login">Log in</a>}
          </div>
        </div>
      </section>
      <Footer />
    </>
  );
}
