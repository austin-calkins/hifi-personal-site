import * as THREE from "three";
import { WALL_Z, WINDOW } from "./cabin";

const GROUND = -3;
// The terrain fades into this color. Matches HAZE in blender/stage6.py.
const HORIZON = "#5b6f99";
const ZENITH = "#0e1531";
// Where the moon hangs, as seen from the desk: up and left of the middle.
const MOON = new THREE.Vector3(-0.22, 0.215, -1).normalize();

/** Deterministic random numbers, so the view is the same on every visit. */
function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** A gradient sky with a moon, centred on the camera so it never gets nearer. */
function sky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      // Written to the screen as they are, matching the unlit terrain.
      horizon: { value: new THREE.Color().setStyle(HORIZON, THREE.LinearSRGBColorSpace) },
      zenith: { value: new THREE.Color().setStyle(ZENITH, THREE.LinearSRGBColorSpace) },
      moon: { value: MOON },
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 horizon;
      uniform vec3 zenith;
      uniform vec3 moon;
      varying vec3 direction;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }

      void main() {
        vec3 d = normalize(direction);
        vec3 color = mix(horizon, zenith, smoothstep(0.02, 0.42, d.y));

        // Distance across the moon's face, where 1 is its edge.
        vec3 right = normalize(cross(moon, vec3(0, 1, 0)));
        vec2 face = vec2(dot(d, right), dot(d, cross(right, moon))) / 0.022;
        float r = dot(d, moon) > 0.0 ? length(face) : 100.0;
        color += vec3(0.55, 0.65, 0.9) * (0.22 * exp(-r * 0.55) + 0.1 * exp(-r * 0.14));
        float seas = noise(face * 2.3 + 4.0) * 0.65 + noise(face * 5.0) * 0.35;
        vec3 disc = vec3(0.96, 0.95, 0.9) - vec3(0.2, 0.19, 0.16) * smoothstep(0.38, 0.72, seas);
        color = mix(color, disc, 1.0 - smoothstep(0.93, 1.03, r));

        // A little noise hides the steps in a dark gradient.
        color += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}

function stars(random: () => number): THREE.Group {
  const group = new THREE.Group();
  const color = new THREE.Color("#dce6ff");
  // Many faint stars and a few bright ones.
  for (const [count, size, opacity] of [[900, 1, 0.55], [220, 1.7, 0.8], [40, 2.6, 1]]) {
    const points: number[] = [];
    while (points.length < count * 3) {
      const v = new THREE.Vector3(random() * 2 - 1, random() * 0.7 + 0.04, -random()).normalize();
      // None across the moon.
      if (v.angleTo(MOON) > 0.07) points.push(...v.multiplyScalar(150).toArray());
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    group.add(new THREE.Points(geometry, new THREE.PointsMaterial({
      color, size, opacity, transparent: true, depthWrite: false, sizeAttenuation: false, fog: false,
    })));
  }
  return group;
}

/** A white dot that fades out at the edge. */
function flakeTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.85)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

/** Snow in three sizes. Bigger flakes are fewer and fall faster. */
function snow(random: () => number) {
  const group = new THREE.Group();
  const map = flakeTexture();
  const layers = [
    { count: 900, size: 0.03, speed: 0.3, opacity: 0.7 },
    { count: 420, size: 0.052, speed: 0.4, opacity: 0.85 },
    { count: 110, size: 0.085, speed: 0.52, opacity: 0.9 },
  ].map(({ count, size, speed, opacity }) => {
    const flakes = new Float32Array(count * 3);
    for (let i = 0; i < flakes.length; i += 3) {
      flakes[i] = (random() - 0.5) * 16;
      flakes[i + 1] = GROUND + random() * 9;
      flakes[i + 2] = WALL_Z - 0.6 - random() * 9;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(flakes, 3));
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({
      map, size, opacity, transparent: true, depthWrite: false, fog: false,
    }));
    points.frustumCulled = false;
    group.add(points);
    return { flakes, geometry, speed };
  });

  let time = 0;
  return {
    group,
    update(dt: number) {
      time += dt;
      for (const { flakes, geometry, speed } of layers) {
        for (let i = 0; i < flakes.length; i += 3) {
          flakes[i] += (Math.sin(time * 0.8 + i) * 0.14 + 0.04) * dt;
          if (flakes[i] > 8) flakes[i] -= 16;
          flakes[i + 1] -= (speed + (i % 7) * 0.02) * dt;
          if (flakes[i + 1] < GROUND) flakes[i + 1] += 9;
        }
        geometry.getAttribute("position").needsUpdate = true;
      }
    },
  };
}

/** Frost on the glass, thickest where each pane meets the frame. */
function frost(): THREE.Mesh {
  // The pane edges, matching the mullions and rail of the cabin's window.
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      size: { value: new THREE.Vector2(WINDOW.width, WINDOW.top - WINDOW.sill) },
    },
    vertexShader: `
      varying vec2 point;
      uniform vec2 size;
      void main() {
        point = uv * size;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec2 size;
      varying vec2 point;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float sum = 0.0, part = 0.5;
        for (int i = 0; i < 5; i++) {
          sum += part * noise(p);
          p = mat2(1.6, 1.2, -1.2, 1.6) * p;
          part *= 0.5;
        }
        return sum;
      }

      void main() {
        // Distance to the sides of this pane: three across, and the rail near the top.
        float wide = size.x / 3.0;
        float x = mod(point.x, wide);
        float dx = min(x, wide - x) - 0.03;
        float rail = size.y - 0.36;
        float low = point.y - 0.06;
        float dy = point.y < rail ? min(low, rail - point.y - 0.02) : min(point.y - rail - 0.02, size.y - 0.07 - point.y);
        dx = max(dx, 0.0);
        dy = max(dy, 0.0);

        // Builds up most in the lower corners.
        float sill = 1.0 - smoothstep(0.0, 0.7, point.y);
        float reach = exp(-dx / 0.055) + exp(-dy / 0.055) * (0.7 + sill);
        float crystals = fbm(point * 11.0 + fbm(point * 23.0) * 2.0);
        float grain = noise(point * 90.0);
        float amount = smoothstep(0.55, 1.35, reach * 0.8 + crystals * 1.1 - 0.15);
        float alpha = amount * (0.35 + 0.25 * grain);

        gl_FragColor = vec4(vec3(0.74, 0.82, 0.95) * (0.85 + 0.25 * crystals), alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WINDOW.width, WINDOW.top - WINDOW.sill), material);
  mesh.position.set(0, (WINDOW.sill + WINDOW.top) / 2, WALL_Z);
  return mesh;
}

/**
 * Lights and hazes the trees. Every copy of a tree shares one picture, so what
 * depends on where a copy stands is worked out here.
 */
function foliageMaterial(map: THREE.Texture): THREE.Material {
  const material = new THREE.MeshBasicMaterial({
    map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.45, alphaToCoverage: true, toneMapped: false, fog: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.haze = { value: new THREE.Color().setStyle(HORIZON, THREE.LinearSRGBColorSpace) };
    shader.vertexShader = `
      varying float moonlight;
      varying float depth;
    ` + shader.vertexShader.replace("#include <project_vertex>", `
      #include <project_vertex>
      mat4 world = modelMatrix * instanceMatrix;
      vec4 point = world * vec4(transformed, 1.0);
      // Brighter on the side of the trunk that faces the moon, to the left.
      vec2 outward = point.xz - world[3].xz;
      moonlight = 1.0 + 0.45 * dot(outward, vec2(-0.95, 0.3)) / (length(outward) + 0.15);
      depth = -point.z - 2.0;
    `);
    shader.fragmentShader = `
      uniform vec3 haze;
      varying float moonlight;
      varying float depth;
    ` + shader.fragmentShader
      .replace("#include <alphatest_fragment>", `
        // Small copies of a picture blur its alpha away, so thicken distant trees.
        vec2 texel = vMapUv * vec2(textureSize(map, 0));
        float level = 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel))));
        diffuseColor.a *= 1.0 + max(level, 0.0) * 0.25;
        #include <alphatest_fragment>
      `)
      // The same fade toward the sky as depth_haze() in blender/stage6.py.
      .replace("#include <colorspace_fragment>", `
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb * moonlight, haze, smoothstep(8.0, 75.0, depth) * 0.75);
      `);
  };
  return material;
}

/** Reorders the copies of a tree by their distance from the window. */
function nearestFirst(trees: THREE.InstancedMesh): void {
  const copies = Array.from({ length: trees.count }, (_, i) => {
    const matrix = new THREE.Matrix4();
    trees.getMatrixAt(i, matrix);
    const position = new THREE.Vector3().setFromMatrixPosition(matrix);
    return { matrix, distance: Math.hypot(position.x, position.z - WALL_Z) };
  });
  copies.sort((a, b) => a.distance - b.distance);
  copies.forEach(({ matrix }, i) => trees.setMatrixAt(i, matrix));
}

/** Sets up the materials of the loaded "terrain" model. */
export function dressTerrain(model: THREE.Object3D, anisotropy: number): void {
  const materials = new Map<THREE.Material, THREE.Material>();
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    // The room's lamps must not try to cast shadows from the scenery.
    o.castShadow = o.receiveShadow = false;
    const loaded = o.material as THREE.MeshStandardMaterial;
    let material = materials.get(loaded);
    if (!material) {
      const map = loaded.map!;
      // Keeps the ground and slopes sharp where they are seen edge on.
      map.anisotropy = anisotropy;
      material = loaded.name === "foliage"
        ? foliageMaterial(map)
        : new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false });
      materials.set(loaded, material);
    }
    o.material = material;
    // Trees first, nearest first, so that what they hide is never shaded.
    if (o instanceof THREE.InstancedMesh) nearestFirst(o);
    else o.renderOrder = 1;
  });
}

/** Placeholder mountains and pines, replaced by the "terrain" model. */
function placeholderTerrain(random: () => number): THREE.Group {
  const group = new THREE.Group();
  group.name = "terrain";

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 90), new THREE.MeshStandardMaterial({ color: "#c3cfe4" }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, GROUND, WALL_Z - 46);
  group.add(ground);

  const rock = new THREE.MeshStandardMaterial({ color: "#3d4a63", flatShading: true });
  for (let i = 0; i < 11; i++) {
    const height = 8 + random() * 5;
    const mountain = new THREE.Mesh(new THREE.ConeGeometry(height * 0.85, height, 9), rock);
    mountain.position.set(-40 + i * 8 + random() * 4, GROUND + height / 2, -42 - random() * 14);
    group.add(mountain);
  }
  return group;
}

export function createOutdoors(): { group: THREE.Group; update(dt: number): void } {
  const group = new THREE.Group();
  group.name = "outdoors";
  const random = seeded(7);
  const snowfall = snow(random);
  group.add(sky(), stars(random), placeholderTerrain(random), snowfall.group, frost());
  return { group, update: snowfall.update };
}
