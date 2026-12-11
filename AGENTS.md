# Working on HDSI Antigravity ACP

This plugin adapts HDS-Interlude (HDSI) narration to the official Antigravity CLI for one configured private-chat owner. The extension boundary is HDSI's `getNarrator()` and `setNarrator()` API. Begin with the [architecture](docs/architecture.md) for the call flow, the [compatibility matrix](docs/compatibility.md) for route ownership, and the [validation report](docs/validation.md) for evidence and known gaps.

## Repository map

| Area | Start here | Verify with |
| --- | --- | --- |
| Koishi schema, service injection, CLI lookup | [`src/index.ts`](src/index.ts) | `tests/packaged.cjs` and the reload cases in `tests/host.test.cjs` |
| Route selection, ownership, snapshot, decision, commands | [`src/narrative.ts`](src/narrative.ts) | `tests/host.test.cjs` |
| ACP handshake, model selection, prompt, cancellation | [`src/acp.ts`](src/acp.ts) | `tests/acp.test.cjs` and `tests/fake-acp.mjs` |
| Process lifetime and diagnostics | [`src/process.ts`](src/process.ts), [`src/notices.ts`](src/notices.ts) | Failure, timeout, cancellation and cleanup cases in `tests/acp.test.cjs` |
| Official HDSI fixture, package install, live CLI | [`tests/harness.cjs`](tests/harness.cjs), [`tests/installation.cjs`](tests/installation.cjs), [`tests/live.cjs`](tests/live.cjs) | [Validation and CI](docs/validation.md) |

Use the installed `koishi-plugin-hds-interlude@1.0.1` package and the pinned [upstream source tree](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/tree/cafc0717f2754777e631a4937d2d62c5b1bd649a) to check host behavior. Host branch tips and its current documentation may describe later versions. `package-lock.json` pins the fixture dependencies.

## Contracts to preserve

- HDSI owns the story, task scheduler, retries, decisions after validation, writes and delivery receipts. The adapter returns a complete `NarrativeDecision` through the narrator hook. Keep upstream source and binaries intact. Use the official CLI's ACP interface and supported custom-agent settings.
- Keep identity and phase checks before any story data leaves the host. Validate the sole enrolled participant, actual inbound batch and final private endpoint. Disabled alias rows still matter. Background contact accepts only the validated owner-bound immediate action, with the host responsible for delivery.
- Keep normal routing and fallback separate. An ineligible request goes to the original narrator. Unsupported image encoding, size or CLI capability can fall back before `session/prompt` after a freshness check. A dispatched failure propagates to HDSI. HDSI may deliberately create a new repair request or schedule its conventional retry.
- Keep one application-wide ACP task in flight until cleanup settles. On dispose, restore the previous narrator only while this wrapper owns the hook. A new turn uses the current HDSI snapshot in a fresh process and session. Preserve freshness checks and leave final commit ordering to the host.
- Preserve the single-owner scope, dedicated agent, disabled client file and terminal capabilities, restricted child environment and tool-denial policy. Keep logs free of prompts, story data, private account details and raw CLI output. Keep ChatLuna, AstrBot and production QQ/NapCat deployments outside test scope.

## Check a change

```sh
npm ci
npm run typecheck
npm test
```

The test suite builds `lib/` from `src/`; edit the TypeScript sources. For a targeted regression, run `npm run build` before invoking `node --test tests/host.test.cjs` or `node --test tests/acp.test.cjs`. Keep fixture host configuration and OneBot events synthetic.

For release-sensitive changes, run `npm pack`, then `npm run test:packaged -- ./<archive>.tgz` with the filename printed by npm. CI installs the same archive on Windows and Linux. Run `test:live` separately with a signed-in official CLI and an authorized account; it sends real prompts. Report fixture coverage, exact-artifact live coverage and untested behavior separately.

For a new capability, trace the real HDSI producer of `NarrativeRequest`, the authority behind its target, and the path that validates and commits its result. Add a targeted test at that boundary. Record the HDSI version and how you observed inference dispatch, host writes and delivery. Preserve the existing route when the host interface cannot supply the needed identity or lifecycle guarantees.
