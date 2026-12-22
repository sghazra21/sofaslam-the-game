# Sofa Slam

A cartoon tennis game you play by moving. Your phone is the racket, and the PC webcam can follow your body. Play against the computer or against someone next to you.

This is Quick Play, the first phase. Golf, activity games and a campaign come later.

Status: played end to end by simulated phones. Not yet tried with a real iPhone, a real Android phone, or people in front of the webcam.

## Play

You need Node 24 and a phone on the same Wi-Fi as the PC.

```
npm install
npm run play
```

1. Open http://localhost:8080 on the PC.
2. Choose who is playing, a character and a level.
3. Scan the code with your phone. The first time, the phone warns that the page is not trusted, because this PC made its own certificate. Open the details and continue.
4. Tap Start on the phone and allow motion access.
5. Tap Play on the phone, then swing.

If Windows asks about network access for Node, allow private networks.

After that, everything needed during a match is on the phone: Play, Pause, Resume and Play again. If the phone has no motion sensor, tap the ball on its screen to swing.

For testing without a phone: Space swings for player 1 and Enter for player 2, A/D and left/right aim, Esc pauses.

### If the phone connects but does not get past the warning

Some phones refuse the live connection until they trust the certificate. Open `/cert` on the phone's address (shown where you ran `npm run play`, for example `https://192.168.1.20:8443/cert`) and install it. On an iPhone, also turn it on in Settings > General > About > Certificate Trust Settings.

Trusting it lets anyone holding `certs/` on this PC impersonate websites to that phone. Do not share that folder (git ignores it), and remove the certificate from the phone when you stop playing.

## Webcam

Tick "Move with my body" before playing. The body-tracking model is downloaded from Google when you first switch it on. Video stays on the PC.

## Host it

Any Node host that supports WebSockets works. It must provide HTTPS, because phones only share motion data over HTTPS.

- Build: `npm install --include=dev && npm run build`
- Start: `npm start`
- The host must set `PORT`. That also turns off the local certificate.

Run one copy only: the PC and its phones must reach the same process.

## Checks

```
npm test
npm run check
npm run watch-match -- pictures duo
```

`watch-match` needs the game running and Chrome installed. It plays a whole match with fake phones and saves pictures.

The design is in [docs/superpowers/specs/2026-12-22-quick-play-design.md](docs/superpowers/specs/2026-12-22-quick-play-design.md).
