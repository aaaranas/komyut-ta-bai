import * as THREE from "three";
import { buildJeepney } from "@/components/scene/jeepney";
import { buildStreet } from "@/components/scene/street";
import { contactShadow, glowSprite, paintSign, SKY, skyDome, surroundings } from "@/components/scene/textures";
import type { DayPhase } from "@/lib/day-phase";

export interface JeepneyScene {
  /** Repaints the signboards. */
  setSign: (text: string) => void;
  /** Pulls away from the kerb; resolves when the vehicle has left. */
  leave: () => Promise<void>;
  /** Turns the view, in radians from the resting angle. */
  turn: (radians: number) => void;
  resize: () => void;
  setRunning: (running: boolean) => void;
  dispose: () => void;
}

const LIGHT: Record<DayPhase, { sun: string; power: number; fill: number; env: number; exposure: number; at: [number, number, number] }> = {
  day: { sun: "#fff4df", power: 3.4, fill: 0.5, env: 0.85, exposure: 0.92, at: [5, 9, 6] },
  golden: { sun: "#ffb169", power: 3.6, fill: 0.35, env: 0.85, exposure: 0.95, at: [8, 4.2, 6] },
  night: { sun: "#8fa8e8", power: 0.55, fill: 0.16, env: 0.75, exposure: 1.05, at: [-3, 9, 6] },
};

/** Room the search panel takes on wide screens; matches HomeHero. */
const PANEL_WIDTH = 440;
const LEAVE_SECONDS = 0.55;
const CRUISE = 6.5;
const SLOW_FRAME_MS = 34;

/** Browsers without a usable GPU draw 3D on the processor, which would stall the search form. */
function drawsInSoftware(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return /swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
}

/** `onReady` runs after the first frame; `onGiveUp` when the device can't keep up. */
export function createJeepneyScene(
  canvas: HTMLCanvasElement,
  { phase, family, sign, onReady, onGiveUp }: { phase: DayPhase; family: string; sign: string; onReady: () => void; onGiveUp: () => void }
): JeepneyScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (drawsInSoftware(renderer.getContext())) {
    renderer.dispose();
    throw new Error("No graphics hardware");
  }
  let ratio = Math.min(window.devicePixelRatio, 1.75);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const light = LIGHT[phase];
  renderer.toneMappingExposure = light.exposure;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(SKY[phase].horizon, 24, 60);
  const generator = new THREE.PMREMGenerator(renderer);
  const around = surroundings(phase);
  const environment = generator.fromEquirectangular(around);
  scene.environment = environment.texture;
  scene.environmentIntensity = light.env;
  around.dispose();
  generator.dispose();

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(80, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: skyDome(phase), side: THREE.BackSide, fog: false, toneMapped: false })
  );
  dome.position.y = -4;
  scene.add(dome);

  const sun = new THREE.DirectionalLight(light.sun, light.power);
  sun.position.set(...light.at);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -4, near: 1, far: 24 });
  scene.add(sun, new THREE.HemisphereLight(SKY[phase].mid, "#3a352f", light.fill));

  const street = buildStreet(phase);
  scene.add(street.root);

  const jeepney = buildJeepney();
  const vehicle = new THREE.Group();
  vehicle.add(jeepney.root);
  scene.add(vehicle);
  const lit = phase !== "day";
  jeepney.lamps.emissiveIntensity = phase === "night" ? 5 : lit ? 2 : 0.25;
  jeepney.markers.emissiveIntensity = lit ? 2.6 : 0.3;
  jeepney.cabin.emissiveIntensity = phase === "night" ? 1.6 : lit ? 0.5 : 0;
  const boards: THREE.MeshStandardMaterial[] = [];
  jeepney.root.traverse((object) => {
    const material = (object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (material?.emissiveMap) boards.push(material);
  });
  for (const board of boards) board.emissiveIntensity = phase === "night" ? 0.7 : lit ? 0.25 : 0;

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(7.4, 3.6),
    new THREE.MeshBasicMaterial({ map: contactShadow(), transparent: true, opacity: 0.75, depthWrite: false })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.012;
  ground.renderOrder = 1;
  vehicle.add(ground);

  if (lit) {
    const beam = new THREE.SpriteMaterial({ map: glowSprite(), color: "#fff1cf", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const point of jeepney.headlights) {
      const flare = new THREE.Sprite(beam);
      flare.position.copy(point);
      flare.scale.setScalar(phase === "night" ? 1.5 : 0.8);
      jeepney.body.add(flare);
    }
    const throwLight = new THREE.SpotLight("#ffeccb", phase === "night" ? 90 : 24, 16, 0.55, 0.8, 1.6);
    throwLight.position.set(2.8, 1.2, 0);
    throwLight.target.position.set(9, 0, 0.6);
    vehicle.add(throwLight, throwLight.target);
  }
  if (phase === "night") {
    const cabinLight = new THREE.PointLight("#ffd79a", 5, 4, 1.8);
    cabinLight.position.set(-0.9, 2.1, 0);
    jeepney.body.add(cabinLight);
    const lamp = new THREE.SpotLight("#ffd9a0", 130, 18, 0.7, 0.9, 1.7);
    lamp.position.set(1.5, 7, 4.5);
    lamp.target.position.set(0, 0.8, 0);
    scene.add(lamp, lamp.target);
  }

  // The same vehicle upside down under a slightly clear road reads as a wet surface.
  const mirror = jeepney.root.clone();
  mirror.scale.y = -1;
  mirror.traverse((object) => (object.castShadow = false));
  vehicle.add(mirror);
  const mirrorBody = mirror.children[jeepney.root.children.indexOf(jeepney.body)];

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  let angle = 0;
  let wantedAngle = 0;
  let distance = 11;

  const resize = () => {
    const { clientWidth, clientHeight } = canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    // Wide screens keep the search panel on the left, so the vehicle centers in what's left.
    const panel = clientWidth >= 768 ? PANEL_WIDTH : 0;
    distance = Math.min(22, Math.max(11, 16.5 / ((clientWidth - panel) / clientHeight)));
    camera.setViewOffset(clientWidth, clientHeight, -panel / 2, 0, clientWidth, clientHeight);
  };

  const setSign = (text: string) => {
    paintSign(jeepney.frontSign, text, family, "#ffc21a", "#14161a");
    paintSign(jeepney.sideSign, text, family, "#0d2f86", "#ffffff");
  };

  let travelled = 0;

  let time = 0;
  let last = 0;
  let frame = 0;
  let running = false;
  let ready = false;
  let leaving: { since: number; done: () => void } | null = null;
  const pace: number[] = [];

  const draw = (delta: number) => {
    time += delta;
    travelled += CRUISE * delta;
    street.scroll(travelled);
    for (const wheel of jeepney.wheels) wheel.rotation.z = -travelled / 0.43;
    jeepney.body.position.y = Math.sin(time * 9.1) * 0.006 + Math.sin(time * 2.3) * 0.012;
    jeepney.body.rotation.x = Math.sin(time * 1.7) * 0.006;
    jeepney.body.rotation.z = Math.sin(time * 3.1) * 0.0035;
    if (leaving) {
      const t = Math.min((time - leaving.since) / LEAVE_SECONDS, 1);
      vehicle.position.x = 11 * t * t * t;
      jeepney.body.rotation.z += 0.035 * Math.sin(Math.min(t * 2, 1) * Math.PI);
      if (t === 1) {
        const { done } = leaving;
        leaving = null;
        done();
      }
    }
    mirrorBody.position.copy(jeepney.body.position);
    mirrorBody.rotation.copy(jeepney.body.rotation);
    angle += (wantedAngle - angle) * Math.min(delta * 5, 1);
    const around = 0.83 + angle + Math.sin(time * 0.22) * 0.05;
    camera.position.set(Math.cos(around) * distance, 1.75 + Math.sin(time * 0.31) * 0.08, Math.sin(around) * distance);
    camera.lookAt(0, 1.62, 0);
    renderer.render(scene, camera);
  };

  const loop = (now: number) => {
    if (!running) return;
    frame = requestAnimationFrame(loop);
    const elapsed = last ? now - last : 16;
    last = now;
    draw(Math.min(elapsed, 60) / 1000);
    if (!ready) {
      ready = true;
      onReady();
      return;
    }
    // Sharpness goes first; a device that still can't keep up gets the picture instead.
    pace.push(elapsed);
    if (pace.length === 10 && Math.min(...pace) > SLOW_FRAME_MS * 3) return onGiveUp();
    if (pace.length < 50) return;
    const typical = [...pace].sort((a, b) => a - b)[25];
    pace.length = 0;
    if (typical <= SLOW_FRAME_MS) return;
    if (ratio > 1) {
      ratio = 1;
      renderer.setPixelRatio(ratio);
      resize();
    } else if (typical > SLOW_FRAME_MS * 1.6) {
      onGiveUp();
    }
  };

  setSign(sign);
  resize();
  return {
    setSign,
    resize,
    turn: (radians) => void (wantedAngle = Math.max(-0.55, Math.min(0.6, radians))),
    leave: () =>
      new Promise((resolve) => {
        if (!running) return resolve();
        leaving = { since: time, done: resolve };
        // Never hold the rider's search back if frames stop arriving.
        setTimeout(resolve, 750);
      }),
    setRunning: (next) => {
      if (next === running) return;
      running = next;
      last = 0;
      cancelAnimationFrame(frame);
      if (running) frame = requestAnimationFrame(loop);
    },
    dispose: () => {
      running = false;
      cancelAnimationFrame(frame);
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        for (const material of [mesh.material ?? []].flat()) {
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
          material.dispose();
        }
      });
      environment.dispose();
      renderer.dispose();
    },
  };
}
