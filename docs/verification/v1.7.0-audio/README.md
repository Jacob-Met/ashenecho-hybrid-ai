# Landed strike and guard contact

The candidate gives a strike that damages the Warden a lower, shorter contact cue. The guard cue retains its original sound design. This comparison used the production audio module from v1.6 source `62b6788` and v1.7 peer commit `084d432` in Chromium 153.0.8010.0. The fixture rendered 200 ms per case at 48 kHz with native OfflineAudioContext nodes, a repeatable noise signal, and simulated gameplay events.

| Measured property | Guard, both sources | Landed strike, candidate |
| --- | ---: | ---: |
| Early triangle pitch, estimated from rising zero crossings at 5–25 ms | 322.22 Hz | 178.93 Hz |
| Last tone sample above magnitude 0.0000001, expressed as end time | 170.02 ms | 95.00 ms |
| Last scrape sample above the same threshold, expressed as end time | 132.00 ms | 57.00 ms |

The previous strike and guard matched sample for sample. The candidate guard also matched the previous guard exactly on both isolated channels. Every case allocated 43 graph nodes at unlock, including 16 fixed oscillators across eight logical tone slots. Triggering the test cues added zero nodes.

**Priority comparison.** Two parries and a terminal cue fill all eight tone slots and both scrape slots. The fixture compared that protected mix with the same sequence followed by a landed strike and a guard. The accepted comparison measured a maximum tone-sample difference of 0.0000002384 within either source. Scrapes matched exactly. The tolerance of 0.0000009537 allows for Float32 rounding when summing eight oscillators. Unit coverage separately checks that lower-priority contacts add zero parameter writes to this full bank.

**Initial failed probe.** The original driver required identical hashes even for the summed eight-tone signal. Its first failed assertion compared the baseline protected mix to the baseline protected mix followed by contacts. Both used the same source. Across this pair the maximum difference was 0.0000002384, consistent with Float32 summation roundoff. The failed receipt does not report an application error. The accepted driver measures absolute sample differences for this mixed signal and keeps the exact hash checks for isolated contact channels.

**Evidence package.** [Download the complete archive](contact-evidence.tar.xz) for both original harnesses, receipts, all sixteen compressed PCM payloads and their SHA256SUMS. [Accepted receipt](contact-verification.json) · [Initial failed exact-mix comparison](initial-comparison.json). The archive preserves the original directory layout. Each PCM payload contains 9,600 little-endian float samples for tone followed by 9,600 for scrape. These measurements establish properties of rendered signals. Listening quality and physical-device performance remain unmeasured.
