## Welcome to my new Portfolio

## Run locally

Run `npm ci` and `npm run dev`, then open `/portfolio/` on the printed local server. The gallery opens on Vertical Transit. Use the category tags to filter the projects. Scroll, swipe, or use the arrow keys to browse. Click the centered exhibit or its title to open the project. Move a pointer over the cloth to make ripples. The centered exhibit and its visible neighbors play their recordings. Dora's Firefly, Interactive Cloth, GLSL Comic Book, and Reer run live in the gallery and on the desk monitor.

W moves left and D moves right. Press Space or use the camera button to cycle through Start, Main, Desk, Low, and Side. The gallery starts at Start unless the URL names a camera, for example `?camera=side`. Add `?guide=1` to the gallery or About URL to replay its guide. Use `&guide=1` if the URL already has a query.

Gallery sound is enabled by default. Browsers may wait for a click, tap, or keypress before playing the room ambience and project sounds. The speaker button also controls the cues for opening a project and returning to the gallery. It remembers your choice in this browser.

The gallery renders at 75% resolution by default. Add `?debug` or `?debug=` to open Gallery settings and change **Venue & render → Resolution**. Use **Project lights** to set side and center intensity, **RGB screen** to tune the original RGB tiles, and **Panes** to adjust refraction, texture, and panel gaps. Drop an image, recording, or self-contained GLB or glTF onto the page to preview it locally. **Restore original exhibit** returns to the project. The mapping and camera folders can copy their values as JSON.

The layout lab at `/portfolio/lab/` compares the same 20 projects on a grid, carousel, and sphere. The nine additions are Vertical Transit, the new buffer.js experiments, Pond, Aer0lith, Fieldframe, Retarget Lab, Cyberia, Escher infinite 2, and LOOKOUT Aerial. Each has a case study with its own recording, screenshots, and diagram.

Open `/portfolio/evolution/?project=aer0lith` for the selected progression viewers. The collection contains 28 Aer0lith images, 24 Cyberia warehouse images, and 26 LOOKOUT images. The LOOKOUT timelines follow the shoreline and harbor, sensors and hazards, and bridge clearance. The same viewer also appears on the case-study pages.

Use **Arrange selected images** to reorder or choose frames for a draft. The editor keeps these choices in browser storage and supports JSON export and import, including added images.

Use these commands to restart the production preview on the same origin.

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 8085 --strictPort
```

Open [the local preview](http://127.0.0.1:8085/portfolio/). Keep the browser, hostname, and port consistent to pick up a saved draft.

Run `npm test` for the unit tests. After building, run `npm run verify:content`, `npm run verify:work`, and `npm run verify:previews` to check the shipped files. The recording check uses `ffprobe`.

## Edit a project page

Edit the project's article in `src/data/articles/`. Every local detail page uses the same fields for its title, metadata, and ordered content blocks. The article's layout keeps its existing presentation. Add or update its gallery entry and route in `src/data/projects.js` or `src/data/new-projects.js`. Capture records for diagrams and timelines live in `src/data/stories.json`. Static media files live in `public/`.

## Preview the Cloudflare build locally

```sh
npm run build:cloudflare
npm run verify:cloudflare
npm run preview:cloudflare -- --host 127.0.0.1 --strictPort
```

Open [the root-path preview](http://127.0.0.1:8086/). The standard build uses `/portfolio/`. Both builds use Vite for all page scripts and styles, including the About worker. Production bundles are minified and have no public source maps.

## Deploy to stevekx.com

Push to `main` to publish to [stevekx.com](https://stevekx.com/). Cloudflare Workers Builds runs `npm run build:production` with Node 24. It verifies the site and synchronizes videos to R2 before Wrangler deploys the existing `steve-portfolio` Worker. An upload or verification failure stops the deployment. Preview builds are disabled. Follow the **Workers Builds: steve-portfolio** check on GitHub. The `portfolio-revision` meta tag in the published HTML identifies the deployed commit.

The production build redirects video URLs to `https://media.stevekx.com` with HTTP 307. Keep the video and its page or preview changes in the same commit. The sync reuses matching R2 objects and gives new video contents a revision-specific key so cached copies and older deployments continue to work. It retains earlier objects for rollback. The local preview above uses the videos in `public/`.

Workers Builds uses `PORTFOLIO_R2_ENDPOINT` and the encrypted build secrets `PORTFOLIO_R2_ACCESS_KEY_ID` and `PORTFOLIO_R2_SECRET_ACCESS_KEY`. Use an **Object Read & Write** credential scoped to `steve-portfolio-media`. Run `npm run build:production` to check the site locally. For a manual production deployment, run `npm run sync:media` with the same variables set before running `npx wrangler deploy`.

If R2 is unavailable, rebuild with `PORTFOLIO_SITE_ORIGIN=https://stevekx.com PORTFOLIO_MEDIA_ORIGIN= npm run build:cloudflare` and run `npx wrangler deploy --config wrangler.fallback.jsonc`. This serves the videos from Workers with the byte-range handler in `src/cloudflare/worker.js`. That build uses a smaller copy of the full Aerial demo to fit Workers' per-file limit. The next push to `main` deploys the R2 configuration again.

- [Project inventory](docs/project-inventory.md)
- [Content, voice, and migration notes](docs/content-and-voice.md)
- [Interface histories](docs/interface-histories.md)
- [Image-pool editor](docs/image-pool.md)
- [Recording provenance](docs/motion-previews.md)

## Project Page

https://github.com/user-attachments/assets/24921a77-b506-48aa-98a2-c6fb50dfaacf

## Detail Page

https://github.com/user-attachments/assets/3ac2c031-8071-45c8-98da-6a8d9d1faa36

## About Page

https://github.com/user-attachments/assets/9d4f27ef-dbe9-4636-829c-3955573d139e
