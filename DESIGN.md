---
name: "Steve's portfolio — implemented reference"
description: "The incumbent portfolio and its separate layout lab; the final homepage and replacement identity remain open."
colors:
  ground: "#101110"
  surface: "#1b1d1b"
  ink: "#ededdf"
  muted: "#b0b1a5"
  line: "#41443a"
  accent: "#edfa73"
  legacy-ground: "black"
  legacy-ink: "#cccccc"
  legacy-accent: "yellow"
typography:
  display:
    fontFamily: "'Portfolio Mono', monospace"
    fontSize: "clamp(24px, 3.3vw, 46px)"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "'Portfolio Mono', monospace"
    fontSize: "clamp(23px, 2.7vw, 36px)"
    fontWeight: 400
    letterSpacing: "-0.035em"
  title:
    fontFamily: "'Portfolio Mono', monospace"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.3
  body:
    fontFamily: "'Portfolio Mono', monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.7
  label:
    fontFamily: "'Portfolio Mono', monospace"
    fontSize: "12px"
    fontWeight: 400
  layout-label:
    fontFamily: "'Portfolio Mono', monospace"
    fontSize: "13px"
    fontWeight: 400
  legacy-display:
    fontFamily: "monospace"
    fontSize: "3vh"
    fontWeight: 100
  legacy-body:
    fontFamily: "monospace"
    fontSize: "1.8vh"
    fontWeight: 100
rounded:
  square: "0"
  legacy-category: "3px"
spacing:
  page-inline: "clamp(20px, 3.2vw, 56px)"
  control-block: "10px"
  control-inline: "15px"
  layout-control-block: "12px"
  layout-control-inline: "22px"
  project-copy: "15px"
  project-row: "32px"
  project-column: "22px"
  filter-row: "8px"
  filter-column: "18px"
  mobile-project-row: "25px"
  mobile-project-column: "16px"
components:
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    padding: "10px 15px"
  button-pressed:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ground}"
    padding: "10px 15px"
  layout-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.layout-label}"
    padding: "12px 22px"
  filter-button:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    padding: "8px 0"
  filter-button-selected:
    backgroundColor: "transparent"
    textColor: "{colors.accent}"
    typography: "{typography.label}"
    padding: "8px 0"
  search-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.square}"
    padding: "14px 15px"
    width: "min(100%, 550px)"
  project-card:
    textColor: "{colors.ink}"
  navigation:
    textColor: "{colors.ink}"
    typography: "{typography.label}"
  candidate-disclosure:
    textColor: "{colors.ink}"
    padding: "23px 0"
---

# Design System: Steve's portfolio

## Overview

**Creative North Star: "Open — no replacement identity approved"**

This is a descriptive scan of the existing portfolio and the implemented layout lab, recorded on December 1, 2026. It records code that exists; it does not freeze the lab as the final visual direction. Steve confirmed a general audience exploring his experiments and requested working grid, carousel, and sphere prototypes. The final homepage, replacement identity, new project selection, and final new copy remain open.

The incumbent site gives moving work the foreground, with dark backgrounds, monospace text, compact controls, and Steve's informal introduction. The separate `/portfolio/lab/` route extends that language with warmer neutrals, a locally hosted monospace face, and conventional document flow around the same collection. The unprefixed frontmatter tokens describe this lab. Tokens prefixed `legacy-` belong to the original homepage's own stylesheet and are not replacements for lab tokens. Existing project and About pages retain their owning styles. Surface mode and the comparison brief live in [.impeccable/surfaces/layout-lab.md](.impeccable/surfaces/layout-lab.md).

Steve's existing voice is first person, curious, and concrete: a question or observation leads into what he tried, how it works, and what changed. Preserve that causal explanation and its source credits. New interface phrases and candidate descriptions remain drafts; existing project text is not blanket permission for a rewrite. See [docs/content-and-voice.md](docs/content-and-voice.md) for the source evidence.

The local Halo Lattice homepage at `/portfolio/` uses the same type, neutral surfaces, and yellow-green controls as the layout lab. The rendered room fills the desktop viewport, with project text and navigation against the dark floor. On portrait screens the room sits in its own band above the controls. Vertical Transit opens in the glass display, which places full-resolution recordings and live 3D meshes between two curved panes. The LED view uses the same catalogue and navigation. The desk monitor follows the displays. See the [homepage brief](.impeccable/surfaces/halo-home.md).

**Key Characteristics:**

- Moving experiments and their images supply the visual variety.
- Dark monospace identity with compact, mostly flat controls.
- One project record supports readable and spatial browsing.
- Original content remains available alongside the comparison route.
- Final visual direction and additional project choices remain open.

## Colors

The lab uses a warm near-black ground, pale ink, muted secondary text, quiet dividing lines, and one yellow-green interaction accent. The frontmatter is the normative value list for this implemented reference.

### Primary

- **Yellow-green accent** (`accent`): pressed layout and motion controls, selected filter text, keyboard focus, text selection, and the current sphere card's outline. Project media retains its own colors.
- **Legacy yellow** (`legacy-accent`): category borders and selected or hovered categories on the original homepage only.

### Neutral

- **Warm near-black ground** (`ground`): the lab page and sphere-card backing.
- **Raised dark surface** (`surface`): media placeholders and the search field.
- **Pale ink** (`ink`): primary text, links, and hovered button borders.
- **Muted ink** (`muted`): summaries, category labels, help text, and supporting notes.
- **Olive-grey line** (`line`): section dividers, control borders, and the scrollbar thumb.
- **Legacy black** (`legacy-ground`) and **legacy grey ink** (`legacy-ink`): the original homepage's canvas-led presentation and text.

**The Source Scope Rule.** Apply each palette to its owning route. The lab palette is an implemented prototype reference, not approval to restyle the original homepage or every project page.

The sphere's subdued wireframe and candidate-row separators are local implementation details rather than a second accent system. Sidecar tonal ramps are generated swatch previews, not additional authored palette tokens.

## Typography

**Lab display, body, and labels:** IBM Plex Mono, regular (400), registered in CSS as `Portfolio Mono`, with `monospace` fallback. The WOFF2 is hosted at `public/lab-fonts/ibm-plex-mono-latin-400-normal.woff2`; retain its accompanying [OFL licence](public/lab-fonts/OFL.txt). The font swaps in after loading and font synthesis is disabled.

**Legacy homepage:** the system `monospace` stack with an authored body weight of 100 and viewport-height sizing. Browser fallback determines its actual rendered face. This remains a legacy observation, not a new display-type recommendation.

### Hierarchy

- **Display:** the lab collection heading uses the frontmatter display role, with balanced wrapping.
- **Headline:** the candidate-section heading uses the frontmatter headline role; its line height is not explicitly authored.
- **Title:** regular project titles use the title role. The first grid title is larger (24px). Carousel titles are larger again (28px desktop, 23px at the mobile breakpoint). Sphere titles are compact (13px).
- **Body:** project descriptions and masthead supporting text use the body role and a maximum measure of 65ch. Candidate explanations use a slightly looser line height (1.8) and measures of 70–75ch.
- **Labels:** navigation, filters, metadata, and status text use the label role. Layout switches use the layout-label role. Text stays in normal sentence or title case rather than a new uppercase label convention.
- **Legacy:** the introduction and About control use the legacy display size; the introduction description uses the legacy body size. Legacy category text is smaller (1.5vh).

There is no single mathematical type scale in the current implementation. Keep these observed roles distinct from a proposed future typography system.

## Layout

The lab follows normal page flow: masthead, collection heading and controls, project collection, collection help, candidate chooser, and footer. Fluid page padding uses the frontmatter page-inline token. At widths of at least 1700px, the main content, masthead, and footer are centered with a maximum width of 1800px. The original homepage separately uses a fixed full-viewport canvas and fixed overview controls; it has its own 600px About-control repositioning rule.

The lab's grid has three columns, with the frontmatter project row and column gaps. The first card spans two columns; its media ratio is 2.28, the second card's ratio is 1.14, and other grid media uses 1.5. At widths of at most 760px, the masthead and collection controls stack, the grid becomes two columns, and the first card still spans both. Its media ratio becomes 1.6; other grid media becomes 1.3. At widths of at most 380px, the grid becomes one column and the first card stops spanning.

The carousel uses native horizontal overflow and mandatory centered scroll snapping. Cards are at most 660px wide and otherwise 78vw; below the mobile breakpoint they use 83vw. Centering padding allows the first and last cards to align with the viewport center. The active card is full size and opacity; neighboring cards are slightly smaller and quieter. Media uses a 1.7 aspect ratio.

The sphere collection uses a bounded stage (height `clamp(470px, 62vh, 760px)`, fixed to 470px at the mobile breakpoint). Project links are placed on the sphere through DOM transforms over a decorative WebGL wireframe. Cards use widths of `clamp(155px, 17vw, 245px)` and retain the 1.7 media ratio. Titles remain visible; descriptions and categories are hidden in this mode. Full descriptions remain available in the grid and carousel. These are prototype composition details, not a requirement that future portfolio surfaces use a sphere.

The candidate chooser groups entries in native disclosures. Rows have a checkbox, labelled text, and an optional source link. At the mobile breakpoint, source links move under the text column. The search field is bounded by its frontmatter width and expands within narrow containers.

## Elevation & Depth

The lab has no authored box shadows. Borders, dark media backing, and spacing organize the document. Carousel depth comes from relative opacity and scale; sphere depth comes from projection, scale, opacity, and stacking order. Its wireframe is decorative and does not replace the project links. The legacy homepage retains its own WebGL/CSS3D layering and a translucent temporary popup; those are not an elevation scale for new lab components.

## Shapes

The lab is predominantly rectangular: straight section dividers, outlined controls, clipped media, and an explicitly square search field. Buttons have no authored pill treatment. The legacy category controls retain their small rounded corners from the frontmatter. The sphere's silhouette belongs to that browsing experiment, not to every component. No global rounded-card or shadow vocabulary has been introduced.

## Components

### Buttons and layout switches

Compact outlined controls use a thin line border (1px), the frontmatter padding, and a minimum height of 44px. Hover changes the border to primary ink. Pressed controls use the accent as their fill and ground as their text color. The three layout switches sit edge to edge with shared borders and expose their state through `aria-pressed` in a labelled group. On narrow screens they share the available width.

### Filters

Filters are text buttons rather than filled chips. They use muted text, no border, a minimum height of 40px, and the frontmatter filter padding. Selection changes the text to the accent and adds an underline with an offset of 7px. `aria-pressed` exposes the selection; color is accompanied by this text treatment.

### Project cards

Each project is one semantic link containing media, a heading, its existing summary, and category. There is one shared project manifest at `src/data/projects.js` for all three browsing modes. The selected project is retained across mode changes when it remains in the filtered collection. Images use cover cropping within each mode's media ratio; the original image and video assets remain intact.

Hovering a card scales its poster slightly (1.035) over 450ms with `cubic-bezier(.16,1,.3,1)`. Focus has its own visible outline. Videos are muted, looping previews layered over the poster; posters remain available when playback is paused or fails.

### Navigation and keyboard focus

The masthead keeps links to the original site and About page. A skip link becomes visible on focus and leads to the collection. Lab buttons, links, search, and disclosure summaries use an accent focus outline (2px) offset from the element (5px). The collection's sphere interaction area is focusable; left and right arrows step through projects in the carousel and sphere. When keyboard movement starts from a project link, focus follows the current project. Status and position text use semantic status or live-region markup.

These are implemented affordances and a completed review at the recorded scope. They do not assert a broad accessibility certification or physical-device qualification. Decorative arrow glyphs currently appear in the interface; they are not a newly approved icon system.

### Media and sphere controls

**The Deliberate Motion Rule.** Preview playback and automatic sphere rotation begin only after their explicit controls are activated; offscreen or hidden-document activity pauses.

Previews begin paused with `preload="none"` and no video source attached. The source is requested only after playback is enabled and a relevant card is onscreen. In the carousel and sphere only the current project can play. The sphere module and three.js view load when requested; initialization failure returns to the grid with a message. Previous and next buttons provide an alternative to dragging. Vertical touch scrolling is retained.

Sphere focus movement lasts 520ms with a quartic ease-out; optional rotation advances at 0.14 radians per second. Reduced-motion preference removes CSS transitions and smooth carousel scrolling and makes sphere focus changes immediate. It does not silently enable or disable the user's explicit playback and rotation choices.

### Search and candidate disclosures

The search field has a visible label, dark-surface fill, thin line border (1px), square corners, accent caret, and muted placeholder. Search reveals matching candidate groups and shows a plain empty state when nothing matches. Native disclosures retain their expected keyboard behavior. Checkboxes are paired with labels and use the accent color.

Candidate selection remains in local browser storage and can be exported as JSON. It does not add work to the published portfolio. Candidate descriptions are research notes pending review. Steve confirmed that realtime cropping refers to Retarget Lab.

## Do's and Don'ts

### Do:

- Do keep original project text, media, credits, and URLs available while comparing the lab.
- Do use the lab tokens within their recorded route and consult the legacy stylesheet for the original homepage.
- Do retain semantic project links, visible keyboard focus, native scrolling, and explicit motion controls.
- Do keep Steve's first-person curiosity and explain technical choices through their visible effects.
- Do mark new copy, candidate inclusion, and replacement visual directions as proposals until Steve chooses them.

### Don't:

- Don't present the implemented lab as approval for a final homepage or replacement identity.
- Don't turn the sphere, its condensed cards, or this surface's comparison strategy into a site-wide rule.
- Don't interpret a saved candidate choice as publication or rewrite existing descriptions wholesale.
- Don't inherit legacy viewport text sizing, zoom restrictions, or decorative glyphs as new design-system prescriptions.
- Don't infer broad accessibility certification, physical-device qualification, or deployment from this documentation.
