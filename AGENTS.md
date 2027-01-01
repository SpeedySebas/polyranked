# Website development

Make changes on development or a feature branch, not main. Build and verify the local preview before merging tested changes into main for publication. Only main deploys the public site. Keep unrelated files and credentials out of this repository.

# Look and voice

People called an earlier version of this site AI slop. The current one copies its choices from things people made, and these rules keep later edits from drifting back. Run `python tools/check_site.py` before merging. It catches the rules a script can check.

## Where the look comes from

| Part of the site | Modeled on |
|---|---|
| Colors, kerbs, checkpoints, finish line, slanted buttons | PolyTrack's menus and track maps |
| Leaderboard rows with a cut corner, a car on a tile and a fill from the left | PolyTrack's own leaderboard |
| Track on the Rankings page | Community tracks in the game: two-lane loops like Out of Bounds, road up the walls like Koselig and Arabica |
| Name tags on the road | PolyTrack's multiplayer name tags, and Formula 1 race graphics |
| Tight rows | Formula 1 race graphics |
| Camera on the 3D road | [art of rally](https://artofrally.com) |
| Wall of track maps | [mkwrs](https://mkwrs.com/mk8dx/) |
| Small toys between paragraphs | [samwho.dev](https://samwho.dev/load-balancing/) |
| Short, direct answers | [krillion](https://krillion.io/faq) |

If a page needs something new, find a human-made example first and add it to this table.

## Look

- Use the colors at the top of `site/assets/site.css`. They all come from the game.
- Flat color only. No gradients, glows, blurs or drop shadows. The shadows in the 3D scene are fine.
- Corners are square or slanted. No pills, badges, stat cards, rounded cards or colored side borders.
- No emoji or symbols as icons.
- Overpass for text. Tektur for the logo, ranks and ratings.
- Only the cars move on their own, and they hold still for visitors who ask for reduced motion. Nothing fades in on scroll.
- Put a crypto dashboard's logo on a screenshot. If it still makes sense, redo it.
- The 3D car and road use authentic PolyTrack 0.6.3 `.glb` models and livery patterns extracted locally from the game (`tools/extract_polytrack_assets.py`). They belong to Kodub. Keep the flat fallback SVG as our own drawing.
- Build 3D tracks from the game's own pieces in `track.js`. Don't model road yourself.
- `car3d.js` lights cars with the game's own settings and leaves color management off, like the game does. Keep it that way, or every car turns the wrong color.

## Writing

- Write like the person who runs the site talking to another player. Use normal capitalization and plain words.
- The opening of How it works is SpeedySebas's own writing. Don't rewrite it without asking.
- Say things once. No long dashes, no "it's not just X, it's Y", no lists where every item opens in bold.
- Don't type numbers into the page. They come from live data or `rules.js`.
- Only claim what the code does. If the scoring changes, change `power_rankings/METHODOLOGY.md` and the How it works page with it.
- The site is fan-made. Never call it official.
