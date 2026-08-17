/**
 * dsh-liangshen — DeepSeek Harness preset installer.
 *
 * Mounts the packaged `liangshen` agent preset so the roster picks it up.
 * dsh does not auto-discover presets shipped inside plugins: `dsh --profile`
 * only overlays the built-in presets as system roots. This host row therefore
 * copies `preset/liangshen/` — including the custom `.mjs` plugins its
 * `agent.cordis.yml` references via `name: ./custom-bash.mjs` etc. — into the
 * user agent-presets root.
 *
 * Idempotent and non-destructive: if the target directory already exists the
 * copy is skipped, so a preset the user has customized locally is never
 * overwritten. An install marker `.dsh-liangshen-managed.json` records the
 * package version for upgrade detection.
 */

import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

/** Cordis plugin name used by loader diagnostics. */
export const name = "dsh-liangshen";

const PRESET_ID = "liangshen";
const MARKER = `.dsh-${PRESET_ID}-managed.json`;

function pkgRoot() {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
}

function packageVersion() {
  try {
    return (
      JSON.parse(fs.readFileSync(path.join(pkgRoot(), "package.json"), "utf-8"))
        .version ?? "0.1.0"
    );
  } catch {
    return "0.1.0";
  }
}

function dshHome() {
  return (
    process.env.DSH_HOME ??
    (process.env.USERPROFILE
      ? path.join(process.env.USERPROFILE, ".dsh")
      : process.env.HOME
        ? path.join(process.env.HOME, ".dsh")
        : undefined)
  );
}

const PLACEHOLDER = "__DSH_STANDARD_PRESET_PATH__";

// Resolve the installed harness's `standard` preset path from the running dsh
// entry (process.argv[1]). npm layout: <root>/node_modules/@deepseek-ai/dsh/
// lib/bin.js -> ../config/agent-presets/standard/agent.cordis.yml.
function resolveStandardPresetPath() {
  try {
    const entry = fs.realpathSync(process.argv[1]);
    const base = path.dirname(entry);
    const candidates = [
      path.join(
        base,
        "..",
        "config",
        "agent-presets",
        "standard",
        "agent.cordis.yml",
      ),
      path.join(
        base,
        "config",
        "agent-presets",
        "standard",
        "agent.cordis.yml",
      ),
    ];
    for (const c of candidates) if (fs.existsSync(c)) return c;
  } catch {
    /* argv[1] unavailable or unresolvable */
  }
  return null;
}

// Bake the include placeholder (or replace a stale baked path) in the installed
// agent.cordis.yml. Fresh copies carry the placeholder; an existing preset may
// hold a path that went stale after a dsh upgrade moved its install root.
// Returns true when (re)baked, false when there was nothing to do.
function ensureBakedIncludePath(target, logger) {
  const file = path.join(target, "agent.cordis.yml");
  let content;
  try {
    content = fs.readFileSync(file, "utf-8");
  } catch {
    return false;
  }
  if (!content.includes("path:")) return false;
  const m = content.match(/^\s*path:\s*(.+)$/m);
  const current = m ? m[1].trim() : "";
  if (current && current !== PLACEHOLDER && fs.existsSync(current))
    return false;
  const std = resolveStandardPresetPath();
  if (std === null) {
    logger?.warn?.(
      "dsh-liangshen: cannot locate installed standard preset; include path left unbaked",
    );
    return false;
  }
  const baked = std.split(path.sep).join("/");
  const next = current
    ? content.split(current).join(baked)
    : content.split(PLACEHOLDER).join(baked);
  if (next === content) return false;
  fs.writeFileSync(file, next, "utf-8");
  logger?.info?.(`dsh-liangshen: baked standard include path -> ${baked}`);
  return true;
}

export function apply(ctx, config) {
  const logger = ctx?.logger;
  const source = path.join(pkgRoot(), "preset", PRESET_ID);
  const home = dshHome();
  const target =
    home !== undefined
      ? path.join(home, ".agent-presets", PRESET_ID)
      : undefined;

  try {
    if (target === undefined) {
      logger?.warn?.(
        "dsh-liangshen: cannot locate DSH home; preset not installed",
      );
      return;
    }
    if (!fs.existsSync(source)) {
      logger?.warn?.(`dsh-liangshen: packaged preset not found at ${source}`);
      return;
    }
    if (fs.existsSync(target)) {
      // Idempotent: keep an existing (possibly user-customized) preset
      // untouched, but self-heal a stale baked include path (dsh upgrade moved
      // its install root).
      ensureBakedIncludePath(target, logger);
      logger?.info?.(
        `dsh-liangshen: preset already present at ${target} (skipped)`,
      );
      return;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    // filter: () => true forces the JS copy path, avoiding EIO on non-ASCII
    // home directories on win32.
    fs.cpSync(source, target, { recursive: true, filter: () => true });
    // v0.2.0: the include-based preset needs the standard path baked in.
    ensureBakedIncludePath(target, logger);
    const meta = {
      owner: name,
      version: packageVersion(),
      installedAt: new Date().toISOString(),
    };
    fs.writeFileSync(
      path.join(target, MARKER),
      JSON.stringify(meta, null, 2),
      "utf-8",
    );
    logger?.info?.(`dsh-liangshen: preset installed to ${target}`);
  } catch (error) {
    // Install is best-effort; a failure must not wedge plugin loading.
    logger?.warn?.(`dsh-liangshen: preset install failed: ${String(error)}`);
  }
}
