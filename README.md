# Spelling Bee

A marquee-lights spelling bee slideshow. Live at **https://mikeystewart.github.io/spelling-bee/**

## Change the game name and words

Edit **`config.js`** — it's the only file you need to touch:

```js
window.SPELLING_BEE = {
  title: "Thankspelling Givingbee",   // game name on the title slide
  timer: true,              // false = no countdown clock
  secondsPerWord: 30,       // countdown length
  sound: true,              // ticks in the last 5s + buzzer at zero
  words: ["rhythm", "liaison", "pharaoh"],  // one slide per word
};
```

On GitHub: open `config.js` → pencil icon → edit → **Commit changes**. The site updates in about a minute.

## Hosting the game

| Key | Action |
| --- | --- |
| `→` / `Page Down` / `Enter` | Next slide |
| `←` / `Page Up` | Previous slide |
| `Space` | Start / pause the clock (before the game: open the curtains, then begin) |
| `R` | Reset the clock |
| `F` | Fullscreen |
| `M` | Mute / unmute |
| `Home` / `End` | First / last slide |

Presenter clickers work (they send Page Up/Down). The on-screen controls hide when the mouse is still. The slide number is kept in the URL, so a refresh keeps your place.

Run locally: open `index.html` in a browser, or `python3 -m http.server`.

## Presenter mode

Open **https://mikeystewart.github.io/spelling-bee/presenter.html** on your laptop. The page isn't linked from anywhere and asks search engines not to index it, but anyone with the link can open it.

1. Click **Open audience screen**, drag the new window onto the TV, and double-click it for fullscreen. The audience first sees closed red curtains with “Game starting soon…”. Press **Open curtains** (or →) and the curtains part as the title sign lights up.
2. Each word slide shows you the word, how to say it, a definition, an example sentence, and any words that sound the same.
3. Type the contestant's letters as they say them. They appear on the TV live. Press **Enter** to submit.
   - Correct: the bulbs flash in celebration.
   - Wrong: the lights flicker out, the guess turns red and falls away, and the right spelling drops in.
4. **Space** starts/pauses the clock, **Esc** clears the guess, and **← →** change slides. You can also type into the audience window; the keys are sent to the presenter page.

**Reset game** (click twice to confirm) clears every guess and closes the curtains again.

**Game & words** lets you change the title, turn the countdown timer on or off, set its length, toggle sound and edit the word list, and **Shuffle order** randomises the words. Changes are saved in that browser only. To make them permanent, use **Copy as config.js** and paste it over `config.js` on GitHub.
Presenter notes for each word live in `word-notes.js`, and you can also edit them per word on the presenter page.
