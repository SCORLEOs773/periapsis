import {
  buildSnapshot,
  createEngineState,
  DEFAULT_INTEGRATOR_CONFIG,
  EngineState,
  IntegratorConfig,
  stepSimulation,
} from "./integrator.js";
import { CelestialBody, SimulationSnapshot } from "./types.js";

export type WorkerIncomingMessage =
  | {
      type: "init";
      bodies: CelestialBody[];
      speedYearsPerSec?: number;
      substeps?: number;
    }
  | { type: "setRunning"; running: boolean }
  | { type: "setSpeed"; speedYearsPerSec: number }
  | { type: "setSubsteps"; substeps: number }
  | { type: "nudgeBody"; bodyId: string; deltaVelFraction: number }
  | { type: "reset"; bodies: CelestialBody[] };

export type WorkerOutgoingMessage = {
  type: "snapshot";
  snapshot: SimulationSnapshot;
};

let engineState: EngineState | null = null;
let running = true;
let speedYearsPerSec = 1.0;
let config: IntegratorConfig = { ...DEFAULT_INTEGRATOR_CONFIG };
let lastTickMs = performance.now();
let loopTimer: number | undefined;

function emitSnapshot(): void {
  if (!engineState) return;
  const msg: WorkerOutgoingMessage = {
    type: "snapshot",
    snapshot: buildSnapshot(engineState),
  };
  self.postMessage(msg);
}

function tick(): void {
  const now = performance.now();
  const dtSec = (now - lastTickMs) / 1000;
  lastTickMs = now;

  if (engineState && running) {
    stepSimulation(engineState, speedYearsPerSec, dtSec, config);
    emitSnapshot();
  }
}

function startLoop(): void {
  if (loopTimer !== undefined) {
    self.clearInterval(loopTimer);
  }
  lastTickMs = performance.now();
  loopTimer = self.setInterval(tick, 16);
}

self.onmessage = (event: MessageEvent<WorkerIncomingMessage>) => {
  const data = event.data;

  switch (data.type) {
    case "init": {
      engineState = createEngineState(data.bodies);
      if (typeof data.speedYearsPerSec === "number") {
        speedYearsPerSec = data.speedYearsPerSec;
      }
      if (typeof data.substeps === "number") {
        config = { ...config, substeps: data.substeps };
      }
      running = true;
      emitSnapshot();
      startLoop();
      break;
    }

    case "setRunning": {
      running = data.running;
      lastTickMs = performance.now();
      break;
    }

    case "setSpeed": {
      speedYearsPerSec = data.speedYearsPerSec;
      break;
    }

    case "setSubsteps": {
      config = {
        ...config,
        substeps: Math.max(1, Math.min(2000, Math.round(data.substeps))),
      };
      break;
    }

    case "nudgeBody": {
      if (!engineState) break;
      const target = engineState.bodies.find((b) => b.id === data.bodyId);
      if (target) {
        const factor = 1 + data.deltaVelFraction;
        target.velocity[0] *= factor;
        target.velocity[1] *= factor;
        target.velocity[2] *= factor;
        emitSnapshot();
      }
      break;
    }

    case "reset": {
      engineState = createEngineState(data.bodies);
      lastTickMs = performance.now();
      emitSnapshot();
      break;
    }
  }
};
