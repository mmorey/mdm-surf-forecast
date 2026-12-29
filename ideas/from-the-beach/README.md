# Idea: from the beach

Status: an idea for later, saved on December 29, 2026. The site does not use it.

You stand on the sand and look out to sea. Each swell rises on the horizon where it comes from. It was design G in a comparison of swell compasses for the "Right now" box.

To see it, run `npm start` and open http://localhost:8051/ideas/from-the-beach/. The page needs no other file, and uses sample readings for the four shores.

## What it shows

- The middle of the horizon is the direction that the beach faces (`beach.faces` in `js/shores.js`).
- A taller hump has more energy, and a wider hump has a longer period. Blue is groundswell, and orange is wind swell.
- The white lines move toward the beach. A longer period moves faster.
- The purple arrow points the way the wind blows, and up is out to sea. So an arrow that points up is offshore wind.

## Open questions

- It shows only the sea in front of the beach, 92 degrees to each side. A swell from farther to the side is left out, such as an east swell on the North Shore. It needs a mark at the edge.
- The sky has one light and one dark version. It could follow the real sunrise and sunset (`js/sun.js`).
- With more than four swells, the row of labels is too wide.
- The numbers must go through `js/units.js`.

## As an iOS widget

- A web app on the Home Screen cannot add a widget. It needs a small native app with WidgetKit, and an Apple Developer Program membership to share it.
- For a quick trial without an app of our own, the Scriptable app can draw a widget with JavaScript.
- A widget is a still picture that iOS draws again some dozens of times a day at most. So the white lines cannot move all the time. The buoys report every 30 minutes, which is a good fit.
- The drawing is simple shapes, so SwiftUI `Canvas` can draw it. The medium size fits the wide view. The small size has room for one or two swells.
- A widget should download one small reply. The Cloudflare Worker could make it, with swells, wind, surf and tide for each shore. The Worker has only 10 ms of processor time for each request, so a timer or a GitHub Action may have to split the spectrum.
