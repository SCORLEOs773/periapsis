import {
  CelestialBody,
  EnergyTelemetry,
  GRAVITATIONAL_CONSTANT_AU,
  SimulationSnapshot,
  StabilityVerdict,
} from "./types.js";

export const EJECTION_BOUNDARY_AU = 50_000;
export const DEFAULT_SOFTENING_AU = 1e-8;

export interface IntegratorConfig {
  /** Number of physics sub-steps per simulation tick */
  substeps: number;
  /** Base time step in years per sub-step before speed scaling */
  baseDtYears: number;
  /** Softening length in AU to prevent near-zero division spikes */
  softeningAu: number;
  /** Outer radius in AU beyond which unbound bodies (E > 0) count as ejected */
  ejectionBoundaryAu: number;
}

export const DEFAULT_INTEGRATOR_CONFIG: IntegratorConfig = {
  substeps: 250,
  baseDtYears: 1 / 365.25 / 250,
  softeningAu: DEFAULT_SOFTENING_AU,
  ejectionBoundaryAu: EJECTION_BOUNDARY_AU,
};

export interface EngineState {
  timeYears: number;
  bodies: CelestialBody[];
  initialEnergy: number;
  ejectedIds: Set<string>;
  mergedCount: number;
  maxEccentricitySpike: number;
  closeEncounterCount: number;
}

function computeAccelerations(
  masses: Float64Array,
  pos: Float64Array,
  acc: Float64Array,
  softeningAu: number,
): void {
  const n = masses.length;
  acc.fill(0);
  const softSq = softeningAu * softeningAu;

  for (let i = 0; i < n; i++) {
    const ix = i * 3;
    const iy = ix + 1;
    const iz = ix + 2;
    const px = pos[ix];
    const py = pos[iy];
    const pz = pos[iz];

    let ax = 0;
    let ay = 0;
    let az = 0;

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const mj = masses[j];
      if (mj <= 0) continue;

      const jx = j * 3;
      const dx = pos[jx] - px;
      const dy = pos[jx + 1] - py;
      const dz = pos[jx + 2] - pz;

      const distSq = dx * dx + dy * dy + dz * dz + softSq;
      const invDist = 1 / Math.sqrt(distSq);
      const invDist3 = invDist * invDist * invDist;
      const scale = GRAVITATIONAL_CONSTANT_AU * mj * invDist3;

      ax += dx * scale;
      ay += dy * scale;
      az += dz * scale;
    }

    acc[ix] = ax;
    acc[iy] = ay;
    acc[iz] = az;
  }
}

export function computeEnergyBreakdown(bodies: CelestialBody[]): {
  total: number;
  kinetic: number;
  potential: number;
} {
  let kinetic = 0;
  let potential = 0;

  for (let i = 0; i < bodies.length; i++) {
    const bi = bodies[i];
    if (bi.mass <= 0) continue;

    const [vx, vy, vz] = bi.velocity;
    kinetic += 0.5 * bi.mass * (vx * vx + vy * vy + vz * vz);

    for (let j = i + 1; j < bodies.length; j++) {
      const bj = bodies[j];
      if (bj.mass <= 0) continue;

      const dx = bj.position[0] - bi.position[0];
      const dy = bj.position[1] - bi.position[1];
      const dz = bj.position[2] - bi.position[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist > 1e-12) {
        potential -= (GRAVITATIONAL_CONSTANT_AU * bi.mass * bj.mass) / dist;
      }
    }
  }

  return {
    total: kinetic + potential,
    kinetic,
    potential,
  };
}

function resolveMergers(state: EngineState): void {
  let i = 0;
  while (i < state.bodies.length) {
    let mergedThisPass = false;
    for (let j = i + 1; j < state.bodies.length; j++) {
      const a = state.bodies[i];
      const b = state.bodies[j];
      const dx = b.position[0] - a.position[0];
      const dy = b.position[1] - a.position[1];
      const dz = b.position[2] - a.position[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const minSeparation = a.radiusAu + b.radiusAu;

      if (dist < minSeparation) {
        const totalMass = a.mass + b.mass;
        const primary = a.mass >= b.mass ? a : b;
        const secondary = a.mass >= b.mass ? b : a;

        const invMass = totalMass > 0 ? 1 / totalMass : 0;
        const newPos: [number, number, number] = [
          (a.position[0] * a.mass + b.position[0] * b.mass) * invMass,
          (a.position[1] * a.mass + b.position[1] * b.mass) * invMass,
          (a.position[2] * a.mass + b.position[2] * b.mass) * invMass,
        ];
        const newVel: [number, number, number] = [
          (a.velocity[0] * a.mass + b.velocity[0] * b.mass) * invMass,
          (a.velocity[1] * a.mass + b.velocity[1] * b.mass) * invMass,
          (a.velocity[2] * a.mass + b.velocity[2] * b.mass) * invMass,
        ];

        // Approximate volume-preserving combined radius
        const newRadiusAu = Math.cbrt(
          Math.pow(a.radiusAu, 3) + Math.pow(b.radiusAu, 3),
        );

        const survivor: CelestialBody = {
          ...primary,
          mass: totalMass,
          radiusAu: newRadiusAu,
          position: newPos,
          velocity: newVel,
          name: primary.name,
          kind:
            primary.kind === "star" || secondary.kind === "star"
              ? "star"
              : primary.kind,
        };

        state.bodies.splice(j, 1);
        state.bodies[i] = survivor;
        state.mergedCount += 1;
        state.closeEncounterCount += 1;
        mergedThisPass = true;
        break;
      }
    }
    if (!mergedThisPass) {
      i += 1;
    }
  }
}

function updateEjectionsAndEncounters(
  state: EngineState,
  ejectionBoundaryAu: number,
): void {
  const energy = computeEnergyBreakdown(state.bodies);
  for (const body of state.bodies) {
    const [x, y, z] = body.position;
    const r = Math.sqrt(x * x + y * y + z * z);
    if (r > ejectionBoundaryAu && energy.total > 0) {
      state.ejectedIds.add(body.id);
    }
  }

  for (let i = 0; i < state.bodies.length; i++) {
    for (let j = i + 1; j < state.bodies.length; j++) {
      const a = state.bodies[i];
      const b = state.bodies[j];
      const dx = b.position[0] - a.position[0];
      const dy = b.position[1] - a.position[1];
      const dz = b.position[2] - a.position[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const threshold = Math.max((a.radiusAu + b.radiusAu) * 4, 1e-4);
      if (dist < threshold) {
        state.closeEncounterCount += 1;
      }
    }
  }
}

export function createEngineState(initialBodies: CelestialBody[]): EngineState {
  const cloned = initialBodies.map((b) => ({
    ...b,
    position: [...b.position] as [number, number, number],
    velocity: [...b.velocity] as [number, number, number],
  }));
  const energy = computeEnergyBreakdown(cloned);
  return {
    timeYears: 0,
    bodies: cloned,
    initialEnergy: energy.total,
    ejectedIds: new Set<string>(),
    mergedCount: 0,
    maxEccentricitySpike: 0,
    closeEncounterCount: 0,
  };
}

export function stepSimulation(
  state: EngineState,
  speedYearsPerSec: number,
  frameDeltaSec: number,
  config: IntegratorConfig = DEFAULT_INTEGRATOR_CONFIG,
): void {
  const clampedFrameSec = Math.min(Math.max(frameDeltaSec, 0), 0.1);
  const totalYearsToAdvance = speedYearsPerSec * clampedFrameSec;
  if (totalYearsToAdvance === 0 || state.bodies.length === 0) {
    return;
  }

  const steps = Math.max(1, config.substeps);
  const dt = totalYearsToAdvance / steps;

  const n = state.bodies.length;
  const masses = new Float64Array(n);
  const pos = new Float64Array(n * 3);
  const vel = new Float64Array(n * 3);
  const acc0 = new Float64Array(n * 3);
  const acc1 = new Float64Array(n * 3);

  for (let i = 0; i < n; i++) {
    const b = state.bodies[i];
    masses[i] = b.mass;
    pos[i * 3] = b.position[0];
    pos[i * 3 + 1] = b.position[1];
    pos[i * 3 + 2] = b.position[2];
    vel[i * 3] = b.velocity[0];
    vel[i * 3 + 1] = b.velocity[1];
    vel[i * 3 + 2] = b.velocity[2];
  }

  for (let s = 0; s < steps; s++) {
    computeAccelerations(masses, pos, acc0, config.softeningAu);

    const halfDtSq = 0.5 * dt * dt;
    for (let k = 0; k < n * 3; k++) {
      pos[k] += vel[k] * dt + acc0[k] * halfDtSq;
    }

    computeAccelerations(masses, pos, acc1, config.softeningAu);

    const halfDt = 0.5 * dt;
    for (let k = 0; k < n * 3; k++) {
      vel[k] += (acc0[k] + acc1[k]) * halfDt;
    }

    state.timeYears += dt;
  }

  for (let i = 0; i < n; i++) {
    const b = state.bodies[i];
    b.position[0] = pos[i * 3];
    b.position[1] = pos[i * 3 + 1];
    b.position[2] = pos[i * 3 + 2];
    b.velocity[0] = vel[i * 3];
    b.velocity[1] = vel[i * 3 + 1];
    b.velocity[2] = vel[i * 3 + 2];
  }

  resolveMergers(state);
  updateEjectionsAndEncounters(state, config.ejectionBoundaryAu);
}

export function classifyStability(
  state: EngineState,
  relativeDrift: number,
): StabilityVerdict {
  if (
    state.ejectedIds.size > 0 ||
    state.mergedCount > 0 ||
    Math.abs(relativeDrift) > 0.05 ||
    state.closeEncounterCount > 25
  ) {
    return "CHAOTIC / UNSTABLE";
  }

  if (state.closeEncounterCount > 0 || state.bodies.length >= 3) {
    return "QUASI-PERIODIC";
  }

  return "STABLE";
}

export function buildSnapshot(state: EngineState): SimulationSnapshot {
  const energyBreakdown = computeEnergyBreakdown(state.bodies);
  const denom =
    Math.abs(state.initialEnergy) > 1e-18 ? Math.abs(state.initialEnergy) : 1;
  const relativeDrift = (energyBreakdown.total - state.initialEnergy) / denom;

  const telemetry: EnergyTelemetry = {
    initialEnergy: state.initialEnergy,
    currentEnergy: energyBreakdown.total,
    relativeDrift,
    kineticEnergy: energyBreakdown.kinetic,
    potentialEnergy: energyBreakdown.potential,
  };

  return {
    timeYears: state.timeYears,
    bodies: state.bodies.map((b) => ({
      ...b,
      position: [...b.position] as [number, number, number],
      velocity: [...b.velocity] as [number, number, number],
    })),
    energy: telemetry,
    verdict: classifyStability(state, relativeDrift),
    ejectedCount: state.ejectedIds.size,
    mergedCount: state.mergedCount,
  };
}
