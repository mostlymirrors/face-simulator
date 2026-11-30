/** Three-point lighting. Presets (studio / horror / rim) arrive in Phase 7. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface LightRig {
  key: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
}

export function createLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer): LightRig {
  // Soft image-based ambient so the physical skin has something to reflect.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xfff0dd, 2.6);
  key.position.set(-2.6, 3.0, 4.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -2.4;
  key.shadow.camera.right = 2.4;
  key.shadow.camera.top = 2.4;
  key.shadow.camera.bottom = -2.4;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 14;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;

  const fill = new THREE.DirectionalLight(0xbcd0ff, 0.55);
  fill.position.set(3.6, 0.4, 3.0);

  const rim = new THREE.DirectionalLight(0xffe2c4, 2.2);
  rim.position.set(1.2, 2.6, -4.0);

  scene.add(key, fill, rim);
  return { key, fill, rim };
}
