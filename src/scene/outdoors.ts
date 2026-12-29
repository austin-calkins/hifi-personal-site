import * as THREE from "three";
import { WALL_Z } from "./cabin";

const GROUND = -3;

/** Deterministic random numbers, so the mountains look the same on every visit. */
function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function peak(radius: number, height: number, random: () => number): THREE.Mesh {
  const geometry = new THREE.ConeGeometry(radius, height, 9, 6).toNonIndexed();
  const position = geometry.getAttribute("position");
  const colors: number[] = [];
  const rock = new THREE.Color("#3d4a63");
  const snow = new THREE.Color("#dfe7f5");
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    // Jitter from the vertex's own position, so shared corners move together and no gaps open.
    const n = Math.sin(v.x * 12.9 + v.y * 78.2 + v.z * 37.7);
    if (Math.abs(v.y) < height / 2 - 0.01) position.setXYZ(i, v.x * (1 + n * 0.16), v.y + n * 0.3, v.z * (1 + n * 0.16));
    const c = v.y + n > height * 0.05 ? snow : rock;
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }));
  mesh.rotation.y = random() * Math.PI;
  return mesh;
}

export function createOutdoors(): { group: THREE.Group; update(dt: number): void } {
  const group = new THREE.Group();
  group.name = "outdoors";
  const random = seeded(7);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 90), new THREE.MeshStandardMaterial({ color: "#c3cfe4" }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, GROUND, WALL_Z - 46);
  group.add(ground);

  for (let i = 0; i < 11; i++) {
    const height = 8 + random() * 7;
    const mountain = peak(height * 0.85, height, random);
    mountain.position.set(-40 + i * 8 + random() * 4, GROUND + height / 2, -42 - random() * 14);
    group.add(mountain);
  }

  const pine = new THREE.ConeGeometry(0.7, 2.6, 7);
  const needles = new THREE.MeshStandardMaterial({ color: "#1f3a33", flatShading: true });
  for (let i = 0; i < 90; i++) {
    const tree = new THREE.Mesh(pine, needles);
    const scale = 0.6 + random() * 0.8;
    tree.scale.setScalar(scale);
    tree.position.set((random() - 0.5) * 44, GROUND + 1.3 * scale, -9 - random() * 18);
    group.add(tree);
  }

  const flakes = new Float32Array(900 * 3);
  for (let i = 0; i < flakes.length; i += 3) {
    flakes[i] = (random() - 0.5) * 16;
    flakes[i + 1] = GROUND + random() * 9;
    flakes[i + 2] = WALL_Z - 0.6 - random() * 9;
  }
  const snowGeometry = new THREE.BufferGeometry();
  snowGeometry.setAttribute("position", new THREE.BufferAttribute(flakes, 3));
  const snowfall = new THREE.Points(snowGeometry, new THREE.PointsMaterial({ color: "#ffffff", size: 0.035 }));
  snowfall.frustumCulled = false;
  group.add(snowfall);

  let time = 0;
  return {
    group,
    update(dt) {
      time += dt;
      for (let i = 0; i < flakes.length; i += 3) {
        flakes[i] += Math.sin(time + i) * 0.1 * dt;
        flakes[i + 1] -= (0.35 + (i % 7) * 0.04) * dt;
        if (flakes[i + 1] < GROUND) flakes[i + 1] += 9;
      }
      snowGeometry.getAttribute("position").needsUpdate = true;
    },
  };
}
