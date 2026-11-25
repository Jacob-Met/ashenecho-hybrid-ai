# v1.4.0 candidate diagnostics — release blocked

This candidate has not passed its complete browser gate. Private main remains v1.3.0 at 68509054d65b47b7b9820812965e595d18f17838. These receipts do not approve a v1.4 package or tag.

Application source: 431e38e1de8e24a505ff40c6d8103270c704b745; clean tree: 707ac2d09b9aa3a1ed78d23763c5594e53ad313c. Strict TypeScript and 73 Bun tests / 1,015 assertions passed. The passing pause fixture matches this source and uses synthetic visibility events.

| Attempt | Result |
|---|---|
| First pause | Animation callback timeout; same source and budgets passed on retry. |
| Full retry | Page crash during online retry; five captures, zero completed modes. |
| [Monitored retry](third-page-crash.json) | Online retry crash and teardown timeout; observer gap 174.307 s. |
| [Other local commands paused](isolated-page-crash.json) | Online victory passed; offline start crashed; observer gap 197.726 s. |
| [Fresh Chromium per mode](fresh-page-crash.json) | First online retry crashed before recycling; observer gap 309.353 s. |
| [System Chromium 156](system-chromium.json) | Aborted before page creation: singleton socket denied by environment. |

The latest harness gives each online/offline/mobile scenario a new process. Offline cache warmup and reload still share a context. Inputs, assertions, viewports and deadlines remain unchanged. The harness fingerprint is recorded; the application bundle is unchanged.

The isolated attempt's online CPU p95 was 5.5 ms and frame-interval p95 was 1,300 ms, both misses. This partial success does not pass the complete gate. Chromium 158 used SwiftShader. Process RSS and host memory/load observations do not establish the crash cause; cgroup memory-event counters were unavailable.

The native compile retry again had runner ID 0 and no executed steps. Hardware performance, live model latency, live Firebase and physical iOS execution remain unverified. This branch preserves investigation evidence and makes no new release claim.
