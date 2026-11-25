# Input-aware finisher hint

The focused Chromium 158 fixture drove four successful parries through the ordinary input path. The stagger hint read **Tap Finish** at 390 × 844 and 844 × 390 with coarse-pointer emulation. The enabled Finish target measured 52.25 × 44 CSS pixels, and all four inset points hit it. Touch Finish completed that duel. A separate fine-pointer desktop duel showed **E Deathblow** and completed through E. Browser and WebGL errors were zero.

This fixture used clean source c7ac9d875cd93807407579cb6a5ad894d9a92fb7, tree 96051a7c31f8c7f29395ebc2bea9f790b86f10c6, build metadata version 1.7.0. It predates final v1.8 integration. The final release has its own independent full-gate receipts. This is browser emulation, not physical-phone or native iOS evidence.

The Lead reviewed all three original PNGs. WebP previews are compressed derivatives; original PNG hashes are retained in the receipt and visual review. The visible hint is checked separately from textContent, which also includes the hidden keyboard key.

The exact check.mjs driver is retained. source.bundle includes checkpoint/p3-before-v1.9 with prerequisite c697f93235bfb100f20b0297adf35e69a039b6a9. It supplies the focused source commit for replay in an isolated worktree with installed dependencies. The final code handles pointer-query changes through the same event listener as touch-control visibility and releases that listener when the UI is disposed.
