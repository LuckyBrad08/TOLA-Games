# Goodnight Stories

Six narrated bedtime stories for a five-year-old, on a phone held upright. Separate from Pip's Learning Garden:
its own page, icon, install and offline storage. It shares no code, so this folder can be moved to its own repository as it is.

- **Narrator**: recorded in advance with the Kokoro-82M voice model (British voice `bf_emma`). Each word lights up as it is read.
- **Choices**: two picture choices in each story. If nobody taps for 14 seconds, the story chooses and carries on.
- **Taps**: things in the pictures move and play a soft note. The narrator is never interrupted.
- **Ending**: the characters fall asleep, the screen goes dark, and the phone is allowed to switch its screen off.
- **Narrator on / You read** (top right): turns the voice and automatic page turning off, for reading aloud yourself.

## Install on the phone
Open the `bedtime/` page in Chrome, tap **⋮**, then **Install app** or **Add to Home screen**.
Wait for "All stories saved" at the bottom (about 8 MB). After that it works without internet.

## Change or add a story
Words, choices and pictures are all in `stories.json`. A picture is written as `place|thing x y size|thing:mood x y size`;
the places and things are listed in `art.js`.

1. Edit `stories.json`.
2. Record the narrator (only changed lines are recorded): see the top of `tools/narrate.py` for what it needs.
   `--voice af_heart` gives an American voice, `--speed` the pace.
   If a name is said wrongly, add it to `SAY` in that file.
3. Run `python3 tools/build.py`, so that installed phones pick up the change.

## Credits
Voice: Kokoro-82M (Apache 2.0). Fonts: Andika and Grandstander (SIL Open Font License).
