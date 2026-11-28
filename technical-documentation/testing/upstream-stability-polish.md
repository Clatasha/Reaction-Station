# Reaction Station: upstream stability and editor polish

Prepared 2026-11-28 on `fix/upstream-stability-polish`, based on Reaction Station
0.9.7 (`818ca6552cb43ca94095c6a49732c0f74743a2f7`). Source reference:
OpenScreen v2.4.0 (`eb36b98b205b0b28e69935570f72267fd05b689c`).

## Changes

- Preserve transport intent during repeated cross-source seeks, including paused seeks
  that cancel a queued resume. Keep Reaction Station's readiness-gated transport and
  separate audio elements. Adapted from upstream PRs #1597 and #1613.
- Bound an export clip by the screen's duration, never by a shorter camera stream.
  Hold the last webcam frame through the tail; recover a clip-start seek within the
  camera's 0.5-second tail margin, and reject unreadable starts instead of silently
  omitting the clip. Screen-only clips use screen time without a webcam offset.
  Adapted from upstream #1569 and its clip-start validation helpers.
- Reserve half of logical CPU cores for Whisper decoding, attempt below-normal helper
  priority, and stop a timed-out inference helper before retrying. Preserve our Windows
  CPU-binary fallback and existing startup timeouts. Adapted from upstream #1595.
- Add source-pixel X/Y/width/height crop fields beside existing crop controls. Disabled
  until source dimensions arrive; commit on blur/Enter, clamp to the source frame,
  honour locked aspect ratios, and update our existing live effects draft. Includes
  upstream translations for all supported locales. Adapted from upstream #1389.
- Show speed-region output duration beside its multiplier (8 s at 2x = 4 s).
  Adapted from upstream #1557.

Upstream PR links use `https://github.com/getopenscreen/openscreen/pull/<number>`.
The existing MIT licence and credits remain in place.

## Validation

- App TypeScript check: passed.
- Test TypeScript check: passed.
- Biome: passed, with existing repository warnings.
- Translation validation: passed (all 15 locales).
- Targeted crop/playback/seek/speed/Whisper tests: passed.
- Full unit run: 331 files passed, eight suites could not import Electron because its
  binary had not yet been installed, and one reverse-copy integration assertion failed.
  After installing Electron, all eight affected suites were rerun successfully alongside
  crop and Whisper checks: 228 passed, one skipped across ten files.
- The reverse-copy failure at `electron/media/creativeClip.test.ts:82` also reproduces
  on an untouched worktree of base commit `818ca65` (one failed, two passed). This
  patch does not change creative-copy generation or that test. It is not a green full
  suite and remains a follow-up.
- Host: Node 24.22.3/npm 11.19.1, different from the repository's Node 22.22.1/npm
  10.9.4 pins. The pinned Windows build remains an outstanding check.
- Rust compilation/tests not run: Cargo and the vendored FFmpeg SDK are absent.
- No installer, release or GitHub Actions run was requested or dispatched.

## Before a test installer / release

Manually dispatch the existing Windows installer workflow against this branch after
Actions capacity is available. No workflow files, triggers, version or tags were changed.
The commit carries `[skip ci]`; the branch is outside the current automatic build
branch filters. Do not open/merge a PR into a build-triggering branch until ready.

On that build, check:

1. Open an existing project with original screen/microphone/desktop tracks, imported
   media, linked items, Shorts layouts and creative effects. Save and reopen it.
2. Play across two sources, repeatedly scrub between them while loading, pause during
   a load, and confirm picture, playhead and all audio remain aligned and stoppable.
3. Export four seconds of screen with 3.5 seconds of webcam followed by another
   four-second clip at 30 fps: expect 240 frames and the second clip at four seconds.
   Also cover camera offsets, split clips near the camera tail, no-camera clips,
   speed regions, MP4/GIF and independent microphone/desktop tracks.
4. Type crop dimensions, move handles, change ratio and reopen; compare live preview
   and exported framing, including portrait and transparent image media.
5. Transcribe while editing; force an inference timeout and confirm the old helper
   exits and a subsequent request can start a fresh helper.

## Deliberately deferred

No schema migration, GPU texture-ring/slot-release changes, decoder/colour overhaul,
layout-track replacement or shader-engine replacement is included. Voiceover pause/
resume is the next feature batch, as recommended separately. Saved-project format
remains schema 8.
