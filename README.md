# People Park

A little park where everyone in your life walks around, grouped by how you know them (Family, Close friends, Friends from work, Work, School, Community). People you're overdue to reach out to frown and show a red **!**.

**Use it:** https://connorsalk.github.io/people-park/ (anyone can open it and start their own park from scratch).

- **Add people** by hand or import LinkedIn's `Connections.csv` (LinkedIn → Settings → Data privacy → Get a copy of your data → Connections).
- **Click someone** to see how you know them, open their LinkedIn, log "I reached out today", set how often to check in, and customize their look.
- **AI sort** (optional, needs your own Claude API key in Settings) puts people into groups, tags them, and suggests a check-in cadence.
- **Reach out** lists who's overdue; **AI: suggest 5** picks who to contact this week.

## Privacy

There's no server. Your people, notes and API key are saved only in your browser's local storage. AI calls go straight from your browser to `api.anthropic.com`. Use *Settings → Export backup* to save a copy (the key is left out of backups) or move to another browser.

## Develop

Plain HTML + JS, no build. `python3 -m http.server` and open http://localhost:8000. `node test.mjs` runs the checks.
