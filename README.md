# 🌌 AstroGesture: Realistic Interactive Solar System

An immersive, high-fidelity 3D solar system visualisation powered by **Three.js** and **MediaPipe Hand Tracking**. Control your journey through the galaxy using only your hand gestures—developed and optimised for **macOS**.

![The AstroGesture solar system — boiling Sun with a lens flare, thin orbits, asteroid belt and tilted planets](screenshots/hero.jpg)

## 🚀 Features

*   **Your Hand in Space**: Your hand appears in the scene as glowing dust. It is a lantern that lights nearby planets, and it parts the asteroid belt as it moves through. Make a fist and it burns brighter.
*   **Film Camera**: An opening shot that pulls back from the Sun, curved flights between planets with warp streaks, and arrivals on the sunlit side.
*   **Living Sun**: An animated plasma surface with a streaming corona, real HDR bloom and a lens flare.
*   **Realistic Axial Tilts**: Each planet leans at its true angle — Earth at 23.4°, Saturn's rings tilted with it, and Uranus rolled almost fully on its side (98°).
*   **Living Earth**: City lights on the dark side, drifting clouds that cast shadows, sunlight glinting off the oceans, and a textured Moon.
*   **Gas Giants in Motion**: The cloud bands of Jupiter and Saturn drift at different speeds.
*   **Saturn's Rings**: The rings cast a shadow on the planet, and the planet casts one on the rings.
*   **Atmospheres**: Sunlit halos that fade into the night side, with warm light along the sunset line.
*   **Asteroid Belt**: 7,000 GPU-instanced rocks between Mars and Jupiter.
*   **Comet Flyby**: A bright comet streaks along an inclined orbit, trailing a long fading tail.
*   **Real Facts**: Distance, size, day, year and typical temperature for every planet.

---

## How It Works

Every frame flows from the webcam to the screen like this:

```mermaid
flowchart TD
    cam["Webcam video"] --> mp["MediaPipe<br/>hand tracking"]
    mp -->|"21 hand points"| g["gestures.js<br/>reads poses and motion"]
    g -->|"writes values"| s[("state.js<br/>shared values")]
    mouse["Mouse and keyboard"] --> p["pointer.js"]
    p -->|"writes values"| s
    s -->|"read every frame"| loop["main.js<br/>animation loop"]
    loop --> three["camera.js, bodies.js, hand.js<br/>move the scene"]
    loop --> ui["ui.js<br/>updates the overlay"]
    three --> film["scene.js<br/>bloom and film grade"]
    film --> screen["Screen"]
    ui --> screen
```

At startup, `bodies.js` builds the Sun, planets and the rest of the scene, and `scene.js` sets up the camera lens, renderer and film look. After that, the loop above repeats on every screen refresh, at the same speed on 60Hz and 120Hz screens.

---

## ✋🏻 Hand Gesture Controls

The system operates in two primary modes: **Free Exploration** and **Selection Mode**.

> Detection is **distance-invariant** (every threshold is normalised by your hand size) and **smoothed** with a One-Euro filter, so it stays stable whether your hand is near or far from the camera. A **progress ring** draws around your palm while a hold gesture is registering.

### 1. Free Exploration (Default Mode)

![Free Exploration — the whole system, with your hand floating in it as glowing dust](screenshots/free-exploration.jpg)

*   **Point**: Move your hand over a planet to see its name. That is the one a Thumbs Up selects.
*   **Fist**: Close your hand and its light burns brighter.
*   **Hand Dots** (in the small webcam view): White by default — turn **Cyan** while zooming, **Amber** on Thumbs Up, **Yellow** on a V-Sign.
*   **One open hand controls everything** — like holding the solar system in your palm:
    *   **Rotate**: Move your hand **around the screen** to orbit the camera 360° around the Sun.
    *   **Zoom**: Move your hand **toward the camera to zoom in**, pull it **back to zoom out**.
    *   Each frame favours whichever motion dominates, so a straight push won't accidentally spin the view.
*   **Reset View**: Hold a **V-Sign (✌🏻)** for ~1.2 seconds to recentre the camera if the angle drifts off (or click the **Reset View** button).
*   **Enter Selection Mode**: Hold a **Thumbs Up (👍🏻)** for ~1 second (watch the ring fill).

### 2. Selection Mode (Targeted View)

![Selection Mode — Earth fills the frame with the Moon beside it, and its name and facts on the left](screenshots/selection-mode.jpg)

*   **Hand Dots**: White (Red when holding an Open Palm to exit)
*   **Swipe to Cycle**: Flick your hand **Left or Right** quickly to cycle through the planets.
*   **Framed Like a Film**: The camera flies to the planet's sunlit side and holds it right of centre, at the best distance for its size.
*   **Exit Selection**: Hold an **Open Palm (✋🏻)** facing the camera for ~0.9 seconds to return to Free Exploration.

### 3. Mouse and Keyboard

No webcam, or just want to click? Everything works without one, and a stand-in hand follows the mouse.

| Do this | To |
| --- | --- |
| Drag / scroll | Turn / zoom |
| Click a planet | Select it |
| Hold the button | Make a fist |
| `←` `→` | Change planet |
| `Enter` / `Esc` | Select / leave |

---

## 🛠️ Setup & How to Run

### Prerequisites
*   **Operating System**: Optimised for **macOS**. 
*   **Camera**: Mac built-in FaceTime HD Camera (default).
*   **Local Server**: Required to load high-res textures.

### Recommended Method: VS Code Live Server
1.  Open the project folder in **VS Code**.
2.  Install the **"Live Server"** extension.
3.  Click the **"Go Live"** button at the bottom right.
4.  If using Windows, you may need to adjust the `startCamera()` code in `js/gestures.js` to match your specific webcam label.

### Texture Checklist
Ensure your `textures/` folder contains these exact filenames:
*   `sun.jpg`, `mercury.jpg`, `venus.jpg`, `earth.jpg`, `mars.jpg`, `jupiter.jpg`, `saturn.jpg`, `uranus.jpg`, `neptune.jpg`
*   `earth_clouds.png`, `earth_night.png`, `moon.jpg` (the Earth cloud + NASA "Black Marble" night-lights maps power the day/night Earth)
*   `venus_atmosphere.jpg` (the cloud-covered Venus), `saturn_ring.png`
*   `stars_milky_way.jpg`

---

## 💻 Tech Stack

*   **Three.js**: WebGL 3D engine, with custom GLSL shaders and a bloom + film-grade pipeline.
*   **MediaPipe**: Real-time AI hand tracking.
*   **JavaScript (ES6+)**: Custom gesture recognition & orbital physics.
*   **CSS3**: Film-title style overlay.

---

## Project Structure

The whole app is one file, `solar_system_web.html`, plus a set of small ES modules in `js/`. The HTML loads `js/main.js`, which imports the rest. Each module has a single job, so most edits only touch one file.

### Where to find things

*   **Add or change a planet** → the `planetData` array in `js/bodies.js`.
*   **Make things orbit or spin faster** → the speed constants at the top of `js/bodies.js`.
*   **Make gestures harder/easier to trigger** → the "Sensitivity knobs" block at the top of `js/gestures.js`.
*   **Change what a gesture does** → `predictWebcam()` in `js/gestures.js`.
*   **Change a button or the planet card** → `updateUI()` in `js/ui.js`; styling is in `solar_system_web.html`.
*   **Change camera flights or framing** → `js/camera.js`.
*   **Change the look of the Sun, planets, halos or film grade** → `js/shaders.js`.
*   **Change how much the Sun glows** → the `UnrealBloomPass` numbers in `js/scene.js`.

### What each file does

| File | What's in it | Go here to change… |
| --- | --- | --- |
| `js/main.js` | Starting point and the per-frame loop, `animate()` | the order things happen each frame, hand light strength |
| `js/scene.js` | Renderer, bloom, film grade pass, window resize | render quality, glow |
| `js/shaders.js` | All the GLSL: Sun, corona, planets, halos, rings, rocks, film grade | how anything is lit or coloured |
| `js/bodies.js` | Builds the sky, Sun, planets, Moon, belt and comet, and moves them; the planet list is the `planetData` array | add or edit a planet (size, speed, texture, tilt, facts) |
| `js/camera.js` | Opening shot, flights, framing, lens flare, `planetAt()` | how the camera moves |
| `js/hand.js` | Draws your hand as dust and finds it in 3D | how the hand looks |
| `js/gestures.js` | Hand tracking and gesture detection: `predictWebcam()`, plus the `extended()` / `curled()` finger tests | how a gesture is recognised, or its sensitivity (the "Sensitivity knobs" block at the top) |
| `js/pointer.js` | Mouse, keyboard and the stand-in hand | mouse and key controls |
| `js/ui.js` | On-screen text, buttons and hold ring: `updateUI()`, `selectPlanet()`, `cyclePlanet()` | wording, what the buttons do |
| `js/state.js` | The values that change while running (selection mode, zoom, camera angles, hand) | the home view |
| `js/helpers.js` | Texture loading, easing maths, glow textures | — |
