# Sofa Slam: pairing, two-player tracking and tennis design

Status: approved 2026-12-22

"Decided" marks what the project owner chose. "Proposed" marks the author's call, open to correction.

## Intent

Local multiplayer sports games that make people move and burn calories. The PC shows the game, a webcam tracks bodies, and each player's phone is their racket.

Decided: webcam tracking, iPhone and Android pairing, local multiplayer, tennis and golf plus activity games, Three.js/WebGL and Blender, and approach A below.

## Scope

This document covers the first two pieces:

1. Phone pairing and two-player tracking, shown on a test screen.
2. Tennis: two players, or one player against the computer.

Golf (players take turns) and activity games follow, each with its own design.

Non-goals for now: online play, accounts, app-store apps, more than two players, medical-grade calorie numbers.

It has failed if a real swing often goes unregistered, or if losing the camera stops a match.

## Approaches

- **A. Phone leads, webcam adds (chosen).** The phone decides swings; the webcam moves the player. Survives overlap and blur. The on-screen arm is partly estimated.
- **B. Webcam leads.** Closest body copy, but fast swings blur and overlapping players break play.
- **C. Take turns.** Most reliable tracking, but no head-to-head tennis.

## Technology (proposed)

- TypeScript, Vite, Three.js (WebGL).
- MediaPipe Pose Landmarker in the PC browser, set to two poses. Model files are served locally. Video never leaves the PC.
- A small Node server on the PC serves both pages and relays phone data over WebSocket.
- Simple shapes first. Blender models exported as glTF replace them later.

## Pairing

1. The PC opens the game at `localhost`, which permits webcam use.
2. The screen shows one QR code per player slot. Each holds the PC's Wi-Fi address and a random token valid until the game closes.
3. The phone opens the page and taps **Start**. That tap requests motion permission (required on iPhone) and keeps the screen awake where supported.
4. The player holds the phone still, pointing at the screen, to calibrate. This also absorbs iPhone/Android sensor differences.

The server rejects wrong tokens, malformed messages and oversized messages. A dropped phone pauses the match and can rejoin its slot.

**Main risk: HTTPS.** Phone browsers provide motion data only on secure pages. Proposed: a locally generated certificate. A phone may show a warning, and iPhone may refuse the WebSocket until the certificate is trusted. This is tested on real phones before anything else is built. The fallback is a tunnel, which needs internet and adds delay.

## Swings

- The phone sends timestamped rotation, acceleration and orientation at up to 60 messages per second.
- A swing is a rotation-speed peak above a threshold, followed by a short cooldown.
- Peak speed sets power, phone angle sets spin and height, and timing against the ball sets direction.
- The PC estimates each phone's clock offset so Wi-Fi delay does not count as a late swing.

## Body tracking

- Player 1 owns the left half of the mirrored camera view, player 2 the right. Poses are assigned by hip position.
- Hip movement moves the player sideways. Jumps and squats are detected for later games.
- If a player is lost for more than half a second, the game moves them automatically until they return. Swings still count.

## Tennis

- Split screen, each view behind its player. Solo uses the full screen against a computer opponent.
- The ball follows simple physics: gravity, bounce and net. Shots are lightly assisted toward the court.
- A match is first to 7 points, win by 2, to suit short sessions.

## Calories

Estimate: activity intensity (MET) x body weight x time, with intensity scaled by measured movement. Weight is optional, defaults to 70 kg, and stays in the PC browser. The screen labels the number as an estimate.

## Safety

Before each match: hold the phone firmly, clear the space, and keep an arm-and-racket distance apart.

## Checks

- Automated: swing detection, message validation, player assignment, ball physics, scoring and calories.
- By hand, with real devices: one iPhone and one Android paired together, two people in frame, and one full match.

Targets to measure: at least 9 of 10 deliberate swings register, and the game holds 60 frames per second on this PC.

## Build order

1. HTTPS and motion data on both real phones.
2. Pairing and swing detection.
3. Two-player body tracking.
4. Tennis with simple shapes.
5. Calories, sound and Blender models.
