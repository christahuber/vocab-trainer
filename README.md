# Vocab trainer

Flashcards for learning Italian, with English and German on the other side. It runs in the browser, installs on an iPhone home screen, works offline and syncs between devices.

Once published, the app is at <https://christahuber.github.io/vocab-trainer/>.

## Install it on an iPhone

Open the address in Safari, tap Share, then **Add to Home Screen**. Open the app from the home screen and sign in there, because it keeps its data separately from Safari.

## How it works

| Part | Where |
| --- | --- |
| Screens | `src/app` |
| Repeat schedule, answer checking, practice sessions, import and export | `src/lib` |
| Copy of the words on each device, sync, login, Claude lookup | `src/data` |
| Database tables and access rules | `supabase/setup.sql` |
| Function that asks Claude to complete a card | `supabase/functions/lookup-word/index.ts` |

**Repeating words.** A right answer waits 1, 3, 7, 14, 30 and then 60 days. A wrong one returns later in the session and again the next day, even if it was right earlier or later the same day.

**One list.** The app shows all words together. The database and export files still group cards into decks, so that existing words keep working. The app ignores the groups and files new words under the oldest one.

**Checking answers.** Going from Italian, an English or a German answer counts, with or without the article. Going to Italian, a missing article or accent counts as right, but the app shows the correct form. The wrong gender is wrong.

**Sync.** Every change is saved on the device first and sent to Supabase when there is a connection. If a card is edited on two devices, the later edit wins. Practice answers from all devices are combined.

**Privacy.** The Supabase address and publishable key in `src/data/config.ts` are meant to be public. The database rules let each account reach only its own rows. The Claude key is stored as a secret in Supabase, never in this repository or in the app.

**Memory aids.** Claude adds one to a new card when there is a good one. Words saved without one can be filled in under Settings, which shows the cost first.

## Set up Supabase

1. Run `supabase/setup.sql` in the SQL Editor.
2. Create your login under Authentication > Users, then switch off new sign-ups.
3. Deploy `supabase/functions/lookup-word/index.ts` as an Edge Function called `lookup-word`.
4. Add the secrets `ANTHROPIC_API_KEY` and `ALLOWED_EMAIL`.

Changes to the files in `supabase` have to be copied to Supabase by hand.

## Work on it

```sh
npm install
npm start            # opens the app in a browser
npm test             # schedule, answers, sync, import and export
npm run typecheck
npm run build        # the published version, in dist
supabase/tests/run.sh  # database access rules, needs Postgres installed
```

Merging to `main` publishes the app to GitHub Pages.
