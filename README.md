# Sofa Slam

A cartoon tennis game you play by moving. Your phone is the racket, and leaning it moves your player. When you play alone, the PC webcam can follow your body instead. Play against the computer or against someone next to you.

This is Quick Play, the first phase. Golf, activity games and a campaign come later.

![Solo match against the computer](docs/screenshots/solo.jpg)

| Two players, split screen | End of a match |
|---|---|
| ![Two players](docs/screenshots/two-players.jpg) | ![Match result](docs/screenshots/match-end.jpg) |

Status: played end to end by simulated phones. A first version has been played with a real phone. The shots, the racket tilt, moving by leaning the phone and playing seated in front of the webcam still need tuning with real people.

## Play

You need Node 24 and a phone on the same Wi-Fi as the PC.

```
git clone https://github.com/sghazra21/sofaslam-the-game.git
cd sofaslam-the-game
npm install
npm run play
```

1. Open http://localhost:8080 on the PC.
2. Choose who is playing, a character and a level.
3. Scan the code with your phone. The first time, the phone warns that the page is not trusted, because this PC made its own certificate. Open the details and continue.
4. Tap Start on the phone and allow motion access.
5. Point the top of the phone at the screen and tap **Learn the shots** or **Play** while it points there. That is the calibration: it tells the game which way is forward.

If Windows asks about network access for Node, allow private networks.

After that, everything needed during a match is on the phone: Play, Learn the shots, Skip, Pause, Resume, Play again and Menu. If the phone has no motion sensor, tap the ball on its screen to swing.

## Shots

Hold the phone like a racket handle. The racket on the screen turns with it.

| Swing | Shot |
|-------|------|
| Across your body | Drive. The ball goes the way you swing, left or right |
| Across and up | Topspin: dips, then jumps forward |
| Across and down | Slice |
| Straight up | Lob |
| Straight down on a high ball | Smash |

If left and right feel wrong, pause, point the phone at the screen and tap Resume. That calibrates it again.

For testing without a phone: Space swings for player 1 and Enter for player 2, A/D and left/right aim, Esc pauses.

### If the phone connects but does not get past the warning

Some phones refuse the live connection until they trust the certificate. Open `/cert` on the phone's address (shown where you ran `npm run play`, for example `https://192.168.1.20:8443/cert`) and install it. On an iPhone, also turn it on in Settings > General > About > Certificate Trust Settings.

Trusting it lets anyone holding `certs/` on this PC impersonate websites to that phone. Do not share that folder (git ignores it), and remove the certificate from the phone when you stop playing.

## Moving

Between swings, lean the phone left or right and your player runs that way. Hold it upright and they run to the ball by themselves. Quick movements count as swings and do not steer. The phone senses only how it is held, not where it is in the room, so walking around does not move your player.

## Webcam

For one player only: a single picture cannot reliably tell two people apart, so with two players each phone moves its own player.

Tick "Move by leaning your body, using the webcam" before playing. The phone then only swings. Sitting is fine: it follows whatever it can see, such as only your head and shoulders. Lean left or right to move. The body-tracking model is downloaded from Google when you first switch it on. Video stays on the PC.

## Run it on your own computer only

Your phone connects to this game, so we recommend that you clone it and run it on your own laptop, on a home network you trust. Do not use a copy of it that someone else hosts, and do not put it on a public server.

- The phone talks to your laptop over your Wi-Fi.
- Webcam pictures are processed in your browser and are not sent anywhere.
- The certificate warning on the phone is expected for your own laptop's address only. Do not accept such a warning anywhere else.
- Continuing past the warning is usually enough. Install the certificate only if your phone will not connect without it, and remove it when you stop playing (see the steps under Shots).

## Checks

```
npm test
npm run check
npm run watch-match -- pictures duo
```

`watch-match` needs the game running and Chrome installed. It plays a whole match with fake phones and saves pictures. Use `solo`, `duo` or `learn` (the tutorial).

The design is in [docs/superpowers/specs/2026-12-22-quick-play-design.md](docs/superpowers/specs/2026-12-22-quick-play-design.md).

Rules and ball flight are plain TypeScript in `src/game/`. Jolt Physics (`src/render/physics.ts`) only moves what is for show: falling players, dropped rackets, loose balls and the net. The game still plays if it fails to load.

## Licence and commercial use

The source is open to read, change and share for noncommercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Libraries it uses keep their own licences.

Selling it, or using it in a business or paid product, needs a separate agreement. Commercial licences and purchase of the whole codebase are open to discussion: [open an issue](https://github.com/sghazra21/sofaslam-the-game/issues/new) titled "Commercial" and leave a way to reach you. Issues are public, so leave out offer details.

Code contributions are not accepted for now, so that all rights stay with one owner.
