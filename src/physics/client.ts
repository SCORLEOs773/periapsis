import { CelestialBody, SimulationSnapshot } from "./types.js";
import type { WorkerIncomingMessage, WorkerOutgoingMessage } from "./worker.js";

export type SnapshotListener = (snapshot: SimulationSnapshot) => void;

export class PhysicsEngineClient {
  private worker: Worker;
  private listeners = new Set<SnapshotListener>();

  constructor() {
    this.worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });

    this.worker.onmessage = (event: MessageEvent<WorkerOutgoingMessage>) => {
      if (event.data.type === "snapshot") {
        for (const listener of this.listeners) {
          listener(event.data.snapshot);
        }
      }
    };

    this.worker.onerror = (err) => {
      console.error("Physics worker error:", err);
    };
  }

  onSnapshot(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private post(message: WorkerIncomingMessage): void {
    this.worker.postMessage(message);
  }

  init(bodies: CelestialBody[], speedYearsPerSec = 1.0, substeps = 250): void {
    this.post({ type: "init", bodies, speedYearsPerSec, substeps });
  }

  setRunning(running: boolean): void {
    this.post({ type: "setRunning", running });
  }

  setSpeed(speedYearsPerSec: number): void {
    this.post({ type: "setSpeed", speedYearsPerSec });
  }

  setSubsteps(substeps: number): void {
    this.post({ type: "setSubsteps", substeps });
  }

  nudgeBody(bodyId: string, deltaVelFraction = 0.0001): void {
    this.post({ type: "nudgeBody", bodyId, deltaVelFraction });
  }

  reset(bodies: CelestialBody[]): void {
    this.post({ type: "reset", bodies });
  }

  terminate(): void {
    this.worker.terminate();
  }
}
