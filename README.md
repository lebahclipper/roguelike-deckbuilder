# Emberfox — The Lantern Road

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/lebahclipper/roguelike-deckbuilder/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/lebahclipper/roguelike-deckbuilder/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

An original roguelike deckbuilder built for the [make.fun "best roguelike deckbuilder game" bounty](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600).
You are Emberfox, the nine-tailed keeper of the last lantern, climbing a haunted
mountain road of branching rooms. Draft cards, gather relics and potions, rest at
shrines, haggle with the pedlar — and snuff out the Hollow Lantern King at the summit
before your light goes out.

## The game

- **A branching road** — 8 rows of rooms (spirit fights, elites, rest shrines, a pedlar,
  strange encounters) that fork and rejoin, ending at the boss shrine. Every run's map,
  shuffles, rewards and enemy intents come from one seeded RNG (`?seed=` replays a run).
- **Card combat with readable intents** — 3 Energy, a hand of 5, draw/discard/exhaust
  piles, Block, Strength, Weak, Vulnerable and Poison. The bubble above each spirit
  telegraphs its next move, and an incoming-damage forecast totals the threat against
  your Block so every Energy point is a real decision.
- **Deckbuilding** — 30 cards across starter/common/uncommon/rare (plus a curse), drafted 3-at-a-time
  after fights, upgraded (+) at rest shrines and events, removed at the pedlar.
  8 relics and 3 potion types bend the rules of a run.
- **Eleven shadow spirits** — Soot Imps, Paper Wraiths, Candle Revenants, Mirror Moths,
  elite Gatekeeper Oni and Shrine Widow, and the Hollow Lantern King, who summons help
  and hits like a falling bell. Each has its own drawn art and intent pattern.
- **Polish** — hand-drawn canvas art (torii gate, stone lanterns, fireflies, a nine-tailed
  fox with a swinging lantern), particles, floating damage, screen shake, targeting arrows,
  and synthesized WebAudio effects with mute. No assets, no network: everything is code.

## How to play

| Input | Action |
|---|---|
| Click a glowing room | Travel there (the road only climbs) |
| Click a card, then a spirit | Play the card at that target |
| Keys 1–9 | Select / play a card from hand |
| ← / → then Enter | Aim a selected card by keyboard |
| E or Enter | End turn |
| D | View your deck |
| Click a potion (top bar) | Drink it |
| M | Mute |
| Esc | Cancel targeting / close deck |

## Run it

Static files, no build step: serve `game/` with any HTTP server, or

```sh
node serve.ts          # http://localhost:8080
```

`main.ts` is the make.fun hand-in program: it copies `game/` and `screenshots/`
to the output directory and writes `dossier.json` via the vendored kit library.
Screenshot scenes are staged with `?shot=title|map|combat|boss` (see `shots.json`).
