---
name: Spelling Bee
description: A marquee-lights spelling bee slideshow, read from the back of the room.
colors:
  night: "#170d22"
  night-2: "#241433"
  enamel: "#c8243f"
  enamel-dark: "#8e1529"
  enamel-light: "#e2475f"
  panel: "#fff4dc"
  panel-edge: "#f2dfb6"
  ink: "#1b1020"
  bulb: "#ffd25a"
  bulb-hot: "#fff3c4"
  bulb-off: "#4a2a3a"
  pink: "#ff4f6d"
  floor-text: "#e9d6f2"
  floor-dim: "#a98fba"
typography:
  display:
    fontFamily: "Bungee, Arial Black, sans-serif"
    fontSize: "calc(var(--tile) * 0.92)"
    fontWeight: 400
    lineHeight: 1
  headline:
    fontFamily: "Bungee, Arial Black, sans-serif"
    fontSize: "clamp(30px, 6vh, 64px)"
    fontWeight: 400
    letterSpacing: "0.02em"
    fontFeature: "tnum"
  label:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(18px, 3.2vh, 34px)"
    fontWeight: 700
    letterSpacing: "0.08em"
  label-quiet:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(18px, 3.2vh, 34px)"
    fontWeight: 500
    letterSpacing: "0.08em"
rounded:
  key: "6px"
  pill: "999px"
  bulb: "50%"
spacing:
  dock: "6px"
  floor: "clamp(16px, 3vw, 40px)"
  scene: "clamp(18px, 4.5vh, 48px)"
components:
  control-button:
    backgroundColor: "transparent"
    textColor: "{colors.floor-text}"
    rounded: "{rounded.pill}"
    size: "48px"
  control-button-timer:
    backgroundColor: "{colors.bulb}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "48px"
  control-button-timer-hover:
    backgroundColor: "{colors.bulb-hot}"
  control-dock:
    backgroundColor: "{colors.night-2}"
    rounded: "{rounded.pill}"
    padding: "6px"
  marquee-sign:
    backgroundColor: "{colors.enamel}"
    width: "min(92vw, 1500px)"
    height: "min(56vh, 60vw)"
  letter-panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.display}"
  floor-line:
    textColor: "{colors.floor-text}"
    typography: "{typography.label}"
  floor-key:
    textColor: "{colors.floor-text}"
    rounded: "{rounded.key}"
    padding: "0 0.35em"
  clock:
    textColor: "{colors.bulb}"
    typography: "{typography.headline}"
  clock-hot:
    textColor: "{colors.pink}"
---

# Design System: Spelling Bee

## Overview

**Creative North Star: "The Theatre Marquee"**

The whole product is one physical object on a night stage: a red enamel sign ringed with real bulbs, framing a warm backlit letter board into which black sign letters are slotted. Everything else lives on the stage floor beneath it in small condensed capitals, or in a quiet control dock that fades away when the host stops moving the mouse. Density is minimal by design: one sign, one line of floor text, one dock.

The world is lit, not decorated. Light comes only from things that would emit it in a real theatre (bulbs, the backlit panel, the lit clock numerals); the night around them stays dark and flat. Motion is mechanical and theatrical: signs swing in on a 3D slide, power on with a stepped flicker, letters drop into the track with a swing, and the bulbs themselves are the countdown.

Legibility from the back of the room governs every size. Display type is fitted to the panel at runtime, not set from a scale.

**Key Characteristics:**
- One marquee sign per slide, filling roughly 92vw by 46 to 56vh.
- Dark aubergine stage, red enamel frame, cream backlit panel, black slotted letters.
- Warm bulb gold is the only lit color at rest; hot pink exists only for the final seconds and time-up.
- Bungee for anything on or lit by the sign; Barlow Condensed uppercase for stage-floor information.
- Stepped, power-flicker motion; full fade fallback under reduced motion.

## Colors

A night-theatre palette: one deep stage, one enamel red, one warm cream light source, and two lamp colors that carry state.

### Primary
- **Marquee Enamel** (enamel): the sign body that frames every slide. Its darker sibling **Enamel Shadow** (enamel-dark) draws the 3px ring where the panel meets the frame; **Enamel Highlight** (enamel-light) is the reserved light step of the same paint.

### Secondary
- **Bulb Gold** (bulb): lit bulbs, the clock numerals, the primary (timer) control, focus rings, and text selection. It means "on" and "go".
- **Filament White** (bulb-hot): the hot core of a lit bulb and the timer control's hover state.
- **Dead Bulb** (bulb-off): unlit glass. Bulbs never disappear; they go dark.

### Tertiary
- **Final-Seconds Pink** (pink): bulbs and clock in the last 5 seconds and at time-up. Nowhere else.

### Neutral
- **Night Stage** (night): the page ground; fades into **Stage Floor** (night-2) across the bottom 28%, which also tints the control dock.
- **Backlit Panel** (panel), vignetting to **Panel Edge** (panel-edge): the letter board, lit from behind.
- **Sign Ink** (ink): slotted letters and text on gold.
- **Floor Lavender** (floor-text): stage-floor text, icon strokes, word counts.
- **Floor Dusk** (floor-dim): secondary floor text (hints, "of 12"), disabled timer icon.

### Named Rules
**The Pink Is The Alarm Rule.** Final-Seconds Pink appears only when time is nearly or fully gone. Never use it for decoration, emphasis, or branding.

**The Only Lights Glow Rule.** Glow is native to this world, but only on things that emit light: bulbs and the lit clock. Signs, panels, text, and the page carry no halos.

## Typography

**Display Font:** Bungee (with Arial Black)
**Label Font:** Barlow Condensed 500/700 (with Arial Narrow)

**Character:** Bungee is the signage letter: blocky, uniform caps that read as physical tiles. Barlow Condensed is the stage-floor voice: tall, narrow, quiet caps that never compete with the sign.

### Hierarchy
- **Display** (Bungee 400, fitted per slide as 0.92 of the computed tile unit, line-height 1): the word or title on the letter board. Each glyph sits in its own tile cell (0.78 by 1.12 tile units, 0.07 tile gap) between two letter-board rails at cap line and baseline.
- **Headline** (Bungee 400, clamp(30px, 6vh, 64px), 0.02em, tabular numerals): the clock only.
- **Label** (Barlow Condensed 700, clamp(18px, 3.2vh, 34px), 0.08em, uppercase): floor info such as "Word 3 of 12"; the live number is set in Floor Lavender, the rest in Floor Dusk.
- **Label Quiet** (Barlow Condensed 500, same size and tracking): control hints, with inline keycaps.

### Named Rules
**The Fit The Board Rule.** Sign letters are sized by fitting the longest line into 90% of panel width and 84% of panel height. Never set display type at a fixed size.

**The Floor Stays Small Rule.** Nothing under the sign rivals it: floor text is uppercase condensed and stays at or under 34px.

## Layout

A single centred stage. Each slide is a full-viewport column (sign, then floor) centred with extra bottom padding (4vh top, 12vh bottom) so the sign sits slightly high. The sign is min(92vw, 1500px) wide; min(56vh, 60vw) tall on the title and min(46vh, 50vw) on word slides. Bulb size is computed from the sign (5% of its shorter side, clamped 9 to 24px), and the sign's padding and corner radius derive from it. Bulbs are spaced about 2.3 bulb-diameters apart, laid clockwise from top-left.

The control dock is fixed at bottom centre, respecting the safe-area inset, and hides with the cursor after idle.

At 640px and below, the sign becomes 94vw by 34vh (26vh for words), floor items stack in a column with a 6px gap, and keyboard-only hints are swapped for touch hints (also on any hover:none device).

## Elevation & Depth

Depth is physical and theatrical: one heavy drop shadow grounds the sign on the stage, an inset shade makes the panel read as recessed behind the frame, and light, not shadow, carries everything else.

### Shadow Vocabulary
- **Sign drop** (`box-shadow: 0 30px 60px -20px rgba(0,0,0,0.7)`): under the marquee only.
- **Panel recess** (`box-shadow: 0 0 0 3px enamel-dark, 0 4px 14px rgba(0,0,0,0.35) inset`): the letter board sitting inside the frame.
- **Lit bulb** (`0 0 0.6b rgba(255,210,90,0.9), 0 0 1.8b rgba(255,170,60,0.45)`, b = bulb size): the real glow of an on bulb; pink equivalent for hot bulbs.
- **Dock float** (`0 0 0 1px rgba(233,214,242,0.12) inset, 0 10px 30px rgba(0,0,0,0.4)`): the control dock.

### Named Rules
**The Power State Rule.** A sign that is off is dimmed (brightness 0.35, saturate 0.6), never removed or faded. Powering on is a stepped flicker, not a smooth fade.

## Shapes

Rounded rectangles and circles, all derived from the hardware. The sign's corners are 1.2 bulb-diameters and the panel's 0.5, so the frame scales with its lights. Bulbs are perfect circles with an off-centre radial highlight. Controls are pills (999px). Keycaps are outlined in currentColor with a gentle 6px radius and a 2px stroke. Icons are inline stroked SVG (2.2 to 2.4 stroke, round caps and joins).

## Components

### Marquee Sign (signature)
Red enamel frame, bulb ring, recessed backlit panel. Two states: off (panel dimmed) and on. Entering: slides in from 125vw with a 24deg Y-rotation, 0.86 scale and 6px blur over 820ms on the expo-out curve; leaving reverses on an ease-in over 560ms.

### Bulb Ring / Countdown (signature)
The bulbs are the timer. Modes: sweep (light up clockwise over 420ms), chase (every third bulb dimmed, stepping every 130ms), timer (bulbs extinguish clockwise in proportion to elapsed time; dim when paused), hot (last 5s: pink, blinking off for 220ms each second), done (whole ring flashes pink at 150ms for 1.8s, then holds dim pink).

### Letter Tiles
Black Bungee letters in fixed-ratio cells on rails. On power-on they drop from above with a swing (-16deg to 5deg to -2deg to rest, 640ms, staggered). At time-up the panel flickers in 5 steps and the sign shakes horizontally.

### Clock
Bulb Gold Bungee numerals with a soft gold glow; turns pink when hot; reads "Time!" at zero.

### Buttons
- **Shape:** 48px circles (999px radius) inside the dock.
- **Primary (timer):** Bulb Gold fill, Sign Ink icon; hover to Filament White. Disabled on the title slide (faint lavender wash, Floor Dusk icon).
- **Secondary (prev, next, sound, fullscreen):** transparent, Floor Lavender stroked icons; hover adds a 10% lavender wash. Disabled at 30% opacity.
- **Focus:** 2px Bulb Gold outline at 2px offset.

### Navigation (Control Dock)
A Stage Floor pill at 85% opacity with a hairline inner ring, 6px padding and gap, and a 1px divider before utility buttons. Fades and drops 12px over 400ms when the host goes idle.

### Floor Line
Uppercase condensed info row under the sign, with outlined keycaps for keyboard hints.

## Do's and Don'ts

### Do:
- **Do** keep one marquee sign per slide and fit its letters to the board at runtime.
- **Do** let the bulb ring carry time; the clock numerals only confirm it.
- **Do** reserve Final-Seconds Pink for the last 5 seconds and time-up.
- **Do** use stepped brightness flickers (steps(4) to steps(5)) for power changes and the expo-out curve (cubic-bezier(0.16, 1, 0.3, 1)) for arrivals.
- **Do** swap every motion for a short opacity fade under prefers-reduced-motion, with the bulb ring falling back to chase.

### Don't:
- **Don't** put glow on anything that is not a light source; the stage and sign carry no halos.
- **Don't** put a word on flat colour without the sign; the marquee is the frame for every slide.
- **Don't** set floor text larger than the clock or in Bungee.
- **Don't** remove unlit bulbs; show them as dark glass.
