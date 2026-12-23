export const MOTION_STORAGE_KEY = "tsync-motion";

export type MotionPreference = "system" | "full" | "reduced";

export const MOTION_OPTIONS: { id: MotionPreference; label: string; hint: string }[] = [
  { id: "system", label: "System", hint: "Follow your device's reduced-motion setting" },
  { id: "full", label: "On", hint: "Always run animations, even when Windows reduced motion is on" },
  { id: "reduced", label: "Off", hint: "Reduce animations and transitions" },
];
