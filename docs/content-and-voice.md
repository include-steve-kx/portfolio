# Content, voice, and migration notes

Prepared December 1, 2026, from the working repository and live site. Baseline commit: `b3b5c7fcea7c81803cc927940c7fb3beb460f741`.

## What stays

The original collection has 11 projects: Warped Reality, Dora's Firefly, GLSL Comic Book, Interactive Cloth, Arboretum, buffer.js, Spatial Cursor, Spatial Measurement Tool, Customized 3D Gaussian Splatting viewer, Spatial AI, and Reer. There are nine local project detail pages, an About page, and external destinations for GLSL Comic Book and Reer. Their detail text, image sequences, videos, sketches, credits, source links, social links, and model files remain part of the portfolio.

The baseline contains 228 tracked public files, totaling 303,772,596 bytes. `content-manifest.json` records every path, byte count, and SHA-256. The About runtime modules and shared Back button code and CSS are the four documented exceptions. `scripts/verify-content.mjs` checks all other baseline hashes and checks that the production build contains every existing public file.

## How Steve writes

Evidence comes from `index.html`, `src/pages/*/init.js`, `public/*/index.js`, and `public/about/index.html`.

- First person and direct: the work begins with something Steve noticed, wanted to understand, or tried. Explanations stay close to the experiment.
- A question often opens the door: Warped Reality asks what happens when light or a camera behaves differently. This invites curiosity before implementation details.
- Technical details are concrete and causal: generate rays, change their directions, compare the result, explain the surprise. The process and sketches matter as much as the final image.
- The tone is playful: short asides such as “Guess what?” and “pretty darn trippy,” occasional emoji pointing at the work, and enthusiasm about an unexpected result.
- Project pages give room to exploration, false starts, parameter changes, and how a technique works. They are often lab notes rather than polished sales narratives.
- Named influences and original sources matter: Escher, Hockney, upstream renderers, and collaborators are explicitly connected to the work.

Keep that curiosity and specificity. Avoid turning the text into a service pitch, adding unsupported motivations or achievements, or putting identical enthusiastic phrases on every project. Keep small grammatical corrections separate from a rewrite; Steve has not authorized wholesale replacement of the existing text. A typo is not a voice requirement.

## Proposed new-copy examples

These are drafts for review, not quotations or approved replacements.

**Pond:** Tilt your phone, touch the water, or let it rain. The fish, plants, and ripples all live in the same little simulation.

**Elevator simulator:** Six elevators, fifteen floors, and a lot of people trying to get somewhere. Change the traffic, follow a car, and see where the queues start.

**Video retargeting:** What happens when a wide video has to fit a narrow screen? I built a little lab to compare cropping, warping, and seam carving, and see what each one does to the things inside the frame.

The lab uses Steve's existing introduction and project summaries. “Pick a way to wander” and the prototype navigation/help text are new draft interface copy.

## Technology assessment

The original architecture is already vanilla JavaScript, Vite 5.4, and three.js r170. The choice of tools is still suitable. A UI framework or server is not needed for this portfolio.

This worktree updates the build to Vite 8.4.0 and the bundled three.js dependency to r187, both checked against npm on December 1, 2026. Node support is `^20.19.0 || >=22.12.0`; the Pages workflow now uses Node 22.12.0. See the [Vite requirements](https://vite.dev/guide/). The original About page's standalone import map still pins its small camera/math dependency to three.js r171; unifying that route with the build can be a later migration after the repair is accepted. Most existing detail pages are static, independent modules under `public/`.

The stronger structural change is one project record shared by the grid, carousel, and sphere. New layouts live at `/portfolio/lab/`, leaving existing URLs available for comparison. The grid has semantic links, the carousel has native horizontal scrolling and arrow controls, and the sphere projects those same links through a lazily loaded three.js view. The sphere has keyboard controls and an automatic grid fallback if WebGL cannot initialize. Previews start paused; video bytes are requested only when playback is enabled and the relevant project is onscreen. Auto-rotation is explicitly started and can be paused. Reduced motion removes transition animation; media and rotation remain deliberate controls.

The homepage now opens in the Halo Lattice glass room. The room loads neighboring projects as visitors browse and shares the active project with the desk monitor. The LED view uses the same project collection.

## Project URLs and return navigation

- The original arrow is a compact link at the top of each local detail page. It restores the preceding detail page, the selected gallery exhibit, the lab's view and filter, or the selected screenshot in a timeline. [GOV.UK Back link guidance](https://design-system.service.gov.uk/components/back-link/)
- The link uses browser Back when the preceding entry can be verified. The destination in the link carries a same-site return location for a new tab or a browser without that history information. A direct visit opens the matching exhibit in the gallery when the visitor uses Back. [React Router history guidance](https://reactrouter.com/api/hooks/useNavigate#navigate-back-or-forward-in-the-history-stack), [Android navigation principles](https://developer.android.com/guide/navigation/principles)
- The build writes a real `work/<project>/index.html` for each case study with one shared template and script. GitHub Pages can serve a project URL on a cold load or refresh. Original project paths still resolve, and older `work/?project=…` links move to the new URL with their selected timeline and frame. [Open-source portfolio example](https://github.com/me-nayeem/my-portfolio), [Vite multi-page builds](https://vite.dev/guide/build.html#multi-page-app)

## About repair

The live page logged `RangeError: offset is out of bounds` at `Splatting.js:348`. The loader allocated a typed array from the HTTP `Content-Length` header and streamed decoded bytes into it. That header can be missing or describe the compressed transfer rather than the decoded body.

The repair reads the actual decoded response bytes, checks complete 32-byte splat records, and sends the full data to the existing worker. This 9.9 MB portrait now loads before rendering rather than progressively. Shader behavior, portrait data, camera choreography, and About text are preserved. Missing/truncated data and WebGL initialization failures now produce a message in the existing About drawer. Regression tests exercise actual chunked and gzip HTTP responses.

## Editorial choices

Steve confirmed a general audience exploring his experiments, chose nine additions, and requested the glass and LED rooms alongside the layout lab. The candidate chooser stores further choices in the browser and exports them as JSON.

Steve confirmed that realtime cropping is Retarget Lab. Some older folders are tutorials, forks, collaborative work, or alternate versions. The inventory labels that uncertainty and retains a full discovery appendix instead of claiming they are all original finished work.

## Review and continue

Run `npm ci`, `npm run dev -- --port 8084`, and open the printed URL with `/lab/` appended. To verify: `npm test`, `npm run build`, and `npm run verify:content`. Runtime version changes are pinned by `package-lock.json`.

Use `docs/project-inventory.md` or the browser candidate chooser to select additions. Save the choices, then prepare selected project media and descriptions and decide how the experiment modes should appear in the final site. No push, merge, Pages deployment, or new Site publication was performed.
