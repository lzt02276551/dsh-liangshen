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
      // Idempotent: keep an existing (possibly user-customized) preset untouched.
      logger?.info?.(
        `dsh-liangshen: preset already present at ${target} (skipped)`,
      );
      return;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    // filter: () => true forces the JS copy path, avoiding EIO on non-ASCII
    // home directories on win32.
    fs.cpSync(source, target, { recursive: true, filter: () => true });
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
