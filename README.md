# Lanternfall — Tactics of the Ashen Vale
[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/gateof21th/kairn-tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/gateof21th/kairn-tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

An entry for [the make.fun bounty](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600): *Make the best turn-based tactics game*.

The flood came at dusk, and the ash came with it. Four lantern-bearers cross three drowned terraces — the Sunken Steps, the Reed Mirror, and the Bell Roof — to silence the Ashen Cantor, who is putting out the valley one light at a time. A complete turn-based tactics campaign in the browser: no build step, no network, no assets, just canvas and code.

## Play

```sh
node serve.ts          # then open http://localhost:8080
```

Or serve `game/` with any static file server and open `game/index.html`. Everything the game loads lives under `game/`; it plays fully offline.

## How to play

Each turn, your four lantern-bearers act once each, in any order; then the ash phase runs itself.

- **Select** a unit to see its teal movement tiles and red-ringed targets. Click a tile to move (Undo takes it back), click a ringed foe to strike, or **Wait**.
- **Sera, Lantern Keeper** — balanced melee; click an adjacent wounded ally to heal them for 9 instead of attacking.
- **Bram, Stone Warden** — slow, armoured, heavy-hitting; adjacent allies gain +1 DEF from his guard.
- **Ilo, Tide Archer** — shoots at range 2–3 (never point-blank), and 2–4 from Shrine Steps.
- **Mira, Ember Adept** — lobs embers exactly 2 tiles; enemies beside the target take splash damage.

Terrain matters: **Reed Beds** give +2 DEF and make attackers miss, **Shrine Steps** give +2 ATK, **Floodwater** costs 2 movement to enter, **Ember Cracks** burn whoever ends their phase standing in them, and **Broken Walls** block movement entirely. A defender who survives and has you in range counterattacks — the forecast panel always shows damage, hit chance, crit chance and the counter before you commit. Landing a killing blow rekindles the attacker for +2 HP. Wounds carry between maps, mended two-thirds at each shrine; a fallen lantern-bearer is relit at half strength rather than lost for the campaign. Balance was tuned with headless AI-vs-AI campaigns (the greedy test AI wins map I always, map II usually, and the Bell Roof about a third of the time fresh — a human with forecasts, focus fire and Sera's healing does considerably better).

Keyboard: arrows/WASD move the gold cursor, Enter selects/confirms, Tab cycles ready units, E ends the turn, U undoes a move, Esc cancels, H help, M mute.

## Design notes

- **Rules are pure.** `game/src/engine.js` has no DOM in it: Dijkstra movement over terrain costs, forecast/strike maths, and the enemy AI all run identically in Node, which is how the battles were play-tested headlessly (full AI-vs-AI campaigns) before a single screenshot was taken.
- **The ash thinks.** Each enemy scores every tile it can reach against every target it can hit — kills first, then expected damage on the frailest lantern, healing for the Veil Mender, cover and high ground as tie-breakers, ember cracks avoided, counterattacks respected — then walks its chosen path on screen so you can read its intent.
- **Everything is drawn.** Units, terrain, lantern glow, particles and UI are vector canvas work in `game/src/render.js`; sound is three WebAudio oscillator voices. There are no image, font or audio files to load.
- **Screenshots are staged, not faked.** `game/index.html?shot=start|play|end&seed=1` (see `shots.json`) arranges real game states — title, a mid-battle turn with movement/attack highlights and a live forecast, and the victory screen — and sets `window.__shotReady` when painted.
- **Layout** follows the kit: `main.ts` stages `game/` and `screenshots/` into `/output` (logging exactly what it staged, so a local run is easy to audit) with a dossier built by the vendored `vendor/makefun-game.ts`; `serve.ts` is the local static server. To rehearse the hand-in without touching `/output`, run `MAKEFUN_OUTPUT_DIR=/tmp/lantern-out node main.ts` and check that `dossier.json` appears beside the copied folders.

## License

MIT — see [LICENSE](LICENSE).
