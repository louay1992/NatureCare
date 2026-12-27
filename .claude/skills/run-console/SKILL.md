---
name: run-console
description: Build, start, run, drive, screenshot and check the NatureCare admin console (console.html, console-*.js, console*.css) in this container with real screens on synthetic data. Use to run or start the console, open a section, click through it, take a phone or desktop screenshot, measure overflow or motion, reproduce a console bug, or confirm a console change in the real app and not only in tests.
---

# Run the console

The console is plain HTML, CSS and ES modules at the repository root, in Arabic and right to left. `driver.cjs` builds
it, serves it on the repository's whole migration chain in an in-process PostgreSQL with made-up accounts and rows, and
drives it with Chromium. Everything is on 127.0.0.1: no network, no secrets, no production data.

Run every command from the repository root.

## Prerequisites

Node 24 and the repository's packages. The cloud image starts on Node 22, so set the path in each new shell:

```bash
export PATH=/opt/node24/bin:$PATH
[ -d node_modules ] || npm ci --no-audit --no-fund
```

Chromium is already at `/opt/pw-browsers/chromium`, and the driver uses it. Never run `playwright install`.

## Run (agent path)

```bash
node .claude/skills/run-console/driver.cjs up       # about 8 s: builds if needed, serves in the background
node .claude/skills/run-console/driver.cjs smoke    # about 10 s: home, orders, one record, back; desktop and phone
```

`up` adds 80 orders, 60 products and 40 teams so that lists scroll and wrap; `up --plain` keeps only the small seed.
Then send commands, one per line. The console signs in by itself:

```bash
node .claude/skills/run-console/driver.cjs <<'EOF'
open orders
fill .page-search input => نور
settle
count #page tbody tr
click #page tbody tr
settle
shot order-desktop
faults
phone
open orders
click button.order-card >> nth=5
settle
shot order-phone
overflow
back
EOF
```

Then **look at the screenshots** in `artifacts/run-console/` (ignored by git). A piped script stops at the first command
that fails, saves `failed.png` and exits 1.

| Command | What it does |
| --- | --- |
| `open <route>` · `sections` | Load a section from a clean state and wait for it · list the routes |
| `desktop [w h]` · `phone [w h]` | 1440 × 900 · 390 × 844 with touch (try `phone 320 700` too) |
| `as owner` · `as admin` | The system's owner (default) · another administrator, without the owner-only sections |
| `reduced on` · `slow 4` | Reduced motion · a processor four times slower |
| `without <function…>` · `without none` | The server without these functions, as before their migration · with all of them again |
| `click` `hover` `wait` `count` `text` | On the first visible match; Playwright selectors, `text=…` and `>> nth=n` work |
| `fill <selector> => <text>` · `type` · `press` | Fields and keys (`press Control+k`) |
| `settle` | Wait until requests and skeletons are done; use it after a click that loads |
| `shot [name] [selector\|full]` | The screen, one element, or the whole page |
| `overflow` · `motion` · `faults` | What sticks out of the screen or an open dialog · animations since the last `motion` · errors since the last `faults`. They only print; `smoke` and `tour` exit 1 |
| `eval <js>` · `back` · `help` | An expression in the page · the browser's Back · the full list |

Selectors that hold across the console: rows `#page tbody tr` on desktop and `button.order-card` for orders on the phone,
the section's search `.page-search input` (`fill .page-search input => 1` brings order 1), buttons by their words
(`click text=التفاصيل`), details in `#sheet[open]`, confirmations in `#confirm[open]`, quick search in `#command[open]`.
A closed `<dialog>` stays in the page, so always write `[open]`.

After a change that can reach many sections (shared CSS, the shell), open all 41 and look at the ones you touched:

```bash
node .claude/skills/run-console/driver.cjs tour           # about 20 s; tour-desktop-<route>.png
node .claude/skills/run-console/driver.cjs tour phone     # the same at 390 px; tour-phone-<route>.png
```

`FAIL` means a page error, a failed request, endless loading or a page wider than the screen. `says:` repeats an alert
the section shows. Neither replaces looking.

An edit needs no restart: the next `open` rebuilds `dist/` when a source file is newer. When you finish:

```bash
node .claude/skills/run-console/driver.cjs down
```

## Call one module without the browser

The console's logic modules have no DOM in them, so Node imports them directly:

```bash
node -e "import('./console-model.js').then(m => console.log(m.orderActions({ status: 'new' })))"
```

## Test

```bash
node --test tests/console-catalogue-index.test.cjs
BROWSER_BINARY=/opt/pw-browsers/chromium node tests/console-app-shell-browser.cjs
```

Run only the `tests/console-*` files that cover your change; CI runs them all.

## Run (human path)

```bash
node scripts/invest-preview.cjs
```

It serves the console, the captain app and the marketer app until Ctrl+C, and prints their addresses and logins. It
needs `npm run build` first, and a browser on this machine, so it is of no use in a cloud session.

## Gotchas

- **«لا اتصال» in the top bar is normal here.** The local server has no Realtime socket, so the console uses its timers.
- **No Edge Functions and no `/api` routes.** `downloads` shows its failure state and `teams` a failed training list. `tour`
  still says `ok`, and `tour` and `faults` name what is missing. Check such a screen with its own browser test, which
  mocks the answer.
- **Writes are real but short-lived.** They run through the real SQL and stay until `down`; the next `up` starts afresh,
  and saved sessions end with it.
- **Dates move.** Rows are dated back from now and days are Damascus days, so counts of «اليوم» change with the hour.
- **Copied rows skip the triggers.** The 80 orders have no stock movements, trail or commissions. For balances and the
  trail, open orders 1 to 3, which went through the real functions.
- **One server per machine.** Ports 8101, 8102, 8103 and 54321 are fixed. `up` reuses a server that already answers, even
  one from `invest-preview.cjs`, whose rows differ, and `down` never stops a server it did not start.
- **Do not build twice at once.** `build-web.cjs` empties `dist/` first, so two parallel builds break each other. Run
  `up` once, then run as many drivers as you like against it.
- **A phone page that is too wide is captured from its far left**, so its screenshot looks shifted or empty. Run `overflow`
  before you suspect the screen itself.
- **More than twenty style sheets load after `console.css`** and override it (`console-presentation.css` first of all; the
  order is in `console.html`). If an edit changes nothing, look for the same selector there.

## Troubleshooting

| Message | Fix |
| --- | --- |
| `ENOTEMPTY, Directory not empty: …/dist` or `ENOENT … dist/console-assets/…` | Two builds ran together. Run `npm run build` alone, then `up`. |
| `no server: run up first` | The server ended with its shell or container. Run `up`. |
| `still loading after 12 s: <paths>` | Those requests never ended. Read `artifacts/run-console/server.log`, which names each function it ran and its error. |
| `browserType.launch: Executable doesn't exist` in a browser test | Set `BROWSER_BINARY=/opt/pw-browsers/chromium`, as above. |
