# deno-sqlite-ut-parallel-GHA-SIGBUS-issue

Minimal reproducer for a suspected **Linux** crash when running
**`deno test --parallel`** across multiple test files that each dynamically load
**`@db/sqlite`** (native SQLite via **`@denosaurs/plug`** + FFI).

## Hypothesis

On Linux (including **`ubuntu-24.04`** GitHub Actions runners),
`deno test --parallel` over several test modules that each
`import("@db/sqlite")` / open SQLite may occasionally terminate with a hard
failure such as **exit code `135`** (`128 + 7` → **`SIGBUS`** on typical Linux
shells), even when the same tests pass without `--parallel`.

This repository contains **no application logic**—only tiny independent tests,
`deno.json`, and optional CI.

## Reproduction status

The hypothesis has been **reproduced on GitHub Actions** using **`ubuntu-24.04`**
and the pinned Deno version below: the **parallel** job sometimes dies with a
**bus error** (shell message **`Bus error (core dumped)`**, **`exit_code=135`** /
**`SIGBUS`**), while the **sequential** job completes normally.

Example runner output (truncated):

```text
deno test --parallel ... tests/
Bus error               (core dumped) deno test --parallel ...
exit_code=135
```

That outcome matches the **first bullet** under [Outcome](#outcome). For issue
reports, attach the failing job log and link this repository.

## Pinned toolchain (authoritative for this repo)

```text
deno 2.7.13 (stable, release, x86_64-unknown-linux-gnu)
```

Dependency: **`jsr:@db/sqlite@^0.13.0`** (major **0**, aligned with current JSR
line).

## Environment notes

- **Runner / glibc:** Prefer **`ubuntu-24.04`** on GitHub Actions. Prebuilt
  `@denosaurs/plug` artifacts target a given glibc; mixing **`ubuntu-22.04`** vs
  **`24.04`** can introduce confusing failures unrelated to parallel scheduling.
- **Exit `135`:** On common Linux setups, `$? == 135` often means the process
  died from **`SIGBUS`** (`7`). Treat it as a native crash signal, not a normal
  assertion failure.

## Narrow permission set (cold download + FFI)

`@denosaurs/plug` may download release assets when the native library is not
cached yet. Allow:

| Flag            | Role                                               |
| --------------- | -------------------------------------------------- |
| `--allow-env`   | Plug / toolchain env lookups                       |
| `--allow-read`  | Read Deno cache, module graph                      |
| `--allow-write` | Write Deno plug cache under the default cache dir  |
| `--allow-net`   | HTTPS to GitHub hosts used for release asset fetch |
| `--allow-ffi`   | Load the SQLite shared library                     |

Suggested host allowlist for `--allow-net` (HTTPS):

- `github.com`
- `objects.githubusercontent.com`
- `release-assets.githubusercontent.com`

Combine into one flag value (comma-separated):

```bash
--allow-net=github.com,objects.githubusercontent.com,release-assets.githubusercontent.com
```

Shortcut equivalent used in some docs: **`-A`** / **`--allow-all`** (not
recommended when documenting minimal repro steps—prefer explicit flags above).

## Commands

From the repository root.

**Failing path (hypothesis trigger):**

```bash
deno test --parallel \
  --allow-env \
  --allow-read \
  --allow-write \
  --allow-net=github.com,objects.githubusercontent.com,release-assets.githubusercontent.com \
  --allow-ffi \
  tests/
```

**Control path (same flags, no parallelism):**

```bash
deno test \
  --allow-env \
  --allow-read \
  --allow-write \
  --allow-net=github.com,objects.githubusercontent.com,release-assets.githubusercontent.com \
  --allow-ffi \
  tests/
```

**Shortcut (same behavior, broader permissions):**

```bash
deno test --parallel -A tests/
deno test -A tests/
```

### Test layout

Tests live under `tests/` and use the `*_test.ts` naming convention so
`deno test tests/` discovers every file. Each file dynamically imports
`@db/sqlite`, opens `:memory:`, runs a trivial statement, and closes. Each test
sets **`sanitizeResources: false`** so Deno’s resource sanitizer does not fail
on the permanently loaded native library handle—this matches realistic FFI usage
and avoids masking the parallel/FFI hypothesis with sanitizer noise.

## Optional CI

`.github/workflows/repro.yml` runs the **parallel** and **sequential** commands
in **separate jobs** on **`ubuntu-24.04`**, prints **`exit_code=`**, and exits
with that code. When the hypothesis triggers, the **parallel** job is expected
to go **red** (`135`); the **sequential** job stays **green**. Fork this repo to
re-run CI without local setup.

## Outcome

- **If parallel crashes with `135` (or similar) and non-parallel succeeds
  repeatedly:** attach CI / local logs and link this repository when opening an
  issue on **`denoland/deno`** (test runner + FFI interaction) or
  **`sqlite-js/sqlite` / `@db/sqlite`** / **`@denosaurs/plug`**—whichever layer
  the evidence points to.
- **If both modes pass across many runs:** the hypothesis is **not reproduced**
  here; record **run count**, **Deno version**, and **OS / runner image** in
  your upstream report.

## License

MIT — see [LICENSE](./LICENSE).
