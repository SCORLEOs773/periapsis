// @ts-expect-error The bundler handles CSS side-effect imports.
import "./styles/cosmos.css";
import { PhysicsEngineClient } from "./physics/client";
import { GRAVITATIONAL_CONSTANT_AU, SimulationSnapshot } from "./physics/types";
import { ALL_PRESETS, getPresetById, PresetId } from "./presets/systems";
import { OrbitViewport } from "./scene/viewport";

const canvas = document.getElementById("orbit-canvas") as HTMLCanvasElement;
const timeEl = document.getElementById("metric-time")!;
const driftEl = document.getElementById("metric-drift")!;
const eventsEl = document.getElementById("metric-events")!;
const regimeEl = document.getElementById("metric-regime")!;
const statusNoteEl = document.getElementById("status-note")!;

const presetButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>(".preset-btn"),
);
const toggleRunBtn = document.getElementById(
  "btn-toggle-run",
) as HTMLButtonElement;
const resetBtn = document.getElementById("btn-reset") as HTMLButtonElement;
const nudgeBtn = document.getElementById("btn-nudge") as HTMLButtonElement;

const speedSlider = document.getElementById("slider-speed") as HTMLInputElement;
const speedValEl = document.getElementById("val-speed")!;
const substepsSlider = document.getElementById(
  "slider-substeps",
) as HTMLInputElement;
const substepsValEl = document.getElementById("val-substeps")!;

const frameSelect = document.getElementById(
  "select-frame",
) as HTMLSelectElement;
const logScaleToggle = document.getElementById(
  "toggle-log-scale",
) as HTMLInputElement;
const trailsToggle = document.getElementById(
  "toggle-trails",
) as HTMLInputElement;

const viewport = new OrbitViewport(canvas);
const engine = new PhysicsEngineClient();

let activePresetId: PresetId = "co-orbital";
let isRunning = true;
let latestSnapshot: SimulationSnapshot | null = null;

function populateReferenceFrames(presetId: PresetId): void {
  const preset = getPresetById(presetId);
  frameSelect.innerHTML = `<option value="__inertial__">Inertial Barycenter</option>`;
  for (const body of preset.bodies) {
    const opt = document.createElement("option");
    opt.value = body.id;
    opt.textContent = `Lock: ${body.name}`;
    frameSelect.appendChild(opt);
  }
  frameSelect.value = "__inertial__";
  viewport.setOptions({ referenceBodyId: "__inertial__" });
}

function loadPreset(presetId: PresetId): void {
  activePresetId = presetId;
  const preset = getPresetById(presetId);

  for (const btn of presetButtons) {
    btn.classList.toggle("is-active", btn.dataset.preset === presetId);
  }

  speedSlider.value = String(preset.defaultSpeedYearsPerSec);
  speedValEl.textContent = `${preset.defaultSpeedYearsPerSec.toFixed(2)} yr/s`;

  substepsSlider.value = String(preset.defaultSubsteps);
  substepsValEl.textContent = String(preset.defaultSubsteps);

  isRunning = true;
  toggleRunBtn.textContent = "Pause";

  populateReferenceFrames(presetId);
  viewport.resetScene();
  viewport.focusDistance(preset.recommendedCameraDistanceAu);
  engine.init(
    preset.bodies,
    preset.defaultSpeedYearsPerSec,
    preset.defaultSubsteps,
  );

  statusNoteEl.textContent = `${preset.name.toUpperCase()} · G = ${GRAVITATIONAL_CONSTANT_AU.toFixed(4)} · INTEGRATOR: VELOCITY VERLET`;
}

function renderTelemetry(snapshot: SimulationSnapshot): void {
  timeEl.textContent = `${snapshot.timeYears.toFixed(3)} yr`;

  const driftPct = snapshot.energy.relativeDrift * 100;
  const sign = driftPct >= 0 ? "+" : "";
  driftEl.textContent = `${sign}${driftPct.toFixed(6)}%`;

  eventsEl.textContent = `${snapshot.mergedCount}M · ${snapshot.ejectedCount}E`;

  regimeEl.textContent = snapshot.verdict;
  regimeEl.classList.remove("is-stable", "is-quasi", "is-chaotic");
  if (snapshot.verdict === "STABLE") {
    regimeEl.classList.add("is-stable");
  } else if (snapshot.verdict === "QUASI-PERIODIC") {
    regimeEl.classList.add("is-quasi");
  } else {
    regimeEl.classList.add("is-chaotic");
  }
}

engine.onSnapshot((snapshot) => {
  latestSnapshot = snapshot;
  viewport.updateFromSnapshot(snapshot);
  renderTelemetry(snapshot);
});

for (const btn of presetButtons) {
  btn.addEventListener("click", () => {
    const id = btn.dataset.preset as PresetId | undefined;
    if (id && ALL_PRESETS.some((p) => p.id === id)) {
      loadPreset(id);
    }
  });
}

toggleRunBtn.addEventListener("click", () => {
  isRunning = !isRunning;
  engine.setRunning(isRunning);
  toggleRunBtn.textContent = isRunning ? "Pause" : "Resume";
});

resetBtn.addEventListener("click", () => {
  loadPreset(activePresetId);
});

nudgeBtn.addEventListener("click", () => {
  if (!latestSnapshot || latestSnapshot.bodies.length === 0) return;
  const target =
    latestSnapshot.bodies.find((b) => b.kind === "planet") ??
    latestSnapshot.bodies[latestSnapshot.bodies.length - 1];
  engine.nudgeBody(target.id, 0.0001);
});

speedSlider.addEventListener("input", () => {
  const val = Number(speedSlider.value);
  speedValEl.textContent = `${val.toFixed(2)} yr/s`;
  engine.setSpeed(val);
});

substepsSlider.addEventListener("input", () => {
  const val = Number(substepsSlider.value);
  substepsValEl.textContent = String(val);
  engine.setSubsteps(val);
});

frameSelect.addEventListener("change", () => {
  viewport.setOptions({ referenceBodyId: frameSelect.value });
});

logScaleToggle.addEventListener("change", () => {
  viewport.setOptions({ logarithmicScale: logScaleToggle.checked });
});

trailsToggle.addEventListener("change", () => {
  viewport.setOptions({ showTrails: trailsToggle.checked });
});

window.addEventListener("beforeunload", () => {
  engine.terminate();
  viewport.dispose();
});

loadPreset("co-orbital");
