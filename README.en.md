# HDS-Interlude Antigravity ACP adapter

[简体中文](README.md) · [Maintainer entry point](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/blob/main/AGENTS.md) · [Architecture](docs/architecture.md) · [Compatibility](docs/compatibility.md) · [Validation](docs/validation.md) · [Changelog](CHANGELOG.md)

This Koishi plugin lets HDS-Interlude (HDSI) run narration through the official Antigravity CLI for one bound private-chat account. A dedicated ACP agent receives the current story snapshot. HDSI validates the decision, updates the story, and records delivery.

## Install

1. Install Node.js 22.15 or newer, Koishi, a Koishi database service, `@koishijs/console`, and the official HDSI **1.0.1** release. Validation used Koishi 4.18.11. [HDSI release](https://github.com/ISEKAI-MomoiCore/HDS-Interlude/releases/tag/1.0.1)
2. Install and sign in to the official Antigravity CLI under the same operating-system account that runs Koishi. Check ACP with `agy acp --help`. Live validation used CLI 1.5.28. [Official CLI documentation](https://antigravity.google/docs/cli/acp/)
3. Download the candidate archive from Releases and install it from your Koishi project. [v0.1.0-rc.2](https://github.com/sl251/koishi-plugin-hdsi-adapter-antigravity-acp/releases/tag/v0.1.0-rc.2)

```sh
npm install ./koishi-plugin-hdsi-adapter-antigravity-acp-0.1.0-rc.2.tgz
```

Enable HDSI and set its model specialization to `off`. Then enable this adapter in Koishi's plugin settings or add the following under `plugins` in `koishi.yml`. Replace the example account IDs and keep them as strings.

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

An empty `cliPath` searches PATH and the standard installation directories. An explicit path must point to the official executable and be absolute. Use `agy.exe` on Windows. An empty `model` uses the CLI default. An explicit model takes the option ID advertised by ACP. The timeout is in milliseconds and covers startup, model selection, and inference.

## Which HDSI model tasks can ACP handle?

**ACP handles eligible main-narration turns.** The HDSI model tasks route as follows.

| HDSI model task | Current route |
| --- | --- |
| Main narration (`main`) | Eligible turns listed below can use ACP. Other turns use HDSI's main model configuration |
| Compaction (`compaction`) | Conventional HDSI provider |
| Timeline director (`timeline`) | Conventional HDSI provider |
| Alter side analysis (`alter`) | Conventional HDSI provider |
| Embeddings (`embedding`) | Conventional HDSI provider |
| Sticker description (`stickers`) | Conventional HDSI provider |
| Sidecar vision (`vision`) | Conventional HDSI provider. Native private-chat images can go directly to ACP main narration |
| Research (`research`) | Conventional HDSI provider |

### ACP main-narration switches

| Switch | Default | Eligible task |
| --- | --- | --- |
| `privateText` | On | Text in the bound private chat of a single-participant story |
| `privateImages` | Off | Current private-chat images. HDSI Vision must use `native` and the CLI must advertise image input |
| `advance` | Off | Single-owner story advances when HDSI disables proactive delivery |
| `proactive` | Off | Single-owner advances when HDSI permits proactive delivery. Fixture tests confirmed delivery. The focused official CLI attempt timed out |

Group conversations, due plans, conversation follow-ups, host retries, and historical group images use HDSI's conventional providers. [Full route conditions and host limitations](docs/compatibility.md)

### ACP model selection and commands

Live validation used `gemini-4-carbon`. Run `interlude.acp.models` for the model IDs available to your current CLI account.

Run these commands in the bound private chat. HDSI immersive mode can intercept them.

| Command | Behavior |
| --- | --- |
| `interlude.acp.models` | List model option IDs and image capability. Discovery reads session options without submitting a prompt |
| `interlude.acp.status` | Show route switches, activity, and the last result |
| `interlude.acp.cancel` | Cancel the current ACP task. HDSI still uses `narrativeRetryMaxAttempts` to decide whether to schedule a conventional retry |

The adapter is for the Antigravity account owner's own private conversation. The official CLI manages sign-in, sessions, and billing. [Google Antigravity terms, §6](https://antigravity.google/terms/)

## Develop and verify

```sh
npm ci
npm run typecheck
npm test
```

CI installs the same archive on Windows and Linux using official HDSI and an ACP fixture. The validation report covers separate Windows CLI runs, confirmed delivery, timing samples, and remaining coverage. [Architecture](docs/architecture.md) · [Validation and reproducibility](docs/validation.md)

## License

This plugin is licensed under the GNU Affero General Public License, version 3 only (`AGPL-3.0-only`). HDSI, the ACP SDK, and the official Antigravity CLI are governed by their respective licenses or terms of service. [Full license text](LICENSE)

Distribution archives are available through Releases.
