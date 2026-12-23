// API client, tiny router, session store, toasts/confirm stores and formatting helpers.

import { useEffect, useRef, useState } from "preact/hooks";
import type { Me, Options } from "./types.ts";
import { withTransition } from "./fx.tsx";

// ------------------------------------------------------------------ API
export class ApiError extends Error {
  status: number; field?: string;
  constructor(status: number, message: string, field?: string) { super(message); this.status = status; this.field = field; }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers: opts.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check that it is running and try again.");
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/api/auth/")) { setMe(null); navigate(`/login?next=${encodeURIComponent(location.pathname)}`, true); }
    throw new ApiError(res.status, data?.error ?? "Something went wrong. Please try again.", data?.field);
  }
  return data as T;
}

/** Load data and reload on demand; keeps the last data on screen while reloading. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [stamp, setStamp] = useState(0);
  const seq = useRef(0);
  useEffect(() => {
    if (!path) { setLoading(false); return; }
    const my = ++seq.current;
    setLoading(true);
    api<T>(path)
      .then((d) => { if (my === seq.current) { setData(d); setError(null); } })
      .catch((e: ApiError) => { if (my === seq.current) setError(e); })
      .finally(() => { if (my === seq.current) setLoading(false); });
  }, [path, stamp]);
  return { data, error, loading, reload: () => setStamp((s) => s + 1), setData };
}

// ------------------------------------------------------------------ tiny store
function store<T>(initial: T) {
  let value = initial;
  const subs = new Set<(v: T) => void>();
  return {
    get: () => value,
    set: (v: T) => { value = v; subs.forEach((f) => f(v)); },
    use(): T {
      const [v, set] = useState(value);
      useEffect(() => { subs.add(set); set(value); return () => { subs.delete(set); }; }, []);
      return v;
    },
  };
}

// ------------------------------------------------------------------ session
const meStore = store<Me | null | undefined>(undefined); // undefined = not loaded yet
export const useMe = meStore.use;
export const getMe = meStore.get;
export function setMe(me: Me | null) { meStore.set(me); }
export async function loadMe() {
  try { const r = await api<{ user: Me | null }>("/api/me"); setMe(r.user); } catch { setMe(null); }
}
export async function logout() {
  try { await api("/api/auth/logout", { body: {} }); } catch { /* ignore */ }
  setMe(null);
  navigate("/");
  toast("You are logged out.");
}
export function homeFor(role: string) {
  return role === "seeker" ? "/student" : role === "company" ? "/company" : "/admin";
}

let optionsCache: Promise<Options> | null = null;
export function useOptions(): Options | null {
  const [o, set] = useState<Options | null>(null);
  useEffect(() => {
    optionsCache ??= api<Options>("/api/options");
    optionsCache.then(set).catch(() => { optionsCache = null; });
  }, []);
  return o;
}

// ------------------------------------------------------------------ router
const listeners = new Set<() => void>();
/** Scroll to the element of a "#section" link; retries briefly while the page renders. */
function scrollToHash(hash: string, tries = 20) {
  const el = document.getElementById(decodeURIComponent(hash.slice(1)));
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  else if (tries > 0) setTimeout(() => scrollToHash(hash, tries - 1), 50);
}

export function navigate(to: string, replace = false) {
  const [pathPart, hashPart] = to.split("#");
  const hash = hashPart !== undefined ? `#${hashPart}` : "";
  if (hash && (pathPart || "/") === location.pathname + location.search) {
    // same page, only a section link: scroll there, keep the router as it is
    history.replaceState(null, "", to);
    scrollToHash(hash);
    return;
  }
  if (to === location.pathname + location.search) return;
  if (replace) history.replaceState(null, "", to); else history.pushState(null, "", to);
  withTransition(() => {
    listeners.forEach((l) => l());
    if (hash) scrollToHash(hash);
    else if (!replace) window.scrollTo({ top: 0 });
  });
}
window.addEventListener("popstate", () => withTransition(() => listeners.forEach((l) => l())));
export function useRoute(): { path: string; query: URLSearchParams } {
  const [, set] = useState(0);
  useEffect(() => { const l = () => set((x) => x + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return { path: location.pathname.replace(/\/+$/, "") || "/", query: new URLSearchParams(location.search) };
}
/** Plain <a href="/..."> links route inside the app. */
export function onLink(e: MouseEvent) {
  const a = (e.target as HTMLElement).closest("a");
  if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  const href = a.getAttribute("href");
  if (!href || !href.startsWith("/") || href.startsWith("//") || href.startsWith("/api/")) return;
  e.preventDefault();
  navigate(href);
}

// ------------------------------------------------------------------ toasts + confirm
export type Toast = { id: number; text: string; tone: "ok" | "error" | "info" };
const toastStore = store<Toast[]>([]);
export const useToasts = toastStore.use;
let toastId = 0;
export function toast(text: string, tone: Toast["tone"] = "ok") {
  const t = { id: ++toastId, text, tone };
  toastStore.set([...toastStore.get(), t].slice(-4));
  setTimeout(() => toastStore.set(toastStore.get().filter((x) => x.id !== t.id)), tone === "error" ? 6500 : 4200);
}
export function dismissToast(id: number) { toastStore.set(toastStore.get().filter((x) => x.id !== id)); }

export type ConfirmReq = { title: string; body: string; confirm: string; danger?: boolean; resolve: (ok: boolean) => void };
const confirmStore = store<ConfirmReq | null>(null);
export const useConfirmReq = confirmStore.use;
export function confirmBox(o: Omit<ConfirmReq, "resolve">): Promise<boolean> {
  return new Promise((resolve) => confirmStore.set({ ...o, resolve: (ok) => { confirmStore.set(null); resolve(ok); } }));
}

/** Run an action with a busy flag and a toast for errors. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  async function run<T>(key: string, fn: () => Promise<T>, ok?: string | ((r: T) => string)): Promise<T | undefined> {
    setBusy(key);
    try {
      const r = await fn();
      if (ok) toast(typeof ok === "function" ? ok(r) : ok);
      return r;
    } catch (e) {
      toast((e as Error).message, "error");
      return undefined;
    } finally { setBusy(null); }
  }
  return { busy, run };
}

// ------------------------------------------------------------------ helpers
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export const pct = (v: number | null | undefined, d = 0) => `${((v ?? 0) * 100).toFixed(d)}%`;
export const cap = (s: string | null | undefined) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
export function money(v: string | number | null | undefined) {
  const n = Number(v);
  if (v === null || v === undefined || v === "" || !isFinite(n)) return "Not stated";
  return `₹${n.toLocaleString("en-IN")}/month`;
}
export function when(v: string | null | undefined) {
  if (!v) return "";
  const d = new Date(v.replace(" ", "T"));
  if (isNaN(d.getTime())) return v;
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}
export function ago(v: string | null | undefined) {
  if (!v) return "";
  const d = new Date(v.replace(" ", "T"));
  if (isNaN(d.getTime())) return v;
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
export function initials(name: string | null | undefined) {
  const p = (name || "?").trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "?";
}
export function label(options: [string, string][] | undefined, value: string | null | undefined) {
  return options?.find(([v]) => v === value)?.[1] ?? cap(value ?? "");
}
export function useTitle(t: string) {
  useEffect(() => { document.title = t ? `${t} · PMIS Smart Allocation` : "PMIS Smart Allocation"; }, [t]);
}
