# v1.4.0 craft and rendering fixtures

The lantern and guard-break comparisons retain the earlier scene sources recorded in their receipts. The ten lantern originals and seven grip originals were reviewed separately from the final game and pause images.

- The lantern change replaces 144 thin ribs on 18 cages. Matched main and shadow passes each save 6,912 triangles. The thinner rods account for the visible close-up change. Eighteen of 147,456 depth texels changed in the shadow comparison. The two measured window-grid regions were byte-identical. [Ordinary views](ordinary.webp) · [Close views](close.webp) · [Detail](close-detail.webp) · [Shadow](shadow.webp) · [Window attribution](window-attribution.webp) · [Geometry receipt](lanterns.json)
- The Warden’s free hand reaches the pommel on a committed guard break and releases toward the chest on a feint. The fixed-state fixture compares these poses at matched camera settings. [Grip comparison](grip-sheet.webp) · [Pose receipt](grip-qa.json) · [Visual review](grip-review.json)
- Controlled queue tests bracket the final composite draw in SwiftShader and compare the number of submissions admitted with two pending markers. They do not measure a hardware throughput gain or establish the cause of earlier browser crashes. [Queue-depth fixture](queue-depth.json) · [Composite-query fixture](composite-query.json)
