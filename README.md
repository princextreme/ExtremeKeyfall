# 🎹 Extreme Keyfall

A free piano learning web app for kids. It listens to a real piano through the microphone, shows which finger to use on which key, and turns practice into a game.

**Play it:** open the GitHub Pages link of this repository on a tablet, laptop or phone (Chrome, Edge or Safari).

## What it does

- **Listens to your real piano.** The microphone detects every note you play (works with acoustic pianos, digital pianos and toy keyboards). Chords are checked note by note.
- **MIDI keyboards.** Plug a digital piano in with USB (Chrome / Edge) for perfect detection, chords included.
- **Finger guides.** Every note shows its finger number (1 = thumb … 5 = pinky), the keys light up in the hand's colour, and a picture of both hands lights the finger to use.
- **Three ways to play each song**
  - 🐢 **Learn** – the song waits until you play the right key.
  - 🚀 **Play along** – keep up with the beat, with Perfect / Good timing.
  - 👂 **Listen** – hear it first and watch the fingers.
- **Falling notes or real sheet music** (treble and bass clef), with note names as C D E, Do Re Mi, or hidden.
- **Hands separately or together** – the app plays the other hand for you.
- **Tempo slider, metronome, count-in and loop any bars** for practising the hard part.
- **24 lessons in 5 units** – from Middle C to both hands, chords, Christmas songs and Minuet in G. All tunes are traditional / public domain.
- **Games:** Note Detective (read notes on the staff), Ear Ninja (ear training), Key Finder.
- **Free Play** piano with a recorder, plus a "what note did I play" display.
- **Stars, XP, daily goal ring, streaks and badges.**
- **Several kids on one device**, each with their own progress.
- **Parents page** (behind a little maths question): practice minutes per day, song results, daily goal, unlock all, note-name style.
- **Works offline** after the first visit and can be installed to the home screen. No account, no ads, no data leaves the device.

## Tips

- Use headphones for the app's own sounds so the microphone only hears the piano.
- Mic & Keyboard screen: adjust sensitivity, timing delay, and "any octave counts" for small keyboards.
- Computer keys A W S E D F T G Y H U J K also play notes (Z / X change octave).

## Tech

Plain HTML, CSS and JavaScript (ES modules), no build step and no server. Pitch detection uses the Web Audio API with the YIN algorithm plus onset detection, and an FFT check for chords. Sounds are synthesised in the browser.

Run locally: `npx serve .` and open http://localhost:3000 (the microphone needs `https` or `localhost`).

## License

MIT
