/** Three-point lighting with presets. Presets are plain data: add an entry to add a look. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface LightSpec {
  color: number;
  intensity: number;
  position: [number, number, number];
}

export interface LightingPreset {
  id: string;
  label: string;
  key: LightSpec;
  fill: LightSpec;
  rim: LightSpec;
  /** Strength of the soft image-based ambient light. */
  ambient: number;
  background: number;
  exposure: number;
}

export const LIGHTING_PRESETS: readonly LightingPreset[] = [
  {
    id: 'studio',
    label: 'Studio',
    key: { color: 0xfff0dd, intensity: 2.6, position: [-2.6, 3.0, 4.2] },
    fill: { color: 0xbcd0ff, intensity: 0.55, position: [3.6, 0.4, 3.0] },
    rim: { color: 0xffe2c4, intensity: 2.2, position: [1.2, 2.6, -4.0] },
    ambient: 0.3,
    background: 0x1c2026,
    exposure: 1.05,
  },
  {
    id: 'horror',
    label: 'Horror under-light',
    // The classic torch-under-the-chin: the key comes from below and slightly in front.
    key: { color: 0xe9ffd2, intensity: 3.4, position: [0.4, -3.4, 2.4] },
    fill: { color: 0x5a6cff, intensity: 0.1, position: [-3, 1, 2] },
    rim: { color: 0x7fa0ff, intensity: 0.9, position: [-0.6, 2.4, -4.0] },
    ambient: 0.04,
    background: 0x06070a,
    exposure: 1.1,
  },
  {
    id: 'rim',
    label: 'Dramatic rim',
    // Almost no front light: two back lights carve the silhouette out of the dark.
    key: { color: 0xffe9d0, intensity: 0.3, position: [-3.0, 1.0, 2.5] },
    fill: { color: 0x6f9bff, intensity: 3.2, position: [-3.2, 1.6, -3.0] },
    rim: { color: 0xffc890, intensity: 5.2, position: [2.8, 2.2, -3.2] },
    ambient: 0.05,
    background: 0x050608,
    exposure: 1.15,
  },
  {
    id: 'daylight',
    label: 'Soft daylight',
    key: { color: 0xfffaf0, intensity: 2.2, position: [2.0, 5.0, 3.0] },
    fill: { color: 0xcfe2ff, intensity: 1.0, position: [-3.5, 1.5, 2.5] },
    rim: { color: 0xffffff, intensity: 0.7, position: [0, 3, -4] },
    ambient: 0.75,
    background: 0x2c3742,
    exposure: 1.0,
  },
];

export { isLightingId } from './lightingIds';

export interface LightRig {
  key: THREE.DirectionalLight;
  fill: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  /** Switch to a preset by id (unknown ids fall back to the first preset). */
  apply(id: string): LightingPreset;
  setShadows(enabled: boolean): void;
}

export function createLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer): LightRig {
  // Soft image-based ambient so the physical skin has something to reflect.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.background = new THREE.Color();

  const key = new THREE.DirectionalLight();
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -2.6;
  key.shadow.camera.right = 2.6;
  key.shadow.camera.top = 2.6;
  key.shadow.camera.bottom = -2.6;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 14;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  const fill = new THREE.DirectionalLight();
  const rim = new THREE.DirectionalLight();
  scene.add(key, fill, rim);

  const set = (light: THREE.DirectionalLight, spec: LightSpec) => {
    light.color.setHex(spec.color);
    light.intensity = spec.intensity;
    light.position.set(...spec.position);
  };

  return {
    key,
    fill,
    rim,
    apply(id) {
      const preset = LIGHTING_PRESETS.find((p) => p.id === id) ?? LIGHTING_PRESETS[0];
      set(key, preset.key);
      set(fill, preset.fill);
      set(rim, preset.rim);
      scene.environmentIntensity = preset.ambient;
      (scene.background as THREE.Color).setHex(preset.background);
      renderer.toneMappingExposure = preset.exposure;
      return preset;
    },
    setShadows(enabled) {
      key.castShadow = enabled;
    },
  };
}
