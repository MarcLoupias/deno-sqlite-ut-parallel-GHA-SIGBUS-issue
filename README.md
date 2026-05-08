# deno-sqlite-ut-parallel-GHA-SIGBUS-issue

Minimal harness used to check whether **`deno test --parallel`** across multiple
files loading **`@db/sqlite`** (FFI via **`@denosaurs/plug`**) could trigger a
**Linux `SIGBUS`** (**`exit_code=135`**). It also splits **dynamic** vs
**static** imports (**`tests/dynamic/`** vs **`tests/static/`**).

**Conclusion from this repo:** A reproducible **`SIGBUS`** did **not** show up
once CI exercised **`dynamic`/`static`** suites and
**[plug cache warmup](#plug-cache-warmup)** (avoiding concurrent downloads).
Failures that looked like “parallel SQLite” were explained by
**`Failed to load SQLite3 Dynamic Library` / `file too short`**
(**`exit_code=1`**)—concurrent writes to the plug cache—not by bus errors.

This repository contains **no application logic**—only tiny independent tests,
`deno.json`, and optional CI.

## Hypothesis (investigated)

Linux (**`ubuntu-24.04`**) **`deno test --parallel`** over several modules that
load SQLite might terminate with **`exit_code=135`** (**`SIGBUS`**) while the
same tests pass sequentially. **Result here:** not reproduced under the commands
and workflow below after warmup.

Use **`tests/dynamic/`** (`await import("@db/sqlite")`) vs **`tests/static/`**
(top-level import) to compare import style once **plug races are ruled out**.

## Reproduction status

**`SIGBUS` / `135`:** **Not reproduced** in this project’s final CI setup
(matrix **`dynamic`/`static`** × **`parallel`/`sequential`**, plus warmup before
parallel). Treat prior anecdotal **`Bus error`** logs as **unconfirmed** against
this harness unless they recur with warmup applied.

**Plug cache race (`exit_code=1`):** **Reproduced** without warmup—parallel
workers downloading the same **`libsqlite3.so`** → **`file too short`**. Fixed
by **[Plug cache warmup](#plug-cache-warmup)**.

Example of the **plug** failure class (not SIGBUS):

```text
Downloading … libsqlite3.so (several times)
Failed to load SQLite3 Dynamic Library
… file too short
exit_code=1
```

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
**`exit_code=1`**). That failure mode is **orthogonal** to the original SIGBUS
question; warmup keeps CI meaningful.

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

**This repository:** after warmup, all four combinations were **OK**—no
**`SIGBUS`** observed. The table below is only for future forks if behavior
differs.

| Dynamic parallel | Static parallel | Suggested reading                                                                 |
| ---------------- | --------------- | --------------------------------------------------------------------------------- |
| Crashes (`135`)  | Crashes         | Failure likely tied to **`--parallel` + FFI / SQLite**, not dynamic import alone. |
| Crashes          | OK              | Worth probing **dynamic import** timing vs worker isolation.                      |
| OK               | Crashes         | Unusual; capture logs and versions.                                               |
| OK               | OK              | No `SIGBUS` in that matrix run (matches **this** project after warmup).           |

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
others. Fork this repo to re-run the comparison locally or in CI.

## Outcome

- **As run here:** parallel + **`@db/sqlite`** did **not** produce a stable
  **`SIGBUS`** (**`135`**) signal; the concrete parallel-related bug was the
  **plug download race** (**`exit_code=1`**), addressed by warmup.
- **If you still see `135` / `Bus error` with warmup and a clean plug cache:**
  capture **`suite`**, **`mode`**, Deno/OS versions, and logs—then open an issue
  on the layer the stack implicates (**`denoland/deno`**, **`@db/sqlite`**,
  **`@denosaurs/plug`**) and link a minimal repo.

## License

MIT — see [LICENSE](./LICENSE).
