# Golden Hour — Procedural 3D Gaussian Splatting Sunflower Ride

A photorealistic, **100% pure-code & pure-math** WebGL2 **3D Gaussian Splatting (`3DGS`)** experience — **zero 3D polygon models**, **zero external `.ply` files**, and **zero external image textures**. Every sunflower petal, Fibonacci seed disc, swaying stalk, heart-shaped leaf, rolling trail, glossy rainwater puddle, Provence lavender bush, scarlet poppy, striped Dutch tulip, gossamer dandelion puffball, bioluminescent alien lotus flower, glowing triangular portal, drifting firefly/spore, and vintage bicycle cockpit is synthesized procedurally as anisotropic 3D Gaussian ellipsoids projected in real time via `Σ' = J W Σ Wᵀ Jᵀ` and depth-sorted back-to-front!

## Features
- **100% Procedural Real-Time 3D Gaussian Splatting Engine** — Streaming `6m × 6m` spatial chunks packed into `RGBA32F` GPU splat textures, O(N) frustum culling + 11-bit bucket counting sort (2048 depth buckets), exact Kerbl et al. perspective Jacobian covariance projection + 0.35px EWA anti-aliasing filter, stencil-masked see-through portals, 4-level Jimenez HDR Bloom, and ACES Filmic Composite.
- **True See-Through Glowing Triangular Portals** — Occasional glowing triangular dimensional portals straddle the winding path; look straight through the open triangle with 1:1 3D parallax into the other side and ride smoothly across realms.
- **Six Procedural Realms:**
  - **Sunflower Valley** — 280-floret Fibonacci seed heads, curled golden petals, planar-reflective puddles, volumetric god-rays, and bioluminescent fireflies at night.
  - **Provence Lavender Field** — Furrowed silvery-sage and royal-violet lavender hedgerows along a pale limestone gravel lane.
  - **Crimson Poppy Meadow** — Tall slender stems crowned with silky ruffled scarlet 4-petal poppy cups, jet-black centers, and drifting crimson petals.
  - **Dutch Striped Tulip Fields** — Classic Keukenhof rainbow color-banded rows of sculpted 6-petal tulip goblets and waxy glaucous lance leaves.
  - **Dandelion Wish Meadow** — Luminous backlit pearlescent white gossamer seed-head globes and floating wish parachute seeds day and night.
  - **Alien Bioluminescent World** — Exotic glowing cyan, turquoise, and neon-orchid lotus flora, floating luminous spores, and a deep-space sky with dark-dust-lane Milky Way nebulae, 3-layer starfield with diffraction-spike hero stars, distant spiral galaxy, shooting stars, twin moons, and a monumental 3D ringed gas giant planet.
- **Full 24-Hour Changing Times of Day** — Seamless 360° sky wrapping across Dawn, Sunny Day, Molten Golden Hour, Violet Twilight, and Starry Moonlit Night with twinkling 3D stars, Milky Way band, cratered Moon, and auto-igniting tungsten bicycle headlamp.
- **Volumetric Lighting & Planar-Reflective Puddles** — 3D raymarched crepuscular sun shafts plus irregular organic rainwater trail puddles with true planar reflections and live bicycle tire splash ripples.
- **First-Person Bicycle Physics** — `W A S D` pedaling, braking, steering, carving bank lean, freewheel coasting, and gleaming brass bell (`Space`).
- **Live-3D Title Screen & Mobile Support** — Editorial title screen with live Time-of-Day presets, mobile GPU resolution scaling, and ergonomic multi-touch controls (continuous steering slider, pedal/brake pads, bell/lamp/fast buttons, and swipe-to-look).
- **Soundtrack & Ambient Soundscape** — Original pastoral soundtrack and pure outdoor meadow ambience created with Google AI Studio (Lyria 4), layered with live procedural Web Audio bicycle SFX (brass bell, tire roll, puddle splashes, freewheel clicks, birdsong, and night crickets).

## Controls
- **Desktop:** `W`/`S` Pedal & Brake · `A`/`D` Steer & Lean · `Shift` Fast Pedal · `Space` Brass Bell · `L` Headlamp · `R` Auto-Cruise · `T` Cycle Sky Preset · `G` Atmosphere Panel · `M` Mute · `H` Hide HUD · Drag / Free Look to look around.
- **Mobile:** Slide the bottom-left pad to steer · Hold `Pedal` / `Brake` · Tap `Bell`, `Lamp`, or `Fast` · Swipe the sky to look around.

## Running Locally
Open `index.html` directly in a modern WebGL2 browser, or serve statically:
```bash
python -m http.server 8765
```
