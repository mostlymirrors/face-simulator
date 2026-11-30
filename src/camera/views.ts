/** Preset camera views as plain data. Angles in radians; yaw > 0 moves the camera to the head's left. */
export interface ViewPreset {
  label: string;
  yaw: number;
  pitch: number;
}

export const VIEWS = {
  front: { label: 'Front', yaw: 0, pitch: 0 },
  threeQuarter: { label: '3/4', yaw: 0.66, pitch: 0.1 },
  profile: { label: 'Profile', yaw: Math.PI / 2, pitch: 0 },
  top: { label: 'Top', yaw: 0, pitch: Math.PI / 2 },
  below: { label: 'Below', yaw: 0, pitch: -1.15 },
} satisfies Record<string, ViewPreset>;

export type ViewName = keyof typeof VIEWS;

export const isViewName = (name: string): name is ViewName => name in VIEWS;
