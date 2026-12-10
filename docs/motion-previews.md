# Moving project previews

The layout collection has 20 silent, ten-second video previews. Grid cards play while visible; carousel and sphere play the current card. The pause button stops the previews. Reduced-motion and data-saving preferences start with posters instead, with an explicit play option. Each poster comes from its own recording at one second.

The nine new project pages use the same recordings in native video players, with galleries and selected histories below. The homepage displays the recordings on both the glass and LED arcs. Dora’s Firefly, Interactive Cloth, GLSL Comic Book, and Reer are live exhibits in those two room views.

Eleven previews were recorded from local applications on December 8, 2026: the nine new projects, GLSL Comic Book and a recovered Reer homepage study. Fieldframe was recorded on an isolated iPhone simulator using its native demo mode. LOOKOUT runs the complete current Aerial application, using real charts and clearly identified sample vessels, hazards and environment inputs. Cyberia stays in the warehouse with its authored image treatment and third-person camera. Aer0lith uses the original flight version and chase camera 2; Steve explicitly excluded the newer plane-control and motorcycle branches. The December 10 Aer0lith take uses the same flight seed and starts at the same point in the cave. The browser rendered each frame at a fixed simulation interval for smooth 30 fps playback.

The other nine previews are excerpts of the existing original demos. Their cards say “original demo.” These excerpts preserve the available source resolution and do not claim to be fresh recordings of current builds. Their recording dates are unknown. The Reer source folder also has no version history, so its preview is identified as a recovered local study.

The public [recording manifest](../public/project-previews/manifest.json) records source revisions, capture kind, dimensions, duration, hashes, excerpt positions and captions. The same research record is saved in [the December 8 source audit](research/project-previews-20261208.json). The small presentation index is [project-previews.json](../src/data/project-previews.json).

Capture preparation ran only in private copies. Those adapted copies, their servers and the temporary simulator were removed afterward. Original source worktrees, existing public assets, selected history images and design files matched their starting records. Private raw captures and verification records remain under `.capture-work/motion-20261208/`, which is ignored by Git.

Run `npm run build`, then `npm run verify:previews` to check all preview files and their built copies. The check verifies twenty ten-second silent H264 recordings, matching posters and provenance, plus the original Aer0lith selection. `verify:content`, `verify:work` and `npm test` cover the preserved original content and selected histories.
