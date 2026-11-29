# AshenEcho

**Steel remembers. So does your enemy.** Duel a temple warden in the rain. Parry, break his posture, land a deathblow, and face an opponent that changes its next encounter based on how you fought. Built with TypeScript, WebGL 2 and procedural Web Audio.

[Play the live duel](https://hamon-ashenecho.web.app/) · [Architecture](ARCHITECTURE.md) · [Firebase setup](FIREBASE_SETUP.md)

![AshenEcho rain temple duel](docs/verification/v1.8.0/02-courtyard.webp)

## 60-second judge quickstart

1. Click **Enter the courtyard**. Move with **WASD**, attack with **J**, parry with **K**, and dodge with **Space**. When posture breaks, press **E** for the deathblow. You don't have to win to trigger adaptation.
2. Repeat one habit—hold guard, dodge the same way, or chain attacks—then finish the duel or let the Warden defeat you.
3. On the results screen, press **I** to open the **Nemesis Director**. A local doctrine is ready immediately. Stay on this screen for the model result: the top badge distinguishes **ON_DEVICE**, **IN_CLOUD**, or **Local rules · no model**. Run traces and the new doctrine appear below it.
4. Click **Duel again** to play that doctrine. To compare offline behavior, turn on **Airplane mode** in the Director before finishing another duel. No judge account is required.

## Hybrid architecture

| Stage | How it works | What the Director shows |
| --- | --- | --- |
| During combat | A ready Chrome/native model may choose an immediate tactic; a bounded deterministic heuristic handles unavailable or late responses. No cloud inference is allowed during combat. | The actual tactic backend and measured latency |
| Between duels | The Firebase AI Logic Nemesis Director uses `PREFER_ON_DEVICE`: a resident browser model first, otherwise Gemini through Enterprise App Check. The game validates its structured doctrine before use. | The routing policy, `ON_DEVICE` or `IN_CLOUD` for an applied model result, and the number of actual cloud inference calls |
| Offline, Airplane, or model failure | Local rules derive the next doctrine from the same fight trace. Retrying immediately keeps that local doctrine and cancels pending AI work. | **Local rules · no model** |

Only bounded gameplay counters and timing bins are used as model inputs, not microphone or camera data. Where configured, recent traces can sync between duels under anonymous Firebase Auth; Airplane mode disables this network path.

## Run locally

```sh
bun install --frozen-lockfile
bun run build
bun run dev
# Open http://127.0.0.1:4173
```

```sh
bun run typecheck
bun test
```

The deterministic game runs without Firebase credentials. Open the in-game **Controls** drawer for keyboard and touch controls. See [release evidence](RELEASE.md) for historical browser measurements and [iOS](ios/) for the optional native wrapper.

Licensed under [Apache-2.0](LICENSE).
