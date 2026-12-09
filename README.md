# People Park

A little park where everyone in your life walks around inside a Venn diagram of how you know them. Each circle is a group (Family, Close friends, Work, School, or your own like "UCSD Rowing"). Circles that share people overlap, and those people stand in the overlap. Lines show who knows who, and gold dashed lines show who introduced you. People you're overdue to reach out to frown and show a red **!**.

**Use it:** https://connorsalk.github.io/people-park/ (anyone can open it and start their own park from scratch).

- **Add people** by hand or paste their LinkedIn profile link (name comes from the link; title and company are looked up with your Claude API key).
- **Click someone** to see how you know them, open their LinkedIn, log "I reached out today", set how often to check in, and customize their look.
- **AI sort** (optional, needs your own Claude API key in Settings) puts people into groups, tags them, and suggests a check-in cadence.
- **Birthdays:** add one on a person's card (year optional). A balloon appears over them the week before and a cake on the day. *Reach out → Add birthdays & dates to my calendar* downloads a calendar file with reminders the day before.
- **Dates to remember:** log specific events on a person's card (an interview, a launch, a follow-up), one-off or every year.
- **Everyone** opens your whole rolodex as an A–Z list you can filter by name, company, circle, or tag.
- **Map** shows everyone with a location on a world map, one bubble per city; click a bubble to see who's there.
- **Reach out** lists birthdays and dates in the next 30 days and who's overdue; **AI: suggest 5** picks who to contact this week.

## Privacy

There's no server. Your people, notes and API key are saved only in your browser's local storage. AI calls go straight from your browser to `api.anthropic.com`. Use *Settings → Export backup* to save a copy (the key is left out of backups) or move to another browser.

## Develop

Plain HTML + JS, no build. `python3 -m http.server` and open http://localhost:8000. `node test.mjs` runs the checks.
