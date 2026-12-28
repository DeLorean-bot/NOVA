import type { Optics } from './packages/glisse/src/internal/nova'

// Plain build constants. Both Vite targets compile the same typed Glisse sources.
export function glassProfile(desktop: boolean) {
  const profile: Optics = {
    stableLabels: true,
    dragThreshold: 6,
    cancelMargin: 16,
    minDensity: 2,
    maxDensity: 3,
    dispersion: desktop ? 1.8 : 1.2,
  }
  return { __NOVA_OPTICS__: JSON.stringify(profile) }
}
