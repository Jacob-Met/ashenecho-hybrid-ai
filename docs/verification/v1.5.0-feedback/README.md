# Deferred parry feedback fixture

Source `dd6423f7c0c01f6d1da40dc58567c67b2a18ef62` used Chromium 158 with SwiftShader at 704 × 396. A real parry occurred while the renderer's two queries were pending. The fixture advanced the game for 24 further simulation ticks, then held camera and simulation time fixed after flash and shake reached zero.

The first admitted composite contains the retained contact burst. The following composite clears it. Both use 15 draw calls; the burst adds 38 instances and 456 triangles. All 6,987 changed pixels lie in a 101 × 102 region around the contact. These controlled images and synchronous pixel reads establish visual output, not display cadence or throughput.

- [Retained contact](01-retained-contact.webp)
- [Following dry frame](02-following-dry.webp)
- [Original fixture receipt](receipt.json)
- [Visual review](visual-review.json)
- [Fixture script](run.mjs)

The fixture retains its own source identity. [Final integrated playthrough](../v1.5.0.json)
