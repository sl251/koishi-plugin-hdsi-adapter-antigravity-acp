# HDS-Interlude Antigravity ACP Adapter

[简体中文](README.md) · [Architecture](docs/architecture.md) · [Compatibility](docs/compatibility.md) · [Validation](docs/validation.md) · [Changelog](CHANGELOG.md)

A Koishi plugin that routes single-owner private-chat main narration for [HDS-Interlude (HDSI)](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/releases/tag/1.0.1) through the official **Antigravity CLI (ACP)**.

On eligible turns, the adapter passes the current story snapshot to a dedicated ACP agent for narration. HDSI continues to validate decisions, update story state, and record delivery.

## Prerequisites

- **Node.js** 22.15 or newer
- **Koishi**, a Koishi database service, `@koishijs/console`, and the official **HDSI 1.0.1** release
- Official [Antigravity CLI](https://antigravity.google/docs/cli/acp/) installed and signed in under the **same OS account** that runs Koishi (verify with `agy acp --help`)

## Install & Configure

### 1. Install the package

Download the `.tgz` archive from [Releases](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases) and install it in your Koishi project:

```sh
npm install ./koishi-plugin-hdsi-adapter-antigravity-acp-<version>.tgz
```

### 2. Configure HDSI and the adapter

Enable HDSI first and set its **model specialization** to `off`. Then enable this plugin in the Koishi console or add the following under `plugins` in `koishi.yml` (replace the example account IDs and keep them as strings):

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

| Option | Description |
| --- | --- |
| `owner` | The sole bound private-chat target (`platform`, bot `selfId`, and user `userId`) |
| `cliPath` | Leave empty to search `PATH` and standard install locations; otherwise set an absolute path to the official executable (`agy.exe` on Windows) |
| `model` | Leave empty to use the CLI default; otherwise set a model ID returned by `interlude.acp.models` |
| `timeout` | Per-turn timeout in milliseconds, covering startup, model selection, and inference |

## Scope & Route Switches

**This adapter only handles eligible single-owner private-chat turns for HDSI main narration (`main`).**

All other HDSI tasks continue to use HDSI's conventional providers: compaction (`compaction`), timeline director (`timeline`), Alter side analysis (`alter`), embeddings (`embedding`), sticker descriptions (`stickers`), sidecar vision (`vision`), research (`research`), as well as group chats, due plans, conversation follow-ups, host retries, and historical group images. See [Compatibility](docs/compatibility.md) for full route conditions and host limitations.

| Switch | Default | Eligible turns |
| --- | --- | --- |
| `privateText` | On | Text messages in the bound private chat of a single-participant story |
| `privateImages` | Off | Current private-chat native images (requires HDSI Vision set to `native` and CLI image input capability) |
| `advance` | Off | Single-owner story advances when HDSI disables proactive delivery |
| `proactive` | Off | Single-owner advances when HDSI permits proactive delivery, allowing immediate outreach (experimental; see [Validation](docs/validation.md) for live test status) |

## Commands

Run these commands in the bound private chat (note: HDSI immersive mode may intercept commands):

| Command | Behavior |
| --- | --- |
| `interlude.acp.models` | List available model IDs and image capability for the current CLI account (reads session options without submitting a prompt) |
| `interlude.acp.status` | Show route switches, current activity, and the last execution result |
| `interlude.acp.cancel` | Cancel the active ACP task (HDSI still uses `narrativeRetryMaxAttempts` to decide whether to schedule a conventional retry) |

## Development & Maintenance

```sh
npm ci
npm run typecheck
npm test
```

CI installs and tests the packaged archive on Windows and Linux using official HDSI and an ACP fixture. See the [maintainer guide](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/blob/main/AGENTS.md), [Architecture](docs/architecture.md), and [Validation](docs/validation.md) for internals and live CLI coverage.

## License & Terms

- Licensed under the GNU Affero General Public License, version 3 only ([`AGPL-3.0-only`](LICENSE)).
- Intended for the Antigravity account owner's personal private conversation; sign-in, sessions, and billing are managed by the official CLI under [Google Antigravity terms, §6](https://antigravity.google/terms/).
- HDSI, the ACP SDK, and the official Antigravity CLI remain subject to their own licenses and terms of service.
