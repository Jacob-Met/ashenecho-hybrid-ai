# Chromium 153 CPU affinity diagnostic

The Debian executable aborted during socket creation on an initial blank page. The managed headless shell from @sparticuz/chromium 153.0.0 launches as Chromium 153.0.8010.0 with its adjacent SwiftShader libraries. The normal project environment and CHROMIUM_PATH pointing to the alternate executable suffice. Both launch configurations in this diagnostic fetched the same clean candidate 1 build, version 1.4.0, commit 431e38e1de8e24a505ff40c6d8103270c704b745.

The supervisor saw nine allowed CPUs (0–8). A task-owned shell wrapper inherited that mask for the baseline and applied taskset -c 0-2 to Chromium for the second run. Both supervisors retained 0–8. The same 640×360 title scene produced eight consecutive callback intervals with counted arena GL draw calls. The probe records submission and callback timestamps. It does not wait for GPU fences.

| Measurement | Inherited 0–8 | Browser pinned 0–2 |
| --- | ---: | ---: |
| Title ready, from supervisor start | 464 ms | 4,175 ms |
| GPU process threads at title-ready sample | 22 | 19 |
| GPU thread masks observed | 22 on 0–8 | 19 on 0–2 |
| GPU process RSS at title-ready sample | 88,556 KiB | 110,568 KiB |
| Renderer process threads at same sample | 11 | 10 |
| Browser process threads at same sample | 26 | 21 |
| Observed rAF interval range, 8 intervals | 16.6–16.7 ms | 16.6–16.7 ms |
| Arena GL draws per interval | 15–24 | 15–24 |
| Largest interval between host observations | 1,663 ms | 2,016 ms |
| Application errors / GL errors | 0 / 0 | 0 / 0 |
| Receipt | Passed | Failed during 5 s browser-close wait |

Native logs show both browser processes eventually exited with code 0. Both issued a NETLINK permission error at startup. The pinned run’s receipt remains failed. The title samples did not exercise the combat sequence that previously crashed. These results do not establish why that longer run failed or warrant using the three-CPU configuration for release verification.

The shell's process limit was 39,792 and its file-descriptor limit was 16,384. Process-level CPU time, address space and RSS limits were unlimited. Cgroup CPU, PID, memory-event and pressure counters were unavailable here. Chromium contains num-raster-threads and renderer-process-limit switches, but a compositor or process-count switch does not establish a SwiftShader worker limit. The bundled Vulkan library contains SwiftShader.ini and ThreadCount strings. The installed package included no instructions for applying such a setting, and this probe used none.

## Commands and evidence

Executed sequentially from the p3 worktree. The harness refuses to overwrite an existing receipt. Each native log records the browser process exit separately from the bounded supervisor receipt.

```sh
. /workspace/ashenecho/env.sh && DEBUG=pw:browser timeout --kill-after=2s 57s bun media/chromium153-affinity/compare.mjs inherited >media/chromium153-affinity/inherited.log 2>&1
. /workspace/ashenecho/env.sh && DEBUG=pw:browser timeout --kill-after=2s 57s bun media/chromium153-affinity/compare.mjs 0-2 >media/chromium153-affinity/pinned.log 2>&1
```

Each arm’s receipt includes the app build fetched by the page, exact executable/version, wrapper and harness SHA-256, viewport, launch flags, deadlines, outcome, callback intervals and GL draw counts. The heartbeat array records observation times and per-process PID, affinity, thread count and RSS. CDP enumerated browser-owned processes. GPU thread-mask histograms came from each GPU process’s task directory at title ready. The receipts and native logs are diagnostic only.
