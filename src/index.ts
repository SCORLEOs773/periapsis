// @ts-ignore CSS is handled by the bundler and has no TypeScript declaration.
import "./styles/cosmos.css";
import { GRAVITATIONAL_CONSTANT_AU } from "./physics/types";

const statusNote = document.getElementById("status-note");
if (statusNote) {
  statusNote.textContent = `UNITS: AU · M☉ · YR · G = ${GRAVITATIONAL_CONSTANT_AU.toFixed(4)} · INTEGRATOR: VELOCITY VERLET`;
}
