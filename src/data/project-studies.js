// The written case studies are kept apart from the generated capture records.
export const projectStudies = {
  'vertical-transit': {
    year: '2026', type: 'Simulation', role: 'Creative Developer · Simulation & 3D Graphics',
    previewCaption: 'Watch the dots in the bank map as a car picks up its next passengers. I let this run for 45 seconds before pressing record.',
    coverCaption: 'The elevator bank mid-run. Each dot has somewhere to go.',
    opening: 'What happens when everyone in a fifteen-floor building wants an elevator at the same time?',
    chapters: [
      {
        title: 'Follow one car',
        paragraphs: [
          'I built a bank of six elevators, then gave it people with places to go. I can follow a car, see its next stops, or pull back and watch the queues form across the building.',
          'The dots are people. They wait on a floor, get on when a car stops, and get off when they reach their destination. The bank map and the 3D view read the same simulation, so I can follow a call from the floor to the car that takes it.',
        ],
        figures: ['cover', 'current-empty.jpg'],
      },
      {
        title: 'When the lobby starts to fill',
        paragraphs: [
          'I wanted to see what changes when I turn up the traffic. Keep the random seed fixed, change how often people arrive, and watch the doors, the queues and the wait times together. Adding more passengers also makes it easier to see how a car can make several stops on one run.',
        ],
        figures: ['current-activity.jpg', 'current-parameters.jpg'],
      },
      {
        title: 'How a call gets assigned',
        paragraphs: [
          'Each car has a route it can update. The dispatcher uses the calls and the state of the whole bank to decide which car goes where. I split the simulation from the view so I could inspect that decision while the cars were still moving.',
        ],
        diagram: true,
      },
    ],
  },
  'buffer-experiments': {
    year: '2026', type: 'Experiment', role: 'Creative Developer · 2D / 3D Graphics & Interface Design',
    previewCaption: 'The torus and the terrarium are both running on my little character desktop. I filled the disk with sample files for this run.',
    coverCaption: 'The WebGL2 desktop, with the windows, menus and artwork sharing one character grid.',
    opening: 'I started with a grid of characters. At some point I wanted it to have a desktop, too.',
    chapters: [
      {
        title: 'A desktop made of characters',
        paragraphs: [
          'The original Buffer.js drew shapes and motion graphics with text. I kept the character buffer and started drawing windows, menus and cursors into it. Now I can open a piece from the Playroom, move it around the screen, and draw on the same grid.',
        ],
        figures: ['cover', 'playroom.jpg'],
      },
      {
        title: 'What happens when I save a file?',
        paragraphs: [
          'Once I could open a drawing, I wanted it to be an actual file. So I built a little disk in the browser. The apps use the same Save dialog and file picker. A file can move to a folder while it is open, or go to Trash and be brought back later.',
        ],
        figures: ['save.jpg', 'disk.jpg'],
      },
      {
        title: 'The same grid under everything',
        paragraphs: [
          'The torus is projected on the CPU. Wire Garden steps through its cells one generation at a time. Photo Booth samples an image and picks a character for each cell. They each do something different, but they all hand characters and colors to the same buffer.',
          'I can switch between HTML and WebGL2 while the desktop is running. HTML updates text lines. WebGL2 keeps a texture full of glyphs and uploads the cells that changed. Then I can add the scan lines, RGB bulbs or fisheye and see the whole desktop through them.',
        ],
        figures: ['cpu3d.jpg', 'automata.jpg', 'photobooth.jpg', 'about.jpg'],
      },
    ],
  },
  pond: {
    year: '2026', type: 'Simulation', role: 'Creative Developer · Water Simulation & 3D Graphics',
    previewCaption: 'Look at the water just behind the fish. The ripples keep moving after the fish has passed.',
    coverCaption: 'The pond in clear weather, before I turn on the rain.',
    opening: 'I wanted the fish, the plants and the rain to move the same little patch of water.',
    chapters: [
      {
        title: 'Watch what happens after a fish swims past',
        paragraphs: [
          'A fish leaves a wake. A leaf drifts through it and carries on with the current. Rooted plants bend with the flow. I put those things in the same water field, so a disturbance can travel from one part of the pond to another.',
          'Try the same pond in the rain. The drops draw small circles across the surface while the fish keep moving underneath.',
        ],
        figures: ['cover', 'current-rain8.jpg'],
      },
      {
        title: 'Hold it like a tray',
        paragraphs: [
          'Tilting the phone changes both the view and the direction the water wants to move. It feels a bit like looking through a window while tipping the pond. I can go back to the same seed to test the tilt with the same plants and stones.',
          'The shader reads a view of what is underwater and another view for reflections. It bends the underwater image around the ripples and uses depth to keep things above the surface where they belong.',
        ],
        figures: ['current-tilt8.jpg', 'current-settings8.jpg'],
      },
    ],
  },
  aer0lith: {
    year: '2026', type: 'Flight Experiment', role: 'Game Developer · Procedural Worlds & 3D Graphics',
    previewCaption: 'I put the original flight build on autopilot and switched to chase camera 2. Watch the rock when the scan passes.',
    opening: 'What if the terrain could wrap all the way around the plane?',
    chapters: [
      {
        title: 'Finding a way through the rock',
        paragraphs: [
          'I made the world from a 3D density field so I could fly under an arch or right through a cave. A terrain worker samples the field and turns it into chunks of rock. The route planner can ask the same field whether there is room to fly through.',
          'A scan makes the walls visible for a moment. I can see the next bend, then fly into the dark again. I added wind, flocks and a glass-like boost wake to give the plane and the cave more ways to react to each other.',
        ],
      },
      {
        title: 'The same chase camera, a different build',
        paragraphs: [
          'I started the plane in the same place with camera 2 for these captures. Drag through the frames and look around the plane while the scan, HUD, crystals, and trails change. It makes the smaller experiments easier to see one at a time.',
        ],
        timeline: true,
      },
    ],
  },
  fieldframe: {
    year: '2026', type: 'Spatial Interface', role: 'iOS Developer · Camera & Map Interface',
    previewCaption: 'I enlarged the map beside the viewfinder so I could watch the weather treatment. The location, rain and camera image come from the app’s demo mode on the iPhone simulator.',
    opening: 'When I look back at a photo, I also want to remember where I was pointing the camera.',
    chapters: [
      {
        title: 'The map beside the viewfinder',
        paragraphs: [
          'I put a map beside the camera so I could see where I was standing and which way I was facing. I can shrink it to a corner or give it half the screen. The little 3D figure turns with the phone.',
        ],
        figures: ['cover', 'landscape-minimap.jpg', 'portrait-minimap.jpg', 'portrait-split.jpg'],
      },
      {
        title: 'Play it back and watch the route',
        paragraphs: [
          'The video and sensor samples share a clock. I can scrub through a recording and see the route, camera direction and recorded weather move with the playhead. I drew the part I have already travelled in blue so I can tell where the current frame sits along the route.',
          'GPS sometimes goes quiet. I keep the raw observations and show the estimated position with its uncertainty until another fix comes in. There is a sample gap in the screenshots below.',
        ],
        figures: ['playback-split.jpg', 'playback-route.jpg', 'playback-gps-gap.jpg'],
      },
      {
        title: 'The weather belongs to that moment',
        paragraphs: [
          'The weather tint belongs to the map in the viewer. The photo or video stays clean, so I can export the original and keep the sensor record alongside it. Here is the same demo view with a few different weather snapshots.',
        ],
        figures: ['weather-clear.jpg', 'weather-cloud.jpg', 'weather-fog.jpg', 'weather-rain.jpg', 'weather-snow.jpg', 'weather-thunder.jpg'],
      },
    ],
  },
  'retarget-lab': {
    year: '2026', type: 'Experiment / Creative Tool', role: 'Creative Developer · WebGPU & Interface Design',
    previewCaption: 'I let the same test clip run in the original and narrowed views. Watch the subject and the shapes around it.',
    opening: 'Take a wide video and make it fit a phone. What do you cut, and what do you bend?',
    chapters: [
      {
        title: 'Use the same frame',
        paragraphs: [
          'I put the original beside the result so I could watch what each method does to a moving subject. A crop can cut off part of the scene. A warp can leave the subject in view and bend the objects around it. Seam carving can remove paths between things I want to keep.',
        ],
        figures: ['cover', 'workspace-mobile.jpg'],
      },
      {
        title: 'Look at the rail and the circle',
        paragraphs: [
          'I made a test clip with a moving subject, a straight rail and a circle. The rail makes bending easy to spot. The circle shows when part of the image has been stretched. I can scrub the results together and turn on a heatmap or a grid to see where the method decided it had room to move.',
          'For the side-by-side comparison I run each method at explicit video timestamps. That gives the same moving subject to the shader-based methods and the ones that use pretrained importance or mesh estimates.',
        ],
        figures: ['method-comparison.jpg', 'rectilinear-output.jpg', 'method-gallery.jpg'],
      },
    ],
  },
  cyberia: {
    year: '2026', type: 'Interactive Experiment', role: 'Creative Developer · WebGPU, Shaders & Interaction',
    previewCaption: 'Here is the warehouse in third person with my saved settings. The dancers and lights follow the music in the app. This clip is silent.',
    opening: 'I wanted to edit a shader and see it on the wall without leaving the club.',
    chapters: [
      {
        title: 'Making the warehouse move',
        paragraphs: [
          'I built the room, then put a crowd and a screen in it. The beat, bass and other parts of the audio drive the lights, dancers and screen together. Each dancer can move differently and still look like they heard the same beat.',
          'I can write WGSL in the room and see it play on the screen. After that I started playing with the whole image. I tried a lens that pulls the dancers in and out of focus, head boxes that become moving text, and brush strokes that follow the shapes in the room.',
        ],
      },
      {
        title: 'Back to the same spot in the warehouse',
        paragraphs: [
          'I kept the camera in third person in the warehouse for these comparisons. Look at how the same stage and crowd read as the bodies, lighting and image effects change.',
        ],
        timeline: true,
      },
    ],
  },
  'escher-infinite-2': {
    year: '2026', type: 'Experiment', role: 'Creative Developer · 2D Graphics & GLSL',
    previewCaption: 'Follow the zoom from the source image to the spiral. The two views in the middle show how I got there.',
    opening: 'I wanted to stop the spiral halfway through and see the picture before it folds back into itself.',
    chapters: [
      {
        title: 'Unroll one ring of the picture',
        paragraphs: [
          'I started from the Droste image used to explain Escher’s Print Gallery. Pick a ring and take it into log space. The ring opens into a rectangle, and a zoom turns into a sideways shift. Now it is much easier to see where the repeats come from.',
          'I put the original, the log view, the rotated log view and the final image next to each other. The middle two are the parts I used to skip over when I looked at the finished spiral.',
        ],
        figures: ['four-spaces.jpg'],
      },
      {
        title: 'Move the pivot and see what bends',
        paragraphs: [
          'The shader traces each screen pixel back through the spiral and into the repeating rectangle. Moving the pivot gives the spiral a new center. Changing the complex parameter changes the twist. The curved grid lets me see those changes before I look at the picture again.',
          'Near the center the repeats get smaller than a pixel. I use the texture’s lower-resolution levels to keep that part readable while zooming.',
        ],
        figures: ['curved-grid.jpg', 'cover'],
      },
    ],
  },
  'lookout-aerial': {
    year: '2026', type: 'Spatial Interface · Team Project', role: '3D Graphics & Spatial Interface · LOOKOUT Aerial View',
    previewCaption: 'Skyview follows just behind the boat. I ran the full Aerial view with real chart data and sample boats, hazards, wind and tide.',
    opening: 'What does a chart look like when I can see it from just above the boat?',
    chapters: [
      {
        title: 'A shoreline, from the boat',
        paragraphs: [
          'On a chart I can read the numbers, marks and shapes. In Aerial I can see those things in relation to the boat. Depth gives the bottom a shape. Docks and marinas need to leave a place for water between them, and the channel markers need to read while the view is moving.',
          'The other two things I wanted to see clearly were what showed up on the water and how a bridge crossed the view. A camera detection, an AIS vessel and a reported hazard come from different sources. A bridge needs a shape and a readable indication of clearance. I kept those as three sequences so each has room to tell its own story.',
        ],
        timeline: true,
      },
    ],
  },
};
