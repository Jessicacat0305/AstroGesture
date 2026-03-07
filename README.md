# 🌌 AstroGesture: Realistic Interactive Solar System

An immersive, high-fidelity 3D solar system visualisation powered by **Three.js** and **MediaPipe Hand Tracking**. Control your journey through the galaxy using only your hand gestures—developed and optimised for **macOS**.

## 🚀 Features

*   **Cinematic Realism**: High-resolution NASA textures for all planets, including Earth's clouds and night city lights.
*   **Intelligent Lighting**: Realistic shadows in free mode, with automatic "focus lighting" when inspecting planets to ensure every detail is visible.
*   **Dynamic Zoom**: The camera automatically frames every planet perfectly, whether it's the tiny Mercury or the massive Jupiter.
*   **Orbital Paths**: Bold, glowing trails tracing the path of every planet around the Sun.
*   **Milky Way Skybox**: A stunning 360-degree galactic background.

---

## ✋🏻 Hand Gesture Controls

The system operates in two primary modes: **Free Exploration** and **Selection Mode**.

### 1. Free Exploration (Default Mode)
*   **Hand Dots**: White
*   **Flight Control**: Move your palm around the screen to rotate the camera 360° around the Sun.
*   **Pinch to Zoom**: Touch your **Thumb and Index finger** together and move them closer/further apart to zoom in or out.
*   **Enter Selection Mode**: Hold a **Thumbs Up (👍🏻)** for 1 second.

### 2. Selection Mode (Targeted View)
*   **Hand Dots**: Green (Red when preparing to exit)
*   **Swipe to Cycle**: Flick your hand **Left or Right** quickly to cycle through the planets.
*   **Centered Focus**: The camera will lock onto the planet, keeping it perfectly in the middle of the screen as it orbits.
*   **Auto-Zoom**: The system flies the camera to the optimal viewing distance for each planet.
*   **Exit Selection**: Hold an **Open Palm (✋🏻)** facing the camera for 0.75 seconds to return to Free Exploration.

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
*   `earth_clouds.jpg`, `earth_night.jpg`, `moon.jpg`
*   `venus_atmosphere.jpg`, `saturn_ring.png`
*   `stars_milky_way.jpg`

---

## 💻 Tech Stack

*   **Three.js**: WebGL 3D engine.
*   **MediaPipe**: Real-time AI hand tracking.
*   **JavaScript (ES6+)**: Custom gesture recognition & orbital physics.
*   **CSS3**: Modern glassmorphic UI design.

---

*Navigate the heavens with your hands.* 🌠
