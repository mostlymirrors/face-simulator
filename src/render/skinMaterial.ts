/**
 * Skin: a physical material with sheen and vertex-colour pigment, plus dynamic wrinkles.
 *
 * Wrinkles reuse three.js's bump-mapping path: the stock height lookup is replaced by a
 * weighted sum of eight procedural wrinkle patterns, with separate weights for the left
 * and right halves of the face. Phase 7 adds the fake-subsurface term.
 */
import * as THREE from 'three';
import type { WrinkleRegion } from '../expression/aus';
import { WRINKLE_CHANNELS, createWrinkleTextures } from './wrinkleMaps';

export interface WrinkleWeights {
  /** Per-region expression weights [left, right]. */
  regions: Record<WrinkleRegion, [number, number]>;
  /** 0..1 skin age: a baseline under every region plus the fine-line layer. */
  age: number;
  /** 0..1 muscle definition: sharpens everything. */
  muscle: number;
}

export interface SkinMaterial extends THREE.MeshPhysicalMaterial {
  setWrinkles(weights: WrinkleWeights): void;
}

const BASE = {
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.52,
  metalness: 0,
  sheen: 0.6,
  sheenRoughness: 0.45,
  sheenColor: new THREE.Color(0xc0503a),
  clearcoat: 0.12,
  clearcoatRoughness: 0.45,
};

/** Plain skin for parts that have no wrinkle UVs (ears). */
export function createPlainSkinMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial(BASE);
}

/** How much of each region shows from age alone, before any expression. */
const AGE_BASELINE: Record<WrinkleRegion, number> = {
  forehead: 0.45,
  glabella: 0.4,
  crowsFeet: 0.6,
  nasolabial: 0.55,
  noseScrunch: 0.1,
  chin: 0.15,
  underEye: 0.7,
};

export function createSkinMaterial(): SkinMaterial {
  const textures = createWrinkleTextures();
  const uniforms = {
    wrinkleA: { value: textures.a },
    wrinkleB: { value: textures.b },
    // Weights per channel; "L" applies to the character's left half (+X, u > 0.5).
    wrinkleAL: { value: new THREE.Vector4() },
    wrinkleAR: { value: new THREE.Vector4() },
    wrinkleBL: { value: new THREE.Vector4() },
    wrinkleBR: { value: new THREE.Vector4() },
  };

  const material = new THREE.MeshPhysicalMaterial({
    ...BASE,
    // Any texture here switches on the bump code path; its contents are never sampled.
    bumpMap: textures.a,
    bumpScale: 1,
  }) as SkinMaterial;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFront;\nvarying float vFront;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFront = aFront;');

    const stock = THREE.ShaderChunk.bumpmap_pars_fragment;
    const custom = stock
      .replace(
        'uniform float bumpScale;',
        `uniform float bumpScale;
	uniform sampler2D wrinkleA;
	uniform sampler2D wrinkleB;
	uniform vec4 wrinkleAL;
	uniform vec4 wrinkleAR;
	uniform vec4 wrinkleBL;
	uniform vec4 wrinkleBR;
	varying float vFront;

	float wrinkleHeight( vec2 uv ) {
		float side = smoothstep( 0.46, 0.54, uv.x );
		float h = dot( texture2D( wrinkleA, uv ), mix( wrinkleAR, wrinkleAL, side ) )
			+ dot( texture2D( wrinkleB, uv ), mix( wrinkleBR, wrinkleBL, side ) );
		// Grooves go inwards.
		return -h * vFront * bumpScale;
	}`,
      )
      .replace('float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;', 'float Hll = wrinkleHeight( vBumpMapUv );')
      .replace(
        'float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;',
        'float dBx = wrinkleHeight( vBumpMapUv + dSTdx ) - Hll;',
      )
      .replace(
        'float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;',
        'float dBy = wrinkleHeight( vBumpMapUv + dSTdy ) - Hll;',
      );
    if (custom === stock || !custom.includes('wrinkleHeight( vBumpMapUv + dSTdy )')) {
      // three.js changed its bump chunk; fail loudly rather than silently losing wrinkles.
      console.error('Skin shader: could not patch the bump-map chunk; wrinkles are disabled.');
      return;
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <bumpmap_pars_fragment>', custom);
  };
  material.customProgramCacheKey = () => 'skin-wrinkles-v1';

  const targets = [uniforms.wrinkleAL.value, uniforms.wrinkleAR.value, uniforms.wrinkleBL.value, uniforms.wrinkleBR.value];
  material.setWrinkles = ({ regions, age, muscle }) => {
    const gain = 1 + 0.6 * muscle;
    WRINKLE_CHANNELS.forEach((name, index) => {
      const texture = index < 4 ? 0 : 2;
      const component = index % 4;
      for (const side of [0, 1]) {
        const weight =
          name === 'age' ? age * 1.2 : (regions[name][side] + AGE_BASELINE[name] * age + 0.12 * muscle * AGE_BASELINE[name]) * gain;
        targets[texture + side].setComponent(component, weight);
      }
    });
  };

  return material;
}
