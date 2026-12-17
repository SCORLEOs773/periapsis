import { CelestialBody, GRAVITATIONAL_CONSTANT_AU } from "../physics/types.js";

export type PresetId = "co-orbital" | "nu-scorpii" | "kepler-16" | "three-body";

export interface SystemPreset {
  id: PresetId;
  name: string;
  subtitle: string;
  defaultSpeedYearsPerSec: number;
  defaultSubsteps: number;
  recommendedCameraDistanceAu: number;
  bodies: CelestialBody[];
}

function circularSpeed(centralMass: number, radiusAu: number): number {
  return Math.sqrt((GRAVITATIONAL_CONSTANT_AU * centralMass) / radiusAu);
}

export function createCoOrbitalPreset(): SystemPreset {
  const starMass = 1.0;
  const ringRadius = 1.0;
  const v0 = circularSpeed(starMass, ringRadius);
  const earthMass = 3.003e-6;

  // Slightly offset angular separation & velocity perturbation to showcase horseshoe libration
  const offsetsDeg = [0, 38, 155, 245];

  const bodies: CelestialBody[] = [
    {
      id: "sun",
      name: "Sol Analog",
      kind: "star",
      mass: starMass,
      radiusAu: 0.025,
      position: [0, 0, 0],
      velocity: [0, 0, 0],
      color: "#fbbf24",
    },
  ];

  offsetsDeg.forEach((deg, idx) => {
    const rad = (deg * Math.PI) / 180;
    const x = ringRadius * Math.cos(rad);
    const y = ringRadius * Math.sin(rad);
    const tx = -Math.sin(rad);
    const ty = Math.cos(rad);
    const speedScale = idx === 1 ? 1.0035 : idx === 2 ? 0.9965 : 1.0;

    bodies.push({
      id: `coorb-${idx + 1}`,
      name: `Cohort-${idx + 1}`,
      kind: "planet",
      mass: earthMass,
      radiusAu: 0.008,
      position: [x, y, 0],
      velocity: [tx * v0 * speedScale, ty * v0 * speedScale, 0],
      color: idx === 1 ? "#38bdf8" : idx === 2 ? "#34d399" : "#93c5fd",
    });
  });

  return {
    id: "co-orbital",
    name: "Co-Orbital Cohort",
    subtitle: "Horseshoe libration along a 1.0 AU ring",
    defaultSpeedYearsPerSec: 0.5,
    defaultSubsteps: 300,
    recommendedCameraDistanceAu: 2.6,
    bodies,
  };
}

export function createNuScorpiiPreset(): SystemPreset {
  // Scaled hierarchical multi-star representation preserving tight inner vs. wide outer separations
  const mA = 1.6;
  const mB = 1.2;
  const rInner = 0.25;
  const totalInner = mA + mB;
  const vInner = Math.sqrt((GRAVITATIONAL_CONSTANT_AU * totalInner) / rInner);

  const mOuter = 1.4;
  const rOuter = 4.5;
  const totalSystem = totalInner + mOuter;
  const vOuter = Math.sqrt((GRAVITATIONAL_CONSTANT_AU * totalSystem) / rOuter);

  const tiltRad = (14 * Math.PI) / 180;
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);

  const innerCenterX = -(rOuter * mOuter) / totalSystem;
  const innerCenterVx = -(vOuter * mOuter) / totalSystem;

  const rA = (rInner * mB) / totalInner;
  const rB = (rInner * mA) / totalInner;
  const vA = (vInner * mB) / totalInner;
  const vB = (vInner * mA) / totalInner;

  return {
    id: "nu-scorpii",
    name: "Nu Scorpii",
    subtitle: "Hierarchical inner binary + wide outer companion",
    defaultSpeedYearsPerSec: 1.5,
    defaultSubsteps: 400,
    recommendedCameraDistanceAu: 8.5,
    bodies: [
      {
        id: "nu-sco-a",
        name: "Nu Sco Aa",
        kind: "star",
        mass: mA,
        radiusAu: 0.03,
        position: [innerCenterX - rA, 0, 0],
        velocity: [innerCenterVx, -vA * cosT, -vA * sinT],
        color: "#60a5fa",
      },
      {
        id: "nu-sco-b",
        name: "Nu Sco Ab",
        kind: "star",
        mass: mB,
        radiusAu: 0.025,
        position: [innerCenterX + rB, 0, 0],
        velocity: [innerCenterVx, vB * cosT, vB * sinT],
        color: "#fbbf24",
      },
      {
        id: "nu-sco-c",
        name: "Nu Sco Outer",
        kind: "star",
        mass: mOuter,
        radiusAu: 0.028,
        position: [(rOuter * totalInner) / totalSystem, 0, 0],
        velocity: [0, (vOuter * totalInner) / totalSystem, 0],
        color: "#f472b6",
      },
    ],
  };
}

export function createKepler16Preset(): SystemPreset {
  const m1 = 0.69;
  const m2 = 0.2;
  const sep = 0.22;
  const totalM = m1 + m2;
  const omega = Math.sqrt(
    (GRAVITATIONAL_CONSTANT_AU * totalM) / (sep * sep * sep),
  );

  const r1 = (sep * m2) / totalM;
  const r2 = (sep * m1) / totalM;

  const rPlanet = 0.7;
  const vPlanet = circularSpeed(totalM, rPlanet);

  return {
    id: "kepler-16",
    name: "Kepler-16 / α Cen",
    subtitle: "Circumbinary orbit around an eclipsing pair",
    defaultSpeedYearsPerSec: 0.8,
    defaultSubsteps: 350,
    recommendedCameraDistanceAu: 2.0,
    bodies: [
      {
        id: "kep16-a",
        name: "Kepler-16 A",
        kind: "star",
        mass: m1,
        radiusAu: 0.024,
        position: [-r1, 0, 0],
        velocity: [0, -omega * r1, 0],
        color: "#fb923c",
      },
      {
        id: "kep16-b",
        name: "Kepler-16 B",
        kind: "star",
        mass: m2,
        radiusAu: 0.016,
        position: [r2, 0, 0],
        velocity: [0, omega * r2, 0],
        color: "#f87171",
      },
      {
        id: "kep16-p",
        name: "Kepler-16b",
        kind: "planet",
        mass: 0.000315,
        radiusAu: 0.01,
        position: [rPlanet, 0, 0],
        velocity: [0, vPlanet, 0],
        color: "#38bdf8",
      },
    ],
  };
}

export function createThreeBodyPreset(): SystemPreset {
  // Planar Figure-8 three-body choreography (equal masses in normalized/scaled units)
  const mass = 1.0;
  const posScale = 1.0;
  const velScale = Math.sqrt((GRAVITATIONAL_CONSTANT_AU * mass) / posScale);

  // Chenciner-Montgomery-style symmetric initial positions & velocities
  const x1 = -0.97000436 * posScale;
  const y1 = 0.24308753 * posScale;
  const vx3 = 0.93240737 * velScale;
  const vy3 = 0.86473146 * velScale;

  return {
    id: "three-body",
    name: "3-Body Choreography",
    subtitle: "Periodic Figure-8 orbit (test Nudge to perturb)",
    defaultSpeedYearsPerSec: 0.25,
    defaultSubsteps: 400,
    recommendedCameraDistanceAu: 3.2,
    bodies: [
      {
        id: "fig8-1",
        name: "Body A",
        kind: "star",
        mass,
        radiusAu: 0.022,
        position: [x1, y1, 0],
        velocity: [-0.5 * vx3, -0.5 * vy3, 0],
        color: "#38bdf8",
      },
      {
        id: "fig8-2",
        name: "Body B",
        kind: "star",
        mass,
        radiusAu: 0.022,
        position: [-x1, -y1, 0],
        velocity: [-0.5 * vx3, -0.5 * vy3, 0],
        color: "#fbbf24",
      },
      {
        id: "fig8-3",
        name: "Body C",
        kind: "star",
        mass,
        radiusAu: 0.022,
        position: [0, 0, 0],
        velocity: [vx3, vy3, 0],
        color: "#c084fc",
      },
    ],
  };
}

export function getPresetById(id: PresetId): SystemPreset {
  switch (id) {
    case "co-orbital":
      return createCoOrbitalPreset();
    case "nu-scorpii":
      return createNuScorpiiPreset();
    case "kepler-16":
      return createKepler16Preset();
    case "three-body":
      return createThreeBodyPreset();
  }
}

export const ALL_PRESETS: SystemPreset[] = [
  createCoOrbitalPreset(),
  createNuScorpiiPreset(),
  createKepler16Preset(),
  createThreeBodyPreset(),
];
