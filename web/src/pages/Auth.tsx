// Log in and sign up. Admin accounts are not created here (tools/create_admin.py).

import { useEffect, useState } from "preact/hooks";
import { Icon } from "../icons.tsx";
import { api, ApiError, cx, homeFor, loadMe, navigate, toast, useMe, useRoute, useTitle } from "../lib.ts";
import { Brand, Btn, Field } from "../ui.tsx";

function AuthSide() {
  return (
    <aside class="auth-side">
      <Brand sub={false} />
      <div class="col" style={{ "--gap": "18px" }}>
        <span class="eyebrow" style={{ color: "#f3b25e" }}>12-month internships · 500 top companies</span>
        <h2 class="display" style={{ fontSize: "2.4rem", color: "#fff", lineHeight: 1.08 }}>One profile.<br />A fair shot at every seat.</h2>
        <p style={{ color: "#b8c4dc", maxWidth: "42ch" }}>
          Students rank the internships they want, companies get candidates ranked by fit, and a stable-matching engine
          fills every seat — with priority for first-time, rural and under-represented candidates.
        </p>
      </div>
      <div class="col" style={{ "--gap": "10px" }}>
        {[
          ["target", "Skill + preference matching, explained line by line"],
          ["scale", "Inclusion priority built into the allocation"],
          ["refresh", "Released seats are re-allocated instantly"],
        ].map(([i, t]) => (
          <div class="row" key={t} style={{ color: "#cdd6e8" }}><span class="ico" style={{ background: "rgb(255 255 255 / .08)", color: "#f3b25e", width: 34, height: 34 }}><Icon name={i} size={17} /></span>{t}</div>
        ))}
      </div>
    </aside>
  );
}

// Someone already logged in is sent to their dashboard. While the form is being sent, submit() picks the page itself.
function useAuthRedirect(sending: boolean) {
  const me = useMe();
  useEffect(() => { if (me && !sending) navigate(homeFor(me.role), true); }, [me]);
}

export function Login() {
  useTitle("Log in");
  const { query } = useRoute();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useAuthRedirect(busy);

  async function submit(e: Event) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const r = await api<{ role: string }>("/api/auth/login", { body: { email, password } });
      await loadMe();
      const next = query.get("next");
      navigate(next && next.startsWith("/") && !next.startsWith("//") ? next : homeFor(r.role), true);
    } catch (ex) {
      setErr((ex as ApiError).message);
    } finally { setBusy(false); }
  }

  return (
    <div class="auth">
      <AuthSide />
      <main class="auth-main">
        <form class="auth-card col fade-up" style={{ "--gap": "18px" }} onSubmit={submit}>
          <div class="lg-hide"><Brand /></div>
          <div>
            <h1 class="display h2">Welcome back</h1>
            <p class="muted">Log in as a student, company or scheme admin.</p>
          </div>
          {err && <div class="callout" data-tone="danger"><Icon name="alert" size={18} /><div>{err}</div></div>}
          <Field label="Email"><input class="input" type="email" autoComplete="email" required value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></Field>
          <Field label="Password"><input class="input" type="password" autoComplete="current-password" required value={password} onInput={(e) => setPassword((e.target as HTMLInputElement).value)} /></Field>
          <Btn busy={busy} class="btn-lg btn-block" type="submit">Log in <Icon name="arrowRight" size={17} /></Btn>
          <p class="muted small center">New here? <a href="/signup" class="strong" style={{ color: "var(--navy)" }}>Create an account</a></p>
        </form>
      </main>
    </div>
  );
}

export function Signup() {
  useTitle("Create account");
  const [role, setRole] = useState<"seeker" | "company">("seeker");
  const [form, setForm] = useState({ email: "", password: "", company_name: "" });
  const [err, setErr] = useState<{ message: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useAuthRedirect(busy);
  const set = (k: keyof typeof form) => (e: Event) => setForm({ ...form, [k]: (e.target as HTMLInputElement).value });

  async function submit(e: Event) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api("/api/auth/signup", { body: { role, ...form } });
      await loadMe();
      toast(role === "seeker" ? "Account created. Let's build your profile." : "Account created. Post your first internship.");
      navigate(role === "seeker" ? "/student/profile" : "/company", true);
    } catch (ex) {
      const a = ex as ApiError;
      setErr({ message: a.message, field: a.field });
    } finally { setBusy(false); }
  }
  const fe = (f: string) => (err?.field === f ? err.message : null);

  return (
    <div class="auth">
      <AuthSide />
      <main class="auth-main">
        <form class="auth-card col fade-up" style={{ "--gap": "18px" }} onSubmit={submit}>
          <div class="lg-hide"><Brand /></div>
          <div>
            <h1 class="display h2">Create your account</h1>
            <p class="muted">It takes a minute. You can complete the details later.</p>
          </div>
          <div class="role-pick">
            {([
              ["seeker", "graduation", "I'm a student", "Find and apply for internships"],
              ["company", "building", "I'm a company", "Post internships, hire interns"],
            ] as const).map(([v, i, t, s]) => (
              <button type="button" key={v} class={cx(role === v && "on")} onClick={() => setRole(v)} aria-pressed={role === v}>
                <span class="ico" data-tone={role === v ? "navy" : "pending"} style={{ width: 34, height: 34 }}><Icon name={i} size={17} /></span>
                <b>{t}</b><span>{s}</span>
              </button>
            ))}
          </div>
          {err && !err.field && <div class="callout" data-tone="danger"><Icon name="alert" size={18} /><div>{err.message}</div></div>}
          {role === "company" && (
            <Field label="Company name" error={fe("company_name")}><input class="input" required value={form.company_name} onInput={set("company_name")} placeholder="e.g. AlphaTech Pvt Ltd" /></Field>
          )}
          <Field label="Email" error={fe("email")}><input class="input" type="email" autoComplete="email" required value={form.email} onInput={set("email")} /></Field>
          <Field label="Password" hint="at least 6 characters" error={fe("password")}><input class="input" type="password" autoComplete="new-password" minLength={6} required value={form.password} onInput={set("password")} /></Field>
          <Btn busy={busy} class="btn-lg btn-block" type="submit">Create account <Icon name="arrowRight" size={17} /></Btn>
          <p class="muted small center">Already registered? <a href="/login" class="strong" style={{ color: "var(--navy)" }}>Log in</a></p>
          <p class="muted tiny center">Scheme admins are added by the platform team and cannot sign up here.</p>
        </form>
      </main>
    </div>
  );
}
