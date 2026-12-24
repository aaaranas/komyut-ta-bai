import * as THREE from "three";
import { mergeByMaterial } from "@/components/scene/merge";
import { asphalt, glowSprite, randomFrom, shopfront } from "@/components/scene/textures";
import type { DayPhase } from "@/lib/day-phase";

const LENGTH = 72;
const TILE = 12;

export interface Street {
  root: THREE.Group;
  /** Moves the street back by the distance the vehicle has travelled. */
  scroll: (metres: number) => void;
}

/** An invented Cebu-like street. It shows no real place, and nothing on it is data. */
export function buildStreet(phase: DayPhase): Street {
  const root = new THREE.Group();
  const moving: { object: THREE.Object3D; x: number }[] = [];
  const place = (object: THREE.Object3D, x: number, y: number, z: number) => {
    object.position.set(x, y, z);
    root.add(object);
    moving.push({ object, x });
  };

  const { map, roughness } = asphalt();
  map.repeat.set(LENGTH / TILE, 1);
  roughness.repeat.set(LENGTH / TILE, 1);
  const wet = phase === "night";
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(LENGTH, 11),
    new THREE.MeshStandardMaterial({
      map,
      roughnessMap: roughness,
      roughness: wet ? 0.55 : 1,
      color: wet ? "#8b8e98" : "#ffffff",
      // Lets the mirrored vehicle below show through, like a road after rain.
      transparent: true,
      opacity: wet ? 0.8 : phase === "golden" ? 0.92 : 0.97,
    })
  );
  road.rotation.x = -Math.PI / 2;
  road.position.z = 1.2;
  road.receiveShadow = true;
  root.add(road);
  // The near lane is solid, so only the strip under the vehicle mirrors.
  const near = new THREE.Mesh(road.geometry, road.material.clone());
  near.material.transparent = false;
  near.rotation.x = -Math.PI / 2;
  near.position.z = 12.2;
  root.add(near);

  const kerb = new THREE.MeshStandardMaterial({ color: "#a7a59e", roughness: 0.95 });
  const pavement = new THREE.Mesh(new THREE.BoxGeometry(LENGTH, 0.2, 2.6), kerb);
  pavement.position.set(0, 0.08, -5.55);
  pavement.receiveShadow = true;
  root.add(pavement);

  const AWNINGS = ["#a8322b", "#1f5d8c", "#d99a1c", "#2f6b4a", "#ddd8cc"].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, side: THREE.DoubleSide })
  );
  const random = randomFrom(5);
  let x = -LENGTH / 2;
  for (let i = 0; x < LENGTH / 2 - 1; i++) {
    const width = Math.min(6 + random() * 3, LENGTH / 2 - x);
    const height = 6.5 + random() * 5;
    const front = shopfront(i, phase);
    const face = new THREE.MeshStandardMaterial({
      map: front.map,
      roughness: 0.92,
      emissive: "#ffffff",
      emissiveMap: front.glow,
      emissiveIntensity: phase === "night" ? 1.3 : phase === "golden" ? 0.55 : 0,
    });
    const side = new THREE.MeshStandardMaterial({ color: "#8b867c", roughness: 0.95 });
    const building = new THREE.Mesh(new THREE.BoxGeometry(width - 0.12, height, 5), [side, side, side, side, face, side]);
    // Awnings, aircon boxes, and shop signs stand off the wall, so they catch light and cast shadows.
    const front3d = new THREE.Group();
    const canvasRoof = new THREE.Mesh(new THREE.BoxGeometry(width - 0.5, 0.06, 1.5), AWNINGS[i % AWNINGS.length]);
    canvasRoof.position.set(0, 3.15 - height / 2, 3.2);
    canvasRoof.rotation.x = 0.3;
    const valance = new THREE.Mesh(new THREE.BoxGeometry(width - 0.5, 0.24, 0.04), AWNINGS[(i + 1) % AWNINGS.length]);
    valance.position.set(0, 2.83 - height / 2, 3.92);
    front3d.add(canvasRoof, valance);
    for (let unit = 0; unit < 2; unit++) {
      const aircon = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.55, 0.45), kerb);
      aircon.position.set((unit - 0.5) * width * 0.55, height * (0.12 + unit * 0.17), 2.72);
      front3d.add(aircon);
    }
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(width - 0.05, 0.22, 0.4), kerb);
    ledge.position.set(0, height / 2 - 0.1, 2.6);
    front3d.add(ledge);
    front3d.traverse((object) => (object.castShadow = object.receiveShadow = true));
    mergeByMaterial(front3d);
    building.receiveShadow = true;
    building.add(front3d);
    place(building, x + width / 2, height / 2 + 0.1, -9.3);
    x += width;
  }

  // Power poles with the usual tangle of lines.
  const concrete = new THREE.MeshStandardMaterial({ color: "#8d8a83", roughness: 0.95 });
  const cable = new THREE.MeshBasicMaterial({ color: phase === "night" ? "#0a0b10" : "#24262a" });
  const lampOn = new THREE.MeshBasicMaterial({ color: phase === "day" ? "#d8d8d2" : "#ffe6b0" });
  const halo = new THREE.SpriteMaterial({ map: glowSprite(), color: "#ffce82", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 6; i++) {
    const pole = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 8, 12), concrete);
    post.position.y = 4;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.7), concrete);
    arm.position.set(0, 7.1, 0);
    const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 8), concrete);
    lampArm.rotation.x = Math.PI / 2.3;
    lampArm.position.set(0, 5.7, 0.7);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.5), lampOn);
    lamp.position.set(0, 5.85, 1.45);
    pole.add(post, arm, lampArm, lamp);
    for (let wire = 0; wire < 5; wire++) {
      const sag = 0.5 + wire * 0.16;
      const [y, z] = [7.15 - wire * 0.24, (wire - 2) * 0.32];
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, y, z), new THREE.Vector3(6, y - sag * 2, z), new THREE.Vector3(12, y, z));
      pole.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.016, 5), cable));
    }
    mergeByMaterial(pole);
    if (phase !== "day") {
      const light = new THREE.Sprite(halo);
      light.position.set(0, 5.8, 1.5);
      light.scale.setScalar(phase === "night" ? 3.4 : 1.8);
      pole.add(light);
    }
    place(pole, -LENGTH / 2 + i * 12 + 4, 0, -4.6);
  }

  return {
    root,
    scroll: (metres) => {
      map.offset.x = (metres / TILE) % 1;
      roughness.offset.x = map.offset.x;
      for (const item of moving) {
        item.object.position.x = ((((item.x - metres + LENGTH / 2) % LENGTH) + LENGTH) % LENGTH) - LENGTH / 2;
      }
    },
  };
}
