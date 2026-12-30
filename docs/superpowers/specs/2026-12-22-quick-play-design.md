# Sofa Slam: Quick Play design

Status: first phase requested by the project owner on 2026-12-22. "Decided" marks the owner's choices; "Proposed" marks the author's calls, open to correction.

This extends `2026-12-22-pairing-and-tennis-design.md`. Where the two differ, this document wins.

## Intent

A tennis match anyone can start in under a minute: pick a cartoon player, pick an opponent, swing a phone.

Decided:

- Quick Play is the first phase; a campaign comes later.
- Animated cartoon-style figures, with a male/female choice.
- Computer opponents with difficulty by level.
- Good graphics and smooth movement in a browser.
- The game can be hosted.
- Build and simulate now. Real phones and webcam are tested when the owner is back.

## Scope

In: tennis against a bot (Easy, Medium, Hard) or a second local player, character choice, phone pairing, moving by leaning the phone, optional webcam movement for one player, calorie estimate, hosting support.

Out for now: campaign, golf, activity games, online play between homes, accounts, spin from phone angle (needs real phone data first).

## Approaches

**Characters**

- **Built in code (chosen).** Rounded cartoon figures with toon shading and outlines. Arms and legs are solved each frame from hand and foot targets, so swings meet the ball. No downloads or licences to manage.
- **Quaternius models.** More detailed, but the packs list no tennis swings, so racket animation would still be needed.
- **Blender characters.** Most control over the look, but Blender is not installed.

The court is also built in code. Blender sets can replace it later without touching game rules.

**Swing detection**

- **On the phone (chosen).** The phone finds the swing and sends one small message. This suits hosting, where streaming 60 readings a second over the internet would add delay and cost.
- **On the PC.** The earlier design. Easier to tune centrally, but sends far more data.

**Hosting**

- **One Node server (chosen).** It serves the pages and relays phone messages between a PC and its two phones. Any host that runs Node and supports WebSockets works. Hosted HTTPS also avoids the phone certificate warning.
- **Static hosting plus a third-party relay.** Cheaper to host, but adds another service and account.

## Running modes

- **Local:** the PC opens `http://localhost:8080`; phones open `https://<Wi-Fi address>:8443` with a self-made certificate, which phones will warn about.
- **Hosted:** when `PORT` is set, one plain HTTP server listens there and the host provides HTTPS.

## Pairing

Each PC page gets a room with two random 128-bit tokens, one per QR code. The newest phone on a token takes the slot. A room survives 60 seconds after its PC page drops, so a reload or network blip does not unpair phones. If a phone drops mid-match, the match pauses.

The server refuses unknown tokens, PC connections from other origins, malformed messages, messages over 512 bytes, and more than 40 messages a second from one phone.

## Play

- First to 7, win by 2. Serve changes after the first point, then every two points.
- A swing serves, or returns the ball when it is near. Swing speed sets power.
- The path of the swing sets the shot and direction: across is a drive, across and up topspin, across and down slice, straight up a lob, straight down on a high ball a smash. Without orientation data, timing sets direction. Badly timed shots can go out.
- Calibration: pressing Play, Learn, Resume or Play again takes the way the phone points as "towards the screen". Pause and Skip do not, because the phone is then turned to be read.
- The racket on screen follows the phone's tilt.
- Learn the shots: eight short lessons (moving first), each done after two good shots. Player 1 only.
- Players run to the ball automatically while the phone is upright. Leaning the phone left or right steers them; fast turns are swings and do not steer. Each phone steers its own player. The webcam is for one player only, and the phone then does not steer. With the webcam on, body position leads (seated players lean; head and shoulders are enough) and the game helps a little. If a body is lost for half a second, automatic running takes over.
- Bots follow the same physics and rules. Levels change reaction time, running speed, timing error, power and missed swings.
- Two players get a split screen, each view behind its player.
- Nobody needs the PC keyboard or mouse while playing. The phone shows the buttons for the current screen: Play and Learn, Pause, Skip, Resume, Play again, Menu. Each press names the screen it answers, so a late or double press does nothing. Choosing characters and level stays on the PC.
- Keyboard play works for testing: Space for player 1, Enter for player 2, with A/D and left/right to aim.

## Calories

MET x 3.5 x weight (kg) / 200 per minute. MET runs from 3 to 8 with phone movement. Shown only for players using a phone, and labelled an estimate. Weight is optional (default 70 kg) and stays in the browser.

## Privacy

Webcam video is processed in the PC browser and never sent. The pose model itself is fetched from Google when the webcam is first switched on.

## Checks

- Automated: swing detection, message validation, relay, certificate, ball physics, scoring, bot levels, calories, phone steering.
- Simulated: full matches played by bots, and fake phones playing through the real server. `npm run watch-match` plays whole matches in a real browser from the phones alone, saves pictures, and reports frame rate and page errors.
- Not possible until real devices are used: iPhone and Android permission prompts, certificate acceptance, swing threshold tuning, webcam tracking of people.

## Later phases

1. Quick Play (this document).
2. Golf and activity games.
3. Campaign: a ladder of bots with unlocks, reusing Quick Play matches.
4. Blender sets, where they improve on the built-in court.
