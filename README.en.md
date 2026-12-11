# HDS-Interlude Antigravity ACP adapter

[简体中文](README.md) · [Architecture](docs/architecture.md) · [Compatibility](docs/compatibility.md) · [Validation](docs/validation.md) · [Changelog](CHANGELOG.md)

This Koishi plugin runs HDS-Interlude (HDSI) narration for one owner through a dedicated agent in the official Antigravity CLI. HDSI prepares the story snapshot, validates the returned decision, and handles persistence and delivery. Private text uses ACP by default. Current images, background advances, and proactive contact have separate switches.

## Install

Use Node.js 22.15 or newer, Koishi 4.18.11, the official HDSI 1.0.1 package, a configured Koishi database, and `@koishijs/console`. Install the official Antigravity CLI under the Koishi operating-system account. Check `agy acp --help` and sign in with `agy` from that account. The validation environment used CLI 1.5.28. [Official CLI documentation](https://antigravity.google/docs/cli/acp/)

Download the package from the private prerelease and install it from your Koishi project. [v0.1.0-rc.2](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases/tag/v0.1.0-rc.2)

```sh
npm install ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.2.tgz
```

Enable HDSI first. Configure the adapter in the Koishi plugin settings or under `plugins` in `koishi.yml`. Keep the account IDs as strings.

```yaml
hdsi-adapter-antigravity-acp:
  owner:
    platform: onebot
    selfId: "10000001"
    userId: "10000002"
  cliPath: ""
  model: ""
  timeout: 120000
  routes:
    privateText: true
    privateImages: false
    advance: false
    proactive: false
```

An empty `cliPath` searches PATH and the standard user directories. An explicit path must be absolute and point to the executable. An empty `model` uses the CLI default. Run `interlude.acp.models` in the configured private chat for the exact ACP model IDs and the CLI's image capability. Discovery opens and closes a session without prompting. Run `interlude.acp.status` for the current switches, activity, and last result. Set HDSI model specialization to `off` to use ACP.

## Routing and cancellation

- ACP checks the configured user, bot, enrolled participant, and registered endpoint. Stories with other participants, aliased inboxes, or group delivery targets use HDSI's conventional route.
- Current private images require `privateImages` and HDSI Vision enabled in `native` mode. The adapter forwards only the bytes HDSI supplies for that turn. HDSI handles historical group images and sidecar vision.
- `advance` covers eligible single-owner advances when HDSI disables proactive delivery. Enable `proactive` to use ACP for advances in a story that permits proactive contact. HDSI controls schedules, delivery permissions, and receipts. Due plans, conversation follow-ups, retries, unsupported modalities, and side tasks use the conventional providers.
- Each ACP turn uses a fresh session and the current host snapshot. Running `interlude.acp.cancel` from the bound private chat cancels an active ACP task. HDSI immersive mode can intercept commands, and HDSI may schedule a conventional retry unless `narrativeRetryMaxAttempts` is set to `0`.
- Disabling the adapter restores the previous HDSI narrator when the adapter still owns that hook. HDSI retains the persisted story and delivery ledger.

This candidate is for the Antigravity account owner's own bound private conversation. The official runtime handles sign-in and accounting. [Google Antigravity terms, §6](https://antigravity.google/terms/)

## Verify

```sh
npm ci
npm test
npm pack
npm run test:packaged -- ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.2.tgz
npm run test:live -- ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.2.tgz /absolute/path/to/agy gemini-4-carbon
```

CI installs one identical packed candidate on Windows and Linux alongside official HDSI and Koishi. The live script uses the signed-in CLI and a local OneBot test peer. [Evidence and remaining coverage](docs/validation.md)
