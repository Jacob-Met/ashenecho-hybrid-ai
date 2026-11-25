# v1.3.0 frozen presentation

Source `7fa2ddf34975afaca468e950a30cc77fc77ec1ba`. The instrumented browser fixture verifies a detailed retained image, identical repeat pixel hash, no redundant draw submissions, resize, visible-return invalidation, retry-then-pause and resumption. It does not benchmark GPU performance. Visibility was synthetic because both headless tabs remained visible.

- [Frozen courtyard](frozen.webp).
- [Visible return](visible.webp).
- [Resized pause](resized.webp).
- [Retry then pause](retry-frozen.webp).

The unlisted repeat capture had the same decoded pixels as the frozen courtyard. All five original captures were visually reviewed. [Receipt](../v1.3.0-pause.json).
