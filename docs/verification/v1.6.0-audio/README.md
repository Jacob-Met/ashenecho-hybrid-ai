# Stolen tone release

This fixture measures how AshenEcho releases a sounding block when a parry takes over its tone slot. A Chromium 153.0.8010.0 OfflineAudioContext rendered the production audio module at 48 kHz. The driver issued simulated gameplay cues and tapped the individual envelopes before the master mix.

| Measurement | Published 82627da | Candidate c9ebf7b |
| --- | ---: | ---: |
| Logical tone slots | 8 | 8 |
| Preallocated oscillators | 8 | 16 |
| Preallocated graph nodes | 27 | 43 |
| Additional graph nodes during either cue sequence | 0 | 0 |
| Maximum absolute release error | 0.01212865 | 0 |
| RMS release error | 0.00554064 | 0 |

Each candidate slot has one sine and one triangle oscillator with separate gains. The added eight oscillators and eight gains let the triangle retain its waveform during the four-millisecond release. At sample 1536, the fixture triggered a parry while the triangle was sounding. The reference held its frequency and faded its gain to zero. All 192 candidate release samples matched that reference.

In a second sequence a hit stole the block slot, then a new block stole it back 128 samples later. The candidate's isolated intermediate sine stayed at zero from its canceled onset through the captured window. The final triangle reached a peak of 0.2280381. The published implementation reused one physical oscillator, so its two rapid-sequence taps measured the same signal.

The two receipt JSON files identify the exact audio source, browser, fixture hashes, native node counts and error list. Their companion PCM JSON files contain the mono float samples for the release and both rapid-sequence taps, with the absolute frame index of the first sample. The executable harness is run.mjs and offline-entry.ts. Source identities are the audited commits. Listening quality, real-time CPU cost, battery use and hardware behavior were outside this offline measurement.
