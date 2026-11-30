/**
 * Nuanced emotional states as Action Unit recipes. Plain data: add an entry and it
 * appears in the second dropdown. See emotions.base.ts for the key syntax.
 */
import type { EmotionRecipe } from './emotions.base';

export const NUANCED_EMOTIONS: readonly EmotionRecipe[] = [
  { id: 'none', label: '(none)', values: {} },

  // ---- smiles ----
  { id: 'duchenne', label: 'Duchenne smile (genuine)', values: { AU6: 1, AU12: 1, AU25: 0.6, AU7: 0.3 } },
  { id: 'polite', label: 'Polite smile', values: { AU12: 0.55, AU14: 0.15 } },
  { id: 'pained-smile', label: 'Pained smile', values: { AU12: 0.7, AU20: 0.5, AU1: 0.7, AU4: 0.5, AU7: 0.5, AU25: 0.4 } },
  { id: 'smug', label: 'Smug', values: { AU12L: 0.6, AU14L: 0.6, AU2R: 0.5, AU17: 0.25, blink: 0.3, AU24: 0.2 } },
  { id: 'smirk', label: 'Smirk', values: { AU12R: 0.75, AU14R: 0.3, AU6R: 0.3, AU2R: 0.2 } },
  { id: 'schadenfreude', label: 'Schadenfreude', values: { AU12: 0.85, AU6: 0.6, AU4: 0.45, AU7: 0.6, AU25: 0.4, AU14: 0.2 } },
  { id: 'sheepish', label: 'Sheepish', values: { AU12: 0.5, AU20: 0.35, AU1: 0.6, AU25: 0.3, gazeY: -0.6, gazeX: 0.3, AU6: 0.3 } },
  { id: 'flirtatious', label: 'Flirtatious', values: { AU12L: 0.6, AU12R: 0.35, AU6: 0.3, AU2L: 0.6, blinkR: 0.45, blinkL: 0.2, gazeX: 0.35, AU25: 0.2 } },
  { id: 'mischievous', label: 'Mischievous', values: { AU12: 0.8, AU4: 0.5, AU7: 0.4, AU2L: 0.5, AU25: 0.5, gazeX: -0.4 } },
  { id: 'triumphant', label: 'Triumphant', values: { AU12: 1, AU6: 0.7, AU2: 0.5, AU5: 0.3, AU25: 0.8, AU26: 0.4, jawThrust: 0.5 } },
  { id: 'suppressed-laughter', label: 'Suppressed laughter', values: { AU6: 1, AU12: 0.6, AU24: 0.9, AU17: 0.6, AU7: 0.6, AU14: 0.5, squint: 0.3 } },
  { id: 'maniacal-glee', label: 'Maniacal glee', values: { AU12: 1.2, AU6: 0.5, AU5: 1.1, AU1: 0.6, AU2: 0.9, AU25: 1, AU26: 0.5, AU10: 0.4 } },
  { id: 'ecstatic', label: 'Ecstatic', values: { AU12: 1.1, AU6: 1, AU25: 1, AU27: 0.45, AU1: 0.5, AU2: 0.6, squint: 0.4 } },

  // ---- sadness and hurt ----
  { id: 'wistful', label: 'Wistful', values: { AU1: 0.5, AU12: 0.25, AU15: 0.2, blink: 0.25, gazeY: -0.3, gazeX: 0.45 } },
  { id: 'betrayed', label: 'Betrayed', values: { AU1: 1, AU4: 0.7, AU5: 0.4, AU15: 0.6, AU25: 0.5, AU26: 0.25, AU17: 0.2 } },
  { id: 'anguish', label: 'Anguish', values: { AU1: 1, AU4: 1, AU6: 0.8, AU7: 0.7, AU15: 0.8, AU20: 0.6, AU25: 0.8, AU26: 0.6, AU17: 0.3 } },
  { id: 'pleading', label: 'Pleading', values: { AU1: 1.1, AU2: 0.2, AU5: 0.4, AU15: 0.4, AU17: 0.4, AU25: 0.3, gazeY: 0.4 } },
  { id: 'pouting', label: 'Pouting', values: { AU17: 1, AU15: 0.5, AU1: 0.5, AU4: 0.3, AU22: 0.3, gazeY: -0.2 } },
  { id: 'worried', label: 'Worried', values: { AU1: 0.9, AU4: 0.6, AU5: 0.3, AU20: 0.3, AU24: 0.3, AU14: 0.2 } },
  { id: 'embarrassed', label: 'Embarrassed', values: { AU12: 0.35, AU24: 0.6, AU14: 0.5, AU1: 0.4, blink: 0.3, gazeY: -0.7, gazeX: -0.4 } },

  // ---- anger and scorn ----
  { id: 'seething', label: 'Seething', values: { AU4: 1, AU7: 1, AU24: 1, AU23: 0.6, AU17: 0.6, AU9: 0.3, jawThrust: 0.4 } },
  { id: 'snarling-rage', label: 'Snarling rage', values: { AU4: 1, AU5: 0.5, AU7: 0.9, AU9: 1, AU10: 1, AU16: 0.8, AU25: 1, AU26: 0.6, AU20: 0.3 } },
  { id: 'sneer', label: 'Sneer', values: { AU10L: 1, AU9L: 0.7, AU4: 0.4, AU7L: 0.4, AU25: 0.3, AU14R: 0.2 } },
  { id: 'haughty', label: 'Haughty', values: { AU2: 0.5, blink: 0.4, AU17: 0.4, AU15: 0.3, AU10: 0.15, gazeY: -0.35 } },
  { id: 'determined', label: 'Determined', values: { AU4: 0.6, AU7: 0.5, AU24: 0.7, AU17: 0.4, jawThrust: 0.5 } },
  { id: 'suspicious', label: 'Suspicious', values: { AU4: 0.6, AU7: 0.7, squintR: 0.5, AU2L: 0.5, AU24: 0.3, gazeX: 0.6, AU14L: 0.3 } },
  { id: 'skeptical', label: 'Skeptical', values: { AU2L: 1, AU4R: 0.7, AU7R: 0.4, AU14R: 0.5, AU17: 0.3, AU24: 0.2 } },

  // ---- fear and shock ----
  { id: 'horrified', label: 'Horrified', values: { AU1: 1, AU2: 0.8, AU4: 0.8, AU5: 1.1, AU20: 1, AU25: 1, AU26: 0.8, AU10: 0.3, AU16: 0.4 } },
  { id: 'terror-scream', label: 'Terror scream', values: { AU1: 1, AU2: 0.7, AU4: 0.9, AU5: 1.2, AU20: 0.8, AU27: 1, AU25: 1, AU10: 0.5, AU16: 0.6 } },
  { id: 'incredulous', label: 'Incredulous', values: { AU1: 0.6, AU2: 1, AU4: 0.5, AU5: 0.5, AU26: 0.5, AU25: 0.4, AU14L: 0.4, AU10R: 0.3 } },
  { id: 'awe', label: 'Awe', values: { AU1: 0.8, AU2: 0.7, AU5: 0.7, AU26: 0.7, AU25: 0.5, gazeY: 0.4 } },
  { id: 'confused', label: 'Confused', values: { AU4: 0.7, AU1L: 0.6, AU2L: 0.6, AU7R: 0.4, AU15L: 0.3, AU17: 0.3, AU25: 0.2, jawShift: 0.4 } },

  // ---- disgust and discomfort ----
  { id: 'nauseated', label: 'Nauseated', values: { AU9: 0.7, AU10: 0.5, AU4: 0.5, AU6: 0.5, AU15: 0.6, AU17: 0.7, AU24: 0.6, blink: 0.4, AU7: 0.4 } },
  { id: 'grimace', label: 'Grimace', values: { AU20: 1, AU10: 0.5, AU16: 0.6, AU25: 1, AU4: 0.6, AU6: 0.7, AU7: 0.7 } },
  { id: 'sour', label: 'Sour (bitter taste)', values: { AU9: 0.6, AU18: 0.9, AU4: 0.7, AU7: 0.9, AU6: 0.6, AU17: 0.4, squint: 0.4 } },

  // ---- low energy ----
  { id: 'exhausted', label: 'Exhausted', values: { blink: 0.6, AU1: 0.4, AU15: 0.4, AU26: 0.4, AU25: 0.4, gazeY: -0.5, AU4: 0.2 } },
  { id: 'bored', label: 'Bored', values: { blink: 0.5, AU15: 0.3, AU14: 0.3, AU17: 0.2, gazeX: 0.5, gazeY: 0.3, jawShift: -0.3 } },
  { id: 'sleepy', label: 'Sleepy', values: { blink: 0.75, AU1: 0.3, AU26: 0.2, AU25: 0.2, gazeY: -0.3 } },
  { id: 'yawning', label: 'Yawning', values: { AU27: 0.9, AU25: 1, blink: 0.9, AU1: 0.4, AU4: 0.3, AU6: 0.6, AU10: 0.2 } },
  { id: 'gormless', label: 'Gormless', values: { AU26: 0.7, AU25: 0.6, blink: 0.3, AU16: 0.3, tongueOut: 0.25, gazeX: 0.2, gazeY: 0.2 } },
  { id: 'drunk', label: 'Drunk', values: { blinkL: 0.6, blinkR: 0.35, AU12L: 0.6, AU12R: 0.2, AU6L: 0.4, AU26: 0.35, AU25: 0.5, jawShift: 0.5, gazeX: -0.3, gazeY: -0.2, AU1R: 0.4 } },

  // ---- mouth shapes ----
  { id: 'kiss', label: 'Kiss', values: { AU18: 1, AU17: 0.2, blink: 0.7, AU1: 0.3 } },
  { id: 'whistle', label: 'Whistle', values: { AU18: 0.8, AU22: 0.7, AU25: 0.4, AU2: 0.4 } },
  { id: 'raspberry', label: 'Blowing a raspberry', values: { tongueOut: 1, AU4: 0.5, AU7: 0.6, AU9: 0.4, AU6: 0.5, squint: 0.3 } },
  { id: 'tight-lipped', label: 'Tight-lipped', values: { AU28: 0.9, AU24: 0.5, AU17: 0.5, AU2: 0.3, AU14: 0.4 } },
];
