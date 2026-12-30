# Golden Hour — Procedural Sunflower Bicycle Ride

A photorealistic, **100% pure-code & pure-math** WebGL2 sunflower field bicycle experience — **zero 3D polygon models** and **zero external image textures**. Every sunflower petal, Fibonacci spiral seed head, swaying stalk, paper-thin cordate leaf, rolling hill, volumetric god-ray, planar-reflective rainwater puddle, bioluminescent firefly, starry night sky, and vintage bicycle cockpit is computed in real-time GLSL raymarching and signed distance fields (SDFs).

## Features
- **100% Procedural Pure-Math WebGL2 Engine** — 6-pass HDR pipeline (`SceneWorld` → Half-Res `VolumetricPass` → `BikeOverlay` → Depth-Reprojected `TAA` → 4-Level Jimenez `Bloom` → `ACES Filmic Composite`).
- **Full 24-Hour Changing Times of Day** — Seamless cycle across Dawn, Sunny Day, Molten Golden Hour, Violet Twilight, and Starry Moonlit Night with twinkling stars, Milky Way band, cratered Moon, and auto-igniting tungsten bicycle headlamp.
- **Bioluminescent Fireflies at Night** — Multi-layer organically blinking golden-chartreuse fireflies drifting between the stalks after sunset, transitioning to fluttering butterflies and sunlit pollen motes by day.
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
