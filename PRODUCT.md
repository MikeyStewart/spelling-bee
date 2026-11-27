# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated (implied by "public webpage hosted on my GitHub"): plain static HTML/CSS/JS, no build step, deployed with GitHub Pages from the `spelling-bee` repo (mikeystewart.github.io/spelling-bee).

## Users

A host running a spelling bee for adults — a party, office social or quiz night. The host drives the slideshow on a laptop that's usually mirrored to a TV or projector; players watch the shared screen from across a room.

## Product Purpose

A presentation-style spelling bee: one title slide naming the game, then one slide per word. The host reads the word aloud, a player spells it against a countdown timer. Success = the room can read it from the back, the pacing feels like a game show, and the host can swap the title and word list in seconds without touching layout code.

## Capabilities and Constraints

- One title slide, then exactly one word per slide.
- Per-word countdown timer.
- Title and word list live in one obvious, easily edited config spot.
- Keyboard-driven (presenter clicker friendly: arrow keys / space / page up/down).
- Slide and element transitions should feel lively and fun.
- Open decisions: no definitions, no speech synthesis, no hidden-word reveal (not requested).

## Evidence on Hand

No content supplied; placeholder title and ~10 sample words to be replaced by the host.

## Product Principles

1. Legible from the back of the room beats everything.
2. The host should never have to fight the tool mid-game.
3. Editing content must not require reading the code.
4. Fun comes from motion and tension (the clock), not clutter.

## Accessibility & Inclusion

Respect `prefers-reduced-motion`; high contrast for projectors in lit rooms.
