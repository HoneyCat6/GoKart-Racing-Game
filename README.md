# GoKart-Racing-Game

**Full Lock Karting**, a 3D go-kart racing game in three.js. No build step and no downloaded assets: karts, circuits, textures and sound are all generated in code.

    npm start        # then open http://localhost:8080

It must be served over HTTP (ES modules do not load from `file://`).

## What is in it

- **4 kart classes:** Club 4-stroke, Electric (with boost), OK sprint, KZ 6-speed
- **6 circuits,** each dry or wet: Lago Vento (Italian lake), Container Quay (docks at dusk), Fellside (pine hills, with a flyover), Red Mesa (desert canyon, with a stone arch), Coral Cay (tropical island) and Nordlys (snowy village under the northern lights, where wet means snowfall)
- **3 events:** race weekend (qualifying, heat, final), single race, time trial against your own ghost
- Up to 11 rivals who use the same physics and controls as the player
- Keyboard, touch and gamepad

## What the research said, and where it went

| Real karting | In the game |
|---|---|
| Rental 4-strokes make up to about 15 hp, near 70 km/h for adults [1] | Club: 15 hp, 72 km/h, bumper all round |
| OTL Storm electric rental: 14 kW, about 72 km/h, push-to-pass button [2] | Electric: same power and speed, boost that drains and refills |
| OK: direct drive, 16,000 rpm limiter, 150 kg minimum with driver, single rear brake [3] | OK: same figures. The engine bogs if you lose corner speed |
| KZ: 125 cc, 6 gears, 40 to 50 hp, 0-100 km/h in about 3.5 s; KZ2 minimum 175 kg [3][4][5] | KZ: about 47 hp, 175 kg, front and rear brakes |
| No differential: the inside rear wheel must lift for the kart to turn [6] | Modelled in `physics.js` and visible on every kart |
| Grade 1 circuits: at least 1,100 m by 8 m. Grade 3: at least 800 m by 6 m [7] | Grade 1 size: 1,150 x 9 m, 1,360 x 8.4 m, 1,460 x 9.4 m, 1,180 x 8.4 m. Grade 3 size: 830 x 7.6 m, 980 x 8.6 m |
| Dislodged front fairing: automatic 5 s penalty [8] | Hit something hard and the nose drops: 5 s at the flag |
| Leaving the start lane early: 5 s [9] | Same, on OK rolling starts |
| Heats lead to a final [10] | Qualifying, one heat, final |
| Yellow, blue, black-and-white and chequered flags [11] | On screen, with marshals waving yellow and blue |

### How the kart drives

`physics.js` works out the load on each of the four tyres and the speed of the one solid rear axle, 240 times a second. `node test/physics.mjs` checks it against published figures:

| | Real karts | This game |
|---|---|---|
| Inside rear wheel leaves the ground | lifted in the case studied at 2 g cornering with light braking [12] | from about 1.65 g |
| Cornering, sprint kart on good tyres | about 2 g [13] | 1.9 g |
| Braking, rear brake only | about 1.0 g [14] | 0.96 g (OK) |
| Braking, front and rear (KZ) | 1.6 to 1.9 g [15] | 1.7 g |
| Braking, small 4-stroke kart | about 0.75 g [16] | 0.69 g |
| Best tyre temperature | 75 to 85 C, falling off above [17] | peak at 80 C, starting at 48 C |

The kart and driver were modelled from photographs on Wikimedia Commons: [a racing kart and driver from the side](https://commons.wikimedia.org/wiki/File:A_Racekart_driven_by_Sid_Mullasseril.jpg), [a Kosmic chassis](https://commons.wikimedia.org/wiki/File:Kosmic_TS28.JPG) and [a race helmet](https://commons.wikimedia.org/wiki/File:Dan_Ticktum_racing_in_2014.jpg). No photo is used in the game.

**Not from a source:** OK's power (about 42 hp), rental kart grip, the exact shape of the tyre curves, the three-strike track-limits rule, which classes use rolling or standing starts, and the yellow line 25 m before the start are my own choices. The FIA rule PDFs could not be opened directly, only read as search extracts, so treat rule details as a good approximation and not as the rulebook.

Sources: [1] [Kart racing, HandWiki](https://handwiki.org/wiki/Engineering:Kart_racing), [Kart Class](https://kartclass.com/blogs/news/speed-of-go-karts) · [2] [OTL Storm](https://otlkart.com/storm-efd-kart), [data sheet](https://kart1.com/wp-content/uploads/2020/06/2020-OTL-STORM-EFD-KART-Technical-Data-Sheet.pdf) · [3] [FIA Karting categories](https://www.fiakarting.com/page/fia-karting-categories) · [4] [British Superkart Racing Club](https://gbsuperkarts.com/classinfo/classinfo-125kz) · [5] [Flow Racers, 125cc speed](https://flowracers.com/blog/125cc-speed) · [6] [Flow Racers, differentials](https://flowracers.com/blog/go-kart-differential/) · [7] [FIA licence criteria](https://www.fiakarting.com/sites/default/files/2025-11/Appendix%2013%20-%20Licence%20Criteria.pdf) · [8] [Rotax MAX Challenge 2026](https://www.rotax-racing.com/assets/uploads/Regulations/RMC-Global-Sporting-Regulation-2026_Final_V1_Clean.pdf) · [9] [Auto Sport Québec karting commission](https://www.auto-sport-quebec.com/documents/content/uQUDGCi7Qae2mwhk5pKGVQoc3) · [10] [FIA, 2016 race format](https://api.fia.com/news/cik-fia-new-race-format-2016) · [11] [Flow Racers, flags](https://flowracers.com/blog/go-kart-racing-flags/) · [12] [Load transfers evaluation in competition go-kart, 2007](https://scispace.com/papers/load-transfers-evaluation-in-competition-go-kart-2eexv7yoy3) · [13] [PURPL, friction circle](https://purpl.app/blog/friction-circle-karting/) · [14] [Vroomkart](https://www.vroomkart.com/news/26869/hand-brake-yes-or-no) · [15] [PURPL, KZ braking](https://purpl.app/blog/kz-braking-technique/) · [16] [IRJMETS, 2025](https://www.irjmets.com/uploadedfiles/paper/issue_2_february_2025/68067/final/fin_irjmets1742236247.pdf) · [17] [TKART on tyre temperature](https://tkart.it/en/?p=134215)

## Code

| File | Job |
|---|---|
| `src/data.js` | **Start here to tune things:** classes, circuits, drivers, difficulty |
| `src/track.js` | Turns circuit points into road, walls, kerbs and a racing line |
| `src/physics.js` | Four-tyre kart dynamics, tyre heat and collisions, 240 steps a second |
| `src/ai.js` | Rival drivers |
| `src/race.js` | Starts, timing, flags, penalties, results |
| `src/world.js`, `kart.js`, `geo.js`, `effects.js` | Everything you see |
| `src/hands.js` | From thumb, stick or keys to the steering wheel: gentle small movements and the Steering help setting |
| `src/venues.js` | Land, buildings and plants of Red Mesa, Coral Cay and Nordlys |
| `src/grade.js` | Cinematic colour for each circuit and for rain, inside the tone mapping step, so there is no extra pass over the screen. Colours: Natural turns it off |
| `src/sharpness.js` | Picks the drawing resolution. Backs off only on a steadily slow machine, and recovers |
| `src/audio.js`, `input.js`, `ui.js`, `main.js` | Sound, controls, menus, game loop |

To add a circuit, append an entry to `CIRCUITS` with a loop of `[x, z]` points and a length. Walls, kerbs, racing line and rival pace follow from it. `ground` (grass, concrete, sand, snow) sets how it drives off the road. A new look needs three things under the same `theme` name: colours in `THEMES` (`world.js`), scenery in `VENUES` (`venues.js`) and a grade in `LOOKS` (`grade.js`).

## Phones

Phones start on the **Light** graphics setting, which is a separate, cheaper way of drawing the same scene at 2 pixels per point:

- shadows of trees, buildings and barriers are drawn once when a circuit loads (`bakeShade` in `world.js`). Only karts cast live ones
- rivals are one merged shape up close and a simple stand-in beyond 26 m (`simplify` and `farGeo` in `kart.js`)
- scenery uses cheaper lighting (`surface` in `world.js`), fewer triangles, and is skipped when far away
- `sharpness.js` lowers resolution only if more than a fifth of frames arrive late

Turn on **Show frame rate** in the settings to see how a device copes.

## Full screen

The **Full screen** button is in the menu and beside pause (or press F). What it does depends on the device:

- **Desktop, Android, iPad:** real full screen
- **iPhone:** browsers there only allow it for video, so the button explains **Add to Home Screen**, which opens the game with no bars. It can also hide Safari's bars for now, by asking for one swipe up
- **Opened from the Home Screen:** already full screen, so there is no button

## Checks

    npm test                     # laps and full 12-kart races, no browser
    node test/flow.cjs weekend   # real page (also: trial, controls, classes; add 'phone' for the Light version). Needs npm start and Playwright
    node test/fullscreen.cjs iphone   # also: installed, framed, desktop

three.js (MIT) and the Barlow and DSEG fonts (OFL) are bundled in `vendor/`, with their licences beside them.
