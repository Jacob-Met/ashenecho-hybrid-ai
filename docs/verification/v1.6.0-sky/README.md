# Software sky draw-order experiment

The candidate draws the existing far-depth sky triangle after opaque geometry on recognized software renderers. Its depth comparison selects samples still at the cleared value of 1. The experiment used one Chromium 158.0.8127.0 SwiftShader context. The shader sources, framebuffers, and hardware draw order were identical.

| Version | Git commit | Git tree | Browser bundle SHA-256 |
| --- | --- | --- | --- |
| Original (A) | 82627daf21dfccc15b1a41b4117ce2ff8a9befec | a36155d77954c7a7b3c2e265a49fbefa4224ec28 | 4dd1c9bd6105f5ed53060022dd34b421569cb9cffaf1d3c3161ae99b71d67e93 |
| Sky after opaque (B) | e71dde26e874b27fd5a3a9fe685ef88efdcb3fba | 891c4a92fbf14034298fa2f636d533a92476232d | 7f7b72be936f47b7fb8279df0238666be80d16d29f289c4f8446041d7419c585 |

## Pixel verification

Title, duel, and retained-parry frames matched byte-for-byte at 704 × 396 and 326 × 704. Across all six image pairs, zero pixels differed and the maximum channel difference was zero. Each candidate frame matched its original draw and triangle counts. Each retained-parry capture followed a successful input-driven parry, with both submission slots occupied, after 24 further simulation ticks had reduced the live flash to zero. The six WebPs here are display copies of the reviewed original A PNGs. Their original PNG hashes and dimensions are retained in visual-review.json; the WebPs are not used for exact pixel comparison. All twelve raw RGBA hashes and per-frame statistics are in report.json. The browser reported zero WebGL, page, or console errors.

## Completed work

Each block began with two warmup submissions and a completed independent fence. The timed ordinary duel used a fixed clock, 12 admitted submissions, and two natural shadow refreshes. Nonblocking fence polls bounded completion time. The block total ran from the first render attempt to the observed completion of the last accepted frame. The report includes all 48 frame records, attempted callbacks, CPU submission times, completion bounds, and final drains.

| Block | Order | Completed block (ms) | Final drain (ms) | Median per-frame completion upper bound (ms) |
| --- | --- | ---: | ---: | ---: |
| 1 | Original | 4,299.2 | 1,101.6 | 629.6 |
| 2 | Sky after opaque | 5,747.9 | 713.5 | 941.2 |
| 3 | Sky after opaque | 6,615.7 | 1,252.4 | 1,112.6 |
| 4 | Original | 5,887.7 | 1,248.1 | 965.0 |

**Rejected.** The predeclared threshold required at least 5% lower completed block time in both opposite-order pairs, following exact pixel equivalence. The candidate took 33.7% longer in blocks 1–2 and 12.4% longer in blocks 3–4. These timings apply to this software renderer and host. Revert c47aa6e0888f4b9193f98a6bc72d6902ccc1b374 restores the original v1.5 tree.

## Reproducing the comparison

SHA256SUMS covers the published files in this directory. Verify it with `sha256sum -c SHA256SUMS` from this directory. candidate.patch contains the isolated source change. The small source.bundle supplies the exact candidate and revert commit objects, with v1.5 as its prerequisite. From a disposable worktree containing the original v1.5 commit, use `git fetch "$archive/source.bundle" refs/heads/feat/p1` if the candidate object is missing. This populates FETCH_HEAD without switching branches.

The original Bun runner expects the entry at `src/render/.qa/cache-entry.ts` and the working directory at the repository root. Copy the archived entry and runner to the paths below. Use the repository's installed dependencies and its managed Chromium binary at `/workspace/ashenecho/tmp/chromium`. The runner loads A and B directly from their pinned Git objects, so it can run from the reverted worktree.

```bash
. /workspace/ashenecho/env.sh
cd /workspace/ashenecho/wt/p1
archive="$PWD/docs/verification/v1.6.0-sky"
mkdir -p src/render/.qa/late-sky
cp "$archive/cache-entry.ts" src/render/.qa/cache-entry.ts
cp "$archive/experiment.mjs" src/render/.qa/late-sky/experiment.mjs
timeout -k 5s 6m bun src/render/.qa/late-sky/experiment.mjs
```

After all six pixel gates pass, the runner prints an AWAIT_TIMING line with a fresh output directory. From a second shell, source the same environment and touch `time-now` inside that new directory within 50 seconds. This separates the correctness checks from the quiet timing window. Each timing block has a 75-second deadline. Running the harness creates a separate receipt. The original report and captures in this archive were copied without remeasurement.

## Reviewed display copies

- [title 704 × 396](title-704-A.webp)
- [duel 704 × 396](duel-704-A.webp)
- [retained-parry 704 × 396](retained-parry-704-A.webp)
- [title 326 × 704](title-326-A.webp)
- [duel 326 × 704](duel-326-A.webp)
- [retained-parry 326 × 704](retained-parry-326-A.webp)
