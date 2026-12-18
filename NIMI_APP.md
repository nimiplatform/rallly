# Rallly

Schedule group meetings without back-and-forth emails. Rallly gives you an offline-first meeting poll workspace with an availability matrix, dual-timezone comparison, real-time consensus ranking, calendar invite export, and an optional AI Scheduling Assistant.

## What you can do today

- **Vote in the availability matrix** — Click any cell to cycle between **Yes**, **If need be**, and **No**. Consensus rankings highlight the best time slot automatically.
- **Compare across timezones** — View candidate slots in both a primary and secondary timezone (for example, San Francisco and Tokyo) before finalizing.
- **Create, edit, and finalize polls** — Add custom dates, start times, durations, participants, and discussion comments, then finalize the winning slot.
- **Export calendar invites and portable polls** — Download RFC 5545 `.ics` calendar invites for any finalized or top slot, or export and import polls as JSON files.
- **Draft polls and invites with AI (optional)** — Open the **AI Assistant** drawer to generate structured meeting polls from natural language or analyze vote trade-offs and draft a confirmation message.

## First steps

1. Open Rallly — it launches directly into the pre-seeded **Q1 Architecture Review** sample poll with no account or server setup required.
2. Click cells in the availability grid to test consensus ranking, or select **New Poll** to create your own schedule poll.
3. Click **Finalize** on a winning slot and download its `.ics` calendar invite, or open **AI Assistant** to build a poll from plain text.

## Configuration and AI setup

- Core polling, voting, comments, `.ics` export, and JSON import/export work completely offline with no sign-in.
- To use the **AI Scheduling Assistant**, connect Nimi and assign a text generation model to the **AI Scheduling Assistant** (`scheduler`) slot in Nimi Center when prompted.

## Data handling and storage

- All polls, votes, comments, and timezone preferences are stored locally in your browser/app storage (`localStorage`) on your device.
- No remote database, SMTP server, or analytics service is used.
- When you trigger a generation in the **AI Scheduling Assistant**, only your prompt or the active poll summary is sent to the model configured in your `scheduler` slot via Nimi Runtime.

## Limitations

- This local-first Nimi adaptation runs without a hosted Postgres database or email relay. To share polls with teammates, export a `.ics` calendar invite or share the portable JSON poll file.

## Help and source

- Report issues or get help: https://github.com/nimiplatform/rallly/issues
- Upstream open-source project (AGPL-3.0): https://github.com/lukevella/rallly
