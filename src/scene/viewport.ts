import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CelestialBody, SimulationSnapshot } from "../physics/types.js";

export interface ViewportOptions {
  logarithmicScale: boolean;
  showTrails: boolean;
  referenceBodyId: string; // "__inertial__" or a body.id
}

interface BodyVisual {
  mesh: THREE.Mesh;
  trailPositions: number[];
  trailLine: THREE.Line;
}

const MAX_TRAIL_POINTS = 240;

function mapPosition(
  posAu: [number, number, number],
  logarithmicScale: boolean,
): [number, number, number] {
  // Map astronomical XY plane to Three.js XZ plane with Y up
  const x = posAu[0];
  const y = posAu[2];
  const z = -posAu[1];

  if (!logarithmicScale) {
    return [x, y, z];
  }

  const r = Math.sqrt(x * x + y * y + z * z);
  if (r < 1e-9) return [0, 0, 0];

  const mappedR = Math.log10(1 + r * 4) * 2.2;
  const scale = mappedR / r;
  return [x * scale, y * scale, z * scale];
}

export class OrbitViewport {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private visuals = new Map<string, BodyVisual>();
  private bodyGroup = new THREE.Group();
  private trailGroup = new THREE.Group();
  private options: ViewportOptions = {
    logarithmicScale: false,
    showTrails: true,
    referenceBodyId: "__inertial__",
  };
  private lastAnchorPos: [number, number, number] | null = null;
  private animationFrameId = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(
      canvas.clientWidth || window.innerWidth,
      canvas.clientHeight || window.innerHeight,
      false,
    );

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      45,
      (canvas.clientWidth || window.innerWidth) /
        (canvas.clientHeight || window.innerHeight),
      0.01,
      500,
    );
    this.camera.position.set(0, 3.8, 4.5);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0, 0, 0);

    const ambient = new THREE.AmbientLight(0xe2e8f0, 1.4);
    this.scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 2.2);
    dirLight.position.set(6, 12, 8);
    this.scene.add(dirLight);

    const pointLight = new THREE.PointLight(0xfffbeb, 4.0, 200, 0);
    pointLight.position.set(0, 1.5, 0);
    this.scene.add(pointLight);

    const grid = new THREE.PolarGridHelper(8, 12, 8, 64, 0x38bdf8, 0x1e293b);
    grid.position.y = -0.02;
    this.scene.add(grid);

    this.scene.add(this.createStarfield());
    this.scene.add(this.bodyGroup);
    this.scene.add(this.trailGroup);

    this.handleResize();
    window.addEventListener("resize", this.handleResize);
    this.animate();
    console.log("viewport constructed");
  }

  private createStarfield(): THREE.Points {
    const starCount = 1400;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * 2.0 * Math.PI;
      const phi = Math.acos(2.0 * v - 1.0);
      const radius = 55 + Math.random() * 65;

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.cos(phi);
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0x94a3b8,
      size: 0.25,
      transparent: true,
      opacity: 0.7,
    });
    return new THREE.Points(geometry, material);
  }

  public setOptions(partial: Partial<ViewportOptions>): void {
    const scaleChanged =
      typeof partial.logarithmicScale === "boolean" &&
      partial.logarithmicScale !== this.options.logarithmicScale;
    const frameChanged =
      typeof partial.referenceBodyId === "string" &&
      partial.referenceBodyId !== this.options.referenceBodyId;

    this.options = { ...this.options, ...partial };
    this.trailGroup.visible = this.options.showTrails;

    if (scaleChanged || frameChanged) {
      this.clearTrails();
      this.lastAnchorPos = null;
    }
  }

  public focusDistance(distanceAu: number): void {
    const targetDist = this.options.logarithmicScale
      ? Math.max(2.2, Math.log10(1 + distanceAu * 4) * 3.2)
      : Math.max(1.2, distanceAu);

    this.controls.target.set(0, 0, 0);
    this.camera.position.set(0, targetDist * 0.72, targetDist * 0.92);
    this.controls.update();
  }

  public clearTrails(): void {
    for (const visual of this.visuals.values()) {
      visual.trailPositions = [];
      visual.trailLine.geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute([], 3),
      );
    }
  }

  public resetScene(): void {
    while (this.bodyGroup.children.length > 0) {
      this.bodyGroup.remove(this.bodyGroup.children[0]);
    }
    while (this.trailGroup.children.length > 0) {
      this.trailGroup.remove(this.trailGroup.children[0]);
    }
    this.visuals.clear();
    this.lastAnchorPos = null;
  }

  private ensureVisual(body: CelestialBody): BodyVisual {
    const existing = this.visuals.get(body.id);
    if (existing) return existing;

    const visualRadius =
      body.kind === "star"
        ? Math.max(0.09, Math.min(0.28, body.radiusAu * 4.5))
        : Math.max(0.045, Math.min(0.14, body.radiusAu * 6.5));

    const geometry = new THREE.SphereGeometry(visualRadius, 24, 24);
    const material =
      body.kind === "star"
        ? new THREE.MeshBasicMaterial({ color: body.color })
        : new THREE.MeshStandardMaterial({
            color: body.color,
            emissive: body.color,
            emissiveIntensity: 0.35,
            roughness: 0.35,
            metalness: 0.15,
          });

    const mesh = new THREE.Mesh(geometry, material);
    this.bodyGroup.add(mesh);

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.Float32BufferAttribute([], 3));
    const lineMat = new THREE.LineBasicMaterial({
      color: body.color,
      transparent: true,
      opacity: 0.65,
    });
    const trailLine = new THREE.Line(lineGeo, lineMat);
    trailLine.visible = this.options.showTrails;
    this.trailGroup.add(trailLine);

    const visual: BodyVisual = {
      mesh,
      trailPositions: [],
      trailLine,
    };
    this.visuals.set(body.id, visual);
    return visual;
  }

  public updateFromSnapshot(snapshot: SimulationSnapshot): void {
    const activeIds = new Set(snapshot.bodies.map((b) => b.id));
    for (const [id, visual] of this.visuals.entries()) {
      if (!activeIds.has(id)) {
        this.bodyGroup.remove(visual.mesh);
        this.trailGroup.remove(visual.trailLine);
        this.visuals.delete(id);
      }
    }

    let anchorMapped: [number, number, number] = [0, 0, 0];
    if (this.options.referenceBodyId !== "__inertial__") {
      const refBody = snapshot.bodies.find(
        (b) => b.id === this.options.referenceBodyId,
      );
      if (refBody) {
        anchorMapped = mapPosition(
          refBody.position,
          this.options.logarithmicScale,
        );
      }
    }

    if (this.lastAnchorPos !== null) {
      const dx = anchorMapped[0] - this.lastAnchorPos[0];
      const dy = anchorMapped[1] - this.lastAnchorPos[1];
      const dz = anchorMapped[2] - this.lastAnchorPos[2];
      this.camera.position.x += dx;
      this.camera.position.y += dy;
      this.camera.position.z += dz;
      this.controls.target.x += dx;
      this.controls.target.y += dy;
      this.controls.target.z += dz;
    }
    this.lastAnchorPos = anchorMapped;

    for (const body of snapshot.bodies) {
      const visual = this.ensureVisual(body);
      const mapped = mapPosition(body.position, this.options.logarithmicScale);

      const rx = mapped[0] - anchorMapped[0];
      const ry = mapped[1] - anchorMapped[1];
      const rz = mapped[2] - anchorMapped[2];

      visual.mesh.position.set(rx, ry, rz);

      if (this.options.showTrails) {
        visual.trailPositions.push(rx, ry, rz);
        const maxFloats = MAX_TRAIL_POINTS * 3;
        if (visual.trailPositions.length > maxFloats) {
          visual.trailPositions.splice(
            0,
            visual.trailPositions.length - maxFloats,
          );
        }
        visual.trailLine.geometry.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(visual.trailPositions, 3),
        );
        visual.trailLine.geometry.computeBoundingSphere();
      }
    }
  }

  private handleResize = (): void => {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private animate = (): void => {
    this.animationFrameId = requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.animationFrameId);
    window.removeEventListener("resize", this.handleResize);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
