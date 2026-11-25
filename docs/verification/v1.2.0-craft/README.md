# Targeted v1.2.0 craft checks

These renderer and DOM/CSS fixtures are separate from full-game combat and performance evidence. All displayed originals were visually reviewed.

## Paving and weather

The [material receipt](materials.json) records revisions, hashes and zero WebGL/console/page errors across nine controlled captures. Pixel coverage reduces enlarged black dots to lower-contrast paving creases; fine speckling remains at some oblique edges. Engraving, rain rings and reflections remain visible. Weather changes rain angle and density.

![Before and after paving, still above and pan below](paving-comparison.webp)

The test-only software cap was raised for this 1280×720 appearance check. It is still SwiftShader, with no hardware-performance claim.

![Paving at 1280 by 720](paving-1280.webp)

## Maximum-length lore

The [layout receipt](lore-layout.json) tests 160-character wide ASCII and CJK strings in both orientations, without the combat renderer. Landscape text remains keyboard- and touch-scrollable above the footer. Portrait text is fully visible. Retry remained fixed and accepted a tap in all four cases.

![Landscape wide-character fixture](lore-landscape.webp)

![Portrait CJK fixture](lore-portrait.webp)
