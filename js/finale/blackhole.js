// blackhole.js — placeholder
import * as THREE from 'three';

export function createBlackhole() {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
    return { scene, camera, enter() {}, update() {}, leave() {} };
}
