export interface Optics {
  stableLabels: boolean;
  dragThreshold: number;
  cancelMargin: number;
  minDensity: number;
  maxDensity: number;
  dispersion: number;
}

declare const __NOVA_OPTICS__: Optics;
export const optics = __NOVA_OPTICS__;

export function mapDensity(dpr: number, moving: boolean) {
  if (!moving) return Math.min(dpr, 2);
  return Math.min(optics.maxDensity, Math.max(optics.minDensity, Math.ceil(dpr * 1.5)));
}
