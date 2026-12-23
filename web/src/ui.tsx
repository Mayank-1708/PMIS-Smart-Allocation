// Shared building blocks: top bar, app shell, sheet, confirm, toasts, fields, chips, score ring, stats.

import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useCountUp } from "./fx.tsx";
import { Lottie } from "./anim.tsx";
import { BrandMark, Icon } from "./icons.tsx";
import { cx, dismissToast, initials, logout, useConfirmReq, useMe, useRoute, useToasts } from "./lib.ts";
import type { Badge } from "./types.ts";

// ------------------------------------------------------------------ brand + public chrome
export function Brand({ sub = true }: { sub?: boolean }) {
  return (
    <a href="/" class="brand">
      <BrandMark />
      <span>PMIS Smart Allocation{sub && <small>Fair internship matching</small>}</span>
    </a>
  );
}

export function PublicTopbar() {
  const me = useMe();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 6);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return (
    <header class={cx("topbar", scrolled && "scrolled")}>
      <div class="wrap topbar-in">
        <Brand />
        <nav class="nav-links">
          <a href="/#how" class="sm-hide">How it works</a>
          <a href="/#fairness" class="sm-hide">Fairness</a>
          {me ? (
            <a href={me.role === "seeker" ? "/student" : me.role === "company" ? "/company" : "/admin"} class="btn btn-sm">
              Open dashboard <Icon name="arrowRight" size={15} />
            </a>
          ) : (
            <>
              <a href="/login">Log in</a>
              <a href="/signup" class="btn btn-sm">Get started</a>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer class="footer">
      <div class="wrap row between wrap-row" style={{ "--gap": "16px" }}>
        <div class="row"><BrandMark size={28} /><span><b style={{ color: "var(--ink)" }}>PMIS Smart Allocation</b> · academic project, not the official PM Internship portal</span></div>
        <div class="row" style={{ "--gap": "18px" }}><a href="/#how">How it works</a><a href="/login">Log in</a><a href="/signup">Sign up</a></div>
      </div>
    </footer>
  );
}

// ------------------------------------------------------------------ app shell (sidebar + mobile bar)
export type NavItem = { href: string; label: string; icon: string; badge?: number; exact?: boolean };

export function AppShell({ nav, children, roleLabel }: { nav: NavItem[]; children: ComponentChildren; roleLabel: string }) {
  const me = useMe();
  const { path } = useRoute();
  const isActive = (n: NavItem) => (n.exact ? path === n.href : path === n.href || path.startsWith(n.href + "/"));
  const who = me?.name || me?.email || "";
  return (
    <div class="shell">
      <aside class="side">
        <Brand />
        <div class="side-label">{roleLabel}</div>
        {nav.map((n) => (
          <a key={n.href} href={n.href} class={cx("side-link", isActive(n) && "active")}>
            <Icon name={n.icon} size={18} /> {n.label}
            {!!n.badge && <span class="badge-n">{n.badge}</span>}
          </a>
        ))}
        <div class="side-foot">
          <span class="avatar" data-tone="success">{initials(who)}</span>
          <div class="who"><b>{who}</b><span>{me?.email}</span></div>
          <button class="icon-btn" title="Log out" aria-label="Log out" onClick={logout}><Icon name="logout" size={18} /></button>
        </div>
      </aside>
      <main class="main">
        <div class="mobile-top">
          <Brand sub={false} />
          <button class="icon-btn" aria-label="Log out" onClick={logout}><Icon name="logout" size={19} /></button>
        </div>
        {children}
      </main>
      <nav class="mobile-bar">
        {nav.map((n) => (
          <a key={n.href} href={n.href} class={cx(isActive(n) && "active")}>
            <Icon name={n.icon} size={19} /> {n.label.split(" ")[0]}
          </a>
        ))}
      </nav>
    </div>
  );
}

export function PageHead({ eyebrow, title, sub, back, actions }: {
  eyebrow?: string; title: ComponentChildren; sub?: ComponentChildren; back?: { href: string; label: string }; actions?: ComponentChildren;
}) {
  return (
    <div class="page-head fade-up">
      <div class="col" style={{ "--gap": "6px", minWidth: 0 }}>
        {back && <a class="back" href={back.href}><Icon name="arrowLeft" size={15} /> {back.label}</a>}
        {eyebrow && <span class="eyebrow">{eyebrow}</span>}
        <h1 class="display h2">{title}</h1>
        {sub && <p class="muted" style={{ maxWidth: "66ch" }}>{sub}</p>}
      </div>
      {actions && <div class="row wrap-row">{actions}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ buttons
export function Btn({ busy, children, class: cls, ...rest }: { busy?: boolean; class?: string; children: ComponentChildren } & Record<string, any>) {
  return (
    <button class={cx("btn", cls, busy && "is-busy")} disabled={busy || rest.disabled} {...rest}>
      {busy && <span class="spinner" />}
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ sheet / modal
export function Sheet({ title, sub, onClose, children, foot, wide, icon, tone }: {
  title: ComponentChildren; sub?: ComponentChildren; onClose: () => void; children: ComponentChildren; foot?: ComponentChildren;
  wide?: boolean; icon?: string; tone?: string;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, []);
  return (
    <div class="backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class={cx("sheet", wide && "sheet-wide")} role="dialog" aria-modal="true">
        <div class="sheet-head">
          {icon && <span class="ico" data-tone={tone ?? "navy"}><Icon name={icon} size={19} /></span>}
          <div class="grow">
            <h3 class="display h3">{title}</h3>
            {sub && <p class="muted small">{sub}</p>}
          </div>
          <button class="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        <div class="sheet-body">{children}</div>
        {foot && <div class="sheet-foot">{foot}</div>}
      </div>
    </div>
  );
}

export function ConfirmHost() {
  const req = useConfirmReq();
  if (!req) return null;
  return (
    <Sheet
      title={req.title}
      icon={req.danger ? "alert" : "checkCircle"}
      tone={req.danger ? "danger" : "navy"}
      onClose={() => req.resolve(false)}
      foot={<>
        <button class="btn btn-ghost" onClick={() => req.resolve(false)}>Cancel</button>
        <button class={cx("btn", req.danger ? "btn-danger" : "")} onClick={() => req.resolve(true)} autoFocus>{req.confirm}</button>
      </>}
    >
      <p style={{ whiteSpace: "pre-line" }} class="small">{req.body}</p>
    </Sheet>
  );
}

export function Toasts() {
  const list = useToasts();
  return (
    <div class="toasts" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} class={cx("toast", t.tone)}>
          <span class="ti"><Icon name={t.tone === "error" ? "x" : t.tone === "info" ? "info" : "check"} size={13} stroke={3} /></span>
          <span>{t.text}</span>
          <button onClick={() => dismissToast(t.id)} aria-label="Dismiss"><Icon name="x" size={15} /></button>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ form fields
export function Field({ label, hint, error, children, class: cls }: { label: string; hint?: string; error?: string | null; children: ComponentChildren; class?: string }) {
  return (
    <label class={cx("field", error && "has-error", cls)}>
      <span>{label} {hint && <span class="hint">· {hint}</span>}</span>
      {children}
      {error && <span class="err">{error}</span>}
    </label>
  );
}

export function Select({ value, options, onChange, placeholder, ...rest }: {
  value: string; options: [string, string][]; onChange: (v: string) => void; placeholder?: string;
} & Record<string, any>) {
  return (
    <select class="select" value={value} onChange={(e) => onChange((e.target as HTMLSelectElement).value)} {...rest}>
      {placeholder !== undefined && <option value="" disabled>{placeholder}</option>}
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

export function Choices({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div class="choice-row" role="radiogroup">
      {options.map(([v, l]) => (
        <button type="button" key={v} role="radio" aria-checked={value === v} class={cx("choice", value === v && "on")} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string; count?: number }[]; onChange: (v: T) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const on = ref.current?.querySelector<HTMLElement>("button.on");
    if (on) setPill({ x: on.offsetLeft, w: on.offsetWidth });
  }, [value, options.map((o) => `${o.label}${o.count}`).join("|")]);
  return (
    <div class={cx("seg", pill && "has-pill")} role="tablist" ref={ref}>
      {pill && <span class="seg-pill" style={{ width: pill.w, transform: `translateX(${pill.x}px)` }} />}
      {options.map((o) => (
        <button key={o.v} role="tab" aria-selected={value === o.v} class={cx(value === o.v && "on")} onClick={() => onChange(o.v)}>
          {o.label}{o.count !== undefined && <span class="count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ display bits
export function StatusChip({ badge, label }: { badge: Badge; label?: string }) {
  return <span class="chip" data-tone={badge.tone}><span class="dot" />{label ?? badge.label}</span>;
}

export function ScoreRing({ score, size = 64, thickness }: { score: number; size?: number; thickness?: number }) {
  const s = Math.max(0, Math.min(100, score));
  const shown = useCountUp(s, 1100);
  const c = s >= 75 ? "var(--green)" : s >= 55 ? "var(--saffron)" : "var(--slate)";
  return (
    <div class="ring" style={{ "--p": shown, "--c": c, "--sz": `${size}px`, "--th": `${thickness ?? Math.max(4, size / 11)}px` }} title={`${s.toFixed(1)} / 100 match`}>
      <b>{Math.round(shown)}<small>%</small></b>
    </div>
  );
}

export function Meter({ label, value, display, color }: { label: string; value: number; display?: string; color?: string }) {
  return (
    <div class="meter">
      <span class="small muted">{label}</span>
      <span class="small strong num">{display ?? `${Math.round(value * 100)}%`}</span>
      <div class="bar"><i style={{ width: `${Math.max(2, Math.min(100, value * 100))}%`, "--c": color ?? "var(--navy)" }} /></div>
    </div>
  );
}

export function Stat({ label, value, sub, icon, tone = "navy", class: cls, id }: { label: string; value: ComponentChildren; sub?: string; icon: string; tone?: string; class?: string; id?: string }) {
  return (
    <div class={cx("card stat", cls)} data-tone={tone} id={id}>
      <div class="k"><span class="ico" style={{ width: 30, height: 30, borderRadius: 9 }}><Icon name={icon} size={15} /></span>{label}</div>
      <div class="v">{typeof value === "number" ? <StatNumber value={value} /> : value}</div>
      {sub && <div class="s">{sub}</div>}
    </div>
  );
}

function StatNumber({ value }: { value: number }) {
  return <>{Math.round(useCountUp(value))}</>;
}

const TILE_COLORS = ["#1d2f5c", "#1f7a55", "#a95d06", "#6b55c9", "#2f6fd1", "#8f2617", "#0e6e7a", "#5b6782"];
export function LogoTile({ name, size = 46 }: { name: string; size?: number }) {
  let h = 0;
  for (const ch of name || "?") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return <span class="logo-tile" style={{ background: TILE_COLORS[h % TILE_COLORS.length], width: size, height: size, borderRadius: size * 0.3 }}>{initials(name)}</span>;
}

export function Empty({ icon, title, children, action, tone = "navy" }: { icon: string; title: string; children?: ComponentChildren; action?: ComponentChildren; tone?: string }) {
  return (
    <div class="empty fade-up">
      {tone === "danger"
        ? <span class="ico" data-tone={tone}><Icon name={icon} size={24} /></span>
        : <Lottie name="empty" size={120} loop class="empty-art" fallback={<span class="ico" data-tone={tone}><Icon name={icon} size={24} /></span>} />}
      <h3 class="h4">{title}</h3>
      {children && <p class="muted small" style={{ maxWidth: 420, margin: "6px auto 0" }}>{children}</p>}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div class="col" style={{ "--gap": "14px" }}>
      <div class="row" style={{ "--gap": "12px" }}><Lottie name="loader" size={56} loop /><span class="muted small">Loading…</span></div>
      <div class="skel" style={{ height: 34, width: "40%" }} />
      <div class="grid g4">{[0, 1, 2, 3].map((i) => <div key={i} class="skel" style={{ height: 104 }} />)}</div>
      {Array.from({ length: rows }, (_, i) => <div key={i} class="skel" style={{ height: 120 }} />)}
    </div>
  );
}

export function ErrorView({ error, onRetry }: { error: { message: string; status?: number }; onRetry?: () => void }) {
  return (
    <div class="card">
      <Empty icon="alert" tone="danger" title={error.status === 404 ? "Not found" : "Could not load this page"} action={onRetry && <button class="btn btn-ghost" onClick={onRetry}><Icon name="refresh" size={16} /> Try again</button>}>
        {error.message}
      </Empty>
    </div>
  );
}

export function Callout({ tone = "navy", icon = "info", children }: { tone?: string; icon?: string; children: ComponentChildren }) {
  return <div class="callout" data-tone={tone}><Icon name={icon} size={18} /><div>{children}</div></div>;
}
