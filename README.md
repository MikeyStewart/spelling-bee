# Spelling Bee

A marquee-lights spelling bee slideshow. Live at **https://mikeystewart.github.io/spelling-bee/**

## Change the game name and words

Edit **`config.js`** — it's the only file you need to touch:

```js
window.SPELLING_BEE = {
  title: "Thankspelling Givingbee",   // game name on the title slide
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
| `Space` | Start / pause the clock (on the title slide: begin) |
| `R` | Reset the clock |
| `F` | Fullscreen |
| `M` | Mute / unmute |
| `Home` / `End` | First / last slide |

Presenter clickers work (they send Page Up/Down). The on-screen controls hide when the mouse is still. The slide number is kept in the URL, so a refresh keeps your place.

Run locally: open `index.html` in a browser, or `python3 -m http.server`.
