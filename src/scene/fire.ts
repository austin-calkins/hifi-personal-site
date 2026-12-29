import * as THREE from "three";

// The firebox of the "cabin" model. See fireplace() in blender/stage4.py.
const X = 1.85;
const Z = -1.65; // middle of the logs
const FLOOR = 0.08;
const TOP = 0.54; // just under the lintel

/** Noise shared by the flames, the embers and the logs. */
const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0, part = 0.5;
    for (int i = 0; i < 4; i++) {
      sum += part * noise(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p;
      part *= 0.5;
    }
    return sum / 0.9375;
  }
`;

const VERTEX = `
  varying vec2 vUv;
  varying vec3 point;
  void main() {
    vUv = uv;
    point = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
  }
`;

type Time = { value: number };

/** One sheet of flame. Several at different depths give the fire some body. */
function sheet(time: Time, width: number, height: number, z: number, seed: number, strength: number): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // Flames add their light to whatever is behind them.
    blending: THREE.AdditiveBlending,
    uniforms: { time, seed: { value: seed }, strength: { value: strength } },
    vertexShader: VERTEX,
    fragmentShader: `
      uniform float time;
      uniform float seed;
      uniform float strength;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        float x = vUv.x * 2.0 - 1.0, y = vUv.y;
        float t = time + seed * 7.0;
        // The higher up, the more the flame is pushed about.
        x += (fbm(vec2(x * 2.0 + seed, y * 2.5 - t * 1.6)) - 0.5) * 0.9 * y;

        // How high the fire reaches here. Tongues rise and sink on their own.
        float reach = max(1.0 - x * x, 0.0) * (0.25 + 0.8 * noise(vec2(x * 3.2 + seed, t * 1.1)));
        // Rising noise tears the edges into licks that break away.
        float licks = fbm(vec2(x * 4.5 + seed, y * 3.5 - t * 2.6));
        float heat = reach - y + (licks - 0.55) * (0.35 + 1.3 * y);

        float alpha = smoothstep(0.0, 0.32, heat) * smoothstep(0.0, 0.12, y)
          * (1.0 - smoothstep(0.75, 1.0, y)) * (1.0 - smoothstep(0.7, 1.0, abs(vUv.x * 2.0 - 1.0)));

        vec3 color = mix(vec3(0.55, 0.05, 0.0), vec3(1.0, 0.34, 0.02), smoothstep(0.05, 0.3, heat));
        color = mix(color, vec3(1.0, 0.68, 0.16), smoothstep(0.3, 0.6, heat));
        color = mix(color, vec3(1.0, 0.92, 0.62), smoothstep(0.6, 0.95, heat));

        gl_FragColor = vec4(color, alpha * strength);
      }
    `,
  });
  const geometry = new THREE.PlaneGeometry(width, height).translate(0, height / 2, 0);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(X, FLOOR + 0.02, z);
  return mesh;
}

/** A bed of coals under the logs, breathing slowly. */
function embers(time: Time): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time },
    vertexShader: VERTEX,
    fragmentShader: `
      uniform float time;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float coals = noise(vUv * vec2(34.0, 22.0));
        float breathe = noise(vUv * vec2(7.0, 5.0) + time * 0.7);
        float glow = smoothstep(0.35, 0.85, coals * 0.65 + breathe * 0.55);
        vec3 color = mix(vec3(0.07, 0.03, 0.02), vec3(0.7, 0.13, 0.0), glow);
        color = mix(color, vec3(1.0, 0.55, 0.1), smoothstep(0.75, 1.0, glow));
        float edge = length(p * vec2(1.0, 0.9)) + (coals - 0.5) * 0.35;
        gl_FragColor = vec4(color, 1.0 - smoothstep(0.65, 1.0, edge));
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.24), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(X, FLOOR + 0.004, Z + 0.02);
  return mesh;
}

/** Charred bark with cracks that glow, brightest underneath. */
function logMaterial(time: Time): THREE.Material {
  return new THREE.ShaderMaterial({
    uniforms: { time },
    vertexShader: VERTEX,
    fragmentShader: `
      uniform float time;
      varying vec3 point;
      ${NOISE}
      void main() {
        vec2 p = vec2(point.x * 22.0, (point.y + point.z) * 55.0);
        float bark = fbm(p);
        float crack = 1.0 - smoothstep(0.0, 0.14, abs(bark - 0.5));
        float low = 1.0 - smoothstep(0.09, 0.19, point.y);
        float breathe = 0.55 + 0.7 * noise(p * 0.35 + time * 0.9);
        float heat = (crack * crack * (0.1 + 0.6 * low) + low * low * 0.3) * breathe * smoothstep(0.3, 0.7, noise(p * 0.3 + 5.0));
        vec3 color = vec3(0.09, 0.045, 0.025) * (0.5 + bark);
        color += vec3(1.0, 0.3, 0.02) * heat + vec3(0.3, 0.2, 0.05) * heat * heat;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

/** Sparks that drift up and die out before they reach the lintel. */
function sparks() {
  const COUNT = 28;
  const positions = new Float32Array(COUNT * 3);
  const colors = new Float32Array(COUNT * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const spawn = () => ({
    age: 0,
    life: 0.5 + Math.random() * 1.1,
    x: X + (Math.random() - 0.5) * 0.24,
    z: Z + (Math.random() - 0.5) * 0.1,
    rise: 0.14 + Math.random() * 0.22,
    phase: Math.random() * Math.PI * 2,
  });
  // Spread through their lives, so they do not all leave together.
  const all = Array.from({ length: COUNT }, () => {
    const spark = spawn();
    spark.age = Math.random() * spark.life;
    return spark;
  });

  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 0.008, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  }));
  points.frustumCulled = false;

  function update(dt: number) {
    all.forEach((spark, i) => {
      spark.age += dt;
      if (spark.age > spark.life) Object.assign(spark, spawn());
      const y = FLOOR + 0.1 + spark.rise * spark.age;
      positions[i * 3] = spark.x + Math.sin(spark.age * 7 + spark.phase) * 0.025 * spark.age;
      positions[i * 3 + 1] = Math.min(y, TOP);
      positions[i * 3 + 2] = spark.z;
      // Black adds nothing, so dimming a spark fades it out.
      const bright = y < TOP ? 1 - spark.age / spark.life : 0;
      colors.set([bright, bright * 0.55, bright * 0.12], i * 3);
    });
    geometry.getAttribute("position").needsUpdate = true;
    geometry.getAttribute("color").needsUpdate = true;
  }
  update(0);
  return { points, update };
}

export function createFire() {
  // Starts part way in, so the still fire shown with reduced motion has a good shape.
  const time = { value: 3 };
  const rising = sparks();
  const group = new THREE.Group();
  group.name = "fire";
  group.add(
    embers(time),
    sheet(time, 0.44, 0.44, Z - 0.06, 1.3, 0.8),
    sheet(time, 0.34, 0.36, Z + 0.005, 4.1, 0.75),
    sheet(time, 0.28, 0.2, Z + 0.065, 8.7, 0.6),
    rising.points,
  );

  // Smooth random wandering, from -1 to 1. Unlike a sine wave it never repeats visibly.
  const wander = (t: number) => {
    const i = Math.floor(t);
    const f = t - i;
    const at = (n: number) => Math.abs(Math.sin(n * 127.1) * 43758.5453) % 1;
    return THREE.MathUtils.lerp(at(i), at(i + 1), f * f * (3 - 2 * f)) * 2 - 1;
  };

  return {
    group,
    logMaterial: logMaterial(time),
    /** Returns how much brighter or dimmer than usual the fire is, from about -1 to 1. */
    update(dt: number): number {
      time.value += dt;
      rising.update(dt);
      return wander(time.value * 3) * 0.55 + wander(time.value * 11) * 0.45;
    },
  };
}
