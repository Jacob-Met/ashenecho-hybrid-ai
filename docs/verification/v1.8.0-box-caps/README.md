# Rejected software Box-cap experiment

The first required comparison was an ordinary duel on Chromium 158.0.8127.0 SwiftShader at 704 × 396. Both builds sampled simulation time 0.4 s with the environmental bell quiet, the same camera, a fresh shadow pass, and 24 draw calls. The candidate lowered submitted triangles from 123,019 to 117,459 by replacing the two planar four-triangle end-cap fans on each software Box with pairs of triangles.

**The first pairing failed both required exactness checks.** Raw RGBA differed at 15,904 of 278,784 pixels, with a maximum 8-bit channel difference of 85. The 384 × 384 directional shadow map differed at 46,543 of 147,456 texels, with a maximum absolute difference of 514 D24 quantization steps. WebGL, renderer, page, and console errors were zero. The matched captures establish a reproducible mismatch; its individual causes were not isolated.

The protocol stopped at this first mismatch. The remaining landscape scenes (bell warning, terminal, close lantern, and small pan), all five portrait comparisons, and all four ABBA timing blocks were skipped. Performance was not measured. The predeclared timing threshold would have required at least 5% lower completed block time in both opposite-order pairs after complete pixel equivalence.

## Pinned source

| Version | Commit | Tree | QA browser bundle SHA-256 |
| --- | --- | --- | --- |
| A, original | c697f93235bfb100f20b0297adf35e69a039b6a9 | 39bd0f8944e0b59dcd8953880e9c0f7e25cb625f | e6b075d8cb9fd6863bc4428f60f94f68929fb3b4f12781231d034f825519590c |
| B, rejected caps | d0e06381fd8c3749dad3ae6eb0a48674685b95d5 | 4561f990538b658a31c8a53433ad8d41835c21b7 | f76d09e63e2fd2b385fb86ef10cd5ad1234ec6e3fd6d9ddaeb1a22860c54fe55 |
| Revert | a0e05f74232ac8aa8291c11de88ce40954ca651e | 39bd0f8944e0b59dcd8953880e9c0f7e25cb625f | — |

## Evidence and replay

The two PNGs are the original full-size images. The four lossless gzip files contain the original WebGL readbacks in bottom-up row order. RGBA buffers contain four bytes per pixel. Each packed depth texel stores its 24-bit unsigned depth in the first three bytes, most significant first, followed by alpha 255. SHA256SUMS verifies archived payloads. The report’s rgbaHash and depthHash fields verify the decompressed bytes.

candidate.patch contains the complete production source delta. source.bundle supplies the candidate and revert Git objects with the original commit above as its prerequisite. In a disposable copy of the repository with that prerequisite, use `git fetch "$archive/source.bundle" refs/heads/feat/p1` if those local objects are missing. This populates FETCH_HEAD without changing the checked-out branch.

experiment.mjs and cache-entry.ts are byte-for-byte copies of the original harness and Bun browser entry. For replay, place them at `src/render/.qa/box-caps/experiment.mjs` and `src/render/.qa/cache-entry.ts` in a disposable repository worktree with its installed dependencies and managed Chromium binary. From that worktree’s root with its environment sourced, the run command is `timeout -k 5s 6m bun src/render/.qa/box-caps/experiment.mjs`. The harness loads each source arm from its pinned Git object and creates a dated output directory. The archived receipt and captures were copied from the completed comparison without a rerun.

## Published archive

experiment-evidence.tar.xz contains the original two PNGs, four lossless readbacks, exact harness, source patch and Git bundle, original report and checksums. Extract it to obtain the filenames above. The two browsable WebP previews are lossy derivatives. The Lead reviewed both original PNGs and rejected the visible ground-shading change. This optimization is absent from the release.
