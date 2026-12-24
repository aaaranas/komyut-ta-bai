import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeByMaterial } from "@/components/scene/merge";
import { sideArt, signTexture } from "@/components/scene/textures";

/** A Cebu jeepney in metres, facing +x, standing on y = 0. */
export interface JeepneyModel {
  root: THREE.Group;
  /** Everything above the axles, so it can sway on its springs. */
  body: THREE.Group;
  wheels: THREE.Object3D[];
  frontSign: THREE.CanvasTexture;
  sideSign: THREE.CanvasTexture;
  lamps: THREE.MeshStandardMaterial;
  markers: THREE.MeshStandardMaterial;
  cabin: THREE.MeshStandardMaterial;
  headlights: THREE.Vector3[];
}

export function buildJeepney(): JeepneyModel {
  const chrome = new THREE.MeshStandardMaterial({ color: "#e8ecef", metalness: 1, roughness: 0.13 });
  const steel = new THREE.MeshStandardMaterial({ color: "#c4c9ce", metalness: 1, roughness: 0.3 });
  const enamel = (color: string) =>
    new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06 });
  const red = enamel("#c3161c");
  const blue = enamel("#0d2f86");
  const yellow = enamel("#ffb90f");
  const rubber = new THREE.MeshStandardMaterial({ color: "#17181a", roughness: 0.88 });
  const dark = new THREE.MeshStandardMaterial({ color: "#1b1c1f", roughness: 0.75 });
  const vinyl = new THREE.MeshStandardMaterial({ color: "#7c1519", roughness: 0.5 });
  const glass = new THREE.MeshPhysicalMaterial({ color: "#9fb6c2", metalness: 0, roughness: 0.04, transparent: true, opacity: 0.32, clearcoat: 1 });
  const lamps = new THREE.MeshStandardMaterial({ color: "#fffaf0", emissive: "#fff0cf", emissiveIntensity: 0.2, roughness: 0.15 });
  const markers = new THREE.MeshStandardMaterial({ color: "#ff9d1e", emissive: "#ff8a00", emissiveIntensity: 0.25, roughness: 0.3 });
  const cabin = new THREE.MeshStandardMaterial({ color: "#d9d2c2", emissive: "#ffdca0", emissiveIntensity: 0, roughness: 0.7 });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = material !== glass;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
  const rod = (radius: number, length: number) => new THREE.CylinderGeometry(radius, radius, length, 14);
  const both = (place: (side: 1 | -1) => void) => ([1, -1] as const).forEach(place);

  // Chassis and passenger cabin, open along both sides.
  add(body, box(5.5, 0.16, 1.5), dark, -0.25, 0.62, 0);
  add(body, box(3.95, 0.1, 1.86), steel, -0.95, 0.76, 0);
  add(body, box(4.35, 0.15, 2.04, 0.07), chrome, -0.85, 2.42, 0);
  add(body, box(4.0, 0.03, 1.76), cabin, -0.9, 2.325, 0);
  const art = new THREE.MeshPhysicalMaterial({ map: sideArt(), roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.05 });
  const sideSign = signTexture(2048, 176);
  const sideBoard = new THREE.MeshStandardMaterial({ map: sideSign, roughness: 0.5, emissiveMap: sideSign, emissive: "#ffffff", emissiveIntensity: 0 });
  both((side) => {
    const z = side * 0.95;
    add(body, box(3.95, 0.8, 0.07), red, -0.95, 1.17, side * 0.93);
    const panel = add(body, new THREE.PlaneGeometry(3.86, 0.74), art, -0.95, 1.17, side * 0.968);
    if (side < 0) panel.rotation.y = Math.PI;
    add(body, box(4.0, 0.06, 0.1), chrome, -0.95, 1.6, z);
    add(body, box(4.0, 0.05, 0.1), chrome, -0.95, 0.78, z);
    for (let i = 0; i <= 5; i++) add(body, box(0.06, 0.74, 0.06), chrome, -2.88 + i * 0.77, 1.95, z);
    // Rolled-up rain covers, and rails to hold.
    const roll = add(body, rod(0.055, 3.75), blue, -0.95, 2.2, side * 0.99);
    roll.rotation.z = Math.PI / 2;
    const rail = add(body, rod(0.016, 3.7), steel, -0.95, 2.14, side * 0.4);
    rail.rotation.z = Math.PI / 2;
    const board = add(body, new THREE.PlaneGeometry(3.2, 0.24), sideBoard, -0.75, 2.62, side * 0.93);
    if (side < 0) board.rotation.y = Math.PI;
    add(body, box(3.26, 0.3, 0.05), chrome, -0.75, 2.62, side * 0.9);
    add(body, box(3.6, 0.12, 0.42, 0.05), vinyl, -1.05, 1.13, side * 0.66);
    add(body, box(3.6, 0.46, 0.09, 0.04), vinyl, -1.05, 1.42, side * 0.86);
    for (let i = 0; i < 6; i++) add(body, new THREE.SphereGeometry(0.035, 10, 8), markers, -2.8 + i * 0.75, 2.47, side * 1.025);
  });

  // Roof rack.
  both((side) => {
    const rail = add(body, rod(0.022, 3.4), chrome, -0.95, 2.88, side * 0.72);
    rail.rotation.z = Math.PI / 2;
  });
  for (let i = 0; i < 6; i++) {
    const bar = add(body, rod(0.018, 1.44), chrome, -2.6 + i * 0.66, 2.88, 0);
    bar.rotation.x = Math.PI / 2;
    both((side) => add(body, rod(0.016, 0.4), chrome, -2.6 + i * 0.66, 2.69, side * 0.72));
  }

  // Bonnet, stepped and rounded, with louvres.
  add(body, box(1.55, 0.62, 1.22, 0.16), chrome, 1.82, 1.22, 0);
  add(body, box(1.5, 0.12, 0.8, 0.06), chrome, 1.8, 1.55, 0);
  add(body, box(1.42, 0.05, 0.16, 0.02), red, 1.82, 1.63, 0);
  both((side) => {
    for (let i = 0; i < 7; i++) add(body, box(0.05, 0.3, 0.03, 0.012), dark, 1.35 + i * 0.13, 1.24, side * 0.612);
    add(body, box(1.36, 0.045, 0.03, 0.01), yellow, 1.8, 1.44, side * 0.615);
  });
  add(body, box(0.5, 0.86, 1.86, 0.06), red, 1.02, 1.17, 0);

  // Radiator: upright slats in a heavy frame.
  add(body, box(0.1, 0.78, 0.92, 0.04), chrome, 2.6, 1.18, 0);
  add(body, box(0.06, 0.62, 0.74, 0.02), dark, 2.64, 1.17, 0);
  for (let i = 0; i < 9; i++) add(body, box(0.045, 0.62, 0.032, 0.012), chrome, 2.675, 1.17, -0.32 + i * 0.08);
  const star = add(body, new THREE.OctahedronGeometry(0.09), yellow, 2.68, 1.66, 0);
  star.scale.set(0.6, 1.2, 0.8);
  // Bonnet ornament and air horns.
  const mascot = add(body, new THREE.ConeGeometry(0.05, 0.26, 12), chrome, 2.42, 1.76, 0);
  mascot.rotation.z = -0.5;
  both((side) => {
    const horn = add(body, new THREE.CylinderGeometry(0.018, 0.06, 0.5, 16), chrome, 1.75, 1.72, side * 0.24);
    horn.rotation.z = -Math.PI / 2;
  });

  const headlights: THREE.Vector3[] = [];
  both((side) => {
    const z = side * 0.66;
    const bucket = add(body, new THREE.SphereGeometry(0.19, 28, 20), chrome, 2.44, 1.2, z);
    bucket.scale.set(1.15, 1, 1);
    const lens = add(body, new THREE.SphereGeometry(0.155, 28, 16), lamps, 2.545, 1.2, z);
    lens.scale.set(0.75, 1, 1);
    const ring = add(body, new THREE.TorusGeometry(0.165, 0.022, 12, 32), chrome, 2.58, 1.2, z);
    ring.rotation.y = Math.PI / 2;
    add(body, new THREE.SphereGeometry(0.06, 14, 10), markers, 2.5, 0.98, side * 0.72);
    headlights.push(new THREE.Vector3(2.7, 1.2, z));

    // Fender: a swept arch over the wheel, running back into the step.
    const shape = new THREE.Shape();
    shape.moveTo(-0.95, -0.2);
    shape.bezierCurveTo(-0.62, -0.16, -0.62, 0.5, 0.02, 0.5);
    shape.bezierCurveTo(0.42, 0.5, 0.6, 0.2, 0.62, -0.12);
    shape.lineTo(0.53, -0.12);
    shape.bezierCurveTo(0.5, 0.16, 0.34, 0.42, 0.02, 0.42);
    shape.bezierCurveTo(-0.5, 0.42, -0.5, -0.26, -0.95, -0.28);
    const fender = add(
      body,
      new THREE.ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.03, bevelSegments: 4, curveSegments: 24 }),
      red,
      1.92,
      0.58,
      side > 0 ? 0.62 : -0.96
    );
    fender.castShadow = true;
    // Mirror on a stalk.
    const stalk = add(body, rod(0.014, 0.42), chrome, 1.24, 1.86, side * 1.06);
    stalk.rotation.x = side * 1.1;
    add(body, box(0.05, 0.26, 0.17, 0.03), chrome, 1.24, 1.97, side * 1.25);
    // Whip aerials with a ribbon.
    const whip = add(body, rod(0.008, 1.5), steel, 1.05, 2.9, side * 0.98);
    whip.rotation.z = 0.12;
    add(body, box(0.2, 0.07, 0.006, 0.002), side > 0 ? yellow : red, 0.88, 3.6, side * 0.98);
  });

  // Bumper and bull bar.
  add(body, box(0.14, 0.2, 1.96, 0.06), chrome, 2.86, 0.62, 0);
  both((side) => add(body, rod(0.03, 0.62), chrome, 2.88, 0.92, side * 0.34));
  const crossbar = add(body, rod(0.03, 0.74), chrome, 2.88, 1.22, 0);
  crossbar.rotation.x = Math.PI / 2;

  // Split windscreen, visor, and the destination board above it.
  both((side) => add(body, new THREE.BoxGeometry(0.02, 0.62, 0.86), glass, 1.2, 1.94, side * 0.45));
  add(body, box(0.07, 0.7, 0.05), chrome, 1.21, 1.95, 0);
  both((side) => add(body, box(0.09, 0.76, 0.07), chrome, 1.19, 1.95, side * 0.92));
  add(body, box(0.09, 0.07, 1.9), chrome, 1.21, 1.61, 0);
  add(body, box(0.4, 0.05, 1.94, 0.02), blue, 1.38, 2.36, 0).rotation.z = -0.16;
  const wheel = add(body, new THREE.TorusGeometry(0.19, 0.018, 10, 32), dark, 0.92, 1.72, 0.42);
  wheel.rotation.y = Math.PI / 2;
  add(body, box(0.12, 0.6, 0.5, 0.05), vinyl, 0.42, 1.5, 0.42);
  add(body, box(0.12, 0.6, 0.5, 0.05), vinyl, 0.42, 1.5, -0.42);
  const frontSign = signTexture(1024, 224);
  const frontBoard = new THREE.MeshStandardMaterial({ map: frontSign, roughness: 0.5, emissiveMap: frontSign, emissive: "#ffffff", emissiveIntensity: 0 });
  add(body, box(0.08, 0.44, 1.9, 0.03), chrome, 1.24, 2.68, 0);
  const plate = add(body, new THREE.PlaneGeometry(1.8, 0.38), frontBoard, 1.285, 2.68, 0);
  plate.rotation.y = Math.PI / 2;
  for (let i = 0; i < 5; i++) add(body, new THREE.SphereGeometry(0.035, 10, 8), markers, 1.24, 2.93, -0.72 + i * 0.36);

  // Licence plate frame, left blank: no real vehicle is shown.
  add(body, box(0.03, 0.16, 0.44, 0.01), yellow, 2.945, 0.62, 0);
  // Chrome studs along the bonnet and step.
  both((side) => {
    for (let i = 0; i < 9; i++) add(body, new THREE.SphereGeometry(0.018, 8, 6), chrome, 1.18 + i * 0.16, 1.0, side * 0.62);
    add(body, box(1.5, 0.05, 0.34, 0.02), steel, 0.45, 0.5, side * 0.86);
  });

  // Rear step and mudflaps.
  add(body, box(0.36, 0.06, 1.1), steel, -3.05, 0.5, 0);
  both((side) => add(body, box(0.03, 0.4, 0.36, 0.01), rubber, -2.2, 0.42, side * 0.78));

  const wheels: THREE.Object3D[] = [];
  const tyre = new THREE.TorusGeometry(0.31, 0.125, 20, 44);
  const spin = (x: number, z: number, side: number) => {
    const hub = new THREE.Group();
    hub.position.set(x, 0.43, z);
    root.add(hub);
    const rubberRing = new THREE.Mesh(tyre, rubber);
    rubberRing.scale.z = 1.15;
    rubberRing.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.16, 32), red);
    rim.rotation.x = Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), chrome);
    cap.position.z = side * 0.09;
    cap.scale.z = 0.7;
    hub.add(rubberRing, rim, cap);
    for (let i = 0; i < 8; i++) {
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), chrome);
      const angle = (i * Math.PI) / 4;
      nut.position.set(Math.cos(angle) * 0.17, Math.sin(angle) * 0.17, side * 0.085);
      hub.add(nut);
    }
    mergeByMaterial(hub);
    wheels.push(hub);
  };
  both((side) => {
    spin(1.95, side * 0.78, side);
    spin(-1.75, side * 0.78, side);
  });

  mergeByMaterial(body);
  return { root, body, wheels, frontSign, sideSign, lamps, markers, cabin, headlights };
}
