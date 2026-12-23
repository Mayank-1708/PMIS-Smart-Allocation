// Build the web app with plain tsc (no bundler):
//   1. TypeScript compiles web/src -> web/dist/js (plain ES modules, loaded with an import map)
//   2. Preact and the fonts are copied to web/dist/vendor and web/dist/fonts
//   3. web/public (HTML, CSS, icon) is copied, with a cache-busting stamp
// Usage: node tools/build-web.ts [--watch]
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, watch, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const web = join(root, "web");
const dist = join(web, "dist");
const nm = join(root, "node_modules");
const watchMode = process.argv.includes("--watch");
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");

function copyStatic() {
  mkdirSync(join(dist, "vendor"), { recursive: true });
  mkdirSync(join(dist, "fonts"), { recursive: true });
  const vendor: [string, string][] = [
    ["preact/dist/preact.mjs", "preact.mjs"],
    ["preact/hooks/dist/hooks.mjs", "hooks.mjs"],
    ["preact/jsx-runtime/dist/jsxRuntime.mjs", "jsxRuntime.mjs"],
  ];
  for (const [from, to] of vendor) cpSync(join(nm, from), join(dist, "vendor", to));
  // animation libraries: plain (UMD) script files, loaded on demand by web/src/fx.tsx (no bundler needed)
  for (const f of ["gsap.min.js", "ScrollTrigger.min.js", "MorphSVGPlugin.min.js"]) cpSync(join(nm, "gsap/dist", f), join(dist, "vendor", f));
  cpSync(join(nm, "lottie-web/build/player/lottie_light.min.js"), join(dist, "vendor", "lottie_light.min.js"));
  cpSync(join(nm, "@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2"), join(dist, "fonts", "fraunces.woff2"));
  cpSync(join(nm, "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"), join(dist, "fonts", "inter.woff2"));
  cpSync(join(web, "public"), dist, { recursive: true });
  const stamp = Date.now().toString(36);
  const p = join(dist, "index.html");
  writeFileSync(p, readFileSync(p, "utf8").replaceAll("__BUILD__", stamp));
}

if (!watchMode) rmSync(dist, { recursive: true, force: true });
copyStatic();
if (watchMode) {
  const child = spawn(process.execPath, [tsc, "-p", join(web, "tsconfig.json"), "--watch", "--preserveWatchOutput"], { stdio: "inherit" });
  let t: NodeJS.Timeout | null = null;
  watch(join(web, "public"), { recursive: true }, () => {
    if (t) clearTimeout(t);
    t = setTimeout(() => { copyStatic(); console.log("public files copied"); }, 150);
  });
  process.on("SIGINT", () => { child.kill(); process.exit(0); });
} else {
  const r = spawnSync(process.execPath, [tsc, "-p", join(web, "tsconfig.json")], { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
  const size = (dir: string): number => readdirSync(dir).reduce((s, f) => {
    const q = join(dir, f); const st = statSync(q); return s + (st.isDirectory() ? size(q) : st.size);
  }, 0);
  console.log(`web built: ${readdirSync(join(dist, "js"), { recursive: true }).length} files, ${(size(dist) / 1024).toFixed(0)} KB in web/dist`);
}
