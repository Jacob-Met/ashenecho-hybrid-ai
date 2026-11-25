# Gate-bell recoil

At 150 ms into the environmental bell's 1.15-second warning, the candidate’s lower rim moved **5.482 screen pixels to the right** in the 704 × 396 duel view. The fixture projected the actual uploaded lower-rim center through the renderer’s view-projection matrix. The bronze crown, shell and three rim bands pivot together, with the clapper swinging in the opposing direction. The quiet and wave-release frames matched the original pixels exactly.

## Source identities

| Version | Git commit | Git tree | Bun browser bundle SHA-256 |
| --- | --- | --- | --- |
| A, original | 62b6788f778ea880287afe734006d4c794e3c133 | 3bd6497f97c0b74b5d51c4cbb8820b0511ebb9d8 | 4dd1c9bd6105f5ed53060022dd34b421569cb9cffaf1d3c3161ae99b71d67e93 |
| B, bell recoil | 0d5b18c785ffaea864f28cc66e282697c4f0e5fd | 1a22a80dbbf61d16ed1e920c75bf9976b8914e21 | ea0ca566fdb6e021fdbae665a854bcc506626ebcc5bb2b36797c05246366feab |

## Matched captures

| Stage | Simulation time (s) | Pulse phase | Radius (m) | Player HP | Draws / triangles per frame | Changed pixels |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Quiet | 0.416667 | quiet | 0 | 100 | 24 / 123,019 | 0 |
| Warning | 4.666667 | warning | 0.55 | 100 | 24 / 123,019 | 722 |
| Release | 5.666667 | wave | 0 | 100 | 24 / 123,019 | 0 |

Both builds advanced the same duel in 1/60-second simulation steps with hazard strength 0.7 and block held. Each matched pair had the same simulation time, pulse phase, time remaining, wave radius, player HP, draw count and triangle count. At warning, the changed pixels lay inside x=413–500 and y=118–240, including downstream effects of the changed geometry in the image. Raw RGBA SHA-256 hashes for all six captures are in report.json. The six WebPs here are display copies of the original uncropped fixture frames, without the HUD. Original PNG hashes are retained in visual-review.json; exact comparisons used the raw RGBA data reported in report.json.

The fixture used one Chromium 158.0.8127.0 SwiftShader WebGL2 context, exercised all three rotating streams at warning and release, and requested fresh shadows on each capture. It recorded zero WebGL, renderer, page, and console errors. This test measured appearance and submitted geometry. It did not measure frame rate or display latency.

## Files and replay

SHA256SUMS covers the published files in this directory. Run `sha256sum -c SHA256SUMS` inside the archive to check integrity.

verify.mjs is the original harness. It reads production modules directly from the two pinned Git commits above. Its small Bun entry file belongs at `src/render/.qa/cache-entry.ts`. In a disposable copy of this repository, place the runner at `src/render/.qa/gate-bell/verify.mjs` and install the repository’s Bun dependencies and managed Chromium binary. From the repository root with its environment sourced, the original command is `timeout -k 5s 75s bun src/render/.qa/gate-bell/verify.mjs`. Replay there to keep the archived originals intact. This archive was assembled from the completed run without rebuilding or remeasurement.

The source.bundle contains the candidate commit over its v1.6 source prerequisite. Import it with `git fetch path/to/source.bundle refs/heads/checkpoint/p1-before-v1.8` before replay if that commit is missing.

- [A quiet](A-quiet.webp)
- [A warning](A-warning.webp)
- [A release](A-release.webp)
- [B quiet](B-quiet.webp)
- [B warning](B-warning.webp)
- [B release](B-release.webp)
