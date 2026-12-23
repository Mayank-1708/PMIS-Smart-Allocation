import { options, render } from "preact";
import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";

// Preact 11 no longer adds "px" to plain numbers in inline styles ({ height: 8 }); add it back.
const UNITLESS = /^(opacity|zIndex|flex|flexGrow|flexShrink|fontWeight|lineHeight|order|zoom|gridRow|gridColumn|animationIterationCount|--.*)$/;
const prevVnode = options.vnode;
options.vnode = (vnode) => {
  const props = vnode.props as { style?: unknown };
  if (props && props.style && typeof props.style === "object") {
    const st = props.style as Record<string, unknown>;
    for (const k in st) if (typeof st[k] === "number" && !UNITLESS.test(k)) st[k] = `${st[k]}px`;
  }
  prevVnode?.(vnode);
};

import { homeFor, loadMe, navigate, onLink, useMe, useRoute } from "./lib.ts";
import { ConfirmHost, ErrorView, Toasts } from "./ui.tsx";
import { HandoffHost, startReveal, startRipple } from "./fx.tsx";
import { MomentHost } from "./anim.tsx";
import type { Role } from "./types.ts";
import { Home } from "./pages/Home.tsx";
import { Login, Signup } from "./pages/Auth.tsx";
import { StudentApp } from "./pages/Student.tsx";
import { CompanyApp } from "./pages/Company.tsx";
import { AdminApp } from "./pages/Admin.tsx";

function Guard({ role, children }: { role: Role; children: ComponentChildren }) {
  const me = useMe();
  useEffect(() => {
    if (me === null) navigate(`/login?next=${encodeURIComponent(location.pathname)}`, true);
    else if (me && me.role !== role) navigate(homeFor(me.role), true);
  }, [me, role]);
  if (!me || me.role !== role) return <div class="main"><div class="skel" style={{ height: 40, width: 260 }} /></div>;
  return <>{children}</>;
}

function App() {
  const { path } = useRoute();
  let page;
  if (path === "/") page = <Home />;
  else if (path === "/login") page = <Login />;
  else if (path === "/signup") page = <Signup />;
  else if (path === "/student" || path.startsWith("/student/")) page = <Guard role="seeker"><StudentApp path={path} /></Guard>;
  else if (path === "/company" || path.startsWith("/company/")) page = <Guard role="company"><CompanyApp path={path} /></Guard>;
  else if (path === "/admin" || path.startsWith("/admin/")) page = <Guard role="admin"><AdminApp path={path} /></Guard>;
  else page = <div class="wrap" style={{ paddingTop: 80 }}><ErrorView error={{ status: 404, message: "This page does not exist." }} /></div>;
  return (
    <div onClick={(e) => onLink(e as unknown as MouseEvent)}>
      {page}
      <Toasts />
      <ConfirmHost />
      <HandoffHost />
      <MomentHost />
    </div>
  );
}

loadMe();
render(<App />, document.getElementById("app")!);
startReveal();
startRipple();
