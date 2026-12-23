// Company area: overview + post internship, and the candidate pipeline of one internship.

import { useMemo, useState } from "preact/hooks";
import { showHandoff, useArrivals } from "../fx.tsx";
import { Icon } from "../icons.tsx";
import { ago, api, ApiError, cap, confirmBox, initials, label, money, toast, useAction, useApi, useOptions, useTitle, when } from "../lib.ts";
import type { CompanyCandidate, CompanyDashboard, CompanyInternship, CompanyInternshipCard, Status } from "../types.ts";
import { AppShell, Btn, Callout, Choices, Empty, ErrorView, Field, Loading, LogoTile, PageHead, ScoreRing, Seg, Sheet, Stat, StatusChip } from "../ui.tsx";

export function CompanyApp({ path }: { path: string }) {
  const m = path.match(/^\/company\/internships\/(\d+)$/);
  const nav = [
    { href: "/company", label: "Internships", icon: "briefcase", exact: true },
  ];
  return (
    <AppShell nav={m ? [...nav, { href: path, label: "Candidates", icon: "users" }] : nav} roleLabel="Company">
      {m ? <InternshipPipeline id={Number(m[1])} /> : <CompanyHome />}
    </AppShell>
  );
}

// ------------------------------------------------------------------ overview
function CompanyHome() {
  useTitle("Company");
  const q = useApi<CompanyDashboard>("/api/company/dashboard");
  const [posting, setPosting] = useState(false);
  const [filter, setFilter] = useState<"all" | "action" | "open" | "filled">("all");
  if (!q.data && q.loading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error!} onRetry={q.reload} />;
  const d = q.data;
  const t = d.totals;
  const needs = d.internships.filter((i) => i.needs_action > 0);
  const list = d.internships.filter((i) =>
    filter === "all" || (filter === "action" ? i.needs_action > 0 : filter === "open" ? i.seats > 0 : i.seats <= 0));
  return (
    <>
      <PageHead eyebrow={d.company_name || "Company"} title="Your internships"
        sub="The scheme admin allocates ranked, eligible candidates to your openings. You interview, verify and send the final offer."
        actions={<button class="btn btn-accent" onClick={() => setPosting(true)}><Icon name="plus" size={17} /> Post internship</button>} />
      <div class="grid g4" style={{ marginBottom: 18 }}>
        <Stat class="fade-up d1" label="Openings posted" value={t.posted} icon="briefcase" tone="navy" sub={`${t.waiting_admin} waiting for admin allocation`} />
        <Stat class="fade-up d2" label="To interview" value={t.allocated + t.interview} icon="calendar" tone="warn" sub={`${t.interview} interview${t.interview === 1 ? "" : "s"} scheduled`} />
        <Stat class="fade-up d3" label="Verified" value={t.verified} icon="shield" tone="done" sub="ready for an offer" />
        <Stat class="fade-up d4" label="Offers / accepted" value={<>{t.offers}<span class="muted" style={{ fontSize: "1.2rem" }}> / {t.accepted}</span></>} icon="award" tone="accepted" sub="sent · accepted by students" />
      </div>
      {needs.length > 0 && (
        <div style={{ marginBottom: 18 }} class="fade-up d2">
          <Callout tone="success" icon="bell"><b>{needs.reduce((s, i) => s + i.needs_action, 0)} candidate{needs.reduce((s, i) => s + i.needs_action, 0) === 1 ? "" : "s"} need your action</b> in {needs.map((i) => i.role_title).join(", ")}.</Callout>
        </div>
      )}
      {d.internships.length === 0 ? (
        <div class="card"><Empty icon="briefcase" title="No internships yet" action={<button class="btn btn-accent" onClick={() => setPosting(true)}><Icon name="plus" size={16} /> Post your first internship</button>}>
          Post an opening with the skills you need. Students apply, and the admin allocates the best-ranked eligible candidates to you.
        </Empty></div>
      ) : (
        <>
          <div class="row between wrap-row" style={{ marginBottom: 14 }}>
            <Seg value={filter} onChange={setFilter} options={[
              { v: "all", label: "All", count: d.internships.length },
              { v: "action", label: "Needs action", count: needs.length },
              { v: "open", label: "Seats open", count: d.internships.filter((i) => i.seats > 0).length },
              { v: "filled", label: "Filled", count: d.internships.filter((i) => i.seats <= 0).length },
            ]} />
          </div>
          <div class="grid g2" style={{ "--gap": "16px" }}>
            {list.map((i, k) => <InternshipCard key={i.id} i={i} delay={k} />)}
          </div>
          {list.length === 0 && <div class="card"><Empty icon="filter" title="Nothing here">No internships in this group.</Empty></div>}
        </>
      )}
      {posting && <PostSheet defaultName={d.company_name} onClose={() => setPosting(false)} onDone={() => { setPosting(false); q.reload(); }} />}
    </>
  );
}

const PIPE: { s: Status; label: string; tone: string }[] = [
  { s: "pending", label: "With admin", tone: "pending" },
  { s: "allocated", label: "Allocated", tone: "live" },
  { s: "interview_scheduled", label: "Interview", tone: "warn" },
  { s: "verified", label: "Verified", tone: "done" },
  { s: "successful", label: "Offer sent", tone: "success" },
  { s: "accepted", label: "Accepted", tone: "accepted" },
];

function InternshipCard({ i, delay }: { i: CompanyInternshipCard; delay: number }) {
  const max = Math.max(1, ...PIPE.map((p) => i.status_counts[p.s] ?? 0));
  return (
    <a href={`/company/internships/${i.id}`} class={`card card-hover icard fade-up d${Math.min(4, delay + 1)}`} style={{ textDecoration: "none" }}>
      <div class="icard-top">
        <LogoTile name={i.company_name} />
        <div class="grow">
          <div class="row between" style={{ "--gap": "8px" }}>
            <h3 class="h4">{i.role_title}</h3>
            {i.needs_action > 0 ? <span class="chip" data-tone="success"><span class="dot" />{i.needs_action} to act on</span>
              : i.seats <= 0 ? <span class="chip" data-tone="accepted">Filled</span> : <span class="chip" data-tone="pending">{i.seats} seat{i.seats === 1 ? "" : "s"} open</span>}
          </div>
          <div class="meta" style={{ marginTop: 4 }}>
            <span><Icon name="pin" size={14} />{i.location}</span><span><Icon name="laptop" size={14} />{cap(i.mode)}</span>
            <span><Icon name="layers" size={14} />{i.sector}</span><span><Icon name="rupee" size={14} />{money(i.stipend)}</span>
          </div>
        </div>
      </div>
      <div class="grid" style={{ gridTemplateColumns: "repeat(6, 1fr)", "--gap": "6px", alignItems: "end", height: 66 }}>
        {PIPE.map((p, k) => {
          const n = i.status_counts[p.s] ?? 0;
          return (
            <div key={p.s} data-tone={p.tone} class="col" style={{ "--gap": "4px", alignItems: "center", height: "100%", justifyContent: "flex-end" }} title={`${p.label}: ${n}`}>
              <b class="small num" style={{ color: n ? "var(--t-strong)" : "var(--muted)" }}>{n}</b>
              <div class="pipe-bar" style={{ "--i": k, width: "100%", borderRadius: 6, background: n ? "var(--t)" : "rgb(20 32 57 / .07)", height: `${8 + (n / max) * 28}px` }} />
            </div>
          );
        })}
      </div>
      <div class="grid" style={{ gridTemplateColumns: "repeat(6, 1fr)", "--gap": "6px", marginTop: -8 }}>
        {PIPE.map((p) => <span key={p.s} class="tiny muted center ellipsis">{p.label}</span>)}
      </div>
      <div class="row between small muted">
        <span>{i.app_count} application{i.app_count === 1 ? "" : "s"} · min CGPA {i.min_gpa}</span>
        <span class="row strong" style={{ color: "var(--navy)", "--gap": "4px" }}>Open pipeline <Icon name="arrowRight" size={15} /></span>
      </div>
    </a>
  );
}

function PostSheet({ defaultName, onClose, onDone }: { defaultName: string; onClose: () => void; onDone: () => void }) {
  const opts = useOptions();
  const [f, setF] = useState({ company_name: defaultName || "", role: "", sector: "IT", skills: "", seats: "2", stipend: "", mode: "hybrid", location: "", min_gpa: "6" });
  const [err, setErr] = useState<{ field?: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const inp = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const fe = (k: string) => (err?.field === k ? err.message : null);
  async function submit(e?: Event) {
    e?.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api("/api/company/internships", { body: f });
      toast(`${f.role} is live. Students can apply now.`);
      onDone();
    } catch (ex) {
      const a = ex as ApiError;
      setErr({ field: a.field, message: a.message });
    } finally { setBusy(false); }
  }
  return (
    <Sheet wide title="Post an internship" sub="Specific skills give better-ranked candidates." icon="briefcase" onClose={onClose}
      foot={<><button class="btn btn-ghost" onClick={onClose}>Cancel</button><Btn busy={busy} class="btn-accent" onClick={() => submit()}><Icon name="send" size={16} /> Publish opening</Btn></>}>
      <form class="grid g2" onSubmit={submit} noValidate>
        {err && !err.field && <div class="span2"><Callout tone="danger" icon="alert">{err.message}</Callout></div>}
        <Field label="Company name" error={fe("company_name")}><input class="input" value={f.company_name} onInput={inp("company_name")} /></Field>
        <Field label="Role title" error={fe("role")}><input class="input" placeholder="Data Analyst Intern" value={f.role} onInput={inp("role")} /></Field>
        <Field label="Required skills" hint="comma separated — used for matching" error={fe("skills")} class="span2">
          <input class="input" placeholder="python, sql, excel, reporting" value={f.skills} onInput={inp("skills")} />
        </Field>
        <Field label="Sector" error={fe("sector")}>{opts && <Choices value={f.sector} options={opts.sector} onChange={(v) => setF({ ...f, sector: v })} />}</Field>
        <Field label="Mode" error={fe("mode")}>{opts && <Choices value={f.mode} options={opts.mode} onChange={(v) => setF({ ...f, mode: v })} />}</Field>
        <Field label="Location" error={fe("location")}><input class="input" placeholder="City, State" value={f.location} onInput={inp("location")} /></Field>
        <div class="grid g3" style={{ "--gap": "12px" }}>
          <Field label="Seats" error={fe("seats")}><input class="input" type="number" min={1} value={f.seats} onInput={inp("seats")} /></Field>
          <Field label="Min CGPA" error={fe("min_gpa")}><input class="input" type="number" min={0} max={10} step="0.1" value={f.min_gpa} onInput={inp("min_gpa")} /></Field>
          <Field label="Stipend ₹" hint="month" error={fe("stipend")}><input class="input" type="number" min={0} placeholder="5000" value={f.stipend} onInput={inp("stipend")} /></Field>
        </div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

// ------------------------------------------------------------------ pipeline of one internship
type Tab = "action" | "offers" | "hired" | "closed";

function InternshipPipeline({ id }: { id: number }) {
  const q = useApi<CompanyInternship>(`/api/company/internships/${id}`);
  const { busy, run } = useAction();
  const [tab, setTab] = useState<Tab>("action");
  const [sched, setSched] = useState<CompanyCandidate | null>(null);
  const [view, setView] = useState<CompanyCandidate | null>(null);
  const [rejecting, setRejecting] = useState<CompanyCandidate | null>(null);
  useTitle(q.data?.internship.role_title ?? "Candidates");

  const groups = useMemo(() => {
    const c = q.data?.candidates ?? [];
    return {
      action: c.filter((x) => ["allocated", "interview_scheduled", "verified"].includes(x.status)),
      offers: c.filter((x) => x.status === "successful"),
      hired: c.filter((x) => x.status === "accepted"),
      closed: c.filter((x) => x.status === "rejected"),
    };
  }, [q.data]);

  const isNew = useArrivals((q.data?.candidates ?? []).map((c) => c.id));
  if (!q.data && q.loading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error!} onRetry={q.reload} />;
  const { internship: it, pending_with_admin } = q.data;
  const base = (c: CompanyCandidate) => `/api/company/internships/${id}/candidates/${c.seeker_user_id}`;
  const verifiedCount = groups.action.filter((c) => c.status === "verified").length;

  async function verify(c: CompanyCandidate) {
    const r = await run(`verify-${c.id}`, () => api(base(c) + "/verify", { body: {} }), `${c.name} verified. You can send the final offer now.`);
    if (r) q.reload();
  }
  async function offer(c: CompanyCandidate) {
    const ok = await confirmBox({ title: `Send final offer to ${c.name}?`, body: "The student will see the offer and can accept it. Students may hold several offers but accept only one.", confirm: "Send offer" });
    if (!ok) return;
    const r = await run(`offer-${c.id}`, () => api(base(c) + "/offer", { body: {} }), `Final offer sent to ${c.name}.`);
    if (r) q.reload();
  }
  async function offerAll() {
    const ok = await confirmBox({ title: `Send offers to ${verifiedCount} verified candidate${verifiedCount === 1 ? "" : "s"}?`, body: "Every verified candidate of this internship receives the final offer.", confirm: "Send all offers" });
    if (!ok) return;
    const r = await run("offer-all", () => api<{ sent: number }>(`/api/company/internships/${id}/send-offers`, { body: {} }), (x) => `Sent ${x.sent} final offer${x.sent === 1 ? "" : "s"}.`);
    if (r) q.reload();
  }

  const list = groups[tab];
  return (
    <>
      <PageHead back={{ href: "/company", label: "All internships" }} eyebrow={it.company_name} title={it.role_title}
        sub={<span class="meta" style={{ marginTop: 4 }}>
          <span><Icon name="pin" size={14} />{it.location}</span><span><Icon name="laptop" size={14} />{cap(it.mode)}</span>
          <span><Icon name="layers" size={14} />{it.sector}</span><span><Icon name="rupee" size={14} />{money(it.stipend)}</span>
          <span><Icon name="users" size={14} />{it.seats} seat{it.seats === 1 ? "" : "s"} unallocated</span><span>Min CGPA {it.min_gpa}</span>
        </span>}
        actions={verifiedCount > 0 ? <Btn class="btn-accent" busy={busy === "offer-all"} onClick={offerAll}><Icon name="send" size={16} /> Send all offers ({verifiedCount})</Btn> : undefined} />
      <div class="card card-tight fade-up" style={{ marginBottom: 16 }}>
        <div class="tags" style={{ alignItems: "center" }}><span class="small muted" style={{ marginRight: 4 }}>Skills wanted:</span>{it.required_skills.split(/[,;]/).map((s) => s.trim()).filter(Boolean).map((s) => <span key={s} class="tag">{s}</span>)}</div>
      </div>
      {pending_with_admin > 0 && <div style={{ marginBottom: 16 }}><Callout tone="pending" icon="hourglass">{pending_with_admin} more applicant{pending_with_admin === 1 ? " is" : "s are"} waiting for the scheme admin's allocation. You will see them here once allocated.</Callout></div>}
      <div class="row between wrap-row" style={{ marginBottom: 14 }}>
        <Seg value={tab} onChange={setTab} options={[
          { v: "action", label: "To process", count: groups.action.length },
          { v: "offers", label: "Offer sent", count: groups.offers.length },
          { v: "hired", label: "Accepted", count: groups.hired.length },
          { v: "closed", label: "Closed", count: groups.closed.length },
        ]} />
        <span class="small muted">Rejecting a candidate frees the seat and the next ranked applicant is allocated at once.</span>
      </div>
      {list.length === 0 ? (
        <div class="card"><Empty icon={tab === "hired" ? "award" : "users"} title={
          tab === "action" ? "No candidates to process" : tab === "offers" ? "No open offers" : tab === "hired" ? "No accepted offers yet" : "Nothing closed"}>
          {tab === "action" ? "Allocated candidates appear here. Schedule an interview, verify them, then send the offer." : null}
        </Empty></div>
      ) : (
        <div class="col" style={{ "--gap": "14px" }}>
          {list.map((c, i) => (
            <CandidateCard key={`${c.id}-${c.status}`} c={c} delay={i} busy={busy} isNew={isNew(c.id)}
              onView={() => setView(c)} onSchedule={() => setSched(c)} onVerify={() => verify(c)} onReject={() => setRejecting(c)} onOffer={() => offer(c)} />
          ))}
        </div>
      )}
      {sched && <ScheduleSheet c={sched} url={base(sched) + "/schedule"} onClose={() => setSched(null)} onDone={() => { setSched(null); q.reload(); }} />}
      {rejecting && <RejectSheet c={rejecting} url={base(rejecting) + "/reject"} onClose={() => setRejecting(null)} onDone={() => { setRejecting(null); q.reload(); }} />}
      {view && <CandidateSheet c={view} onClose={() => setView(null)} />}
    </>
  );
}

function CandidateCard({ c, delay, busy, isNew, onView, onSchedule, onVerify, onReject, onOffer }: {
  isNew?: boolean;
  c: CompanyCandidate; delay: number; busy: string | null;
  onView: () => void; onSchedule: () => void; onVerify: () => void; onReject: () => void; onOffer: () => void;
}) {
  const declined = c.status === "rejected" && c.admin_decision_note === "Declined by the student.";
  const withdrawn = c.status === "rejected" && c.company_verification !== "rejected" && !declined;
  return (
    <div class={isNew ? "card arrive" : `card fade-up d${Math.min(4, delay + 1)}`}>
      <div class="row wrap-row" style={{ "--gap": "14px", alignItems: "flex-start" }}>
        <span class="avatar avatar-lg" data-tone={c.badge.tone}>{initials(c.name)}</span>
        <div class="grow" style={{ minWidth: 220 }}>
          <div class="row wrap-row" style={{ "--gap": "8px" }}>
            <h3 class="h4">{c.name}</h3>
            <StatusChip badge={c.badge} label={declined ? "Declined by student" : withdrawn ? "Withdrawn · accepted another offer" : c.status === "rejected" ? "Rejected by you" : undefined} />
          </div>
          <div class="muted small">{c.degree} {c.branch} · {c.college_name} · CGPA {c.gpa} · age {c.age}</div>
          <div class="tags" style={{ marginTop: 8 }}>{c.skills.split(/[,;]/).map((s) => s.trim()).filter(Boolean).slice(0, 7).map((s) => <span key={s} class="tag">{s}</span>)}</div>
          {c.interview_date && c.status !== "rejected" && (
            <div class="row small" style={{ marginTop: 10, "--gap": "6px", color: "var(--amber-strong)" }}><Icon name="calendar" size={15} /> Interview {when(c.interview_date)}</div>
          )}
          {c.company_feedback && <div class="row small muted" style={{ marginTop: 6, "--gap": "6px" }}><Icon name="mail" size={13} /> {c.company_feedback}</div>}
        </div>
        <div class="col" style={{ alignItems: "center", "--gap": "4px" }}>
          <ScoreRing score={c.match_score} size={56} />
          <span class="tiny muted">match</span>
        </div>
      </div>
      <div class="row wrap-row between" style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--line)", "--gap": "8px" }}>
        <button class="btn btn-ghost btn-sm" onClick={onView}><Icon name="eye" size={15} /> Profile</button>
        <div class="row wrap-row" style={{ "--gap": "8px" }}>
          {(c.status === "allocated" || c.status === "interview_scheduled") && <>
            <button class="btn btn-danger-ghost btn-sm" onClick={onReject}>Reject</button>
            <button class="btn btn-soft btn-sm" onClick={onSchedule}><Icon name="calendar" size={15} /> {c.status === "interview_scheduled" ? "Reschedule" : "Schedule interview"}</button>
            <Btn class="btn-sm" busy={busy === `verify-${c.id}`} onClick={onVerify}><Icon name="shield" size={15} /> Verify</Btn>
          </>}
          {c.status === "verified" && <>
            <button class="btn btn-danger-ghost btn-sm" onClick={onReject}>Reject</button>
            <Btn class="btn-accent btn-sm" busy={busy === `offer-${c.id}`} onClick={onOffer}><Icon name="send" size={15} /> Send final offer</Btn>
          </>}
          {c.status === "successful" && <span class="small muted">Offer sent {ago(c.offer_sent_at)} · waiting for the student</span>}
          {c.status === "accepted" && <span class="chip" data-tone="accepted"><Icon name="award" size={13} /> Joined · accepted {ago(c.updated_at)}</span>}
        </div>
      </div>
    </div>
  );
}

function ScheduleSheet({ c, url, onClose, onDone }: { c: CompanyCandidate; url: string; onClose: () => void; onDone: () => void }) {
  const tomorrow = new Date(Date.now() + 86400000);
  tomorrow.setHours(11, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  const initial = c.interview_date ? c.interview_date.replace(" ", "T")
    : `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T11:00`;
  const [date, setDate] = useState(initial);
  const [note, setNote] = useState(c.status === "interview_scheduled" ? c.company_feedback ?? "" : "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true); setErr(null);
    try {
      await api(url, { body: { interview_date: date, note } });
      toast(`Interview with ${c.name} on ${when(date)}.`);
      onDone();
    } catch (ex) { setErr((ex as Error).message); } finally { setBusy(false); }
  }
  return (
    <Sheet title={`Interview · ${c.name}`} sub="The student sees the date and your note on their tracker." icon="calendar" tone="warn" onClose={onClose}
      foot={<><button class="btn btn-ghost" onClick={onClose}>Cancel</button><Btn busy={busy} onClick={submit}><Icon name="check" size={16} /> Schedule</Btn></>}>
      <div class="col" style={{ "--gap": "14px" }}>
        {err && <Callout tone="danger" icon="alert">{err}</Callout>}
        <Field label="Date and time"><input class="input" type="datetime-local" value={date} onInput={(e) => setDate((e.target as HTMLInputElement).value)} /></Field>
        <Field label="Note for the student" hint="optional"><textarea class="textarea" placeholder="Google Meet link, documents to bring, venue…" value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} /></Field>
      </div>
    </Sheet>
  );
}

function RejectSheet({ c, url, onClose, onDone }: { c: CompanyCandidate; url: string; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      const r = await api<{ reallocated: number; given_to?: string[] }>(url, { body: { note } });
      toast(r.reallocated ? `${c.name} rejected. The seat was re-allocated to ${r.given_to?.join(", ") || "the next ranked applicant"}.` : `${c.name} rejected. No waiting applicant qualified, so the seat is open again for the admin.`);
      showHandoff({ title: "Seat re-allocated", from: c.name, to: r.given_to ?? [] });
      onDone();
    } catch (ex) { toast((ex as Error).message, "error"); } finally { setBusy(false); }
  }
  return (
    <Sheet title={`Reject ${c.name}?`} icon="alert" tone="danger" onClose={onClose}
      foot={<><button class="btn btn-ghost" onClick={onClose}>Cancel</button><Btn busy={busy} class="btn-danger" onClick={submit}>Reject candidate</Btn></>}>
      <div class="col" style={{ "--gap": "14px" }}>
        <p class="small">The seat is released and the next best pending applicant is allocated automatically (dynamic re-allocation). This cannot be undone.</p>
        <Field label="Reason" hint="shown to the student"><textarea class="textarea" placeholder="e.g. Did not attend the interview" value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} /></Field>
      </div>
    </Sheet>
  );
}

function CandidateSheet({ c, onClose }: { c: CompanyCandidate; onClose: () => void }) {
  const opts = useOptions();
  return (
    <Sheet wide title={c.name} sub={`${c.degree} ${c.branch} · ${c.college_name}`} icon="user" onClose={onClose} foot={<button class="btn btn-ghost" onClick={onClose}>Close</button>}>
      <div class="grid g2" style={{ "--gap": "24px" }}>
        <dl class="kv">
          <dt>Email</dt><dd><a href={`mailto:${c.email}`}>{c.email}</a></dd>
          <dt>Phone</dt><dd><a href={`tel:${c.phone}`}>{c.phone}</a></dd>
          <dt>Age</dt><dd>{c.age}</dd>
          <dt>CGPA</dt><dd>{c.gpa}</dd>
          <dt>Exposure</dt><dd>{label(opts?.experience_level, c.experience_level)}</dd>
          <dt>Sector interest</dt><dd>{c.sector_interest}</dd>
          <dt>Prefers</dt><dd>{cap(c.preferred_mode)} · {c.preferred_location}</dd>
        </dl>
        <div class="col" style={{ "--gap": "12px" }}>
          <div class="row" style={{ "--gap": "14px" }}><ScoreRing score={c.match_score} size={72} /><div><b>Match score</b><p class="muted small">Calculated by the allocation engine when the admin allocated this candidate.</p></div></div>
          <div class="tags">{c.skills.split(/[,;]/).map((s) => s.trim()).filter(Boolean).map((s) => <span key={s} class="tag">{s}</span>)}</div>
          {c.admin_decision_note && <Callout icon="shield" tone="pending"><b>Admin note: </b>{c.admin_decision_note}</Callout>}
        </div>
      </div>
      <p class="tiny muted" style={{ marginTop: 18 }}>Inclusion details (category, area, district) are used only by the allocation engine and are not shown to companies.</p>
    </Sheet>
  );
}

