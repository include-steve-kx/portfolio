# Arrange the changelog images

Open `/portfolio/evolution/?project=aer0lith&edit=1`, `?project=cyberia&edit=1`, or `?project=lookout-aerial&edit=1`. Each project keeps one editable image pool. The default route now displays the selected progression viewers; **Arrange selected images** opens the local draft editor.

Hover or tap thumbnails, drag the slider, or use Previous/Next and the arrow/Home/End keys. Open **Edit image pool** to drag an image into another position, use Earlier/Later, or enter a position and press Enter or Move. **Use** controls whether an image belongs in the eventual changelog. **Preview used images** shows that selection in its chosen order. **Remove** moves an image into the restorable removed pool; it does not delete the source asset.

**Add images** accepts PNG, JPEG, WebP, GIF, and AVIF files. Added images persist in this browser, including after reload. **Export image pool** downloads a JSON file with the chosen order, inclusion flags, source references, and the complete files for added images. **Import image pool** restores a matching project's export. Export when the selection is ready to build, or to move it to another browser.

The browser origin and profile own the saved choices. For example, localhost and 127.0.0.1, different ports, and Chrome and the in-app browser have separate storage. Use the same portfolio URL and browser while curating, or transfer an export.

When new source images arrive, they join their neighboring source studies. Your existing relative order, Use choices, removed images, uploads and current selection stay intact. A deliberately rearranged timeline remains rearranged; new images do not reset it.

`portfolio-image-pools-v2` in localStorage stores independent draft project records with ordered IDs, use flags, removed IDs, added-image metadata, and the selected image. Each stored image row also records its order index, visible pool index, and contiguous changelog index; removed or unused images have no changelog index. Original `portfolio-frame-choices-v1` inclusion choices migrate when no newer choice exists. Stable frame IDs preserve choices when a capture is regenerated or new source candidates arrive.

Added file bytes are stored separately in IndexedDB (`portfolio-image-files-v1`, `images` store), so full screenshots do not exhaust localStorage. Exports bundle these bytes as data URLs. To build the final changelog, take exported rows with `used: true`, order by `timelineIndex`, resolve repository images by their media path and added images by their uploaded ID, and retain source and synthetic-input notes. An export records the user's selection; it does not publish it or remove repository content automatically.

Vertical Transit, buffer.js, Pond, Fieldframe, Retarget Lab, and Escher infinite 2 use focused image galleries in their project pages. Their designs, mechanisms, materials, and interface details lead those galleries instead of a development timeline.

## Selected progression viewers

Steve's December 8 Chrome exports supply the built timelines: 28 Aer0lith images, 24 Cyberia images, and 26 LOOKOUT images. Four Aer0lith and thirteen LOOKOUT exclusions were removed from the public source inventory and media tree. Their bytes and original exports are backed up privately, outside `public/` and `dist/`.

The public viewer reads authored `timelines[].frameIds` from the capture registry rather than localStorage, so every visitor sees the selected sequence. Aer0lith and Cyberia each have one viewer. LOOKOUT has separate world (15), sensors/hazards (6), and bridges (5) viewers, using one reusable component. Rocks, shallows and channel aids join the world progression before the later tide and harbor studies. Other selected relative order is preserved. Dates still identify the actual source revisions, including when the design sequence revisits an earlier source.

`src/work/timeline.js` renders each independent display, range, thumbnail strip, caption and source disclosure. `project-timelines.js` reuses it on both the case-study and history pages. `image-pool-editor.js` preserves the original draft curation controls. Changing a draft does not silently change the built timelines; export it for the next selection update.

The December 8 selection and exclusions are recorded in [the installed selection](research/selected-timelines-20261208.json). A deliberate selection update needs the reviewed export, updated story records, and a regenerated media manifest.
