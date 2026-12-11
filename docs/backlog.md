# Polish backlog

Things noticed in reviews, to fix in a polish pass.

- Home screen is clean but plain for "colorful and fun": add life (for example
  avatars idling or bouncing in the background).
- Avatar at alpha < 1: overlapping parts show through. Draw to an offscreen layer
  first, then composite with alpha.
- Brawl: name tags overlap when players bunch up (offset or fade overlapping tags).
