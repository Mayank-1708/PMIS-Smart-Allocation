// Student (seeker) area: overview, profile, ranked internships, applications + offers.

import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { confetti, showHandoff, useFlip } from "../fx.tsx";
import { Lottie } from "../anim.tsx";
import { Icon } from "../icons.tsx";
import { ago, api, ApiError, cap, confirmBox, cx, loadMe, money, navigate, toast, useAction, useApi, useOptions, useTitle, when } from "../lib.ts";
import type { Options, Profile, Recommendation, Status, StudentApplication, StudentDashboard } from "../types.ts";
import { AppShell, Btn, Callout, Choices, Empty, ErrorView, Field, Loading, LogoTile, Meter, PageHead, ScoreRing, Select, Seg, Sheet, Stat, StatusChip } from "../ui.tsx";

const HOLDING: Status[] = ["allocated", "interview_scheduled", "verified", "successful"];
const STAGES: Status[] = ["pending", "allocated", "interview_scheduled", "verified", "successful", "accepted"];
const stageIndex = (s: Status) => STAGES.indexOf(s);

export function StudentApp({ path }: { path: string }) {
  const q = useApi<StudentDashboard>("/api/student/dashboard");
  const d = q.data;
  const offers = d?.applications.filter((a) => a.status === "successful").length ?? 0;
  const nav = [
    { href: "/student", label: "Overview", icon: "home", exact: true },
    { href: "/student/internships", label: "Internships", icon: "briefcase" },
    { href: "/student/applications", label: "Applications", icon: "list", badge: d?.accepted_application_id ? 0 : offers },
    { href: "/student/profile", label: "Profile", icon: "user" },
  ];
  let body;
  if (!d && q.loading) body = <Loading />;
  else if (!d && q.error) body = <ErrorView error={q.error} onRetry={q.reload} />;
  else if (d) {
    if (path === "/student/profile") body = <ProfilePage d={d} reload={q.reload} />;
    else if (path === "/student/internships") body = <InternshipsPage d={d} reload={q.reload} />;
    else if (path === "/student/applications") body = <ApplicationsPage d={d} reload={q.reload} />;
    else body = <Overview d={d} />;
  }
  return <AppShell nav={nav} roleLabel="Student">{body}</AppShell>;
}

// ------------------------------------------------------------------ overview
function journey(d: StudentDashboard) {
  const apps = d.applications;
  const has = (pred: (a: StudentApplication) => boolean) => apps.some(pred);
  const accepted = !!d.accepted_application_id;
  const steps = [
    { label: "Profile", sub: "your details", done: !!d.profile },
    { label: "Matches", sub: "ranked roles", done: !!d.profile && (d.recommendations.length > 0 || apps.length > 0) },
    { label: "Applied", sub: "preference list", done: apps.length > 0 },
    { label: "Allocated", sub: "by admin", done: has((a) => stageIndex(a.status) >= 1) },
    { label: "Interview", sub: "company check", done: has((a) => stageIndex(a.status) >= 2) },
    { label: accepted ? "Accepted" : "Offer", sub: accepted ? "you're in!" : "final offer", done: has((a) => stageIndex(a.status) >= 4) && accepted },
  ];
  const now = steps.findIndex((s) => !s.done);
  return { steps, now: now === -1 ? steps.length : now };
}

function Journey({ d, compact }: { d: StudentDashboard; compact?: boolean }) {
  const { steps, now } = journey(d);
  return (
    <div class={cx("journey", "animate")} style={{ "--n": steps.length, ...(compact ? { maxWidth: 620 } : {}) }}>
      {steps.map((s, i) => (
        <div key={s.label} class={cx("step", i < now && "done", i === now && "now")} style={{ "--i": i }}>
          <span class="dotc">{i < now ? <Icon name="check" size={16} stroke={3} /> : i + 1}</span>
          <b>{s.label}</b><span>{s.sub}</span>
        </div>
      ))}
    </div>
  );
}

function NextStep({ d }: { d: StudentDashboard }) {
  const apps = d.applications;
  const offer = apps.find((a) => a.status === "successful");
  const interview = apps.find((a) => a.status === "interview_scheduled");
  const accepted = apps.find((a) => a.status === "accepted");
  let tone = "navy", icon = "user", title = "", text = "", action: ComponentChildren = null;
  if (!d.profile) {
    title = "Complete your profile"; text = "We need your academics, skills and preferences to rank internships for you.";
    action = <a class="btn btn-accent" href="/student/profile">Build profile <Icon name="arrowRight" size={16} /></a>;
  } else if (!d.eligibility.eligible) {
    tone = "danger"; icon = "alert"; title = "You are not eligible right now"; text = d.eligibility.notes.join(" ");
    action = <a class="btn btn-ghost" href="/student/profile">Review profile</a>;
  } else if (accepted) {
    tone = "accepted"; icon = "award"; title = `You accepted ${accepted.role_title} at ${accepted.company_name}`;
    text = "Congratulations! Your other applications were closed so those seats could go to other students.";
  } else if (offer) {
    tone = "success"; icon = "award"; title = `Offer from ${offer.company_name}`;
    text = "A company sent you a final offer. Compare your offers and accept one — the others will be released.";
    action = <a class="btn btn-accent" href="/student/applications">Review offers <Icon name="arrowRight" size={16} /></a>;
  } else if (interview) {
    tone = "warn"; icon = "calendar"; title = `Interview with ${interview.company_name}`;
    text = `Scheduled for ${when(interview.interview_date)}. ${interview.company_feedback ?? ""}`;
    action = <a class="btn btn-ghost" href="/student/applications">View details</a>;
  } else if (apps.some((a) => HOLDING.includes(a.status))) {
    tone = "live"; icon = "checkCircle"; title = "You have been allocated"; text = "The company will contact you to schedule an interview. Keep an eye on your applications.";
    action = <a class="btn btn-ghost" href="/student/applications">Track applications</a>;
  } else if (apps.length) {
    tone = "pending"; icon = "hourglass"; title = "Waiting for allocation";
    text = "Your applications are with the scheme admin. Put your favourite internship at the top of your preference list — it matters in the matching.";
    action = <a class="btn btn-ghost" href="/student/applications">Order preferences</a>;
  } else {
    tone = "success"; icon = "sparkles"; title = "Apply to your best matches";
    text = `${d.recommendations.length} open internships are ranked for you. Apply to a few and order them by preference.`;
    action = <a class="btn btn-accent" href="/student/internships">See matches <Icon name="arrowRight" size={16} /></a>;
  }
  return (
    <div class="card row wrap-row fade-up d1" data-tone={tone} style={{ "--gap": "16px", borderColor: "var(--t-soft)" }}>
      <span class="ico" style={{ width: 48, height: 48, borderRadius: 15 }}><Icon name={icon} size={22} /></span>
      <div class="grow" style={{ minWidth: 220 }}>
        <span class="eyebrow" style={{ color: "var(--t-strong)" }}>Next step</span>
        <h3 class="h4" style={{ marginTop: 2 }}>{title}</h3>
        <p class="muted small" style={{ marginTop: 2 }}>{text}</p>
      </div>
      {action}
    </div>
  );
}

function Overview({ d }: { d: StudentDashboard }) {
  const first = (d.profile?.name || "").split(" ")[0];
  useTitle("Overview");
  const holding = d.applications.filter((a) => HOLDING.includes(a.status)).length;
  const offers = d.applications.filter((a) => a.status === "successful" || a.status === "accepted").length;
  return (
    <>
      <PageHead eyebrow="Student dashboard" title={first ? `Hello, ${first}` : "Welcome"} sub="Your internship journey at a glance." />
      <div class="card fade-up" style={{ marginBottom: 18, paddingBlock: 26 }}><Journey d={d} /></div>
      <NextStep d={d} />
      <div class="grid g4" style={{ margin: "18px 0" }}>
        <Stat class="fade-up d1" label="Open matches" value={d.recommendations.length} icon="target" tone="live" sub="ranked for your profile" />
        <Stat class="fade-up d2" label="Applications" value={d.applications.length} icon="file" tone="pending" sub="in your preference list" />
        <Stat class="fade-up d3" label="Allocations held" value={holding} icon="checkCircle" tone="done" sub="you may hold several" />
        <Stat class="fade-up d4" label="Offers" value={offers} icon="award" tone="success" sub="accept only one" />
      </div>
      {d.profile && d.recommendations.length > 0 && (
        <div class="card fade-up d2">
          <div class="card-head">
            <div><h3 class="h4">Top matches for you</h3><p class="muted small">Based on skills, academics, preferences and the success models.</p></div>
            <a class="btn btn-ghost btn-sm" href="/student/internships">See all <Icon name="arrowRight" size={15} /></a>
          </div>
          <div class="list">
            {d.recommendations.slice(0, 4).map((r) => (
              <a key={r.id} href="/student/internships" class="list-row">
                <LogoTile name={r.company_name} size={40} />
                <div class="grow">
                  <div class="strong ellipsis">{r.role_title}</div>
                  <div class="muted small ellipsis">{r.company_name} · {cap(r.mode)} · {r.location}</div>
                </div>
                {r.applied && <span class="chip" data-tone="accepted">Applied</span>}
                <ScoreRing score={r.score} size={46} />
              </a>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ profile
// (defined at module level: a component created inside render would remount and lose input focus)
function Section({ icon, tone, title, sub, children }: { icon: string; tone: string; title: string; sub: string; children: ComponentChildren }) {
  return (
    <div class="form-section">
      <div class="form-section-head" data-tone={tone}>
        <span class="ico"><Icon name={icon} size={17} /></span>
        <div><h3 class="h4">{title}</h3><p class="muted small">{sub}</p></div>
      </div>
      {children}
    </div>
  );
}

type Form = Record<keyof Omit<Profile, "user_id" | "email">, string>;
const EMPTY: Form = {
  name: "", phone: "", age: "", marks10: "", marks12: "", gpa: "", qualification: "UG", degree: "B.Tech", branch: "", college_name: "",
  college_type: "Government College", skills: "", experience_level: "none", sector_interest: "IT", preferred_mode: "remote",
  preferred_location: "", caste_category: "General", rural_urban: "urban", aspirational_district: "no", lor_available: "no",
  first_time_intern: "yes", pwd: "no", income_bracket: "Below 1L", employed_fulltime: "no", student_fulltime: "yes", distance_online_student: "no",
};

function ProfilePage({ d, reload }: { d: StudentDashboard; reload: () => void }) {
  useTitle("Profile");
  const opts = useOptions();
  const [f, setF] = useState<Form>(() => {
    if (!d.profile) return EMPTY;
    const out = { ...EMPTY };
    for (const k of Object.keys(EMPTY) as (keyof Form)[]) out[k] = d.profile[k] === null || d.profile[k] === undefined ? "" : String(d.profile[k]);
    return out;
  });
  const [err, setErr] = useState<{ field?: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Form) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const inp = (k: keyof Form) => (e: Event) => set(k)((e.target as HTMLInputElement).value);
  const fe = (k: string) => (err?.field === k ? err.message : null);
  const skills = f.skills.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);

  async function save(e: Event) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api("/api/student/profile", { method: "PUT", body: f });
      const first = !d.profile;
      toast(first ? "Profile saved. Your matches are ready." : "Profile updated. Matches refreshed.");
      await loadMe();
      reload();
      if (first) navigate("/student/internships");
    } catch (ex) {
      const a = ex as ApiError;
      setErr({ field: a.field, message: a.message });
      toast(a.message, "error");
      if (a.field) document.querySelector(`[name="${a.field}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    } finally { setBusy(false); }
  }
  if (!opts) return <Loading rows={2} />;
  const o = opts as Options;
  const yn = o.yes_no;

  return (
    <>
      <PageHead eyebrow="Profile" title={d.profile ? "Your profile" : "Build your profile"}
        sub="Filled once, used for every internship. Fields marked by the scheme decide eligibility; the rest shape your match score." />
      {!d.eligibility.eligible && <div style={{ marginBottom: 16 }}><Callout tone="danger" icon="alert"><b>Not eligible: </b>{d.eligibility.notes.join(" ")}</Callout></div>}
      <form class="card fade-up" onSubmit={save} noValidate>
        <Section icon="user" tone="navy" title="Personal details" sub="Used by companies during interview verification.">
          <div class="grid g3">
            <Field label="Full name" error={fe("name")}><input name="name" class="input" value={f.name} onInput={inp("name")} required /></Field>
            <Field label="Phone number" error={fe("phone")}><input name="phone" class="input" inputMode="tel" value={f.phone} onInput={inp("phone")} required /></Field>
            <Field label="Age" hint="scheme: 21 to 24" error={fe("age")}><input name="age" class="input" type="number" min={21} max={24} value={f.age} onInput={inp("age")} required /></Field>
          </div>
        </Section>
        <Section icon="graduation" tone="live" title="Academics" sub="10th, 12th and current CGPA. Master's students are not eligible under the scheme.">
          <div class="grid g3">
            <Field label="10th marks (%)" error={fe("marks10")}><input name="marks10" class="input" type="number" min={0} max={100} step="0.01" value={f.marks10} onInput={inp("marks10")} /></Field>
            <Field label="12th marks (%)" error={fe("marks12")}><input name="marks12" class="input" type="number" min={0} max={100} step="0.01" value={f.marks12} onInput={inp("marks12")} /></Field>
            <Field label="Current CGPA" hint="out of 10" error={fe("gpa")}><input name="gpa" class="input" type="number" min={0} max={10} step="0.01" value={f.gpa} onInput={inp("gpa")} /></Field>
            <Field label="Qualification" error={fe("qualification")}><Select name="qualification" value={f.qualification} options={o.qualification} onChange={set("qualification")} /></Field>
            <Field label="Degree" error={fe("degree")}><Select name="degree" value={f.degree} options={o.degree} onChange={set("degree")} /></Field>
            <Field label="Branch / specialisation" error={fe("branch")}><input name="branch" class="input" placeholder="e.g. CSE, IT, ECE" value={f.branch} onInput={inp("branch")} /></Field>
            <Field label="College name" class="span2" error={fe("college_name")}><input name="college_name" class="input" value={f.college_name} onInput={inp("college_name")} /></Field>
            <Field label="College type" error={fe("college_type")}><Select name="college_type" value={f.college_type} options={o.college_type} onChange={set("college_type")} /></Field>
          </div>
        </Section>
        <Section icon="target" tone="success" title="Skills and preferences" sub="These drive the match score: skill graph, synonyms, embeddings and preference fit.">
          <div class="grid g2">
            <Field label="Skills" hint="comma separated" error={fe("skills")} class="span2">
              <input name="skills" class="input" placeholder="python, sql, excel, communication" value={f.skills} onInput={inp("skills")} />
              {skills.length > 0 && <div class="tags" style={{ marginTop: 4 }}>{skills.map((s) => <span key={s} class="tag">{s}</span>)}</div>}
            </Field>
            <Field label="Project / internship exposure" error={fe("experience_level")}><Choices value={f.experience_level} options={o.experience_level} onChange={set("experience_level")} /></Field>
            <Field label="Preferred mode" error={fe("preferred_mode")}><Choices value={f.preferred_mode} options={o.mode} onChange={set("preferred_mode")} /></Field>
            <Field label="Sector interest" error={fe("sector_interest")}><Choices value={f.sector_interest} options={o.sector} onChange={set("sector_interest")} /></Field>
            <Field label="Preferred location" error={fe("preferred_location")}><input name="preferred_location" class="input" placeholder="City or state" value={f.preferred_location} onInput={inp("preferred_location")} /></Field>
          </div>
        </Section>
        <Section icon="scale" tone="accepted" title="Inclusion and scheme priority" sub="Used only for priority in the allocation (first-time, rural, aspirational district, social category).">
          <div class="grid g3">
            <Field label="Category"><Choices value={f.caste_category} options={o.caste_category} onChange={set("caste_category")} /></Field>
            <Field label="Area"><Choices value={f.rural_urban} options={o.rural_urban} onChange={set("rural_urban")} /></Field>
            <Field label="Family income"><Select name="income_bracket" value={f.income_bracket} options={o.income_bracket} onChange={set("income_bracket")} /></Field>
            <Field label="From an aspirational district?"><Choices value={f.aspirational_district} options={yn} onChange={set("aspirational_district")} /></Field>
            <Field label="First internship?"><Choices value={f.first_time_intern} options={yn} onChange={set("first_time_intern")} /></Field>
            <Field label="Letter of recommendation?"><Choices value={f.lor_available} options={yn} onChange={set("lor_available")} /></Field>
            <Field label="Person with disability?"><Choices value={f.pwd} options={yn} onChange={set("pwd")} /></Field>
          </div>
        </Section>
        <Section icon="shield" tone="warn" title="Eligibility check" sub="Full-time employed candidates are not eligible under the scheme.">
          <div class="grid g3">
            <Field label="Employed full-time?" error={fe("employed_fulltime")}><Choices value={f.employed_fulltime} options={yn} onChange={set("employed_fulltime")} /></Field>
            <Field label="Regular (full-time) student?"><Choices value={f.student_fulltime} options={yn} onChange={set("student_fulltime")} /></Field>
            <Field label="Distance / online student?"><Choices value={f.distance_online_student} options={yn} onChange={set("distance_online_student")} /></Field>
          </div>
        </Section>
        <div class="row between wrap-row" style={{ paddingTop: 18, borderTop: "1px solid var(--line)" }}>
          <span class="muted small">{err && !err.field ? <span style={{ color: "var(--red-strong)" }}>{err.message}</span> : "Saving refreshes your match scores."}</span>
          <Btn busy={busy} class="btn-lg btn-accent" type="submit"><Icon name="check" size={18} /> {d.profile ? "Save changes" : "Save and see matches"}</Btn>
        </div>
      </form>
    </>
  );
}

// ------------------------------------------------------------------ internships
type Sort = "match" | "stipend" | "newest";

function InternshipsPage({ d, reload }: { d: StudentDashboard; reload: () => void }) {
  useTitle("Internships");
  const [qText, setQ] = useState("");
  const [sector, setSector] = useState("all");
  const [mode, setMode] = useState("all");
  const [sort, setSort] = useState<Sort>("match");
  const [detail, setDetail] = useState<Recommendation | null>(null);
  const { busy, run } = useAction();
  const accepted = !!d.accepted_application_id;

  const list = useMemo(() => {
    const t = qText.trim().toLowerCase();
    let r = d.recommendations.filter((x) =>
      (sector === "all" || x.sector === sector) && (mode === "all" || x.mode === mode) &&
      (!t || `${x.role_title} ${x.company_name} ${x.location} ${x.required_skills}`.toLowerCase().includes(t)));
    if (sort === "stipend") r = [...r].sort((a, b) => (Number(b.stipend) || 0) - (Number(a.stipend) || 0));
    if (sort === "newest") r = [...r].sort((a, b) => b.id - a.id);
    return r;
  }, [d.recommendations, qText, sector, mode, sort]);

  if (!d.profile) {
    return <><PageHead eyebrow="Internships" title="Ranked internships" />
      <div class="card"><Empty icon="user" title="Complete your profile first" action={<a class="btn btn-accent" href="/student/profile">Build profile</a>}>Matches are calculated from your profile.</Empty></div></>;
  }

  async function apply(r: Recommendation) {
    const res = await run(`apply-${r.id}`, () => api<{ preference_rank: number }>("/api/student/apply", { body: { internship_id: r.id } }),
      (x) => `Applied to ${r.role_title}. Added as preference #${x.preference_rank}.`);
    if (res) { setDetail(null); reload(); }
  }
  const sectors = Array.from(new Set(d.recommendations.map((r) => r.sector))).sort();

  return (
    <>
      <PageHead eyebrow="Internships" title="Ranked for you" sub={`${d.recommendations.length} open internships with seats left, best match first. Apply to several and order them in Applications.`} />
      {accepted && <div style={{ marginBottom: 16 }}><Callout tone="accepted" icon="award">You have accepted an offer, so applying to more internships is closed.</Callout></div>}
      {!d.eligibility.eligible && <div style={{ marginBottom: 16 }}><Callout tone="danger" icon="alert"><b>Not eligible: </b>{d.eligibility.notes.join(" ")} Applications will not be allocated.</Callout></div>}
      <div class="card card-tight row wrap-row fade-up" style={{ marginBottom: 18, "--gap": "12px" }}>
        <div class="search grow" style={{ minWidth: 220 }}>
          <Icon name="search" size={17} />
          <input class="input" placeholder="Search role, company, skill or city" value={qText} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </div>
        <Select value={sector} onChange={setSector} options={[["all", "All sectors"], ...sectors.map((s) => [s, s] as [string, string])]} style={{ width: 160 }} />
        <Select value={mode} onChange={setMode} options={[["all", "Any mode"], ["remote", "Remote"], ["hybrid", "Hybrid"], ["onsite", "Onsite"]]} style={{ width: 140 }} />
        <Seg value={sort} onChange={setSort} options={[{ v: "match", label: "Best match" }, { v: "stipend", label: "Stipend" }, { v: "newest", label: "Newest" }]} />
      </div>
      {list.length === 0 ? (
        <div class="card"><Empty icon="search" title={d.recommendations.length ? "No internships match these filters" : "No open internships right now"}>
          {d.recommendations.length ? "Clear the search or filters to see all internships." : "New internships appear here as soon as companies post them."}
        </Empty></div>
      ) : (
        <div class="grid g2" style={{ "--gap": "16px" }}>
          {list.map((r, i) => (
            <div key={r.id} class={`card card-hover icard fade-up d${Math.min(4, (i % 4) + 1)}`}>
              <div class="icard-top">
                <LogoTile name={r.company_name} />
                <div class="grow">
                  <h3 class="h4">{r.role_title}</h3>
                  <div class="muted small">{r.company_name}</div>
                  <div class="meta" style={{ marginTop: 6 }}>
                    <span><Icon name="pin" size={14} />{r.location}</span>
                    <span><Icon name="laptop" size={14} />{cap(r.mode)}</span>
                    <span><Icon name="rupee" size={14} />{money(r.stipend)}</span>
                    <span><Icon name="users" size={14} />{r.seats} seat{r.seats === 1 ? "" : "s"} left</span>
                  </div>
                </div>
                <ScoreRing score={r.score} size={60} />
              </div>
              <div class="tags">
                {r.required_skills.split(/[,;]/).map((s) => s.trim()).filter(Boolean).slice(0, 8).map((s) => {
                  const hit = r.matched_skills.some((m) => m.toLowerCase() === s.toLowerCase());
                  return <span key={s} class={cx("tag", hit && "tag-hit")}>{hit && <Icon name="check" size={12} stroke={3} />}{s}</span>;
                })}
                <span class="tag" style={{ background: "transparent", border: "1px dashed var(--line-2)" }}>{r.sector}</span>
              </div>
              <details class="why">
                <summary><Icon name="sparkles" size={15} /> Why this match</summary>
                <ul>{r.reasons.slice(0, 6).map((x) => <li key={x}>{x}</li>)}</ul>
              </details>
              <div class="row between" style={{ marginTop: "auto" }}>
                <button class="btn btn-ghost btn-sm" onClick={() => setDetail(r)}><Icon name="chart" size={15} /> Score breakdown</button>
                {r.applied ? (
                  <span class="chip" data-tone="accepted"><Icon name="check" size={13} stroke={3} /> Applied</span>
                ) : (
                  <Btn class="btn-sm" busy={busy === `apply-${r.id}`} disabled={accepted} onClick={() => apply(r)}>Apply <Icon name="arrowRight" size={15} /></Btn>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {detail && <BreakdownSheet r={detail} onClose={() => setDetail(null)} onApply={() => apply(detail)} busy={busy === `apply-${detail.id}`} accepted={accepted} />}
    </>
  );
}

function parseFrac(v: string): number | null {
  const m = v.match(/^\+?([\d.]+)\/([\d.]+)$/);
  if (m) return Number(m[1]) / Number(m[2]);
  const p = v.match(/^([\d.]+)%$/);
  if (p) return Number(p[1]) / 100;
  return null;
}

export function BreakdownList({ breakdown }: { breakdown: Record<string, string> }) {
  const entries = Object.entries(breakdown).filter(([k]) => k !== "Final Score");
  const points = entries.filter(([, v]) => /\/\d+$/.test(v) && !v.endsWith("%"));
  const signals = entries.filter(([, v]) => v.endsWith("%"));
  const other = entries.filter(([k]) => !points.some(([p]) => p === k) && !signals.some(([s]) => s === k));
  return (
    <div class="grid g2" style={{ "--gap": "22px" }}>
      <div class="col" style={{ "--gap": "12px" }}>
        <span class="eyebrow">Points (out of 100)</span>
        {points.map(([k, v]) => <Meter key={k} label={k} value={parseFrac(v) ?? 0} display={v} color={v.startsWith("+") ? "var(--green)" : "var(--navy)"} />)}
      </div>
      <div class="col" style={{ "--gap": "12px" }}>
        <span class="eyebrow">Model signals</span>
        {signals.map(([k, v]) => <Meter key={k} label={k} value={parseFrac(v) ?? 0} display={v} color="var(--saffron)" />)}
        {other.map(([k, v]) => <div key={k} class="row between small"><span class="muted">{k}</span><b>{v}</b></div>)}
      </div>
    </div>
  );
}

function BreakdownSheet({ r, onClose, onApply, busy, accepted }: { r: Recommendation; onClose: () => void; onApply: () => void; busy: boolean; accepted: boolean }) {
  return (
    <Sheet wide title={r.role_title} sub={`${r.company_name} · ${r.location}`} icon="chart" onClose={onClose}
      foot={<>
        <button class="btn btn-ghost" onClick={onClose}>Close</button>
        {!r.applied && <Btn busy={busy} disabled={accepted} onClick={onApply}>Apply now</Btn>}
      </>}>
      <div class="row" style={{ "--gap": "18px", marginBottom: 20 }}>
        <ScoreRing score={r.score} size={84} />
        <div>
          <div class="display h3">{r.breakdown["Final Score"]}</div>
          <p class="muted small">Skill fit (40) + GPA (15) + academics (8) + mode (8) + location (8) + sector (8) + scheme priority bonuses.</p>
        </div>
      </div>
      <BreakdownList breakdown={r.breakdown} />
      <div class="divider" />
      <span class="eyebrow">Why</span>
      <ul class="small" style={{ margin: "8px 0 0", paddingLeft: 20, display: "grid", gap: 4 }}>{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
    </Sheet>
  );
}

// ------------------------------------------------------------------ applications
function ApplicationsPage({ d, reload }: { d: StudentDashboard; reload: () => void }) {
  useTitle("Applications");
  const { busy, run } = useAction();
  const active = d.applications.filter((a) => a.status !== "accepted" && a.status !== "rejected");
  const [order, setOrder] = useState<number[]>(active.map((a) => a.id));
  const [moved, setMoved] = useState<number | null>(null);
  useEffect(() => { setOrder(active.map((a) => a.id)); }, [d]);
  const listRef = useRef<HTMLDivElement>(null);
  useFlip(listRef, [order.join(",")]);
  const [dragId, setDragId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  function dropOn(targetId: number) {
    if (dragId === null || dragId === targetId) return;
    const next = order.filter((x) => x !== dragId);
    next.splice(next.indexOf(targetId), 0, dragId);
    setOrder(next);
    setMoved(dragId);
  }
  const dirty = order.join(",") !== active.map((a) => a.id).join(",");
  const byId = new Map(d.applications.map((a) => [a.id, a]));
  const offers = d.applications.filter((a) => a.status === "successful");
  const accepted = d.applications.find((a) => a.status === "accepted");
  const [filter, setFilter] = useState<"all" | "active" | "closed">("all");

  function move(i: number, delta: number) {
    const j = i + delta;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
    setMoved(next[j]);
  }
  async function saveOrder() {
    const r = await run("order", () => api("/api/student/preferences", { method: "PUT", body: { order } }), "Preference order saved. Scores refreshed.");
    if (r) reload();
  }
  async function accept(a: StudentApplication) {
    const others = d.applications.filter((x) => x.id !== a.id && (HOLDING.includes(x.status) || x.status === "pending")).length;
    const ok = await confirmBox({
      title: `Accept ${a.role_title}?`,
      body: `You are accepting the final offer from ${a.company_name}.\n\nYou can accept only one offer. ${others ? `Your ${others} other application${others === 1 ? "" : "s"} will be closed and any seats you hold will go to other students.` : ""}\n\nThis cannot be undone.`,
      confirm: "Accept offer",
    });
    if (!ok) return;
    const r = await run(`accept-${a.id}`, () => api<{ released: number; reallocated: number }>("/api/student/accept", { body: { internship_id: a.internship_id } }),
      (x) => `Offer accepted. ${x.released ? `${x.released} seat${x.released === 1 ? "" : "s"} you held went back to other students.` : ""}`);
    if (r) {
      setCelebrate(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      reload();
      setTimeout(() => confetti(), 250);
      setTimeout(() => confetti({ x: innerWidth * 0.25, y: innerHeight * 0.4 }), 650);
      setTimeout(() => confetti({ x: innerWidth * 0.75, y: innerHeight * 0.4 }), 950);
    }
  }

  async function decline(a: StudentApplication) {
    const isOffer = a.status === "successful";
    const ok = await confirmBox({
      title: isOffer ? `Decline the offer from ${a.company_name}?` : `Give up your seat in ${a.role_title}?`,
      body: `${isOffer ? "You are declining this final offer." : "You are giving up the seat the admin allocated to you."} The seat goes straight to the next ranked student, so you cannot get it back.

Your other applications are not affected.`,
      confirm: isOffer ? "Decline offer" : "Give up seat",
      danger: true,
    });
    if (!ok) return;
    const r = await run(`decline-${a.id}`, () => api<{ reallocated: number }>("/api/student/decline", { body: { internship_id: a.internship_id } }),
      (x) => `${isOffer ? "Offer declined" : "Seat given up"}.${x.reallocated ? " It was re-allocated to another student." : ""}`);
    if (r) {
      showHandoff({ title: `${a.role_title} · ${a.company_name}`, from: "You", to: r.reallocated ? ["Next ranked student"] : [] });
      reload();
    }
  }

  if (!d.applications.length) {
    return <><PageHead eyebrow="Applications" title="Your applications" />
      <div class="card"><Empty icon="file" title="No applications yet" action={<a class="btn btn-accent" href="/student/internships">Browse internships</a>}>
        Apply to internships and they will appear here, in your order of preference.</Empty></div></>;
  }
  const shown = d.applications.filter((a) => filter === "all" || (filter === "active" ? !["accepted", "rejected"].includes(a.status) : ["accepted", "rejected"].includes(a.status)));

  return (
    <>
      <PageHead eyebrow="Applications" title="Your applications" sub="Order your preferences, track every stage, and accept one final offer." />
      {accepted && (
        <div class={cx("card", celebrate ? "celebrate" : "fade-up")} data-tone="accepted" style={{ marginBottom: 18, background: "linear-gradient(135deg, var(--green-soft), var(--paper))" }}>
          <div class="row wrap-row" style={{ "--gap": "16px" }}>
            {celebrate
              ? <Lottie name="success" size={84} delay={150} fallback={<span class="ico" style={{ width: 52, height: 52, borderRadius: 16 }}><Icon name="award" size={24} /></span>} />
              : <span class="ico" style={{ width: 52, height: 52, borderRadius: 16 }}><Icon name="award" size={24} /></span>}
            <div class="grow"><span class="eyebrow" style={{ color: "var(--green-strong)" }}>{celebrate ? "Congratulations!" : "Offer accepted"}</span>
              <h3 class="display h3">{accepted.role_title} · {accepted.company_name}</h3>
              <p class="muted small">{accepted.location} · {cap(accepted.mode)} · {money(accepted.stipend)} · accepted {ago(accepted.updated_at)}</p></div>
          </div>
          {celebrate && <div style={{ marginTop: 22 }}><Journey d={d} compact /></div>}
        </div>
      )}
      {offers.length > 0 && !accepted && (
        <div class="card fade-up" data-tone="success" style={{ marginBottom: 18, borderColor: "var(--saffron-soft)" }}>
          <div class="card-head">
            <div><span class="eyebrow">Final offers · choose one</span>
              <h3 class="display h3">{offers.length === 1 ? "You have an offer" : `You have ${offers.length} offers`}</h3>
              <p class="muted small">Accept one, or decline an offer you don't want. Accepting closes the others and releases their seats to other students.</p></div>
          </div>
          <div class="grid g2">
            {offers.map((a) => (
              <div key={a.id} class="card card-tight card-flat row offer-row" style={{ "--gap": "12px" }}>
                <LogoTile name={a.company_name} size={42} />
                <div class="grow"><div class="strong">{a.role_title}</div><div class="muted small">{a.company_name} · {money(a.stipend)} · preference #{a.student_preference_rank}</div></div>
                <div class="row" style={{ "--gap": "6px" }}>
                  <Btn class="btn-danger-ghost btn-sm" busy={busy === `decline-${a.id}`} onClick={() => decline(a)}>Decline</Btn>
                  <Btn class="btn-accent btn-sm" busy={busy === `accept-${a.id}`} onClick={() => accept(a)}>Accept</Btn>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div class="grid split" style={{ gridTemplateColumns: active.length ? "minmax(0, 1fr) minmax(0, 1.5fr)" : "minmax(0, 1fr)", "--gap": "18px", alignItems: "start" }}>
        {active.length > 0 ? (
          <div class="card fade-up d1" style={{ position: "sticky", top: 20 }}>
            <div class="card-head" style={{ marginBottom: 10 }}>
              <div><h3 class="h4">Preference order</h3><p class="muted small">#1 is the internship you want most. Drag rows or use the arrows. This order is your side of the stable matching.</p></div>
            </div>
            <div class="col" style={{ "--gap": "8px" }} ref={listRef}>
              {order.map((id, i) => {
                const a = byId.get(id);
                if (!a) return null;
                return (
                  <div key={id} data-flip={id} draggable
                    class={cx("pref-row", moved === id && dirty && "moved", dragId === id && "dragging", overId === id && dragId !== id && "drop-before")}
                    onDragStart={(e) => { setDragId(id); e.dataTransfer?.setData("text/plain", String(id)); if (e.dataTransfer) e.dataTransfer.effectAllowed = "move"; }}
                    onDragOver={(e) => { e.preventDefault(); if (overId !== id) setOverId(id); }}
                    onDragLeave={() => setOverId((o) => (o === id ? null : o))}
                    onDrop={(e) => { e.preventDefault(); dropOn(id); setOverId(null); }}
                    onDragEnd={() => { setDragId(null); setOverId(null); }}>
                    <span class="grip sm-hide" title="Drag to reorder"><Icon name="grip" size={16} /></span>
                    <span class="pref-num">{i + 1}</span>
                    <div class="grow"><div class="strong small ellipsis">{a.role_title}</div><div class="muted tiny ellipsis">{a.company_name} · {a.badge.label}</div></div>
                    <button class="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><Icon name="arrowUp" size={16} /></button>
                    <button class="icon-btn" aria-label="Move down" disabled={i === order.length - 1} onClick={() => move(i, 1)}><Icon name="arrowDown" size={16} /></button>
                  </div>
                );
              })}
            </div>
            <div class="row" style={{ marginTop: 14, "--gap": "8px" }}>
              <Btn class="btn-sm" busy={busy === "order"} disabled={!dirty} onClick={saveOrder}><Icon name="check" size={15} /> Save order</Btn>
              {dirty && <button class="btn btn-ghost btn-sm" onClick={() => setOrder(active.map((a) => a.id))}>Undo</button>}
            </div>
          </div>
        ) : null}
        <div class="col" style={{ "--gap": "14px" }}>
          <div class="row between wrap-row">
            <h3 class="h4">Tracker</h3>
            <Seg value={filter} onChange={setFilter} options={[
              { v: "all", label: "All", count: d.applications.length },
              { v: "active", label: "Active", count: active.length },
              { v: "closed", label: "Closed", count: d.applications.length - active.length },
            ]} />
          </div>
          {shown.map((a, i) => <ApplicationCard key={`${a.id}-${a.status}`} a={a} delay={i} onAccept={() => accept(a)} onDecline={() => decline(a)} busy={busy} locked={!!accepted} />)}
        </div>
      </div>
    </>
  );
}

const DECLINED_NOTE = "Declined by the student.";

function ApplicationCard({ a, delay, onAccept, onDecline, busy, locked }: {
  a: StudentApplication; delay: number; onAccept: () => void; onDecline: () => void; busy: string | null; locked: boolean;
}) {
  const idx = stageIndex(a.status);
  const rejected = a.status === "rejected";
  const withdrawn = rejected && a.admin_decision_note?.startsWith("Closed because");
  const declined = rejected && a.admin_decision_note === DECLINED_NOTE;
  const closedLabel = declined ? "Declined by you" : withdrawn ? "Closed · accepted another offer" : "Not selected";
  const closedNote = declined || withdrawn ? a.admin_decision_note : a.company_feedback;
  const holding = HOLDING.includes(a.status);
  const reached = (s: Status) => idx >= stageIndex(s);
  const items: { t: string; s?: string | null; on: boolean; tone?: string }[] = [
    { t: "Applied", s: a.created_at ? `${when(a.created_at)} · preference #${a.student_preference_rank}` : null, on: true, tone: "pending" },
    { t: "Allocated by admin", s: reached("allocated") ? a.admin_decision_note : "Waiting for the allocation run", on: reached("allocated"), tone: "live" },
    { t: "Interview", s: a.interview_date ? `${when(a.interview_date)}` : reached("verified") ? "Verified without a separate interview" : null, on: reached("interview_scheduled") || !!a.interview_date, tone: "warn" },
    { t: "Verified by company", s: a.verified_at ? when(a.verified_at) : null, on: reached("verified"), tone: "done" },
    { t: "Final offer", s: a.offer_sent_at ? `Sent ${when(a.offer_sent_at)}` : null, on: reached("successful"), tone: "success" },
    { t: "Accepted", s: a.status === "accepted" ? when(a.updated_at) : null, on: a.status === "accepted", tone: "accepted" },
  ];
  return (
    <div class={`card fade-up d${Math.min(4, delay + 1)}`} style={rejected ? { opacity: 0.86 } : undefined}>
      <div class="row" style={{ "--gap": "14px", alignItems: "flex-start" }}>
        <LogoTile name={a.company_name} size={42} />
        <div class="grow">
          <div class="row between wrap-row" style={{ "--gap": "8px" }}>
            <h3 class="h4">{a.role_title}</h3>
            <StatusChip badge={a.badge} label={rejected ? closedLabel : undefined} />
          </div>
          <div class="muted small">{a.company_name} · {a.location} · {cap(a.mode)} · match {Math.round(a.match_score)}%</div>
        </div>
      </div>
      {!rejected && (
        <div class="track" data-tone={a.badge.tone} style={{ margin: "16px 0 4px" }}>
          {STAGES.slice(0, 6).map((s, i) => <i key={s} class={cx(i <= idx && "on")} />)}
        </div>
      )}
      <details class="why" style={{ marginTop: 12 }} open={a.status === "interview_scheduled" || a.status === "successful"}>
        <summary><Icon name="route" size={15} /> Timeline {a.company_feedback && "· company note"}</summary>
        <div style={{ padding: "14px 14px 14px 18px" }}>
          <div class="timeline">
            {items.filter((x) => x.on || !rejected).map((x) => (
              <div key={x.t} class={cx("tl-item", x.on && "on")} data-tone={x.tone}>
                <div class="small strong" style={{ color: x.on ? "var(--ink)" : "var(--muted)" }}>{x.t}</div>
                {x.s && <div class="tiny muted">{x.s}</div>}
              </div>
            ))}
            {rejected && <div class="tl-item on" data-tone="danger"><div class="small strong">{closedLabel}</div><div class="tiny muted">{closedNote ? `${closedNote} · ` : ""}{when(a.updated_at)}</div></div>}
          </div>
          {a.company_feedback && !rejected && <div style={{ marginTop: 12 }}><Callout icon="mail" tone="pending"><b>Company note: </b>{a.company_feedback}</Callout></div>}
        </div>
      </details>
      {holding && !locked && (
        <div class="row between wrap-row" style={{ marginTop: 14, "--gap": "10px" }}>
          <span class="small muted">{a.status === "successful"
            ? "This is a final offer. Accepting closes your other applications."
            : "You hold this seat. Not interested any more? Give it up so another student can have it."}</span>
          <div class="row" style={{ "--gap": "8px" }}>
            <Btn class="btn-danger-ghost btn-sm" busy={busy === `decline-${a.id}`} onClick={onDecline}>{a.status === "successful" ? "Decline offer" : "Give up seat"}</Btn>
            {a.status === "successful" && <Btn class="btn-accent btn-sm" busy={busy === `accept-${a.id}`} onClick={onAccept}><Icon name="award" size={15} /> Accept offer</Btn>}
          </div>
        </div>
      )}
    </div>
  );
}

