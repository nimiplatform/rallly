# Rallly Companion

Rallly Companion is a native Nimi Desktop client that connects directly to your **self-hosted Rallly** instance (or **Rallly Cloud Pro** space) via Rallly's official **OpenAPI v1** REST API. Inspect live scheduling polls, candidate slots, and participant votes, copy real shareable voting links, create or finalize polls with explicit confirmation, export `.ics` calendar invites, and use an on-demand **AI Scheduling Assistant** powered by Nimi Runtime.

## First steps

1. **Create a Rallly Space API key** — In your self-hosted Rallly instance (where API v1 is free on all spaces) or your Rallly Cloud Pro space, open **Space Settings -> API Keys** and create a Space API key.
2. **Connect your server** — Launch Rallly Companion, enter your server URL (for example `https://rallly.example.com` or `https://api.rallly.co`) and your Space API key, click **Test Connection**, then click **Connect to Rallly**.
3. **Inspect live polls & share voting links** — Select any poll to inspect options, live vote counts (`Yes`, `If need be`, `No`), participant availability, and direct email invites. Copy the poll's real server `inviteUrl` or open it in a browser so participants can vote without signing in, then click **Refresh** to view updated votes.
4. **Create, schedule, or delete polls** — Click **New Poll** to create a `date` or `time` poll (with an explicit confirmation review), click **Schedule** on a winning option to finalize the poll on your server (choosing `none`, `all`, or `selected` participant email notifications), or export an `.ics` calendar invite.

## Configuration and AI setup

- Core Rallly server operations work as soon as you connect your Rallly server URL and Space API key — Nimi sign-in is not required on startup.
- To use the **AI Scheduling Assistant** (`scheduler` slot) for consensus summaries, confirmation drafts, or natural-language poll drafts, open **AI Assistant** and assign a text generation model in Nimi Center when prompted.
- AI outputs are clearly marked in-app and when copied, and AI-drafted polls are always reviewed and confirmed in the Create Poll modal before anything is sent to your Rallly server.

## Data handling and storage

- Your configured Rallly server URL, verified API v1 prefix (`/api/v1` or `/v1`), and OS-encrypted Space API key are stored locally in Electron `userData` (`rallly-companion/connection.json`) inside your Nimi Host profile.
- The Space API key is encrypted with Electron `safeStorage` and never written in plaintext. If OS encryption is unavailable, the key stays in session-only memory and is cleared on exit.
- API requests are routed exclusively through a scoped main-process proxy allowlisted to your configured server origin (`rallly-companion/proxy-allowlist.json`), so the renderer never reads your raw API key.
- When you invoke the **AI Scheduling Assistant**, only the active poll summary or prompt you submit is sent to the model assigned to your `scheduler` slot via Nimi Runtime.

## Limitations

- Requires a reachable self-hosted Rallly server (v4+ with OpenAPI v1) or a Rallly Cloud Pro space (free Rallly Cloud spaces return `403 SPACE_NOT_PRO`).
- No local demo polls or fake votes are bundled; when disconnected, Rallly Companion waits cleanly for your server connection.

## Help and source

- Report issues or get help: [Nimi Issues](https://github.com/nimiplatform/nimi/issues)
- Upstream open-source project (AGPL-3.0): https://github.com/lukevella/rallly
