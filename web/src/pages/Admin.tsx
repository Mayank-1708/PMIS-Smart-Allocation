// Scheme admin area: overview + allocation, ranked candidates per internship, model insights.

import { useMemo, useState } from "preact/hooks";
import { flyTo, useCountUp } from "../fx.tsx";
import { showMoment } from "../anim.tsx";
import { Icon } from "../icons.tsx";
import { ago, api, cap, confirmBox, initials, label, money, navigate, pct, useAction, useApi, useOptions, useTitle } from "../lib.ts";
import type { AdminDashboard, AdminInternship, AdminInternshipRow, AdminSeeker, RankedCandidate } from "../types.ts";
import { AppShell, Btn, Callout, Empty, ErrorView, Loading, LogoTile, Meter, PageHead, ScoreRing, Seg, Sheet, Stat, StatusChip } from "../ui.tsx";
import { BreakdownList } from "./Student.tsx";

export function AdminApp({ path }: { path: string }) {
  const m = path.match(/^\/admin\/internships\/(\d+)$/);
  const nav = [
    { href: "/admin", label: "Overview", icon: "home", exact: true },
    { href: "/admin/internships", label: "Internships", icon: "briefcase" },
    { href: "/admin/insights", label: "Model insights", icon: "chart" },
  ];
  let body;
  if (m) body = <AdminInternshipPage id={Number(m[1])} />;
  else if (path === "/admin/internships") body = <AdminHome view="internships" />;
  else if (path === "/admin/insights") body = <Insights />;
  else body = <AdminHome view="overview" />;
  return <AppShell nav={nav} roleLabel="Scheme admin">{body}</AppShell>;
}

// ------------------------------------------------------------------ overview + internships table
function AdminHome({ view }: { view: "overview" | "internships" }) {
  useTitle(view === "overview" ? "Admin" : "Internships");
  const q = useApi<AdminDashboard>("/api/admin/dashboard");
  const { busy, run } = useAction();
  if (!q.data && q.loading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error!} onRetry={q.reload} />;
  const d = q.data;
  const s = d.stats;

  async function allocateAll() {
    const ok = await confirmBox({
      title: "Run allocation for all internships?",
      body: `Modified Gale–Shapley runs over every pending application (${s.pending}) and every open seat (${d.people.open_seats}).\n\nStudents are matched in their preference order; each internship keeps its best-ranked candidates, with inclusion priority while quota targets are unmet. Allocated students appear in the companies' pipelines at once.`,
      confirm: "Run allocation",
    });
    if (!ok) return;
    const r = await run("all", () => api<{ allocated: number; skipped: string[] }>("/api/admin/allocate-all", { body: {} }),
      (x) => x.allocated ? `Allocation complete: ${x.allocated} student${x.allocated === 1 ? "" : "s"} allocated.` : "No allocations were possible — check pending applicants and open seats.");
    if (r) {
      if (r.allocated) showMoment({ name: "allocated", title: "Allocation complete", text: `${r.allocated} student${r.allocated === 1 ? "" : "s"} matched to seats with Gale–Shapley. Companies can see them now.` });
      q.reload();
    }
  }
  const runBtn = <Btn class="btn-accent" busy={busy === "all"} disabled={!s.pending || !d.people.open_seats} onClick={allocateAll}><Icon name="wand" size={17} /> Run allocation for all</Btn>;

  if (view === "internships") {
    return (
      <>
        <PageHead eyebrow="Scheme admin" title="Internships" sub="Open an internship to see its ranked applicants, approve one by one, or allocate with Gale–Shapley." actions={runBtn} />
        <InternshipsTable rows={d.internships} />
      </>
    );
  }

  const funnel = [
    { k: "pending", label: "Pending review", tone: "pending" },
    { k: "allocated", label: "Allocated", tone: "live" },
    { k: "interview_scheduled", label: "Interview", tone: "warn" },
    { k: "verified", label: "Verified", tone: "done" },
    { k: "successful", label: "Offer sent", tone: "success" },
    { k: "accepted", label: "Accepted", tone: "accepted" },
    { k: "rejected", label: "Rejected / closed", tone: "danger" },
  ] as const;
  const maxF = Math.max(1, ...funnel.map((f) => s[f.k]));
  const inc = d.inclusion;
  const share = (n: number) => (inc.live_total ? n / inc.live_total : 0);
  return (
    <>
      <PageHead eyebrow="Scheme admin" title="Allocation overview" sub="Every application in the scheme, from review to accepted offer." actions={runBtn} />
      {s.pending > 0 && d.people.open_seats > 0 && (
        <div style={{ marginBottom: 18 }} class="fade-up"><Callout tone="success" icon="wand"><b>{s.pending} application{s.pending === 1 ? "" : "s"} waiting</b> and {d.people.open_seats} open seat{d.people.open_seats === 1 ? "" : "s"}. Run the allocation, or review internships one by one.</Callout></div>
      )}
      {d.people.reapproval > 0 && (
        <div style={{ marginBottom: 18 }} class="fade-up"><Callout tone="warn" icon="refresh"><b>{d.people.reapproval} internship{d.people.reapproval === 1 ? " has" : "s have"} a released seat</b> that could not be refilled automatically (no eligible pending applicant).</Callout></div>
      )}
      <div class="grid g4" style={{ marginBottom: 18 }}>
        <Stat class="fade-up d1" label="Pending review" value={s.pending} icon="hourglass" tone="pending" sub="applications to allocate" />
        <Stat class="fade-up d2" label="In pipeline" value={s.allocated + s.interview_scheduled + s.verified} icon="route" tone="live" sub="allocated · interview · verified" />
        <Stat class="fade-up d3" label="Offers sent" value={s.successful} icon="send" tone="success" sub="waiting for students" />
        <Stat class="fade-up d4" label="Accepted" value={s.accepted} icon="award" tone="accepted" sub="internships confirmed" />
      </div>
      <div class="grid split" style={{ gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)", "--gap": "18px" }}>
        <div class="card fade-up d1">
          <div class="card-head"><div><h3 class="h4">Application funnel</h3><p class="muted small">Current stage of every application.</p></div></div>
          <div class="funnel">
            {funnel.map((f, i) => (
              <div key={f.k} class="funnel-row" data-tone={f.tone} style={{ "--i": i }}>
                <span class="muted">{f.label}</span>
                <div class="bar"><i style={{ width: `${(s[f.k] / maxF) * 100}%`, "--c": "var(--t)" }} /></div>
                <b class="num" style={{ textAlign: "right" }}>{s[f.k]}</b>
              </div>
            ))}
          </div>
        </div>
        <div class="card fade-up d2">
          <div class="card-head"><div><h3 class="h4">Inclusion in live allocations</h3><p class="muted small">Share of the {inc.live_total} allocated-or-better applications.</p></div></div>
          <div class="row" style={{ "--gap": "20px", alignItems: "center" }}>
            <Donut value={Math.round(share(inc.first_time) * 100)} />
            <div class="col grow" style={{ "--gap": "12px" }}>
              <span class="small"><b>First-time interns</b> <span class="muted">— the scheme's main priority</span></span>
              <Meter label="Rural" value={share(inc.rural)} display={`${inc.rural}`} color="var(--green)" />
              <Meter label="SC / ST / OBC / EWS" value={share(inc.social)} display={`${inc.social}`} color="var(--violet)" />
              <Meter label="Aspirational district" value={share(inc.aspirational)} display={`${inc.aspirational}`} color="var(--blue)" />
            </div>
          </div>
        </div>
      </div>
      <div class="grid g4" style={{ margin: "18px 0" }}>
        <Stat label="Students" value={d.people.students} icon="graduation" sub={`${d.people.profiles} with a complete profile`} />
        <Stat label="Companies" value={d.people.companies} icon="building" tone="live" />
        <Stat label="Internships with seats" value={d.people.open_internships} icon="briefcase" tone="warn" sub={`${d.people.open_seats} seats open`} />
        <Stat label="Rejected / closed" value={s.rejected} icon="x" tone="danger" sub="incl. closed after another acceptance" />
      </div>
      <div class="card-head" style={{ marginTop: 26 }}>
        <div><h3 class="h4">Internships needing attention</h3><p class="muted small">Sorted by pending applications.</p></div>
        <a class="btn btn-ghost btn-sm" href="/admin/internships">All internships <Icon name="arrowRight" size={15} /></a>
      </div>
      <InternshipsTable rows={[...d.internships].sort((a, b) => b.pending_count - a.pending_count).slice(0, 6)} />
    </>
  );
}

function Donut({ value }: { value: number }) {
  const v = useCountUp(value, 1200);
  return <div class="donut" style={{ "--a": v, "--c": "var(--saffron)" }}><b>{Math.round(v)}%</b></div>;
}

function InternshipsTable({ rows }: { rows: AdminInternshipRow[] }) {
  const [qText, setQ] = useState("");
  const [f, setF] = useState<"all" | "pending" | "open" | "filled">("all");
  const list = rows.filter((r) =>
    (f === "all" || (f === "pending" ? r.pending_count > 0 : f === "open" ? r.seats > 0 : r.seats <= 0)) &&
    (!qText || `${r.role_title} ${r.company_name} ${r.location}`.toLowerCase().includes(qText.toLowerCase())));
  if (!rows.length) return <div class="card"><Empty icon="briefcase" title="No internships posted yet">Companies' openings will appear here.</Empty></div>;
  return (
    <div class="card fade-up">
      <div class="row wrap-row between" style={{ marginBottom: 12, "--gap": "12px" }}>
        <div class="search" style={{ minWidth: 240, flex: 1, maxWidth: 380 }}><Icon name="search" size={17} /><input class="input" placeholder="Search internships" value={qText} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
        <Seg value={f} onChange={setF} options={[
          { v: "all", label: "All", count: rows.length },
          { v: "pending", label: "Has pending", count: rows.filter((r) => r.pending_count > 0).length },
          { v: "open", label: "Seats open", count: rows.filter((r) => r.seats > 0).length },
          { v: "filled", label: "Filled", count: rows.filter((r) => r.seats <= 0).length },
        ]} />
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Internship</th><th>Seats left</th><th>Pending</th><th class="sm-hide">Pipeline</th><th class="sm-hide">Accepted</th><th /></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id} class="click" onClick={() => navigate(`/admin/internships/${r.id}`)}>
                <td>
                  <div class="row" style={{ "--gap": "12px" }}>
                    <LogoTile name={r.company_name} size={36} />
                    <div style={{ minWidth: 0 }}>
                      <div class="strong">{r.role_title} {r.status === "reapproval" && r.seats > 0 && <span class="chip" data-tone="warn" style={{ height: 20, marginLeft: 4 }}>seat released</span>}</div>
                      <div class="muted tiny">{r.company_name} · {r.location} · {cap(r.mode)} · {r.sector}</div>
                    </div>
                  </div>
                </td>
                <td class="num">{r.seats > 0 ? <b>{r.seats}</b> : <span class="chip" data-tone="accepted">Filled</span>}</td>
                <td class="num">{r.pending_count > 0 ? <span class="chip" data-tone="success">{r.pending_count}</span> : <span class="muted">0</span>}</td>
                <td class="sm-hide">
                  <div class="row" style={{ "--gap": "4px" }}>
                    {([["allocated_count", "live"], ["interview_count", "warn"], ["verified_count", "done"], ["offer_count", "success"]] as const).map(([k, tone]) => (
                      <span key={k} class="chip" data-tone={tone} style={{ height: 22, padding: "0 8px" }} title={k.replace("_count", "")}>{r[k]}</span>
                    ))}
                  </div>
                </td>
                <td class="num sm-hide">{r.accepted_count}</td>
                <td><Icon name="chevronRight" size={18} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p class="muted small center" style={{ padding: 20 }}>No internships match.</p>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ one internship: ranked candidates
function AdminInternshipPage({ id }: { id: number }) {
  const q = useApi<AdminInternship>(`/api/admin/internships/${id}`);
  const { busy, run } = useAction();
  const [detail, setDetail] = useState<RankedCandidate | null>(null);
  const [seeker, setSeeker] = useState<number | null>(null);
  const [tab, setTab] = useState<"ranked" | "pipeline">("ranked");
  useTitle(q.data?.internship.role_title ?? "Internship");
  if (!q.data && q.loading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error!} onRetry={q.reload} />;
  const d = q.data;
  const it = d.internship;

  async function approve(c: RankedCandidate) {
    const ok = await confirmBox({
      title: `Allocate ${c.name}?`,
      body: `${c.name} will be allocated to ${it.role_title} at ${it.company_name} (${it.seats - 1} seat${it.seats - 1 === 1 ? "" : "s"} left after this).${c.other_live.length ? `\n\nThey already hold ${c.other_live.length} other allocation${c.other_live.length === 1 ? "" : "s"}. That is allowed — they can accept only one offer, and the rest will be released.` : ""}`,
      confirm: "Allocate",
    });
    if (!ok) return;
    const r = await run(`approve-${c.user_id}`, () => api(`/api/admin/internships/${id}/approve`, { body: { seeker_user_id: c.user_id } }), `${c.name} allocated.`);
    if (r) {
      setDetail(null);
      await flyTo(document.getElementById(`cand-${c.user_id}`), document.getElementById("stat-pipeline"));
      q.reload();
    }
  }
  async function bulk() {
    const ok = await confirmBox({
      title: "Allocate this internship with Gale–Shapley?",
      body: `Fills up to ${it.seats} seat${it.seats === 1 ? "" : "s"} from the ${d.ranked.length} eligible pending applicant${d.ranked.length === 1 ? "" : "s"}, using the AI ranking and inclusion priority.`,
      confirm: "Allocate seats",
    });
    if (!ok) return;
    const before = d.ranked.map((c) => c.user_id);
    const r = await run("bulk", () => api<{ allocated: number }>(`/api/admin/internships/${id}/bulk`, { body: {} }),
      (x) => x.allocated ? `${x.allocated} candidate${x.allocated === 1 ? "" : "s"} allocated.` : "No candidates could be allocated (skill similarity too low or no seats).");
    if (r) {
      // fly every allocated candidate card into the pipeline tile, one after another, then show the new state
      const fresh = await api<AdminInternship>(`/api/admin/internships/${id}`).catch(() => null);
      const still = new Set(fresh?.ranked.map((c) => c.user_id) ?? []);
      const gone = before.filter((u) => !still.has(u));
      await Promise.all(gone.map((u, k) => new Promise<void>((res) => setTimeout(() =>
        flyTo(document.getElementById(`cand-${u}`), document.getElementById("stat-pipeline")).then(res), k * 160))));
      if (fresh) q.setData(fresh); else q.reload();
      if (r.allocated) showMoment({ name: "allocated", title: "Seats allocated", text: `${r.allocated} candidate${r.allocated === 1 ? "" : "s"} allocated to ${it.role_title}.` });
    }
  }
  const noSeats = it.seats <= 0;

  return (
    <>
      <PageHead back={{ href: "/admin/internships", label: "All internships" }} eyebrow={it.company_name} title={it.role_title}
        sub={<span class="meta"><span><Icon name="pin" size={14} />{it.location}</span><span><Icon name="laptop" size={14} />{cap(it.mode)}</span><span><Icon name="layers" size={14} />{it.sector}</span><span><Icon name="rupee" size={14} />{money(it.stipend)}</span><span>Min CGPA {it.min_gpa}</span></span>}
        actions={<Btn class="btn-accent" busy={busy === "bulk"} disabled={noSeats || !d.ranked.length} onClick={bulk}><Icon name="wand" size={16} /> Allocate with Gale–Shapley</Btn>} />
      <div class="grid g4" style={{ marginBottom: 18 }}>
        <Stat label="Seats left" value={it.seats} icon="users" tone={noSeats ? "accepted" : "warn"} sub={noSeats ? "all seats allocated" : "to allocate"} />
        <Stat label="Eligible pending" value={d.ranked.length} icon="target" tone="success" sub={d.ineligible.length ? `${d.ineligible.length} not eligible` : "ranked below"} />
        <Stat id="stat-pipeline" label="In pipeline" value={d.live_pipeline_count} icon="route" tone="live" sub="allocated or further" />
        <Stat label="Applications" value={d.total_applications} icon="file" tone="pending" />
      </div>
      <div class="card card-tight" style={{ marginBottom: 16 }}>
        <div class="tags" style={{ alignItems: "center" }}><span class="small muted" style={{ marginRight: 4 }}>Required skills:</span>{it.required_skills.split(/[,;]/).map((s) => s.trim()).filter(Boolean).map((s) => <span key={s} class="tag">{s}</span>)}</div>
      </div>
      <div class="row between wrap-row" style={{ marginBottom: 14 }}>
        <Seg value={tab} onChange={setTab} options={[{ v: "ranked", label: "Ranked applicants", count: d.ranked.length }, { v: "pipeline", label: "Allocated & closed", count: d.pipeline.length }]} />
        {tab === "ranked" && <span class="small muted">Order: AI rank score → match score → student preference → policy priority.</span>}
      </div>

      {tab === "ranked" && (d.ranked.length === 0 ? (
        <div class="card"><Empty icon="users" title="No eligible pending applicants">{d.ineligible.length ? "Some applicants are not eligible under the scheme (see below)." : "New applications will show up here, ranked."}</Empty></div>
      ) : (
        <div class="col" style={{ "--gap": "12px" }}>
          {d.ranked.map((c, i) => (
            <div key={c.user_id} id={`cand-${c.user_id}`} class={`card fade-up d${Math.min(4, i + 1)}`} style={i === 0 ? { borderColor: "var(--saffron-soft)" } : undefined}>
              <div class="row wrap-row" style={{ "--gap": "16px", alignItems: "flex-start" }}>
                <span class="pref-num" style={i === 0 ? { background: "var(--saffron)", color: "#1d1203" } : undefined}>{i + 1}</span>
                <div class="grow" style={{ minWidth: 220 }}>
                  <div class="row wrap-row" style={{ "--gap": "8px" }}>
                    <button class="h4" style={{ background: "none", border: 0, padding: 0, cursor: "pointer", textDecoration: "underline", textDecorationColor: "var(--line-2)", textUnderlineOffset: 3 }} onClick={() => setSeeker(c.user_id)}>{c.name}</button>
                    <span class="chip chip-outline">Student's preference #{c.student_preference_rank}</span>
                    {c.other_live.length > 0 && <span class="chip" data-tone="warn" title={c.other_live.map((o) => `${o.role_title} · ${o.company_name} (${o.badge.label})`).join("\n")}><Icon name="layers" size={12} /> holds {c.other_live.length} other</span>}
                  </div>
                  <div class="tags" style={{ marginTop: 8 }}>{c.skills.split(/[,;]/).map((s) => s.trim()).filter(Boolean).slice(0, 8).map((s) => <span key={s} class="tag">{s}</span>)}</div>
                  <div class="grid g4" style={{ marginTop: 14, "--gap": "14px" }}>
                    <Meter label="AI rank" value={c.ai_rank_score} color="var(--saffron)" />
                    <Meter label="Success (ML)" value={c.success_probability} color="var(--green)" />
                    <Meter label="Semantic fit" value={c.semantic_similarity} />
                    <Meter label="Policy priority" value={c.policy_priority_score} color="var(--violet)" />
                  </div>
                </div>
                <div class="col" style={{ alignItems: "center", "--gap": "4px" }}><ScoreRing score={c.score} size={62} /><span class="tiny muted">match</span></div>
              </div>
              <div class="row wrap-row between" style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)", "--gap": "8px" }}>
                <button class="btn btn-ghost btn-sm" onClick={() => setDetail(c)}><Icon name="chart" size={15} /> Why this rank</button>
                <Btn class="btn-sm" busy={busy === `approve-${c.user_id}`} disabled={noSeats} onClick={() => approve(c)}><Icon name="check" size={15} /> Allocate</Btn>
              </div>
            </div>
          ))}
        </div>
      ))}
      {tab === "ranked" && d.ineligible.length > 0 && (
        <div class="card card-flat" style={{ marginTop: 16 }}>
          <h3 class="h4" style={{ marginBottom: 8 }}>Not eligible ({d.ineligible.length})</h3>
          <div class="list">{d.ineligible.map((x) => (
            <div key={x.seeker_user_id} class="list-row">
              <span class="avatar" data-tone="danger">{initials(x.name)}</span>
              <div class="grow"><button class="strong" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => setSeeker(x.seeker_user_id)}>{x.name}</button><div class="muted small">{x.notes.join(" ")}</div></div>
            </div>
          ))}</div>
        </div>
      )}
      {tab === "pipeline" && (d.pipeline.length === 0 ? (
        <div class="card"><Empty icon="route" title="Nobody allocated yet" /></div>
      ) : (
        <div class="card">
          <div class="list">
            {d.pipeline.map((p) => (
              <div key={p.seeker_user_id} class="list-row">
                <span class="avatar" data-tone={p.badge.tone}>{initials(p.name)}</span>
                <div class="grow">
                  <button class="strong" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => setSeeker(p.seeker_user_id)}>{p.name}</button>
                  <div class="muted tiny">{p.admin_decision_note || p.company_feedback || ""} · {ago(p.updated_at)}{p.allocation_batch ? ` · batch ${p.allocation_batch}` : ""}</div>
                </div>
                <span class="num small muted sm-hide">{Math.round(p.match_score)}%</span>
                <StatusChip badge={p.badge} />
              </div>
            ))}
          </div>
        </div>
      ))}
      {detail && (
        <Sheet wide title={`Why ${detail.name} ranks here`} sub={`${it.role_title} · ${it.company_name}`} icon="chart" onClose={() => setDetail(null)}
          foot={<><button class="btn btn-ghost" onClick={() => setDetail(null)}>Close</button><Btn busy={busy === `approve-${detail.user_id}`} disabled={noSeats} onClick={() => approve(detail)}>Allocate</Btn></>}>
          <div class="row wrap-row" style={{ "--gap": "18px", marginBottom: 18 }}>
            <ScoreRing score={detail.score} size={80} />
            <div class="grid g3 grow" style={{ "--gap": "14px" }}>
              <Meter label="AI rank score" value={detail.ai_rank_score} color="var(--saffron)" />
              <Meter label="Offer acceptance" value={detail.offer_acceptance_probability} color="var(--blue)" />
              <Meter label="Opportunity gap" value={detail.opportunity_gap_score} color="var(--violet)" />
            </div>
          </div>
          {detail.other_live.length > 0 && <div style={{ marginBottom: 16 }}><Callout tone="warn" icon="layers"><b>Already holds: </b>{detail.other_live.map((o) => `${o.role_title} at ${o.company_name} (${o.badge.label})`).join("; ")}. They can accept only one offer.</Callout></div>}
          <BreakdownList breakdown={detail.breakdown} />
          <div class="divider" />
          <span class="eyebrow">Explanation</span>
          <ul class="small" style={{ margin: "8px 0 0", paddingLeft: 20, display: "grid", gap: 4 }}>{detail.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
        </Sheet>
      )}
      {seeker !== null && <SeekerSheet id={seeker} internshipId={id} onClose={() => setSeeker(null)} />}
    </>
  );
}

function SeekerSheet({ id, internshipId, onClose }: { id: number; internshipId: number; onClose: () => void }) {
  const q = useApi<AdminSeeker>(`/api/admin/seekers/${id}?internship=${internshipId}`);
  const o = useOptions();
  const p = q.data?.profile;
  return (
    <Sheet wide title={p?.name ?? "Student"} sub={p ? `${p.degree} ${p.branch} · ${p.college_name}` : ""} icon="user" onClose={onClose} foot={<button class="btn btn-ghost" onClick={onClose}>Close</button>}>
      {!q.data ? (q.error ? <Callout tone="danger" icon="alert">{q.error.message}</Callout> : <div class="skel" style={{ height: 200 }} />) : (
        <>
          {!q.data.eligibility.eligible && <div style={{ marginBottom: 14 }}><Callout tone="danger" icon="alert"><b>Not eligible: </b>{q.data.eligibility.notes.join(" ")}</Callout></div>}
          <div class="grid g2" style={{ "--gap": "26px" }}>
            <dl class="kv">
              <dt>Email</dt><dd>{p!.email}</dd><dt>Phone</dt><dd>{p!.phone}</dd><dt>Age</dt><dd>{p!.age}</dd>
              <dt>10th / 12th</dt><dd>{p!.marks10}% / {p!.marks12}%</dd><dt>CGPA</dt><dd>{p!.gpa}</dd>
              <dt>Qualification</dt><dd>{label(o?.qualification, p!.qualification)} · {p!.college_type}</dd>
              <dt>Exposure</dt><dd>{label(o?.experience_level, p!.experience_level)}</dd>
              <dt>Prefers</dt><dd>{p!.sector_interest} · {cap(p!.preferred_mode)} · {p!.preferred_location}</dd>
            </dl>
            <dl class="kv">
              <dt>Category</dt><dd>{p!.caste_category}</dd><dt>Area</dt><dd>{cap(p!.rural_urban)}</dd>
              <dt>Aspirational district</dt><dd>{cap(p!.aspirational_district)}</dd><dt>First internship</dt><dd>{cap(p!.first_time_intern)}</dd>
              <dt>Family income</dt><dd>{p!.income_bracket}</dd><dt>PwD</dt><dd>{cap(p!.pwd)}</dd><dt>LOR</dt><dd>{cap(p!.lor_available)}</dd>
              <dt>Employed full-time</dt><dd>{cap(p!.employed_fulltime)}</dd>
            </dl>
          </div>
          <div class="tags" style={{ marginTop: 16 }}>{p!.skills.split(/[,;]/).map((s) => s.trim()).filter(Boolean).map((s) => <span key={s} class="tag">{s}</span>)}</div>
          <div class="divider" />
          <h4 class="h4" style={{ marginBottom: 8 }}>Applications (in the student's preference order)</h4>
          <div class="list">
            {q.data.applications.map((a) => (
              <div key={a.internship_id} class="list-row" style={a.current ? { background: "var(--saffron-soft)", borderRadius: 12, paddingInline: 10 } : undefined}>
                <span class="pref-num" style={{ width: 28, height: 28, fontSize: ".8rem" }}>{a.student_preference_rank}</span>
                <div class="grow"><div class="strong small">{a.role_title}</div><div class="muted tiny">{a.company_name} · match {Math.round(a.match_score)}%</div></div>
                <StatusChip badge={a.badge} />
              </div>
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}

// ------------------------------------------------------------------ model insights
function Insights() {
  useTitle("Model insights");
  const q = useApi<AdminDashboard>("/api/admin/dashboard");
  const [chart, setChart] = useState<string | null>(null);
  const r = q.data?.research;
  const imp = useMemo(() => {
    const rows = r?.feature_importance ?? [];
    const key = rows[0] ? Object.keys(rows[0]).find((k) => /importance|value|shap/i.test(k)) : undefined;
    const name = rows[0] ? Object.keys(rows[0]).find((k) => /feature|name/i.test(k)) : undefined;
    const vals = rows.map((x) => ({ n: name ? x[name] : Object.values(x)[0], v: Number(key ? x[key] : Object.values(x)[1]) || 0 }));
    const max = Math.max(1e-9, ...vals.map((x) => Math.abs(x.v)));
    return vals.map((x) => ({ ...x, w: Math.abs(x.v) / max }));
  }, [r]);
  if (!q.data && q.loading) return <Loading />;
  if (!q.data || !r) return <ErrorView error={q.error!} onRetry={q.reload} />;
  const sm = r.summary;
  const num = (v?: string) => (v === undefined || v === "" ? "—" : isNaN(Number(v)) ? v : Number(v) % 1 ? Number(v).toFixed(3) : v);
  const cols = r.model_comparison[0] ? ["target", ...Object.keys(r.model_comparison[0]).slice(0, 7)] : [];
  return (
    <>
      <PageHead eyebrow="Scheme admin" title="Model insights" sub="The offline research pipeline that trained the predictors used in ranking." />
      {Object.keys(sm).length === 0 ? <div class="card"><Empty icon="chart" title="No research outputs found" /></div> : (
        <div class="grid g4" style={{ marginBottom: 18 }}>
          <Stat label="Selected ML model" value={<span style={{ fontSize: "1.3rem" }}>{sm.selected_ml_model ?? "—"}</span>} icon="layers" tone="navy" />
          <Stat label="Ranker" value={<span style={{ fontSize: "1.3rem" }}>{sm.selected_ranker ?? "—"}</span>} icon="list" tone="live" />
          <Stat label="NDCG@10" value={num(sm["NDCG@10"])} icon="target" tone="success" sub={`MRR ${num(sm.MRR)}`} />
          <Stat label="Recovered seats" value={num(sm.recovered_seats)} icon="refresh" tone="accepted" sub="by dynamic re-allocation" />
        </div>
      )}
      <div class="grid split" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", "--gap": "18px" }}>
        <div class="card">
          <h3 class="h4" style={{ marginBottom: 14 }}>Most important features</h3>
          <div class="col" style={{ "--gap": "10px" }}>
            {imp.map((x) => (
              <div key={x.n} class="meter">
                <span class="small">{String(x.n).replace(/_/g, " ")}</span><span class="small num muted">{x.v.toFixed(3)}</span>
                <div class="bar"><i style={{ width: `${Math.max(3, x.w * 100)}%`, "--c": "var(--saffron)" }} /></div>
              </div>
            ))}
            {!imp.length && <p class="muted small">No feature importance file.</p>}
          </div>
        </div>
        <div class="card">
          <h3 class="h4" style={{ marginBottom: 14 }}>Charts</h3>
          <div class="grid g2" style={{ "--gap": "10px" }}>
            {r.charts.map((c) => (
              <button key={c} onClick={() => setChart(c)} style={{ border: 0, background: "none", padding: 0, cursor: "zoom-in", textAlign: "left" }}>
                <img class="chart-img" src={`/api/admin/charts/${c}`} alt={c} loading="lazy" style={{ height: 130, objectFit: "contain" }} />
                <span class="tiny muted">{c.replace(/\.svg$/, "").replace(/_/g, " ")}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      {r.model_comparison.length > 0 && (
        <div class="card" style={{ marginTop: 18 }}>
          <h3 class="h4" style={{ marginBottom: 10 }}>Model comparison</h3>
          <div class="table-wrap"><table class="table">
            <thead><tr>{cols.map((c) => <th key={c}>{c === "target" ? "predicts" : c === "name" ? "model" : c.replace(/_/g, " ")}</th>)}</tr></thead>
            <tbody>{r.model_comparison.map((row, i) => (
              <tr key={i}>{cols.map((c) => <td key={c} class="num">{c === "target" ? cap(row[c].replace(/_/g, " ")) : num(row[c])}</td>)}</tr>
            ))}</tbody>
          </table></div>
        </div>
      )}
      {chart && <Sheet wide title={chart.replace(/\.svg$/, "").replace(/_/g, " ")} icon="chart" onClose={() => setChart(null)}><img src={`/api/admin/charts/${chart}`} alt={chart} style={{ width: "100%" }} /></Sheet>}
      <p class="tiny muted" style={{ marginTop: 14 }}>Figures come from the research outputs that were generated offline ({pct(Number(sm.completion_label_rate || 0), 1)} completion label rate).</p>
    </>
  );
}
