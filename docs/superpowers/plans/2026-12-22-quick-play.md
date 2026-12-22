# Quick Play Implementation Plan

**Goal:** A hostable browser tennis game with cartoon players, bots and phone swings, verified with simulated phones.

**Architecture:** Game rules live in plain TypeScript with no graphics, so whole matches run in tests. Three.js draws whatever the rules report. One Node server serves the pages and relays phone messages.

**Tech Stack:** Node 24, TypeScript, Vite, Three.js, `ws`, `node-forge`, `qrcode`, `@mediapipe/tasks-vision`, Fredoka font.

**Spec:** `docs/superpowers/specs/2026-12-22-quick-play-design.md`

## Global Constraints

- First to 7, win by 2.
- Messages at most 512 bytes; at most 40 a second per phone.
- Certificates and keys live in `certs/`, never committed.
- Webcam video never leaves the PC browser.

## Review Focus

1. A phone drops mid-rally: the match pauses and resumes when it returns.
2. The PC page reloads: phones reconnect without rescanning.
3. A phone has no motion sensor or permission is refused: it says so.
4. The game tab is hidden, then shown: the ball does not jump ahead.
5. The webcam loses a player: automatic running takes over.

## Tasks

### Task 1: Rules and bots

`src/game/physics.ts`, `src/game/match.ts`, `src/game/bot.ts`, `src/game/calories.ts`; tests in `tests/`.

- [ ] Shots land on their target and clear the net.
- [ ] Scoring: 7-5 wins, 7-6 does not, 8-6 wins. Serve order is A, B, B, A, A.
- [ ] A returned swing on time crosses the net; no swing loses the point.
- [ ] Bot matches always finish, and Hard beats Easy in most matches.

### Task 2: Phone link

`src/shared/messages.ts`, `src/shared/swing.ts`, `server/`; tests in `tests/`.

- [ ] One swing gives one event; walking and slow turns give none.
- [ ] Relay: wrong token, foreign origin, malformed message, replaced phone, rejoin, PC reload.
- [ ] Certificate covers the Wi-Fi address and is reused until that changes.

### Task 3: Graphics

`src/render/`: toon materials, court and stadium, characters, effects.

- [ ] Male and female figures; idle, run, forehand, backhand, serve, celebrate and lose movements.
- [ ] Checked by eye in a browser, one and two player.

### Task 4: Screens and input

`index.html`, `phone.html`, `src/main.ts`, `src/ui.ts`, `src/phone.ts`, `src/camera.ts`, `src/audio.ts`.

- [ ] Menu, pairing codes, safety note, score, pause, results.
- [ ] No console errors.

### Task 5: Simulated play

`scripts/fake-phone.ts`

- [ ] Two fake phones pair with the real server and play a match.

### Task 6: Real devices (owner present)

- [ ] iPhone and Android pair together and each registers at least 9 of 10 swings. Record models, versions, delay, and whether the certificate needed trusting.
- [ ] If the iPhone refuses the local certificate, use a hosted copy. Hosting needs the owner's choice of provider and account.
- [ ] Webcam follows one person, then two.
- [ ] 60 frames per second on this PC with the webcam on.
