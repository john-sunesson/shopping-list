# Shopping list

A shared shopping list for the phone, in Swedish and English. One person writes what they need, the other shops from a
list sorted in the order you walk through the shop.

- `docs/` is the web page, served by GitHub Pages. No build step, no libraries.
- The list itself lives in a separate **private** repo, as `list.json` and `photos/`.
- `docs/login.json` holds a GitHub key that only works for that private repo, locked with the family word.

## Set up once

1. Create a private repo for the list, for example `shopping-list-data`.
2. On GitHub: Settings → Developer settings → Fine-grained tokens → Generate new token.
   Choose *Only select repositories* → the private repo, and the permission *Contents: Read and write*.
   Pick a long expiration.
3. Run `npm run setup -- <owner>/shopping-list-data`, paste the key and choose a family word.
4. Commit and push `docs/login.json`.
5. In this repo: Settings → Pages → Deploy from a branch → `main`, folder `/docs`.

When the key expires the page says so. Repeat steps 2–4 with the same family word; the phones pick up the new key by themselves.

The page and the locked key are public. Someone who guesses the family word can read and change the shopping list,
but nothing else on the GitHub account. A longer word is harder to guess.

## On the phones

Open the page, type the family word once, and it stays logged in. In the menu there are links that log in by
themselves, and *Install as an app*.

## Develop

`npm run dev` serves the page on http://localhost:8787 with a pretend GitHub in memory (family word: `test`).
Add `?sw` to the address to try offline use. `npm test` runs the tests.

The rules (sections, adding, finishing) are in `docs/core.js`, syncing in `docs/store.js`, the screens in `docs/app.js`,
and all wording in `docs/text.js`.
