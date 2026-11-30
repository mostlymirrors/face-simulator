/**
 * Lighting preset ids, kept apart from the Three.js lighting code so that pure modules
 * (share links, tests) can validate an id without loading a renderer.
 * Must match LIGHTING_PRESETS in lighting.ts; a test checks that.
 */
export const LIGHTING_IDS = ['studio', 'horror', 'rim', 'daylight'] as const;

export const isLightingId = (id: unknown): id is string =>
  typeof id === 'string' && (LIGHTING_IDS as readonly string[]).includes(id);
