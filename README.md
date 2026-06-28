# 🌌 AstroGesture: Realistic Interactive Solar System

An immersive, high-fidelity 3D solar system visualisation powered by **Three.js** and **MediaPipe Hand Tracking**. Control your journey through the galaxy using only your hand gestures—developed and optimised for **macOS**.

![The AstroGesture solar system — glowing Sun, orbital rings, asteroid belt and tilted planets](screenshots/hero.jpg)

## 🚀 Features

*   **Cinematic Realism**: High-resolution NASA textures across every planet, the Sun, and the Milky Way skybox.
*   **Glowing Sun**: Layered additive corona sprites give the Sun a soft, radiant halo.
*   **Realistic Axial Tilts**: Each planet leans at its true angle — Earth at 23.4°, Saturn's rings tilted with it, and Uranus rolled almost fully on its side (98°).
*   **Living Earth**: A custom day/night shader lights up real city lights across Earth's dark side, beneath a separately drifting cloud layer.
*   **Earth's Moon**: A textured Moon orbits Earth in its tilted plane.
*   **Atmospheric Halos**: Fresnel rim-glow shells wrap each planet — a vivid blue for Earth, warm haze for Venus, icy cyan for Uranus.
*   **Asteroid Belt**: 4,000 GPU-instanced rocks form a soft-edged, bell-curve-dense field between Mars and Jupiter, in varied rocky shades.
*   **Comet Flyby**: A bright glowing comet streaks along an inclined orbit, trailing a long fading particle tail.
*   **Holographic HUD**: A glassmorphic info panel with an animated scanline, plus a spinning reticle that locks onto the focused planet.
*   **Dynamic Zoom**: The camera automatically frames every planet perfectly, whether it's the tiny Mercury or the massive Jupiter.
*   **Orbital Paths**: Glowing green rings tracing the path of every planet around the Sun.
*   **Milky Way Skybox**: A stunning 360-degree galactic background.

---

## How It Works

Every frame flows from the webcam to the screen like this:

```mermaid
flowchart TD
    cam["Webcam video"] --> mp["MediaPipe<br/>hand tracking"]
    mp -->|"21 hand points"| g["gestures.js<br/>reads poses and motion"]
    g -->|"writes values"| s[("state.js<br/>shared values")]
    s -->|"read every frame"| loop["main.js<br/>animation loop"]
    loop --> three["Three.js<br/>draws the planets"]
    loop --> ui["ui.js<br/>updates the panels"]
    three --> screen["Screen"]
    ui --> screen
```

At startup, `bodies.js` builds the Sun, planets and the rest of the scene, and `scene.js` sets up the camera and renderer. After that, the loop above repeats about 60 times a second.

---

## ✋🏻 Hand Gesture Controls

The system operates in two primary modes: **Free Exploration** and **Selection Mode**.

> Detection is **distance-invariant** (every threshold is normalised by your hand size) and **smoothed** with a One-Euro filter, so it stays stable whether your hand is near or far from the camera. A **progress ring** draws around your palm while a hold gesture is registering.

### 1. Free Exploration (Default Mode)

![Free Exploration — a top-down view of the whole system, with the status bar and an open palm tracked in the webcam panel](screenshots/free-exploration.jpg)

*   **Hand Dots**: White by default — turn **Cyan** while zooming, **Green** on Thumbs Up, **Yellow** on a V-Sign.
*   **One open hand controls everything** — like holding the solar system in your palm:
    *   **Rotate**: Move your hand **around the screen** to orbit the camera 360° around the Sun.
    *   **Zoom**: Move your hand **toward the camera to zoom in**, pull it **back to zoom out**.
    *   Each frame favours whichever motion dominates, so a straight push won't accidentally spin the view.
*   **Reset View**: Hold a **V-Sign (✌🏻)** for ~0.7 seconds to recentre the camera if the angle drifts off (or click the **Reset View** button).
*   **Enter Selection Mode**: Hold a **Thumbs Up (👍🏻)** for ~0.7 seconds (watch the ring fill).

### 2. Selection Mode (Targeted View)

![Selection Mode — the info panel, the lock-on reticle framing the planet, and live hand-tracking landmarks in the webcam panel](screenshots/selection-mode.jpg)

*   **Hand Dots**: White (Red when holding an Open Palm to exit)
*   **Swipe to Cycle**: Flick your hand **Left or Right** quickly to cycle through the planets.
*   **Centered Focus**: The camera locks onto the planet, keeping it centered as it orbits, with a glowing reticle tracking it.
*   **Auto-Zoom**: The system flies the camera to the optimal viewing distance for each planet.
*   **Exit Selection**: Hold an **Open Palm (✋🏻)** facing the camera for ~0.6 seconds to return to Free Exploration.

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
4.  If using Windows, you may need to adjust the `startCamera()` code in `solar_system_web.html` to match your specific webcam label.

### Texture Checklist
Ensure your `textures/` folder contains these exact filenames:
*   `sun.jpg`, `mercury.jpg`, `venus.jpg`, `earth.jpg`, `mars.jpg`, `jupiter.jpg`, `saturn.jpg`, `uranus.jpg`, `neptune.jpg`
*   `earth_clouds.png`, `earth_night.png`, `moon.jpg` (the Earth cloud + NASA "Black Marble" night-lights maps power the day/night Earth)
*   `venus_atmosphere.jpg`, `saturn_ring.png`
*   `stars_milky_way.jpg`

---

## 💻 Tech Stack

*   **Three.js**: WebGL 3D engine.
*   **MediaPipe**: Real-time AI hand tracking.
*   **JavaScript (ES6+)**: Custom gesture recognition & orbital physics.
*   **CSS3**: Modern glassmorphic UI design.

---

## Project Structure

The whole app is one file, `solar_system_web.html`, plus a set of small ES modules in `js/`. The HTML loads `js/main.js`, which imports the rest. Each module has a single job, so most edits only touch one file.

### Where to find things

*   **Add or change a planet** → the `planetData` array in `js/bodies.js`.
*   **Make gestures harder/easier to trigger** → the "Sensitivity knobs" block at the top of `js/gestures.js`.
*   **Change what a gesture does** → `predictWebcam()` in `js/gestures.js`.
*   **Change a button or panel** → `updateUI()` in `js/ui.js`.
*   **Change the look of the glow or halos** → `makeGlowTexture()` / `makeAtmosphere()` in `js/helpers.js`.

### What each file does

| File | What's in it | Go here to change… |
| --- | --- | --- |
| `js/main.js` | Starting point and the per-frame loop, `animate()` | orbit motion, comet tail, how the camera follows a planet |
| `js/scene.js` | Renderer, camera, lighting, window resize | render quality, starting camera position |
| `js/bodies.js` | Builds the Sun, planets, Moon, belt and comet; the planet list is the `planetData` array | add or edit a planet (size, speed, texture, tilt) |
| `js/gestures.js` | Hand tracking and gesture detection: `predictWebcam()`, plus the `extended()` / `curled()` finger tests | how a gesture is recognised, or its sensitivity (the "Sensitivity knobs" block at the top) |
| `js/ui.js` | On-screen panels, arrows and reset button: `updateUI()`, `cyclePlanet()` | panel text, what the buttons and arrows do |
| `js/state.js` | The values that change while running (selection mode, zoom, camera angles) | — |
| `js/helpers.js` | Texture and glow builders: `makeGlowTexture()`, `makeAtmosphere()` | the look of the Sun's glow and planet halos |
