# Lamp Room

A gas and air board for a shift in an underground coal mine, built as an open agentic website for the Open Agentic Web Challenge.

The same methane reading can be allowed in one seam and mean "everyone out" in the next. And once a place is closed for gas, a lower reading does not reopen it: a competent person must examine it first. Lamp Room keeps both rules, from regulations 153 and 166 of India's Coal Mines Regulations, 2017, so they are not lost between one shift and the next.

## What it does

- Shows each district as closed, on hold, not read, or no limit broken, with the regulation behind it.
- Keeps readings, examinations and handovers in a book that is only added to. Each entry carries the SHA-256 of the one before, so a later edit shows.
- Carries every open item into the handover by itself.
- The board gives the assistant every limit with its regulation, so it can quote them instead of guessing.
- Has two agents. `lamp_room_desk` explains and checks. `book_keeper` is the only one that can write, and the page reads every entry back for confirmation first.
- Answers other sites. Their assistants can call `check_air` and `airflow_needed` through the bridge. The board, its names and its book are never shared.

Fixed code in `js/rules.js` decides every status. The AI model explains it and cannot change it. The board works with no AI key.

## Run it

Any static host works. Locally: `npx serve .` or `python3 -m http.server`, then open the address shown. There is nothing to build or install.

To chat, open **AI model settings** and connect a provider. Your messages and the board, names included, go to that provider.

## Test it

`npm test` (Node 22 or newer).

## Host it

GitHub Pages works as it is, because it lets other sites read the public files. `_headers` does the same on Netlify and Cloudflare Pages. The network's address is the site's folder followed by `lamp_room`.

## Limits

Neelgarh Incline and everyone in its book are made up. Lamp Room is a planning aid. It does not replace a mine's statutory books, instruments or competent persons, and it never says a place is safe. The book lives in one browser. A draft replacement for the 2017 regulations was published in January 2026, so check for a newer version.

## Credits

`runtime/`, `bridge/action-bridge.html` and parts of `site.js` and `styles.css` come from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), under its license. The Barlow typeface is under the SIL Open Font License, in `fonts/OFL.txt`. Built with the help of an AI coding assistant.
