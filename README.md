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

## Screenshots

Taken from matches played by simulated phones. The QR codes are pixelated.

### Against the computer

|  |  |  |
|---|---|---|
| ![solo 000 menu](docs/screenshots/all/solo-000-menu.jpg) | ![solo 008 play](docs/screenshots/all/solo-008-play.jpg) | ![solo 012 play](docs/screenshots/all/solo-012-play.jpg) |
| ![solo 022 paused](docs/screenshots/all/solo-022-paused.jpg) | ![solo 024 play](docs/screenshots/all/solo-024-play.jpg) | ![solo 036 play](docs/screenshots/all/solo-036-play.jpg) |
| ![solo 048 play](docs/screenshots/all/solo-048-play.jpg) | ![solo 060 play](docs/screenshots/all/solo-060-play.jpg) | ![solo 072 play](docs/screenshots/all/solo-072-play.jpg) |
| ![solo 073 results](docs/screenshots/all/solo-073-results.jpg) | ![solo 075 play](docs/screenshots/all/solo-075-play.jpg) | ![solo menu](docs/screenshots/all/solo-menu.jpg) |

### Two players

|  |  |  |
|---|---|---|
| ![duo 000 menu](docs/screenshots/all/duo-000-menu.jpg) | ![duo 005 play](docs/screenshots/all/duo-005-play.jpg) | ![duo 012 play](docs/screenshots/all/duo-012-play.jpg) |
| ![duo 024 play](docs/screenshots/all/duo-024-play.jpg) | ![duo 036 play](docs/screenshots/all/duo-036-play.jpg) | ![duo 048 play](docs/screenshots/all/duo-048-play.jpg) |
| ![duo 060 play](docs/screenshots/all/duo-060-play.jpg) | ![duo 066 results](docs/screenshots/all/duo-066-results.jpg) | ![duo 068 play](docs/screenshots/all/duo-068-play.jpg) |
| ![duo menu](docs/screenshots/all/duo-menu.jpg) |  |  |

### Learn the shots

|  |  |  |
|---|---|---|
| ![learn 000 menu](docs/screenshots/all/learn-000-menu.jpg) | ![learn 010 Move](docs/screenshots/all/learn-010-Move.jpg) | ![learn 011 Hit the ball](docs/screenshots/all/learn-011-Hit-the-ball.jpg) |
| ![learn 012 Hit the ball](docs/screenshots/all/learn-012-Hit-the-ball.jpg) | ![learn 017 Send it left](docs/screenshots/all/learn-017-Send-it-left.jpg) | ![learn 020 Send it right](docs/screenshots/all/learn-020-Send-it-right.jpg) |
| ![learn 024 Send it right](docs/screenshots/all/learn-024-Send-it-right.jpg) | ![learn 036 Send it right](docs/screenshots/all/learn-036-Send-it-right.jpg) | ![learn 048 Send it right](docs/screenshots/all/learn-048-Send-it-right.jpg) |
| ![learn 060 Send it right](docs/screenshots/all/learn-060-Send-it-right.jpg) | ![learn 072 Send it right](docs/screenshots/all/learn-072-Send-it-right.jpg) | ![learn 074 paused](docs/screenshots/all/learn-074-paused.jpg) |
| ![learn 084 paused](docs/screenshots/all/learn-084-paused.jpg) | ![learn 000 menu](docs/screenshots/all/learn-long-000-menu.jpg) | ![learn 002 Move](docs/screenshots/all/learn-long-002-Move.jpg) |
| ![learn 003 Hit the ball](docs/screenshots/all/learn-long-003-Hit-the-ball.jpg) | ![learn 012 Hit the ball](docs/screenshots/all/learn-long-012-Hit-the-ball.jpg) | ![learn 019 Send it left](docs/screenshots/all/learn-long-019-Send-it-left.jpg) |
| ![learn 024 Send it left](docs/screenshots/all/learn-long-024-Send-it-left.jpg) | ![learn 036 Send it left](docs/screenshots/all/learn-long-036-Send-it-left.jpg) | ![learn 048 Send it left](docs/screenshots/all/learn-long-048-Send-it-left.jpg) |
| ![learn 060 Send it left](docs/screenshots/all/learn-long-060-Send-it-left.jpg) | ![learn 072 Send it left](docs/screenshots/all/learn-long-072-Send-it-left.jpg) | ![learn 084 Send it left](docs/screenshots/all/learn-long-084-Send-it-left.jpg) |
| ![learn 096 Send it left](docs/screenshots/all/learn-long-096-Send-it-left.jpg) | ![learn 106 Send it right](docs/screenshots/all/learn-long-106-Send-it-right.jpg) | ![learn 108 Send it right](docs/screenshots/all/learn-long-108-Send-it-right.jpg) |
| ![learn 120 Send it right](docs/screenshots/all/learn-long-120-Send-it-right.jpg) | ![learn 132 Send it right](docs/screenshots/all/learn-long-132-Send-it-right.jpg) | ![learn 144 Send it right](docs/screenshots/all/learn-long-144-Send-it-right.jpg) |
| ![learn 153 Topspin](docs/screenshots/all/learn-long-153-Topspin.jpg) | ![learn 156 Topspin](docs/screenshots/all/learn-long-156-Topspin.jpg) | ![learn 168 Topspin](docs/screenshots/all/learn-long-168-Topspin.jpg) |
| ![learn 180 Topspin](docs/screenshots/all/learn-long-180-Topspin.jpg) | ![learn 192 Topspin](docs/screenshots/all/learn-long-192-Topspin.jpg) | ![learn 204 Topspin](docs/screenshots/all/learn-long-204-Topspin.jpg) |
| ![learn 216 Topspin](docs/screenshots/all/learn-long-216-Topspin.jpg) | ![learn 228 Topspin](docs/screenshots/all/learn-long-228-Topspin.jpg) | ![learn 240 Topspin](docs/screenshots/all/learn-long-240-Topspin.jpg) |
| ![learn 252 paused](docs/screenshots/all/learn-long-252-paused.jpg) | ![learn menu](docs/screenshots/all/learn-long-menu.jpg) | ![learn menu](docs/screenshots/all/learn-menu.jpg) |

## Licence and commercial use

The source is open to read, change and share for noncommercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Libraries it uses keep their own licences.

Selling it, or using it in a business or paid product, needs a separate agreement. Commercial licences and purchase of the whole codebase are open to discussion: [open an issue](https://github.com/sghazra21/sofaslam-the-game/issues/new) titled "Commercial" and leave a way to reach you. Issues are public, so leave out offer details.

Code contributions are not accepted for now, so that all rights stay with one owner.
