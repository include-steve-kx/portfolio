# Steve's portfolio

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary audience is a general audience exploring Steve's experiments. Steve confirmed this on December 1, 2026.

## Product Purpose

Let people explore Steve's computational art, spatial interfaces, games, and other experiments, see them in motion, and read how they were made.

## Capabilities and Constraints

- Preserve all existing projects, videos, images, text, credits, and URLs.
- Keep the implementation simple: JavaScript, Vite, and three.js. The current site is static and deployed to GitHub Pages under `/portfolio/`.
- Steve requested working browser prototypes for grid, carousel, and sphere layouts. These are experiments; the final layout and visual direction are undecided.
- Steve selected Vertical Transit, the newer buffer.js experiments, Pond, Aer0lith, Fieldframe, Retarget Lab, Cyberia, Escher infinite 2, and his LOOKOUT Aerial contributions for inclusion on December 1, 2026.
- Add source-grounded project text, actual screenshots, and explanatory diagrams for these selected projects. Preserve the original buffer.js write-up alongside its new material.
- Build an interface-history viewer: the screenshot stays centered, with a bottom thumbnail timeline that responds to hover, dragging, touch, and keyboard controls.
- Use matched starting conditions and camera views within a comparison track. Record real source commits or explicitly labelled recovered folder snapshots; do not fabricate absent history. Aer0lith uses camera mode 2. LOOKOUT may use isolated, clearly labelled artificial vessel/alert fixtures; production code stays unchanged.
- Cyberia, Aer0lith, and LOOKOUT each have one chronological image pool, including several feature captures from the same revision. Provide hover/drag scrubbing, drag and keyboard/button reordering, direct position entry, add/remove/restore, and saved use choices. Store order/index/inclusion in localStorage and added file bytes in IndexedDB; exports bundle the complete curation for a later changelog build.
- Cyberia uses native third person; Aer0lith uses native camera2 / CHASE; LOOKOUT uses native Skyview behind the boat. Cyberia's selected saved profile is from localhost:5174, explicitly chosen by Steve; Aer0lith uses its current saved profile. Adopt these as whole-app source defaults before recapturing. Keep their native effects rather than adding clarity overrides.
- The other six new projects use focused galleries of interfaces, designs, concepts and mechanisms, without app-history controls.
- Repair the About page's Gaussian splat viewer.
- Current content remains available while experimental layouts are developed on a separate route.

## Brand Commitments

Keep Steve's first-person, curious, informal voice. Existing text is source material, not permission to rewrite it. The current site introduces itself with “Hello there👋 I'm Steve” and “I have a thing for moving pixels, as you can probably see.”

## Evidence on Hand

- Eleven projects instantiated by `index.js`, including nine local project detail pages and two external destinations.
- `public/about/` contains the About text, splat renderer, and its camera behavior.
- `public/` contains existing project footage, images, models, and page modules.
- Additional project evidence exists in Steve's local checkouts and connected GitHub account. Local presence alone does not establish original authorship; forks and tutorials need attribution.

## Product Principles

- Let the experiment lead.
- Offer readable, accessible navigation alongside spatial exploration.
- Use one project record across browsing modes.
- Keep original content and distinguish proposed copy from Steve's existing words.
- Keep candidate selection and final publication separate.

On December 8, Steve selected the history images and asked to build their progression viewers. Remove the excluded history candidates from public assets while retaining the original portfolio content. Aer0lith and Cyberia each use one selected timeline. LOOKOUT uses three focused timelines for the world near shore, sensor/hazard presentation, and bridges; charted rocks, shallows and channel aids join the world timeline. The same reusable image-and-thumbnail viewer serves all five sequences, while local curation remains available separately.
