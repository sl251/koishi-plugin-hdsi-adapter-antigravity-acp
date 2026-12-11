# HDS-Interlude Antigravity ACP adapter

[简体中文](README.md) · [Architecture](docs/architecture.md) · [Compatibility](docs/compatibility.md) · [Validation](docs/validation.md)

Use the official Antigravity CLI to narrate text turns for one HDS-Interlude (HDSI) private-chat owner. The CLI writes a JSON narrative decision through ACP. HDSI compiles the character, memory and story context, then validates, saves and delivers the result through its normal pipeline.

## Install the private candidate

- Use Koishi 4.18.11, official HDSI 1.0.1, and Node.js 22.15 or later. HDSI 1.0.1 loads `@koishijs/console` at import time, so it must resolve in the Koishi project.
- Install the official Antigravity CLI as the system user who runs Koishi. Check `agy acp --help` and sign in through the official `agy` flow. The live acceptance run used version 1.5.28. [Google CLI docs](https://antigravity.google/docs/cli/acp/)
- Download the candidate tarball from the private release, then install it in the Koishi project. [Candidate release](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases/tag/v0.1.0-rc.1)

```sh
npm install ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.1.tgz
```

Enable HDSI and add this entry under `plugins` in `koishi.yml`. Use strings for IDs. An explicit Windows path must point to `agy.exe`.

```yaml
hdsi-adapter-antigravity-acp:
  owner:
    platform: onebot
    selfId: "10000001"
    userId: "10000002"
  cliPath: ""
  model: ""
  timeout: 120000
```

An empty `cliPath` searches PATH and standard user install locations. An empty `model` uses the CLI default. A configured value must match a model option advertised by that ACP session. `gemini-4-carbon` passed the live tests. Set HDSI model specialization to `off` to activate the ACP route. Keep standard providers configured for HDSI background work and recovery.

## Use

- Send plain text from the bound account in a private conversation with the configured bot. The story must have a single enrolled participant, and both the inbound and reply endpoints must match. Additional participants, a group delivery target, or multi-endpoint selection keep the turn on its HDSI route.
- Every selected turn starts a fresh ACP session with the complete current snapshot. HDSI validates the final decision and controls delivery, including bubble timing.
- Send `interlude.acp.cancel` in the bound private chat to stop the current ACP turn. HDSI blind mode suppresses commands. HDSI's `narrativeRetryMaxAttempts` still applies to failed turns. A value of `0` also disables HDSI follow-up retries after cancellation.
- Disabling or removing the adapter restores the previous built-in narrator. HDSI continues to own the stored story, memory, intents and delivery ledger.

This candidate is for the Antigravity account owner's designated private inbox. The official runtime owns sign-in, sessions and usage accounting, including the accounting rules for custom agents. [Google Antigravity Additional Terms, §6](https://antigravity.google/terms/)

## Verify

```sh
npm ci
npm test
npm pack
npm run test:live -- ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.1.tgz /absolute/path/to/agy gemini-4-carbon
```

CI exercises the official HDSI release and real OneBot adapter with a simulated ACP child. The live script uses a signed-in official AGY instance. Both paths use an isolated local OneBot peer. [Validation report](docs/validation.md)
