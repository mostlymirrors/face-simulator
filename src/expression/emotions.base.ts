/**
 * Base emotions as Action Unit recipes. Plain data: add an entry and it appears in the
 * dropdown.
 *
 * Recipe keys:
 *   "AU12"            both sides of a sided AU (or an unsided AU)
 *   "AU12L" / "AU12R" one side only (the character's left / right)
 *   "blink", "squint" both eyes; "blinkL" etc. for one
 *   "jawOpen", "jawShift", "jawThrust", "tongueOut", "gazeX", "gazeY"
 * Values are activations at 100% intensity (1 = the slider at full).
 */
export interface EmotionRecipe {
  id: string;
  label: string;
  values: Readonly<Record<string, number>>;
}

export const BASE_EMOTIONS: readonly EmotionRecipe[] = [
  { id: 'neutral', label: 'Neutral', values: {} },
  {
    id: 'happiness',
    label: 'Happiness',
    values: { AU6: 0.8, AU12: 1, AU25: 0.7, AU7: 0.15 },
  },
  {
    id: 'sadness',
    label: 'Sadness',
    values: { AU1: 1, AU4: 0.45, AU15: 0.9, AU17: 0.5, blink: 0.18, gazeY: -0.35 },
  },
  {
    id: 'anger',
    label: 'Anger',
    values: { AU4: 1, AU5: 0.45, AU7: 0.8, AU23: 0.8, AU24: 0.4, AU17: 0.3, AU9: 0.2 },
  },
  {
    id: 'fear',
    label: 'Fear',
    values: { AU1: 1, AU2: 0.75, AU4: 0.55, AU5: 1, AU20: 0.9, AU25: 0.7, AU26: 0.45 },
  },
  {
    id: 'surprise',
    label: 'Surprise',
    values: { AU1: 1, AU2: 1, AU5: 0.9, AU25: 0.5, AU26: 0.9 },
  },
  {
    id: 'disgust',
    label: 'Disgust',
    values: { AU9: 1, AU10: 0.8, AU4: 0.4, AU6: 0.4, AU17: 0.5, AU16: 0.3, AU25: 0.3 },
  },
  {
    id: 'contempt',
    label: 'Contempt',
    values: { AU14R: 1, AU12R: 0.55, AU10R: 0.2, AU2L: 0.25, blink: 0.15, gazeX: -0.35 },
  },
];
