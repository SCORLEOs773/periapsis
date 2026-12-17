/**
 * Canonical astronomical units used across PERIAPSIS:
 * - Distance: Astronomical Units (AU)
 * - Mass: Solar Masses (M_sun)
 * - Time: Julian / Sidereal Years (yr)
 * - Gravitational Constant: G = 4 * pi^2  [AU^3 / (M_sun * yr^2)]
 */
export const GRAVITATIONAL_CONSTANT_AU = 4 * Math.PI * Math.PI;

export type BodyKind = "star" | "planet" | "moon";

export type StabilityVerdict =
  | "STABLE"
  | "QUASI-PERIODIC"
  | "CHAOTIC / UNSTABLE";

export interface CelestialBody {
  id: string;
  name: string;
  kind: BodyKind;
  /** Mass in solar masses (M_sun) */
  mass: number;
  /** Physical radius in AU (used for collision/merger checks) */
  radiusAu: number;
  /** Position [x, y, z] in AU */
  position: [number, number, number];
  /** Velocity [vx, vy, vz] in AU / yr */
  velocity: [number, number, number];
  /** Display color hex string */
  color: string;
}

export interface EnergyTelemetry {
  initialEnergy: number;
  currentEnergy: number;
  /** Relative drift: (E - E0) / |E0| */
  relativeDrift: number;
  kineticEnergy: number;
  potentialEnergy: number;
}

export interface SimulationSnapshot {
  timeYears: number;
  bodies: CelestialBody[];
  energy: EnergyTelemetry;
  verdict: StabilityVerdict;
  ejectedCount: number;
  mergedCount: number;
}
