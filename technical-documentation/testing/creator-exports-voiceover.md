# Creator exports and pauseable voiceovers

Prepared 2026-11-28 on `fix/upstream-stability-polish`, on top of `836d0cb`.

## Editor controls

- Export now has **Audio only** and **Subtitles** beside MP4/GIF.
- Audio: M4A/AAC or WAV, complete mix, recorded desktop, recorded microphone,
  embedded recording sound, or an individual audio group. Split fragments of an
  imported group stay together. Muted/disabled tracks remain excluded by the normal
  scene builder; selecting one with no audible placement reports an error.
- Audio choices change only a temporary scene/clip list. Project state, original
  recordings and the existing timeline's mute/solo settings are not rewritten.
- Audio exports use the existing compositor mix at the selected video frame grid,
  followed by FFmpeg extraction. This keeps the existing trim, speed, level, fade,
  ducking and limiter behaviour. It is not an instant file copy. M4A copies the AAC
  stream; WAV decodes that AAC mix to 24-bit PCM, so it is not a lossless-original
  audio mastering path. AAC bitrate can be selected in the audio panel.
- Audio output is staged beside its destination and published only after successful
  conversion. Cancellation covers native rendering and conversion, cleans temporary
  files and preserves an existing destination. An old native addon that cannot cancel
  a running MP4 refuses cancellation and finishes normally, as existing video exports do.
- Subtitles: SRT or WebVTT, original transcript/current caption language/an available
  translation. Uses the same caption cues and words-per-line as burn-in, projected
  through cuts and speed changes. Captions need not be visibly enabled. No transcript
  cues means no file. Subtitle writes are staged before replacement.
- Voiceover: Pause/Resume beside Stop. Uses the same MediaRecorder and original
  placement anchor throughout. Paused time is excluded from duration and the end-of-
  timeline limit. Pause/resume controls the timeline transport separately from the
  callback that captures the anchor. Empty recordings cannot become media-bin assets.

## Upstream references

OpenScreen v2.4.0 at `eb36b98b205b0b28e69935570f72267fd05b689c`:

- Voiceover pause/resume: https://github.com/getopenscreen/openscreen/pull/1495
- Empty-take protection: https://github.com/getopenscreen/openscreen/pull/1596
- Subtitle timing/formatting: `src/lib/ai-edition/captions/subtitleFile.ts` and tests
  ported to Reaction Station's schema version constant and existing caption model.
- Audio extraction: same rendered-mix approach as upstream's `exportAudio` /
  `audioExport.ts`, adapted to a streamed main-process FFmpeg job and visible editor
  controls rather than an agent-only tool. No upstream timeline/schema migration.

## Validation

- App and test TypeScript checks passed.
- Biome passed with the same 18 existing repository warnings.
- i18n validation passed for all 15 locales. New creator-export labels currently use
  English fallback text; upstream translations cover voiceover pause/resume messages.
- Full unit run: **343 files passed; 4521 tests passed, one skipped, one failed**.
  The failure is the existing `electron/media/creativeClip.test.ts:82` reverse-copy
  assertion documented in `upstream-stability-polish.md`, also reproduced on the
  untouched base. No reverse-copy code was changed in this batch.
- Targeted UI/integration checks cover voiceover pause/resume duration and anchor,
  cancellation/unmount, empty takes, export format/quality requests, subtitle writing
  without burn-in, no-transcript refusal, native client cancellation errors, track
  isolation, and MP4/GIF export regressions.
- Real FFmpeg tests produce and probe WAV/M4A outputs, verify duration/no video track,
  and cover native-phase cancellation and conversion failure preserving destinations.
- The final duration-freeze adjustment was rechecked in the targeted suite: 19 tests
  passed across voiceover, audio-file export and native client tests.
- Development host is Linux, Node 24.22.3/npm 11.19.1. Windows native/GPU and physical
  microphone capture are not certified by these tests; no Windows runtime or compiled
  native capture/compositor binaries are available here. No installer was built.

## Windows test pass after Actions capacity returns

Manually dispatch the existing installer workflow against this branch after December 1.
No workflow, tag or version bump is part of this commit; `[skip ci]` suppresses CI.
Do not merge/open a build-triggering PR yet.

1. Open an existing Reaction Station project; confirm its original tracks, bin,
   layouts, effects and saved edits still load.
2. Record voiceover: speak, pause for ten seconds, resume, stop and confirm. Check
   one take at its original timeline position, with no ten-second hole. Repeat stop
   while paused, Escape, popup close, restart and automatic stop at timeline end.
3. Export the full mix and separate desktop/microphone/imported tracks to WAV/M4A;
   compare audible timing, trims, levels, fades and ducking against MP4. Check mute,
   disabled tracks, split groups, cancel, overwrite, and opening the output folder.
4. Export SRT/WebVTT for a transcribed project with trims and a speed region. Check
   original/translated words and sync in a subtitle-capable player. Check no-transcript
   refusal and confirm burn-in visibility was not changed.

The prior stability batch's native export-tail and playback checks remain required.
No release promotion is implied by the local checks.
