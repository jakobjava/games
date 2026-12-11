# 001: Single-page app skeleton

Goal: turn the prototype (separate pages in `shared/` and `template/`) into the
single-page app layout from `docs/architecture.md`, with a working scene switcher and
a placeholder home scene. No game logic yet.

Read first: `AGENTS.md`, `docs/architecture.md` (sections "Why one page" and "File
layout"), `docs/style-guide.md` (Palette, Typography, UI), `shared/net.js`.

## Files to create/change

Create:
- `index.html` (replace the current one completely)
- `src/main.js`
- `src/scenes/home.js`
- `src/styles/base.css`
- `src/net/net.js` (moved from `shared/net.js`)
- `games/registry.js`

Delete:
- `shared/` (whole folder: `net.js`, `lobby.js`, `style.css`)
- `template/` (whole folder)
- `new-game.sh`

Do not touch anything else. In particular, not `README.md`, `opencode.json`, `tools/`,
`docs/`, `AGENTS.md` or `.nojekyll`.

## Requirements

1. **`index.html`**
   - `<title>Game Night</title>`, `lang="en"`, charset, and the viewport meta tag.
   - Links `src/styles/base.css`.
   - The body contains exactly two elements: `<canvas id="game"></canvas>` and
     `<div id="ui"></div>`. No other markup and no inline styles or scripts, except
     `<script type="module" src="src/main.js"></script>`.

2. **`src/styles/base.css`**
   - A `:root` block with CSS variables for every palette token in
     `docs/style-guide.md`. Name them `--ink`, `--night`, `--surface`, `--surface2`,
     `--text`, `--text-muted`, `--accent`, `--danger`, `--success`, `--grass`,
     `--sand`, `--stone`, `--water`, `--wood`, `--lava`, `--ice`, `--void`,
     `--p0` to `--p7`, and `--team0` to `--team3`, with the exact hex values from the
     style guide. These are the only color literals in the file.
   - `html, body`: no margin, full height, `background: var(--night)`,
     `color: var(--text)`, `overflow: hidden`.
   - Fonts: `font-family: 'Nunito', system-ui, sans-serif` for the body, and a
     `--font-display: 'Fredoka', system-ui, sans-serif` variable. The font files come
     in a later task, so do not add `@font-face` yet.
   - `#game`: fixed, covers the whole window, `display: block`.
   - `#ui`: fixed, covers the whole window, sits above the canvas,
     `pointer-events: none`. Direct children of `#ui` get `pointer-events: auto`.
   - A `.panel` class: background `var(--surface)`, border radius 16px, padding 24px.
   - A `.btn` class: background `var(--surface2)`, color `var(--text)`, no border,
     radius 10px, padding `10px 20px`, font inherited and weight 700, pointer cursor.
     Hover slightly brighter via `filter: brightness(1.12)`, active
     `transform: scale(0.97)`, transitions of 120ms. `.btn-primary` uses
     `var(--accent)` as background and `var(--ink)` as text color.
   - Nothing else. No other components.

3. **`src/main.js`**
   - Exports `registerScene(name, scene)` and `goto(name, params = {})`.
   - A scene is an object `{ enter(params, app), exit() }`. `exit` is optional.
   - `app` is `{ canvas, ui, goto }`: the canvas element, the `#ui` element and the
     `goto` function.
   - `goto` calls `exit()` of the current scene (if any), empties `#ui`, then calls
     `enter(params, app)` of the new scene. It throws an `Error` with a clear message
     for unknown scene names.
   - On load, registers the home scene from `src/scenes/home.js` and goes to it.
   - Exported functions have JSDoc comments.

4. **`src/scenes/home.js`**
   - Default export: a scene object as described above.
   - `enter` renders into `app.ui`: a centered `.panel` with a heading "Game Night"
     (in `var(--font-display)`) and a line "Under construction. Games coming soon."
     in `var(--text-muted)`. Use `document.createElement` and `textContent`. Do not
     use `innerHTML`.
   - Layout styles for this scene go into a small `<style>` element that `enter` adds
     and `exit` removes, OR into `base.css` under a `/* home */` section. Pick one,
     and use CSS variables only.

5. **`src/net/net.js`**
   - The content of `shared/net.js`, moved. Change only the header comment: the second
     paragraph must say that most code should not import this file directly and will
     use the app's lobby scene (added in a later task). Remove the mention of
     `./lobby.js`. Do not change any code.

6. **`games/registry.js`**
   - `export const games = [];`
   - Above it, a comment that shows the entry format:
     `{ id: 'golf', load: () => import('./golf/game.js') }`. Games are loaded lazily,
     so only their id and loader live here.

7. No emojis anywhere, no `console.log`, no color literals outside `base.css`.

## Out of scope

- No canvas drawing, game loop, input handling, lobby or networking usage. Those come
  in later tasks.
- No fonts, no sounds, no README changes.

## Checks

Run all of these and report the results:

1. `node --check src/main.js && node --check src/scenes/home.js && node --check src/net/net.js && node --check games/registry.js` succeeds.
2. `test ! -e shared && test ! -e template && test ! -e new-game.sh && echo removed` prints `removed`.
3. `grep -rnP '[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]' index.html src games` prints nothing.
4. `grep -rnE '#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(' index.html src games --include=*.js --include=*.html` prints nothing.
5. `grep -rn 'console.log\|innerHTML\|shared/\|template/' index.html src games` prints nothing.
6. `diff <(sed -n '/^import/,$p' shared/net.js) <(sed -n '/^import/,$p' src/net/net.js)`:
   run this **before** deleting `shared/`. It must print nothing (the code is unchanged).
7. Start `python3 -m http.server 8765` in the background, then check that
   `curl -s -o /dev/null -w '%{http_code}' http://localhost:8765/` and the same for
   `/src/main.js`, `/src/scenes/home.js` and `/src/styles/base.css` all print `200`.
   Stop the server afterwards.
