# PERIAPSIS Physics Model

## Canonical Units

- **Length:** Astronomical Units ($\text{AU}$)
- **Mass:** Solar Masses ($M_\odot$)
- **Time:** Julian / Sidereal Years ($\text{yr}$)
- **Gravitational Constant:** $G = 4\pi^2\ \text{AU}^3 \cdot M_\odot^{-1} \cdot \text{yr}^{-2}$

## Symplectic Integration

- Primary real-time integrator: **Velocity Verlet** (`Float64Array` in TypeScript Web Worker; `float64` in Python).
- Energy conservation is tracked via relative total energy drift:
  $$\frac{\Delta E}{|E_0|} = \frac{E(t) - E(0)}{|E_0|}$$
