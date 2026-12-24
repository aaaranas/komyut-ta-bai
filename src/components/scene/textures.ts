import * as THREE from "three";
import type { DayPhase } from "@/lib/day-phase";

/** Repeatable noise, so every visit draws the same street. */
export function randomFrom(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

function canvas(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  draw(element.getContext("2d")!);
  return element;
}

function texture(source: HTMLCanvasElement, color = true): THREE.CanvasTexture {
  const map = new THREE.CanvasTexture(source);
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export interface Sky {
  top: string;
  mid: string;
  horizon: string;
  ground: string;
}

export const SKY: Record<DayPhase, Sky> = {
  day: { top: "#3f8fd6", mid: "#8cc3ea", horizon: "#e4f1f7", ground: "#6d6f70" },
  golden: { top: "#34508c", mid: "#d98a6b", horizon: "#ffd08a", ground: "#4a3f3d" },
  night: { top: "#060a18", mid: "#101a36", horizon: "#33406a", ground: "#0b0c10" },
};

/** The surroundings, wrapped around the vehicle. Chrome is only as real as what it reflects. */
export function surroundings(phase: DayPhase): THREE.CanvasTexture {
  const sky = SKY[phase];
  const random = randomFrom(7);
  const map = texture(
    canvas(1024, 512, (g) => {
      const gradient = g.createLinearGradient(0, 0, 0, 512);
      gradient.addColorStop(0, sky.top);
      gradient.addColorStop(0.34, sky.mid);
      gradient.addColorStop(0.5, sky.horizon);
      gradient.addColorStop(0.505, sky.ground);
      gradient.addColorStop(1, "#151515");
      g.fillStyle = gradient;
      g.fillRect(0, 0, 1024, 512);
      if (phase !== "night") {
        const sun = g.createRadialGradient(700, phase === "day" ? 110 : 225, 4, 700, phase === "day" ? 110 : 225, 110);
        sun.addColorStop(0, "#ffffff");
        sun.addColorStop(0.2, "rgba(255,246,220,.9)");
        sun.addColorStop(1, "rgba(255,240,200,0)");
        g.fillStyle = sun;
        g.fillRect(500, 0, 420, 400);
      }
      for (let x = 0; x < 1024; ) {
        const width = 24 + random() * 60;
        const height = 18 + random() * 70;
        g.fillStyle = phase === "night" ? "#0a0d18" : phase === "golden" ? "#4b3a48" : "#5d6b78";
        g.fillRect(x, 258 - height, width, height);
        if (phase !== "day") {
          for (let i = 0; i < 7; i++) {
            g.fillStyle = random() > 0.4 ? "#ffd58a" : "#bfe0ff";
            g.fillRect(x + random() * width, 258 - random() * height, 4, 5);
          }
        }
        x += width + random() * 14;
      }
      if (phase === "night") {
        for (let x = 60; x < 1024; x += 160) {
          const lamp = g.createRadialGradient(x, 150, 1, x, 150, 26);
          lamp.addColorStop(0, "#ffffff");
          lamp.addColorStop(0.35, "#ffdf9e");
          lamp.addColorStop(1, "rgba(255,200,110,0)");
          g.fillStyle = lamp;
          g.fillRect(x - 30, 120, 60, 60);
        }
      }
    })
  );
  map.mapping = THREE.EquirectangularReflectionMapping;
  return map;
}

export function skyDome(phase: DayPhase): THREE.CanvasTexture {
  const sky = SKY[phase];
  const random = randomFrom(21);
  return texture(
    canvas(1024, 512, (g) => {
      const gradient = g.createLinearGradient(0, 0, 0, 512);
      gradient.addColorStop(0, sky.top);
      gradient.addColorStop(0.55, sky.mid);
      gradient.addColorStop(1, sky.horizon);
      g.fillStyle = gradient;
      g.fillRect(0, 0, 1024, 512);
      const puffs = phase === "night" ? 14 : 34;
      for (let i = 0; i < puffs; i++) {
        const [cx, cy] = [random() * 1024, 150 + random() * 270];
        for (let j = 0; j < 9; j++) {
          const [x, y, r] = [cx + (random() - 0.5) * 130, cy + (random() - 0.5) * 18, 14 + random() * 34];
          const cloud = g.createRadialGradient(x, y, 0, x, y, r);
          const tint = phase === "day" ? "255,255,255" : phase === "golden" ? "255,190,150" : "70,84,130";
          cloud.addColorStop(0, `rgba(${tint},${phase === "night" ? 0.12 : 0.2})`);
          cloud.addColorStop(1, `rgba(${tint},0)`);
          g.fillStyle = cloud;
          g.fillRect(x - r, y - r, r * 2, r * 2);
        }
      }
      if (phase === "night") {
        g.fillStyle = "#dfe8ff";
        for (let i = 0; i < 160; i++) g.fillRect(random() * 1024, random() * 300, 1, 1);
      }
    })
  );
}

/** Asphalt with grain, patches, and an edge line. One tile is 12 m along the road. */
export function asphalt(): { map: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const random = randomFrom(3);
  const base = canvas(1024, 1024, (g) => {
    g.fillStyle = "#4b4c4e";
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 26000; i++) {
      const shade = 45 + random() * 75;
      g.fillStyle = `rgba(${shade},${shade},${shade + 2},.5)`;
      g.fillRect(random() * 1024, random() * 1024, 2, 2);
    }
    g.fillStyle = "rgba(24,24,26,.4)";
    g.fillRect(140, 610, 300, 90);
    g.fillRect(690, 250, 180, 120);
    g.strokeStyle = "rgba(20,20,22,.7)";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 470);
    for (let x = 0; x <= 1024; x += 64) g.lineTo(x, 470 + (random() - 0.5) * 18);
    g.stroke();
    g.fillStyle = "rgba(240,238,228,.86)";
    g.fillRect(180, 800, 380, 22);
    g.fillStyle = "rgba(238,190,60,.8)";
    g.fillRect(0, 150, 1024, 12);
    g.fillRect(0, 176, 1024, 12);
  });
  const wet = canvas(256, 256, (g) => {
    g.fillStyle = "#b5b5b5";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 30; i++) {
      const [x, y, r] = [random() * 256, random() * 256, 12 + random() * 34];
      const pool = g.createRadialGradient(x, y, 0, x, y, r);
      pool.addColorStop(0, "rgba(60,60,60,.8)");
      pool.addColorStop(1, "rgba(60,60,60,0)");
      g.fillStyle = pool;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  const maps = { map: texture(base), roughness: texture(wet, false) };
  for (const map of [maps.map, maps.roughness]) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return maps;
}

const WALLS = ["#c9b79c", "#8fa8a3", "#b9c2c9", "#c58f78", "#d8d2c4", "#7f8c9b", "#b7a48b"];

/** A shophouse front: rolling shutters and an awning below, windows and an aircon box above. */
export function shopfront(index: number, phase: DayPhase): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const random = randomFrom(index * 97 + 11);
  const wall = WALLS[index % WALLS.length];
  const windows: [number, number, number, number, boolean][] = [];
  for (let floor = 0; floor < 3; floor++) {
    for (let column = 0; column < 4; column++) {
      windows.push([34 + column * 118, 40 + floor * 128, 78, 78, random() > (phase === "night" ? 0.45 : 0.7)]);
    }
  }
  const awning = ["#a8322b", "#1f5d8c", "#d99a1c", "#2f6b4a"][index % 4];
  const map = canvas(512, 768, (g) => {
    g.fillStyle = wall;
    g.fillRect(0, 0, 512, 768);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(40,34,28,${random() * 0.09})`;
      g.fillRect(random() * 512, random() * 520, 2 + random() * 6, 30 + random() * 120);
    }
    for (const [x, y, w, h] of windows) {
      g.fillStyle = "#e6e2d8";
      g.fillRect(x - 6, y - 6, w + 12, h + 12);
      const glass = g.createLinearGradient(x, y, x + w, y + h);
      glass.addColorStop(0, "#31404d");
      glass.addColorStop(0.5, "#7c93a3");
      glass.addColorStop(1, "#26313b");
      g.fillStyle = glass;
      g.fillRect(x, y, w, h);
      g.fillStyle = "#d5d1c6";
      g.fillRect(x + w / 2 - 2, y, 4, h);
    }
    g.fillStyle = "#cfd2d2";
    g.fillRect(300, 290, 74, 42);
    g.fillStyle = "#5a5d5e";
    for (let i = 0; i < 6; i++) g.fillRect(306, 296 + i * 6, 62, 2);
    for (let x = 0; x < 512; x += 64) {
      g.fillStyle = (x / 64) % 2 ? "#efece4" : awning;
      g.fillRect(x, 452, 64, 58);
    }
    g.fillStyle = "rgba(0,0,0,.35)";
    g.fillRect(0, 510, 512, 16);
    for (let door = 0; door < 3; door++) {
      g.fillStyle = door === index % 3 ? "#20211f" : "#9aa0a2";
      g.fillRect(20 + door * 164, 526, 148, 242);
      g.fillStyle = "rgba(0,0,0,.2)";
      if (door !== index % 3) for (let y = 530; y < 768; y += 11) g.fillRect(20 + door * 164, y, 148, 3);
    }
  });
  const glow = canvas(256, 384, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, 256, 384);
    for (const [x, y, w, h, lit] of windows) {
      if (!lit) continue;
      g.fillStyle = random() > 0.35 ? "#ffc873" : "#cfe6ff";
      g.fillRect(x / 2, y / 2, w / 2, h / 2);
    }
    const shop = g.createLinearGradient(0, 263, 0, 384);
    shop.addColorStop(0, "#fff0c4");
    shop.addColorStop(1, "#a86a20");
    g.fillStyle = shop;
    g.fillRect(10 + (index % 3) * 82, 263, 74, 121);
  });
  return { map: texture(map), glow: texture(glow) };
}

export function glowSprite(): THREE.CanvasTexture {
  return texture(
    canvas(128, 128, (g) => {
      const light = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      light.addColorStop(0, "rgba(255,255,255,1)");
      light.addColorStop(0.18, "rgba(255,240,205,.75)");
      light.addColorStop(0.5, "rgba(255,214,140,.18)");
      light.addColorStop(1, "rgba(255,200,110,0)");
      g.fillStyle = light;
      g.fillRect(0, 0, 128, 128);
    })
  );
}

export function contactShadow(): THREE.CanvasTexture {
  return texture(
    canvas(256, 128, (g) => {
      g.filter = "blur(12px)";
      g.fillStyle = "#000";
      g.beginPath();
      g.roundRect(28, 30, 200, 68, 20);
      g.fill();
    })
  );
}

/** The coachwork along the side: enamel bands, pinstripes, and stars. */
export function sideArt(): THREE.CanvasTexture {
  return texture(
    canvas(2048, 420, (g) => {
      g.fillStyle = "#c3161c";
      g.fillRect(0, 0, 2048, 420);
      const sweep = (y: number, height: number, color: string) => {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(0, y + 90);
        g.bezierCurveTo(700, y + 100, 1100, y - 40, 2048, y - 20);
        g.lineTo(2048, y - 20 + height);
        g.bezierCurveTo(1100, y - 30 + height * 1.4, 700, y + 100 + height, 0, y + 90 + height);
        g.fill();
      };
      sweep(210, 120, "#0d2f86");
      sweep(178, 26, "#ffc21a");
      sweep(340, 14, "#ffffff");
      sweep(150, 8, "#ffffff");
      const star = (x: number, y: number, r: number, color: string) => {
        g.fillStyle = color;
        g.beginPath();
        for (let i = 0; i < 10; i++) {
          const [angle, radius] = [(i * Math.PI) / 5 - Math.PI / 2, i % 2 ? r * 0.42 : r];
          g.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
        }
        g.fill();
      };
      star(1870, 96, 52, "#ffc21a");
      star(1740, 96, 30, "#ffffff");
      star(1660, 96, 20, "#ffffff");
      g.strokeStyle = "#ffc21a";
      g.lineWidth = 7;
      g.strokeRect(16, 16, 2016, 388);
      g.strokeStyle = "rgba(255,255,255,.8)";
      g.lineWidth = 2;
      g.strokeRect(30, 30, 1988, 360);
    })
  );
}

/** Repaints a signboard. The type shrinks until the name fits, as a sign painter would. */
export function paintSign(target: THREE.CanvasTexture, text: string, family: string, background: string, ink: string): void {
  const element = target.image as HTMLCanvasElement;
  const g = element.getContext("2d")!;
  const { width, height } = element;
  g.fillStyle = background;
  g.fillRect(0, 0, width, height);
  g.strokeStyle = ink;
  g.lineWidth = height * 0.035;
  g.strokeRect(height * 0.07, height * 0.07, width - height * 0.14, height * 0.86);
  let size = height * 0.62;
  const label = text.toUpperCase();
  g.font = `${size}px ${family}`;
  size = Math.min(size, (size * (width - height * 0.5)) / g.measureText(label).width);
  g.font = `${size}px ${family}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "rgba(0,0,0,.28)";
  g.fillText(label, width / 2 + size * 0.05, height / 2 + size * 0.1);
  g.fillStyle = ink;
  g.fillText(label, width / 2, height / 2 + size * 0.04);
  target.needsUpdate = true;
}

export const signTexture = (width: number, height: number) => texture(canvas(width, height, () => {}));
