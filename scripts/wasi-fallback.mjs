// postinstall: keep Astro building when Windows blocks its native binaries.
//
// Astro compiles .astro files with `@astrojs/compiler-binding` and parses
// Markdown with `satteri`. Both ship an unsigned native binary (.node) per
// platform. Smart App Control on Windows refuses to load a binary until
// Microsoft's cloud has seen it widely, so a new release of either can break
// the local build ("Cannot find native binding") for a while. Both already
// fall back to a WebAssembly build when the native one fails to load — but
// npm never installs that build on Windows x64, because its manifest says
// `cpu: wasm32`.
//
// This script installs the matching WebAssembly builds only when they are
// needed: on Windows, when a package cannot load. It doesn't touch
// package.json or package-lock.json, and it is a no-op everywhere else
// (including CI on Linux).

import { execSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

if (process.platform !== 'win32') process.exit(0);

/** Package → its WebAssembly build, always released under the same version. */
const WASM_BUILDS = {
  satteri: '@bruits/satteri-wasm32-wasi',
  '@astrojs/compiler-binding': '@astrojs/compiler-binding-wasm32-wasi',
};

const loads = (name) =>
  spawnSync(process.execPath, ['--no-warnings', '-e', `import('${name}')`], { stdio: 'ignore' }).status === 0;

/** Installed version, or null when the package isn't installed. */
const installedVersion = (name) => {
  try {
    return JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version;
  } catch {
    return null;
  }
};

const blocked = Object.keys(WASM_BUILDS).filter((name) => installedVersion(name) && !loads(name));
if (blocked.length === 0) process.exit(0);

// One install for all of them: a second `npm install --no-save` would prune
// what the first one added. For the same reason, a WebAssembly build already in
// use has to be named again, or it would be removed here.
const packages = Object.entries(WASM_BUILDS)
  .filter(([name, wasm]) => blocked.includes(name) || installedVersion(wasm))
  .map(([name, wasm]) => `${wasm}@${installedVersion(name)}`);

console.log(`[wasi-fallback] native binary blocked for ${blocked.join(', ')}; installing ${packages.join(', ')}`);
try {
  // --force: bypass the cpu: wasm32 platform check. --ignore-scripts: don't
  // re-run this postinstall. --no-save: leave package.json and the lockfile alone.
  execSync(
    `npm install ${packages.join(' ')} --no-save --force --ignore-scripts --no-audit --no-fund --loglevel=error`,
    { stdio: 'inherit' }
  );
} catch {
  // fall through to the check below
}

for (const name of blocked) {
  if (loads(name)) {
    console.log(`[wasi-fallback] ${name} now loads via WebAssembly.`);
  } else {
    // Warn rather than fail: a failed postinstall would abort `npm install`.
    console.warn(`[wasi-fallback] ${name} still fails to load; \`astro build\` will fail on this machine.`);
  }
}
