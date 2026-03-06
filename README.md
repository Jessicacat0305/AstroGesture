# 🌌 Gesture-Controlled Realistic Solar System

An interactive, high-fidelity 3D solar system visualisation powered by **Three.js** and **MediaPipe Hand Tracking**. Control your journey through the galaxy using only your hand gestures—no mouse or keyboard required.

## 🚀 Features

*   **NASA-Grade Visuals**: High-resolution textures for all planets, including specialised maps for Earth.
*   **Realistic Scale**: Visually-optimised planet sizes and orbital distances for an immersive experience.
*   **Orbital Paths**: Faint glowing trails tracing the path of every planet around the Sun.
*   **Cinematic Camera**: Smooth, physics-based camera movement that glides through space.
*   **Interactive Info HUD**: Detailed scientific data panels for each planet.
*   **Milky Way Skybox**: Immersive 360-degree starry background.

---

## ✋🏻 Hand Gesture Controls

The system operates in two primary modes: **Free Exploration** and **Selection Mode**.

### 1. Free Exploration (Default)
*   **Rotate Galaxy**: Move your palm around the screen to fly the camera in 360 degrees around the solar system.
*   **Pinch to Zoom**: Touch your **Thumb and Index finger** together and move them closer or further apart to zoom into the Sun or out to the stars.
*   **Enter Selection Mode**: Hold a **Thumbs Up (👍🏻)** for 1.5 seconds.

### 2. Selection Mode (Focused View)
*   **Swipe to Cycle**: Swipe your palm **Left or Right** quickly to cycle through the planets (Mercury → Neptune).
*   **Auto-Focus**: The camera will automatically zoom in and lock onto the planet, keeping it centered even as it orbits.
*   **Exit Selection**: Make a **Fist (✊🏻)** to return to Free Exploration mode.

---

## 🛠️ Setup & How to Run

### Prerequisites
*   **Operating System**: This project was developed and optimised on **macOS**. 
*   **Camera Configuration**: If you are a **Windows user**, you may need to adjust the camera index or device label in the `startCamera()` function within `solar_system_web.html` if your webcam is not detected automatically.
*   **Browser Requirement**: Because the application loads local high-resolution textures, browsers require a **Local Server** to run the file (for security reasons).

### Recommended Method: VS Code Live Server
1.  Open this project folder in **VS Code**.
2.  Install the **"Live Server"** extension (by Ritwick Dey).
3.  Right-click `solar_system_web.html` and select **"Open with Live Server"**.
4.  Alternatively, click the **"Go Live"** button at the bottom right of the VS Code window.

### Texture Configuration
Ensure your `textures/` folder contains the following files for the best experience:
*   `sun.jpg`
*   `mercury.jpg`, `venus.jpg`, `earth.jpg`, etc.
*   `earth_clouds.jpg` & `earth_night.jpg`
*   `moon.jpg`
*   `saturn_ring.png`
*   `stars_milky_way.jpg`

---

## 💻 Technologies Used

*   **Three.js**: WebGL-based 3D engine for high-performance graphics.
*   **MediaPipe**: Google's machine learning framework for real-time hand tracking.
*   **HTML5/CSS3**: Modern glassmorphic UI design.
*   **JavaScript**: Custom orbital physics and gesture recognition logic.

---

*Enjoy your journey through the stars!* 🌠
