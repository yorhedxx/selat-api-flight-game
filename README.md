[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/yorhedxx/selat-api-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/yorhedxx/selat-api-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

# SELAT API — a flight game over a volcanic strait

An entry for make.fun's [Make the best flight game](https://make.fun/bounty/best-flight-game-20261126-0057) bounty: a complete, original flight game that plays offline in a desktop browser from its own static files — no network request, no build step.

You fly for the fictional airline **SELAT AIR** over one coherent place: a volcanic strait with a smoking crater island, named coastal places, and a full sunset airport — **Bandara Selat Api**, runway 09/27 with ICAO markings, a lit terminal, jet bridges, parked sister jets, an ATC tower and ground traffic. The aircraft is a procedurally built twin-turbofan airliner (lathe-turned fuselage, lit passenger-window strips, spinning fan discs, retracting bogie gear, nav/strobe/beacon lights), modelled entirely in code.

## The three sorties

1. **Takeoff + Ring Run** — spool up on runway 09, rotate, then thread 8 glowing rings down the strait past the volcano.
2. **Valley Drop** — a cargo sortie with a different mechanic: line up on the coastal target and release the crate under its orange parachute at the right moment, crosswind and all.
3. **Short Final** — a dusk precision landing back at Bandara Selat Api: a live 3° glidepath panel with PAPI dots and a touchdown verdict (sink rate, centreline, zone) that reads as what happened.

Fuel burns with throttle and the hull takes damage, so every sortie is a set of decisions, not just a route. The HUD is a full instrument set: numeric altitude, speed and heading, altitude/speed tapes, a compass strip, an attitude ball, THR/FUEL/HULL bars, a mission panel with progress, timer and score, and a minimap of the strait.

## Run it

```sh
node serve.ts
```

then open http://localhost:8090 in desktop Chrome. Keyboard flies it (arrows/WASD, throttle, gear, brakes); the title screen lists every control. Everything the game loads lives under `game/` — Three.js is vendored as a single minified build (`game/vendor/three.min.js`), every other module is our own source under `game/src/`, one clear job per file.

## Hand-in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to the output directory and writes `dossier.json` there with `buildDossier` from the kit's `vendor/makefun-game.ts`, byte-identical across runs. The four files in `screenshots/` are the maker's own renders of the game, staged through its deterministic `?shot=<scene>&seed=<n>` autopilot scenes; the first by name is the cover.
