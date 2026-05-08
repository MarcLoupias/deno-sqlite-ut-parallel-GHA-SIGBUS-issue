# deno-sqlite-ut-parallel-GHA-SIGBUS-issue

Minimal reproducer for a suspected **Linux** crash when running
**`deno test --parallel`** across multiple test files that load **`@db/sqlite`**
(native SQLite via **`@denosaurs/plug`** + FFI). Two suites isolate **dynamic**
vs **static** imports of the same library.

## Hypothesis

On Linux (including **`ubuntu-24.04`** GitHub Actions runners),
`deno test --parallel` over several test modules that load SQLite may
occasionally terminate with a hard failure such as **exit code `135`**
(`128 + 7` → **`SIGBUS`** on typical Linux shells), even when the same tests
pass without `--parallel`. Use **`tests/dynamic/`**
(`await import("@db/sqlite")` per test) vs **`tests/static/`** (top-level
`import "@db/sqlite"`) to see whether the crash correlates with **parallelism
only** or also with **dynamic import**.

This repository contains **no application logic**—only tiny independent tests,
`deno.json`, and optional CI.

## Reproduction status

The hypothesis has been **reproduced on GitHub Actions** using
**`ubuntu-24.04`** and the pinned Deno version below: the **parallel** job
sometimes dies with a **bus error** (shell message
**`Bus error (core dumped)`**, **`exit_code=135`** / **`SIGBUS`**), while the
**sequential** job completes normally.

Example runner output (truncated):

```text
deno test --parallel ... tests/dynamic/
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
- **Cold plug cache + `--parallel`:** Several workers can start downloading the
  same `@denosaurs/plug` artifact into the same cache path at once. That can
  leave a truncated shared library and errors such as **`file too short`**,
  **`Could not open library`**, or **`Failed to load SQLite3 Dynamic Library`**
  (often **`exit_code=1`**, not `135`). Warm the cache in **one** process before
  parallel tests—see [Plug cache warmup](#plug-cache-warmup).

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

From the repository root. Set **`SUITE`** to **`dynamic`** or **`static`**.

**Hypothesis trigger (`--parallel`):**

On a **cold** `@denosaurs/plug` cache, run
[Plug cache warmup](#plug-cache-warmup) once before parallel tests so workers do
not race on the same download (symptoms: **`file too short`**,
**`exit_code=1`**).

```bash
SUITE=dynamic   # or: static

deno test --parallel \
  --allow-env \
  --allow-read \
  --allow-write \
  --allow-net=github.com,objects.githubusercontent.com,release-assets.githubusercontent.com \
  --allow-ffi \
  "tests/${SUITE}/"
```

**Control (same flags, no parallelism):**

```bash
SUITE=dynamic   # or: static

deno test \
  --allow-env \
  --allow-read \
  --allow-write \
  --allow-net=github.com,objects.githubusercontent.com,release-assets.githubusercontent.com \
  --allow-ffi \
  "tests/${SUITE}/"
```

**Shortcut (same behavior, broader permissions):**

```bash
SUITE=dynamic   # or: static

deno test --parallel -A "tests/${SUITE}/"
deno test -A "tests/${SUITE}/"
```

### Test layout

| Directory            | Import style                                            |
| -------------------- | ------------------------------------------------------- |
| **`tests/dynamic/`** | `await import("@db/sqlite")` inside each test (5 files) |
| **`tests/static/`**  | Top-level `import … from "@db/sqlite"` (5 files)        |

Each suite mirrors the same five trivial patterns (`SELECT 1`, `:memory:`,
close). Files use the `*_test.ts` naming convention. Each test sets
**`sanitizeResources: false`** so Deno’s resource sanitizer does not fail on the
native library handle.

### Interpreting dynamic vs static results

| Dynamic parallel | Static parallel | Suggested reading                                                                 |
| ---------------- | --------------- | --------------------------------------------------------------------------------- |
| Crashes (`135`)  | Crashes         | Failure likely tied to **`--parallel` + FFI / SQLite**, not dynamic import alone. |
| Crashes          | OK              | Worth probing **dynamic import** timing vs worker isolation.                      |
| OK               | Crashes         | Unusual; capture logs and versions.                                               |
| OK               | OK              | Hypothesis not reproduced for this run matrix.                                    |

If **`parallel`** fails with **`exit_code=1`**, **`file too short`**, or
**`Failed to load SQLite3 Dynamic Library`** right after multiple “Downloading …
libsqlite3.so” lines, treat that as **plug download / cache contention** until
warmup is applied—not the **`SIGBUS`** hypothesis.

Sequential runs for both suites should stay green when the runner is healthy.

## Plug cache warmup

Use **`scripts/warm_plug_cache.ts`** so a single process downloads and loads the
native library before **`deno test --parallel`** fans out workers:

```bash
deno run \
  --allow-env \
  --allow-read \
  --allow-write \
  --allow-net=github.com,objects.githubusercontent.com,release-assets.githubusercontent.com \
  --allow-ffi \
  scripts/warm_plug_cache.ts
```

GitHub Actions runs this step **only for `mode=parallel`** matrix jobs.

## Optional CI

`.github/workflows/repro.yml` runs a **`suite` × `mode`** matrix on
**`ubuntu-24.04`** (**`dynamic` / `static`** × **`parallel` / `sequential`** —
four jobs). **`mode=parallel`** jobs first run **`scripts/warm_plug_cache.ts`**
with the same permission flags so plug downloads are not concurrent. Each job
prints **`suite=… mode=… exit_code=…`** and exits with that code.
**`fail-fast`** is **off** so one combination failing does not cancel the
others. When the SIGBUS hypothesis fires, expect **`parallel`** rows to go
**red** (`135`) while **`sequential`** stays **green**. Fork this repo to
compare suites in CI without local setup.

## Outcome

- **If parallel crashes with `135` (or similar) and non-parallel succeeds
  repeatedly:** attach CI / local logs (including **`suite=dynamic` vs
  `suite=static`** matrix rows if using this workflow) and link this repository
  when opening an issue on **`denoland/deno`** (test runner + FFI interaction)
  or **`sqlite-js/sqlite` / `@db/sqlite`** / **`@denosaurs/plug`**—whichever
  layer the evidence points to.
- **If both modes pass across many runs:** the hypothesis is **not reproduced**
  here; record **run count**, **Deno version**, and **OS / runner image** in
  your upstream report.

## License

MIT — see [LICENSE](./LICENSE).
