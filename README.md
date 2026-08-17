# dsh-liangshen

An agent preset plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (dsh):
**Liangshen Mode · 梁神模式** — Minimal two-tool trajectory anchoring for RL-friendly runs, with a
Windows-capable custom `bash` tool that enforces a command timeout.

## What it does

- **Trajectory anchoring**: the first request (and every post-compaction request) exposes exactly the
  Minimal tool pair — `bash` + `str_replace_editor` — so the RL trajectory stays close to the training
  distribution. The first durable tool call unlocks the full assembled catalog at once.
- **Epoch-aware re-anchoring**: after `compaction/end`, the session falls back to the bootstrap pair
  until a new durable tool call exists past the boundary.
- **Windows bash**: on `win32`, `bash` is provided by the bundled `custom-bash.mjs` (subprocess seam,
  no PTY — the official persistent bash is linux/darwin-only). It declares `timeoutMs` to the host
  `dsh-tool-call-timeout-policy` and races the abort signal, so a hung command **times out instead of
  wedging the turn**. On other platforms the official persistent-shell is used.
- **Include-based (v0.2.0+)**: instead of forking the official `standard` composition by hand, the
  preset **includes** the installed harness's standard `agent.cordis.yml` (via
  `@deepseek-ai/cordis-plugin-include`) and patches only the deltas (persona, `tool-bash`,
  `agent-instructions`, `tool-skill`). Upstream standard changes follow automatically — no manual
  diff on every dsh upgrade. The standard path is baked into the copied preset at install time (and
  self-healed if a dsh upgrade moves the install root).

## Install

```bash
dsh plugin --profile <your-profile> add dsh-liangshen
```

Then select the preset as your default (in your profile's `cordis.patch.yml`):

```yaml
- id: agent-presets
  config:
    default: liangshen
```

Requires dsh `0.1.0-rc.6` and Node `>=22.19`. No build step, no native deps.

## Platform behavior

| Platform       | `bash` tool                                                                     |
| -------------- | ------------------------------------------------------------------------------- |
| `win32`        | bundled `custom-bash.mjs` — `bash -c` via the subprocess seam, timeout-enforced |
| linux / darwin | official `persistent-shell` (PTY)                                               |

On Windows the default shell resolves to `bash` on PATH. If the WSL shim is picked up instead of Git
Bash, point `bashPath` explicitly (in `preset/liangshen/agent.cordis.yml`):

```yaml
- id: custom-bash
  config:
    bashPath: 'C:\Program Files\Git\bin\bash.exe'
```

## Notes

- **Provider-independent**: this preset carries no model/provider/API-key configuration. Model routing
  (`cpa-opencode`, `ANTHROPIC_*`, …) stays in your host profile — nothing here leaks your environment.
- **Version coupling**: the bundled `.mjs` plugins use dsh's internal event contracts
  (`agent/pre-step`, `system-prompt/assemble`, `compaction/end`, `message.source.kind`, …). Pin dsh to a
  known version range when installing.
- **Conflict**: `skill-search.mjs` must not be mounted alongside `dsh-tool-skill` (both own the skill
  catalog surface).
- The preset is copied to `$DSH_HOME/.agent-presets/liangshen/` on install, **idempotently** — an
  existing directory is never overwritten.

## License

MIT
