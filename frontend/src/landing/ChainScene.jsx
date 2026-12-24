import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

const CAM_KEYS = [
  { pos: [0.0, 0.3, 9.6], target: [0, 0, 0], fov: 40 },
  { pos: [0.0, 4.2, 13.0], target: [0, -0.6, -16], fov: 46 },
  { pos: [8.6, 2.0, -20.8], target: [14, 0, -34], fov: 40 },
  { pos: [22.4, 3.0, -19.2], target: [28, 0.4, -33], fov: 42 },
  { pos: [34.2, 0.9, -12.4], target: [36, 0, -24], fov: 38 },
  { pos: [24.0, 13.5, 11.0], target: [22, -1.0, -27], fov: 46 },
];

const S0 = new THREE.Vector3(0, 0, 0);
const S1 = new THREE.Vector3(0, -0.5, -16);
const S2 = new THREE.Vector3(14, 0, -34);
const S3 = new THREE.Vector3(28, 0.5, -33);
const S4 = new THREE.Vector3(36, 0, -24);
const UP = new THREE.Vector3(0, 1, 0);

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;

function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSoftDotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.32)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowTexture(r, g, b) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(0.2, `rgba(${r},${g},${b},0.68)`);
  grad.addColorStop(0.5, `rgba(${r},${g},${b},0.18)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addBaseOpacity(material, opacity) {
  material.transparent = true;
  if (material.userData.baseOpacity === undefined) {
    material.userData.baseOpacity = opacity ?? material.opacity ?? 1;
  }
  return material;
}

function createGlow(tex, size, opacity = 1) {
  const material = addBaseOpacity(
    new THREE.SpriteMaterial({
      map: tex,
      color: 0xffffff,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    opacity,
  );
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(size, size, 1);
  return sprite;
}

function setGroupOpacity(group, opacity) {
  group.visible = opacity > 0.003;
  group.traverse((obj) => {
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((mat) => {
      if (mat.userData.baseOpacity === undefined) {
        mat.userData.baseOpacity = mat.opacity ?? 1;
      }
      mat.transparent = true;
      mat.opacity = mat.userData.baseOpacity * opacity;
    });
  });
}

function addGlowColor(points, index, color) {
  points.colors[index * 3] = color.r;
  points.colors[index * 3 + 1] = color.g;
  points.colors[index * 3 + 2] = color.b;
}

function buildGenericGraph(rng, routeCurve) {
  const graph = new THREE.Group();
  const nodes = [];
  const groups = new Map();

  const pushNode = (groupName, pos, kind = 'cool') => {
    let color;
    if (kind === 'amber') color = new THREE.Color('#ffa25a');
    else if (kind === 'red') color = new THREE.Color('#ff5c7a');
    else if (kind === 'teal') color = new THREE.Color('#ffd27a');
    else if (kind === 'soft') color = new THREE.Color('#ffd9a8');
    else color = new THREE.Color('#b0764b');
    const idx = nodes.length;
    nodes.push({ pos, color, groupName, kind });
    if (!groups.has(groupName)) groups.set(groupName, []);
    groups.get(groupName).push(idx);
    return idx;
  };

  const randDir = () => {
    const theta = rng() * Math.PI * 2;
    const z = rng() * 2 - 1;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    return [r * Math.cos(theta), z, r * Math.sin(theta)];
  };

  // 1. The main noise cloud â€” clustered around a handful of centres.
  const clusterCentres = [];
  for (let c = 0; c < 14; c++) {
    clusterCentres.push([
      S1.x + (rng() - 0.5) * 17.5,
      S1.y + (rng() - 0.5) * 8.6,
      S1.z + (rng() - 0.5) * 12.5,
    ]);
  }
  clusterCentres.forEach((centre) => {
    const count = 10 + Math.floor(rng() * 11);
    for (let i = 0; i < count; i++) {
      const d = randDir();
      const r = 0.35 + Math.pow(rng(), 1.5) * 2.7;
      const kind = rng() < 0.07 ? 'amber' : rng() < 0.24 ? 'teal' : rng() < 0.55 ? 'soft' : 'cool';
      pushNode(
        'noise',
        new THREE.Vector3(centre[0] + d[0] * r, centre[1] + d[1] * r * 0.78, centre[2] + d[2] * r),
        kind,
      );
    }
  });
  // loose halo around the noise cloud
  for (let i = 0; i < 46; i++) {
    const d = randDir();
    const r = 5 + rng() * 5.4;
    pushNode(
      'noiseOuter',
      new THREE.Vector3(S1.x + d[0] * r * 1.25, S1.y + d[1] * r * 0.72, S1.z + d[2] * r),
      rng() < 0.12 ? 'teal' : 'cool',
    );
  }

  // 2. Background constellation around the entity cluster.
  let guard = 0;
  while (groups.has('clusterBg') ? groups.get('clusterBg').length < 34 : true) {
    guard++;
    if (guard > 900) break;
    const d = randDir();
    const r = 4.4 + rng() * 4.4;
    const p = new THREE.Vector3(S2.x + d[0] * r, S2.y + d[1] * r * 0.62, S2.z + d[2] * r * 0.88);
    if (p.distanceTo(S2) < 4.1) continue;
    pushNode('clusterBg', p, rng() < 0.26 ? 'teal' : rng() < 0.5 ? 'soft' : 'cool');
  }

  // 3. Background constellation around the anomaly station.
  guard = 0;
  while (groups.has('anomalyBg') ? groups.get('anomalyBg').length < 38 : true) {
    guard++;
    if (guard > 1200) break;
    const d = randDir();
    const r = 5.2 + rng() * 4.6;
    const p = new THREE.Vector3(S3.x + d[0] * r * 1.15, S3.y + d[1] * r * 0.7, S3.z + d[2] * r * 0.95);
    if (Math.abs(p.z - S3.z) < 2.6 && Math.abs(p.x - S3.x) < 6 && Math.abs(p.y - S3.y) < 3.6) continue;
    const roll = rng();
    pushNode('anomalyBg', p, roll < 0.16 ? 'amber' : roll < 0.22 ? 'red' : roll < 0.46 ? 'teal' : 'cool');
  }

  // 4. Sparse sentinels around the evidence lens.
  guard = 0;
  while (groups.has('evidenceBg') ? groups.get('evidenceBg').length < 22 : true) {
    guard++;
    if (guard > 900) break;
    const d = randDir();
    const r = 4.8 + rng() * 3.8;
    const p = new THREE.Vector3(S4.x + d[0] * r, S4.y + d[1] * r * 0.7, S4.z + d[2] * r * 0.85);
    if (p.distanceTo(S4) < 4.4) continue;
    pushNode('evidenceBg', p, rng() < 0.3 ? 'amber' : rng() < 0.55 ? 'teal' : 'cool');
  }

  // 5. A thin ribbon of bridge nodes that ties the stations together.
  for (let i = 0; i < 30; i++) {
    const t = (i + 0.6) / 31;
    const p = routeCurve.getPoint(t);
    const jitter = 0.5 + rng() * 1.35;
    p.x += (rng() - 0.5) * jitter * 2;
    p.y += (rng() - 0.5) * jitter * 1.3;
    p.z += (rng() - 0.5) * jitter * 1.5;
    pushNode('bridge', p, rng() < 0.42 ? 'teal' : 'cool');
  }

  // ---------------------------------------------------------------------------
  // Edges
  // ---------------------------------------------------------------------------
  const edges = [];
  const edgeKeys = new Set();
  const addEdge = (a, b) => {
    if (a === b) return;
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push([a, b]);
  };

  const connectGroup = (name, k, maxDist) => {
    const ids = groups.get(name);
    if (!ids) return;
    ids.forEach((i, order) => {
      const candidates = [];
      ids.forEach((j) => {
        if (j === i) return;
        const d = nodes[i].pos.distanceToSquared(nodes[j].pos);
        if (d > 0.25 && d < maxDist * maxDist) candidates.push([d, j]);
      });
      candidates.sort((x, y) => x[0] - y[0]);
      candidates.slice(0, k).forEach(([, j]) => addEdge(i, j));
    });
  };

  connectGroup('noise', 2, 7.2);
  connectGroup('noiseOuter', 1, 11);
  connectGroup('clusterBg', 2, 7.5);
  connectGroup('anomalyBg', 2, 8.2);
  connectGroup('evidenceBg', 1, 7.5);
  connectGroup('bridge', 2, 6.5);

  // A few long cross-links give the noise cloud its "small world" feel.
  const noiseIds = groups.get('noise') || [];
  for (let n = 0; n < 26; n++) {
    const a = noiseIds[Math.floor(rng() * noiseIds.length)];
    const b = noiseIds[Math.floor(rng() * noiseIds.length)];
    if (a === undefined || b === undefined || a === b) continue;
    if (nodes[a].pos.distanceTo(nodes[b].pos) < 10.5) addEdge(a, b);
  }

  // Link the bridge nodes to their nearest background neighbours.
  (groups.get('bridge') || []).forEach((i) => {
    let best = -1;
    let bestD = 7.5 * 7.5;
    nodes.forEach((node, j) => {
      if (node.groupName === 'bridge' || j === i) return;
      if (node.groupName === 'evidenceBg') return;
      const d = nodes[i].pos.distanceToSquared(node.pos);
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    });
    if (best >= 0) addEdge(i, best);
  });

  // ---------------------------------------------------------------------------
  // Node points
  // ---------------------------------------------------------------------------
  const positions = new Float32Array(nodes.length * 3);
  const colors = new Float32Array(nodes.length * 3);
  nodes.forEach((node, i) => {
    positions[i * 3] = node.pos.x;
    positions[i * 3 + 1] = node.pos.y;
    positions[i * 3 + 2] = node.pos.z;
    addGlowColor({ colors }, i, node.color);
  });

  const pointsGeometry = new THREE.BufferGeometry();
  pointsGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pointsGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const dots = new THREE.Points(
    pointsGeometry,
    new THREE.PointsMaterial({
      size: 0.16,
      map: makeSoftDotTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      sizeAttenuation: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  graph.add(dots);

  // ---------------------------------------------------------------------------
  // Edge lines
  // ---------------------------------------------------------------------------
  const linePositions = new Float32Array(edges.length * 6);
  const lineColors = new Float32Array(edges.length * 6);
  edges.forEach(([a, b], e) => {
    const pa = nodes[a].pos;
    const pb = nodes[b].pos;
    linePositions.set([pa.x, pa.y, pa.z, pb.x, pb.y, pb.z], e * 6);
    const ca = nodes[a].color.clone().multiplyScalar(0.62);
    const cb = nodes[b].color.clone().multiplyScalar(0.62);
    lineColors.set([ca.r, ca.g, ca.b, cb.r, cb.g, cb.b], e * 6);
  });

  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  lineGeometry.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
  const lines = new THREE.LineSegments(
    lineGeometry,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  graph.add(lines);

  // ---------------------------------------------------------------------------
  // Value packets that travel along a selection of edges
  // ---------------------------------------------------------------------------
  const packetCount = Math.min(170, edges.length);
  const packets = [];
  for (let i = 0; i < packetCount; i++) {
    const edge = edges[Math.floor(rng() * edges.length)];
    const roll = rng();
    const color =
      roll < 0.2
        ? new THREE.Color('#ffa25a')
        : roll < 0.62
          ? new THREE.Color('#ffd27a')
          : new THREE.Color('#ffe0b5');
    packets.push({
      a: edge[0],
      b: edge[1],
      t: rng(),
      speed: 0.045 + rng() * 0.11,
      color,
    });
  }
  const packetPositions = new Float32Array(packetCount * 3);
  const packetColors = new Float32Array(packetCount * 3);
  packets.forEach((p, i) => addGlowColor({ colors: packetColors }, i, p.color));
  const packetGeometry = new THREE.BufferGeometry();
  packetGeometry.setAttribute('position', new THREE.BufferAttribute(packetPositions, 3));
  packetGeometry.setAttribute('color', new THREE.BufferAttribute(packetColors, 3));
  const packetPoints = new THREE.Points(
    packetGeometry,
    new THREE.PointsMaterial({
      size: 0.27,
      map: makeSoftDotTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      sizeAttenuation: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  graph.add(packetPoints);

  const updatePackets = (dt) => {
    for (let i = 0; i < packets.length; i++) {
      const p = packets[i];
      p.t += p.speed * dt;
      if (p.t >= 1) p.t -= 1;
      const a = nodes[p.a].pos;
      const b = nodes[p.b].pos;
      const s = p.t * p.t * (3 - 2 * p.t);
      packetPositions[i * 3] = a.x + (b.x - a.x) * s;
      packetPositions[i * 3 + 1] = a.y + (b.y - a.y) * s;
      packetPositions[i * 3 + 2] = a.z + (b.z - a.z) * s;
    }
    packetGeometry.attributes.position.needsUpdate = true;
  };

  return {
    group: graph,
    dotsMaterial: dots.material,
    linesMaterial: lines.material,
    packetsMaterial: packetPoints.material,
    updatePackets,
  };
}

export default function ChainScene({ progressRef }) {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return undefined;
    }

    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = reducedQuery.matches;

    let width = mount.clientWidth || window.innerWidth;
    let height = mount.clientHeight || window.innerHeight;
    let renderScale = 1;
    const pixelRatioFor = () => Math.max(0.55, Math.min(window.devicePixelRatio || 1, 1) * renderScale);

    renderer.setPixelRatio(pixelRatioFor());
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.domElement.className = 'scene-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x08070b, 0.0155);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 220);
    camera.position.set(0, 0.3, 9.6);

    const glowWarm = makeGlowTexture(255, 162, 90);
    const glowTeal = makeGlowTexture(255, 210, 122);
    const glowRed = makeGlowTexture(255, 92, 122);
    const dotTex = makeSoftDotTexture();

    const rng = mulberry32(20260906);

    // -------------------------------------------------------------------------
    // Route curve (shared by the graph bridge nodes and the luminous spine)
    // -------------------------------------------------------------------------
    const routeCurve = new THREE.CatmullRomCurve3(
      [
        S0.clone(),
        new THREE.Vector3(0, -0.2, -6.2),
        S1.clone(),
        new THREE.Vector3(4.4, -0.4, -25.2),
        S2.clone(),
        new THREE.Vector3(21.4, 0.2, -35.6),
        S3.clone(),
        new THREE.Vector3(32.5, 0.2, -29.5),
        S4.clone(),
      ],
      false,
      'centripetal',
    );

    // -------------------------------------------------------------------------
    // Deep-space dust + coordinate floor
    // -------------------------------------------------------------------------
    const dustCount = width < 760 ? 300 : 600;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = -28 + rng() * 92;
      dustPositions[i * 3 + 1] = -22 + rng() * 46;
      dustPositions[i * 3 + 2] = -62 + rng() * 86;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMaterial = new THREE.PointsMaterial({
      size: 0.085,
      map: dotTex,
      color: 0xd9a37a,
      transparent: true,
      opacity: 0.5,
      sizeAttenuation: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dust = new THREE.Points(dustGeometry, dustMaterial);
    scene.add(dust);

    const floor = new THREE.GridHelper(160, 80, 0x4a2a1a, 0x1a1110);
    floor.position.set(20, -8.4, -21);
    floor.material.transparent = true;
    floor.material.opacity = 0.22;
    floor.material.depthWrite = false;
    scene.add(floor);

    // -------------------------------------------------------------------------
    // Generic transaction graph
    // -------------------------------------------------------------------------
    const graph = buildGenericGraph(rng, routeCurve);
    scene.add(graph.group);

    // -------------------------------------------------------------------------
    // Luminous spine
    // -------------------------------------------------------------------------
    const ribbonVert = /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;
    const ribbonFrag = /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uAmber;
      uniform float uBright;
      varying vec2 vUv;
      void main() {
        float flow = pow(0.5 + 0.5 * sin(vUv.x * 430.0 - uTime * 2.3), 8.0);
        float band = pow(0.5 + 0.5 * sin(vUv.x * 92.0 + uTime * 1.05), 12.0);
        vec3 cool = vec3(1.0, 0.50, 0.26);
        vec3 amber = vec3(1.0, 0.80, 0.42);
        vec3 base = mix(cool, amber, uAmber);
        float alpha = (0.10 + flow * 0.92 + band * 0.42) * uOpacity;
        gl_FragColor = vec4(base * (0.7 + flow * 1.9 + band * 1.0) * uBright, alpha);
      }
    `;
    const makeRibbonMaterial = (radius, opacity, bright) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: opacity },
          uAmber: { value: 0.2 },
          uBright: { value: bright },
        },
        vertexShader: ribbonVert,
        fragmentShader: ribbonFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

    const ribbonCore = new THREE.Mesh(
      new THREE.TubeGeometry(routeCurve, 140, 0.035, 6, false),
      makeRibbonMaterial(0.035, 0.9, 1),
    );
    const ribbonGlow = new THREE.Mesh(
      new THREE.TubeGeometry(routeCurve, 90, 0.16, 6, false),
      makeRibbonMaterial(0.16, 0.34, 0.45),
    );
    scene.add(ribbonGlow, ribbonCore);

    // -------------------------------------------------------------------------
    // Chapter 0 â€” the single nucleus
    // -------------------------------------------------------------------------
    const core = new THREE.Group();
    const coreInner = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 16, 16),
      addBaseOpacity(new THREE.MeshBasicMaterial({ color: 0xffa25a, blending: THREE.AdditiveBlending, depthWrite: false }), 1),
    );
    const coreGlow = createGlow(glowWarm, 4.4, 0.92);
    const coreWire1 = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.5, 1)),
      addBaseOpacity(
        new THREE.LineBasicMaterial({ color: 0xffa25a, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.58,
      ),
    );
    const coreWire2 = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(2.18, 1)),
      addBaseOpacity(
        new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.3,
      ),
    );
    const coreRing1 = new THREE.Mesh(
      new THREE.TorusGeometry(1.95, 0.012, 6, 72),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0xffa25a, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.7,
      ),
    );
    coreRing1.rotation.set(1.2, 0.2, 0);
    const coreRing2 = new THREE.Mesh(
      new THREE.TorusGeometry(2.46, 0.008, 6, 72),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.34,
      ),
    );
    coreRing2.rotation.set(-0.72, 0.52, 0.2);
    core.add(coreGlow, coreWire1, coreWire2, coreRing1, coreRing2, coreInner);

    const orbiters = [];
    const orbiterGeo = new THREE.SphereGeometry(0.042, 6, 6);
    for (let i = 0; i < 17; i++) {
      const warm = i % 3 !== 1;
      const mat = addBaseOpacity(
        new THREE.MeshBasicMaterial({
          color: warm ? 0xffa25a : 0xffd27a,
          transparent: true,
          opacity: warm ? 0.95 : 0.8,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
        0.95,
      );
      const mesh = new THREE.Mesh(orbiterGeo, mat);
      const glow = createGlow(warm ? glowWarm : glowTeal, 0.62, 0.7);
      mesh.add(glow);
      orbiters.push({
        mesh,
        radius: 1.66 + rng() * 1.45,
        angle: rng() * Math.PI * 2,
        y: (rng() - 0.5) * 2.1,
        speed: 0.12 + rng() * 0.22,
        bob: rng() * Math.PI * 2,
        tilt: (rng() - 0.5) * 0.7,
      });
      core.add(mesh);
    }
    scene.add(core);

    // -------------------------------------------------------------------------
    // Chapter 2 â€” entity resolution cluster
    // -------------------------------------------------------------------------
    const cluster = new THREE.Group();
    cluster.position.copy(S2);

    const walletAngles = [0.2, 1.48, 2.72, 3.94, 5.22];
    const walletGeo = new THREE.SphereGeometry(0.17, 10, 10);
    const wallets = walletAngles.map((angle, i) => {
      const g = new THREE.Group();
      const mat = addBaseOpacity(
        new THREE.MeshBasicMaterial({
          color: 0xffa25a,
          transparent: true,
          opacity: 0.96,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
        0.96,
      );
      const mesh = new THREE.Mesh(walletGeo, mat);
      const glow = createGlow(glowTeal, 1.55, 0.9);
      g.add(mesh, glow);
      cluster.add(g);
      return { group: g, mesh, glow, angle, phase: i * 1.31 };
    });

    const entityCore = new THREE.Group();
    const entitySphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 14, 14),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0x74e6c4, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }),
        1,
      ),
    );
    const entityGlow = createGlow(glowWarm, 2.9, 0.95);
    const entityWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.72, 0)),
      addBaseOpacity(
        new THREE.LineBasicMaterial({ color: 0x74e6c4, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.78,
      ),
    );
    entityCore.add(entityGlow, entitySphere, entityWire);
    cluster.add(entityCore);

    const makeClusterLine = (color, opacity, vertexCount) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3));
      const mat = addBaseOpacity(
        new THREE.LineBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }),
        opacity,
      );
      const line = new THREE.LineSegments(geo, mat);
      cluster.add(line);
      return line;
    };
    const spokeLines = makeClusterLine(0xffa25a, 0.66, 10);
    const ringLines = makeClusterLine(0xffa25a, 0.56, 10);

    const orbitRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.85, 0.02, 6, 64),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0xffa25a, transparent: true, opacity: 0.74, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.74,
      ),
    );
    orbitRing.rotation.set(Math.PI / 2 + 0.12, 0, 0.14);
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.35, 0.01, 6, 64),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.3,
      ),
    );
    outerRing.rotation.set(Math.PI / 2 + 0.08, 0, -0.1);
    cluster.add(orbitRing, outerRing);
    scene.add(cluster);

    const clusterSpokePos = new Float32Array(10 * 3);
    const clusterRingPos = new Float32Array(10 * 3);
    const walletWorld = wallets.map(() => new THREE.Vector3());

    // -------------------------------------------------------------------------
    // Chapter 3 â€” the three anomaly sculptures
    // -------------------------------------------------------------------------
    const anomaly = new THREE.Group();
    anomaly.position.copy(S3);
    scene.add(anomaly);

    const chainCount = 10;
    const chainPositions = [];
    for (let i = 0; i < chainCount; i++) {
      chainPositions.push(
        new THREE.Vector3(
          -5.8 + i * 0.58,
          2.2 - i * 0.48 + Math.sin(i * 1.1) * 0.22,
          Math.sin(i * 0.75) * 0.85,
        ),
      );
    }
    const branchPositions = chainPositions.map((p) =>
      new THREE.Vector3(p.x + 0.17, p.y - 0.34, p.z + 0.2),
    );

    const mixerSource = new THREE.Vector3(2.15, 0.3, 0.15);
    const mixerOutputs = [];
    const mixerCount = 12;
    for (let i = 0; i < mixerCount; i++) {
      const angle = -1.05 + (i * 2.1) / (mixerCount - 1);
      const radius = 2.05 + (i % 2) * 0.12;
      mixerOutputs.push(
        new THREE.Vector3(
          mixerSource.x + Math.cos(angle) * radius * 0.9,
          mixerSource.y + Math.sin(angle) * radius * 1.1,
          mixerSource.z + Math.sin(angle * 2.2) * 0.55,
        ),
      );
    }
    const whalePosition = new THREE.Vector3(2.85, 2.36, 0.95);

    const edgePos = [];
    const edgeCol = [];
    const pushLine = (a, b, ca, cb) => {
      edgePos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      edgeCol.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b);
    };
    const colAmber = new THREE.Color('#ffa25a');
    const colWarm = new THREE.Color('#74e6c4');
    const colTeal = new THREE.Color('#ffd27a');
    for (let i = 0; i < chainCount; i++) {
      if (i < chainCount - 1) {
        pushLine(chainPositions[i], chainPositions[i + 1], colAmber.clone().multiplyScalar(0.8), colWarm.clone().multiplyScalar(0.8));
      }
      pushLine(chainPositions[i], branchPositions[i], colAmber.clone().multiplyScalar(0.45), colTeal.clone().multiplyScalar(0.6));
    }
    mixerOutputs.forEach((out) => {
      pushLine(mixerSource, out, colAmber.clone().multiplyScalar(0.72), colTeal.clone().multiplyScalar(0.78));
    });

    const anomalyEdgeGeo = new THREE.BufferGeometry();
    anomalyEdgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
    anomalyEdgeGeo.setAttribute('color', new THREE.Float32BufferAttribute(edgeCol, 3));
    const anomalyEdges = new THREE.LineSegments(
      anomalyEdgeGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    anomaly.add(anomalyEdges);

    const chainGeo = new THREE.SphereGeometry(0.15, 10, 10);
    const branchGeo = new THREE.SphereGeometry(0.06, 8, 8);
    const chainNodes = chainPositions.map((pos, i) => {
      const mesh = new THREE.Mesh(
        chainGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffa25a,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      mesh.position.copy(pos);
      const glow = createGlow(glowWarm, 1.5, 0.85);
      glow.position.copy(pos);
      const branch = new THREE.Mesh(
        branchGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffd27a,
          transparent: true,
          opacity: 0.7,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      branch.position.copy(branchPositions[i]);
      anomaly.add(mesh, glow, branch);
      return {
        mesh,
        glow,
        branch,
        baseScale: 0.9 + (i === chainCount - 1 ? 0.1 : 0),
      };
    });

    const mixerSourceMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 10, 10),
      new THREE.MeshBasicMaterial({
        color: 0x74e6c4,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    mixerSourceMesh.position.copy(mixerSource);
    const mixerSourceGlow = createGlow(glowWarm, 1.9, 0.85);
    mixerSourceGlow.position.copy(mixerSource);
    anomaly.add(mixerSourceMesh, mixerSourceGlow);

    const outGeo = new THREE.SphereGeometry(0.09, 8, 8);
    const mixerNodes = mixerOutputs.map((pos) => {
      const mesh = new THREE.Mesh(
        outGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffd27a,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      mesh.position.copy(pos);
      const glow = createGlow(glowTeal, 0.95, 0.75);
      glow.position.copy(pos);
      anomaly.add(mesh, glow);
      return { mesh, glow };
    });

    const whale = new THREE.Group();
    whale.position.copy(whalePosition);
    const whaleMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.42, 1),
      new THREE.MeshBasicMaterial({
        color: 0xff5c7a,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const whaleGlow = createGlow(glowRed, 3.6, 0.82);
    const whaleWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.78, 0)),
      new THREE.LineBasicMaterial({
        color: 0xff9aa8,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const whaleRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.014, 6, 56),
      new THREE.MeshBasicMaterial({
        color: 0xffa25a,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    whaleRing.rotation.x = 1.15;
    whale.add(whaleGlow, whaleMesh, whaleWire, whaleRing);
    anomaly.add(whale);

    // -------------------------------------------------------------------------
    // Chapter 4 â€” the evidence lens
    // -------------------------------------------------------------------------
    const evidence = new THREE.Group();
    evidence.position.copy(S4);
    scene.add(evidence);

    const lensCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 14, 14),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0xffe4c4, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }),
        1,
      ),
    );
    const lensGlow = createGlow(glowWarm, 4.4, 0.9);
    const lensWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.02, 1)),
      addBaseOpacity(
        new THREE.LineBasicMaterial({ color: 0xffa25a, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.6,
      ),
    );
    evidence.add(lensGlow, lensCore, lensWire);

    const ringPivot1 = new THREE.Group();
    ringPivot1.rotation.set(1.15, 0.2, 0);
    const lensRing1 = new THREE.Mesh(
      new THREE.TorusGeometry(2.35, 0.022, 6, 80),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0xffa25a, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.82,
      ),
    );
    const scanArc = new THREE.Mesh(
      new THREE.TorusGeometry(2.35, 0.05, 6, 64, Math.PI * 0.52),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0x74e6c4, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.95,
      ),
    );
    const lensDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.3, 36),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0xffa25a, transparent: true, opacity: 0.04, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        0.04,
      ),
    );
    ringPivot1.add(lensDisc, lensRing1, scanArc);
    evidence.add(ringPivot1);

    const ringPivot2 = new THREE.Group();
    ringPivot2.rotation.set(-0.75, 0.46, 0.3);
    const lensRing2 = new THREE.Mesh(
      new THREE.TorusGeometry(2.95, 0.014, 6, 72),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.5,
      ),
    );
    ringPivot2.add(lensRing2);
    evidence.add(ringPivot2);

    const ringPivot3 = new THREE.Group();
    ringPivot3.rotation.set(0.4, -0.5, 0.6);
    const lensRing3 = new THREE.Mesh(
      new THREE.TorusGeometry(3.55, 0.008, 6, 72),
      addBaseOpacity(
        new THREE.MeshBasicMaterial({ color: 0x74e6c4, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false }),
        0.26,
      ),
    );
    ringPivot3.add(lensRing3);
    evidence.add(ringPivot3);

    // -------------------------------------------------------------------------
    // Camera spline
    // -------------------------------------------------------------------------
    const posCurve = new THREE.CatmullRomCurve3(
      CAM_KEYS.map((k) => new THREE.Vector3(...k.pos)),
      false,
      'centripetal',
    );
    const targetCurve = new THREE.CatmullRomCurve3(
      CAM_KEYS.map((k) => new THREE.Vector3(...k.target)),
      false,
      'centripetal',
    );
    const camPos = new THREE.Vector3();
    const camTarget = new THREE.Vector3();
    const camDir = new THREE.Vector3();
    const camRight = new THREE.Vector3();
    const camLook = new THREE.Vector3();

    // -------------------------------------------------------------------------
    // Pointer parallax
    // -------------------------------------------------------------------------
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (event) => {
      if (event.pointerType === 'touch') return;
      pointer.tx = (event.clientX / width - 0.5) * 2;
      pointer.ty = (event.clientY / height - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onReducedChange = (event) => {
      reduced = event.matches;
    };
    if (reducedQuery.addEventListener) reducedQuery.addEventListener('change', onReducedChange);

    // -------------------------------------------------------------------------
    // Resize
    // -------------------------------------------------------------------------
    const onResize = () => {
      width = mount.clientWidth || window.innerWidth;
      height = mount.clientHeight || window.innerHeight;
      renderer.setPixelRatio(pixelRatioFor());
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', onResize);

    // -------------------------------------------------------------------------
    // Animation - Smooth story progression with eased chapter transitions
    // -------------------------------------------------------------------------
    let raf = 0;
    let elapsed = 0;
    let lastTime = performance.now();
    let smoothT = progressRef?.current?.T ?? 0;
    let perfAccum = 0;
    let perfFrames = 0;

  // Easing functions for natural chapter transitions
    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const smoothstep = (a, b, x) => {
      const t = clamp01((x - a) / (b - a));
      return t * t * (3 - 2 * t);
    };
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const easeInOutQuad = (t) => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;

    const updateCamera = (T, t) => {
      const u = clamp01(T / (CAM_KEYS.length - 1));
      posCurve.getPoint(u, camPos);
      targetCurve.getPoint(u, camTarget);

      const fi = u * (CAM_KEYS.length - 1);
      const i0 = Math.min(Math.floor(fi), CAM_KEYS.length - 2);
      const frac = fi - i0;
      const fov = lerp(CAM_KEYS[i0].fov, CAM_KEYS[i0 + 1].fov, frac);
      camera.fov = fov;
      camera.updateProjectionMatrix();

      const motion = reduced ? 0 : 1;
      const bob = Math.sin(t * 0.34) * 0.045 * motion;
      const driftX = Math.sin(t * 0.13) * 0.22 * motion;
      const driftY = Math.cos(t * 0.11) * 0.12 * motion;
      camera.position.set(
        camPos.x + pointer.x * 0.32 * motion + driftX,
        camPos.y - pointer.y * 0.2 * motion + bob + driftY,
        camPos.z + Math.sin(t * 0.17) * 0.18 * motion,
      );

      const desktopShift = width >= 960 ? 0.15 : 0;
      const shift = desktopShift * (1 - smoothstep(4.55, 5.0, T));
      if (shift > 0.0005) {
        camDir.copy(camTarget).sub(camera.position).normalize();
        camRight.crossVectors(camDir, UP).normalize();
        const dist = camera.position.distanceTo(camTarget);
        const halfHeight = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * dist;
        const worldShift = 2 * halfHeight * camera.aspect * shift;
        camLook.copy(camTarget).addScaledVector(camRight, -worldShift);
        camera.lookAt(camLook);
      } else {
        camera.lookAt(camTarget);
      }
    };

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const rawDt = Math.max(0.001, (now - lastTime) / 1000);
      const dt = Math.min(0.05, rawDt);
      lastTime = now;
      elapsed += dt;

      perfAccum += rawDt;
      perfFrames += 1;
      if (perfFrames >= 36) {
        const avg = perfAccum / perfFrames;
        perfAccum = 0;
        perfFrames = 0;
        if (avg > 0.027 && renderScale > 0.55) {
          renderScale = Math.max(0.55, renderScale * 0.8);
          renderer.setPixelRatio(pixelRatioFor());
          renderer.setSize(width, height, false);
        }
      }
      const t = elapsed;
      const motion = reduced ? 0 : 1;

      const targetT = THREE.MathUtils.clamp(progressRef?.current?.T ?? 0, 0, 5);
      smoothT += (targetT - smoothT) * (reduced ? 1 : 1 - Math.exp(-dt * 14));
      const T = smoothT;

      pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-dt * 3));
      pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-dt * 3));

      updateCamera(T, t);

      // ---- generic graph visibility
      const graphReveal = smoothstep(0.18, 0.88, T);
      const graphDim = 1 - 0.68 * smoothstep(2.05, 2.75, T) * (1 - smoothstep(4.55, 5.0, T));
      const graphOpacity = graphReveal * graphDim;
      graph.dotsMaterial.opacity = graphOpacity * 0.95;
      graph.linesMaterial.opacity = graphOpacity * 0.34;
      graph.packetsMaterial.opacity = graphOpacity * 0.95;
      dustMaterial.opacity = 0.42 + 0.16 * smoothstep(1.5, 4.0, T);
      dust.rotation.y += dt * 0.004 * motion;
      if (motion) graph.updatePackets(dt);

      // ---- ribbon
      const amberMix = 0.16 + 0.58 * smoothstep(2.15, 3.15, T);
      [ribbonCore.material, ribbonGlow.material].forEach((mat) => {
        mat.uniforms.uTime.value = t * motion;
        mat.uniforms.uAmber.value = amberMix;
      });

      // ---- Chapter 0: nucleus
      const coreOpacity = 1 - smoothstep(0.36, 0.84, T);
      setGroupOpacity(core, coreOpacity);
      if (core.visible) {
        const s = 0.86 + 0.14 * coreOpacity;
        core.scale.setScalar(s);
        core.rotation.y += dt * 0.18 * motion;
        coreWire1.rotation.y -= dt * 0.07 * motion;
        coreWire1.rotation.x += dt * 0.03 * motion;
        coreWire2.rotation.y += dt * 0.05 * motion;
        coreWire2.rotation.z -= dt * 0.04 * motion;
        coreRing1.rotation.z += dt * 0.12 * motion;
        coreRing2.rotation.z -= dt * 0.09 * motion;
        const breathe = 1 + 0.07 * Math.sin(t * 1.5) * motion;
        coreInner.scale.setScalar(breathe);
        coreGlow.material.opacity = 0.92 * coreOpacity * (0.9 + 0.1 * Math.sin(t * 1.9) * motion);
        orbiters.forEach((o) => {
          const a = o.angle + t * o.speed * motion;
          o.mesh.position.set(
            Math.cos(a) * o.radius,
            o.y + Math.sin(t * 0.7 + o.bob) * 0.22 * motion + Math.sin(a) * o.tilt,
            Math.sin(a) * o.radius * 0.92,
          );
        });
      }

      // ---- Chapter 2: entity cluster
      const clusterAppear = smoothstep(1.18, 1.74, T);
      const clusterPull = smoothstep(2.02, 2.8, T);
      setGroupOpacity(cluster, clusterAppear);
      if (cluster.visible) {
        const orbitRadius = lerp(3.35, 1.85, clusterPull);
        wallets.forEach((w, i) => {
          const angle = w.angle + (1 - clusterPull) * 0.42 + t * lerp(0.15, 0.06, clusterPull) * motion;
          const x = Math.cos(angle) * orbitRadius;
          const z = Math.sin(angle) * orbitRadius;
          const y = Math.sin(t * 0.72 + w.phase) * 0.28 * (1 - clusterPull * 0.6) * (motion ? 1 : 0.4);
          w.group.position.set(x, y, z);
          walletWorld[i].set(x, y, z);
          const pulse = 1 + 0.08 * Math.sin(t * 2.1 + w.phase) * motion;
          w.group.scale.setScalar(pulse);
        });

        // spokes: every wallet bound to the centre
        walletWorld.forEach((p, i) => {
          clusterSpokePos.set([0, 0, 0, p.x, p.y, p.z], i * 6);
          const next = walletWorld[(i + 1) % walletWorld.length];
          clusterRingPos.set([p.x, p.y, p.z, next.x, next.y, next.z], i * 6);
        });
        spokeLines.geometry.attributes.position.needsUpdate = true;
        ringLines.geometry.attributes.position.needsUpdate = true;

        const spokeMat = spokeLines.material;
        const ringMat = ringLines.material;
        spokeMat.opacity = spokeMat.userData.baseOpacity * clusterAppear * clusterPull;
        ringMat.opacity = ringMat.userData.baseOpacity * clusterAppear * smoothstep(2.3, 2.82, T);

        orbitRing.material.opacity = orbitRing.material.userData.baseOpacity * clusterAppear * clusterPull;
        outerRing.material.opacity = outerRing.material.userData.baseOpacity * clusterAppear * (1 - 0.55 * clusterPull);
        orbitRing.rotation.z = 0.14 + t * 0.06 * motion;

        const coreScale = 0.62 + 0.42 * clusterPull + 0.04 * Math.sin(t * 2.4) * motion;
        entityCore.scale.setScalar(coreScale);
        entityWire.rotation.y += dt * 0.35 * motion;
        entityWire.rotation.x += dt * 0.12 * motion;
        entityCore.rotation.y -= dt * 0.1 * motion;
      }

      // ---- Chapter 3: anomaly sculptures
      const anomalyBase = smoothstep(2.35, 2.92, T);
      anomaly.visible = anomalyBase > 0.003;
      if (anomaly.visible) {
        const chainHead = smoothstep(2.55, 3.55, T) * (chainCount + 4) - 2;
        const mixerHead = smoothstep(2.8, 3.78, T) * (mixerCount + 4) - 2;

        chainNodes.forEach((n, i) => {
          const lit = clamp01(chainHead - i);
          const since = Math.max(0, chainHead - i);
          const pulse = since > 0 ? Math.exp(-since * 0.9) * Math.sin(since * 2.5) : 0;
          const shimmer = 1 + 0.07 * Math.sin(t * 2.3 + i * 0.6) * motion;
          const scale = (0.55 + 0.45 * lit + Math.max(0, pulse) * 0.28) * n.baseScale * shimmer;
          n.mesh.scale.setScalar(scale);
          n.mesh.material.opacity = anomalyBase * (0.2 + 0.8 * lit);
          const glowSize = (1.15 + 0.7 * lit + Math.max(0, pulse) * 0.8) * shimmer;
          n.glow.scale.set(glowSize, glowSize, 1);
          n.glow.material.opacity = anomalyBase * (0.07 + 0.82 * lit + Math.max(0, pulse) * 0.28);
          const branchScale = 0.75 + 0.45 * lit;
          n.branch.scale.setScalar(branchScale);
          n.branch.material.opacity = anomalyBase * (0.1 + 0.62 * lit);
        });

        const sourceLit = smoothstep(2.62, 3.0, T);
        mixerSourceMesh.scale.setScalar(0.72 + 0.3 * sourceLit);
        mixerSourceMesh.material.opacity = anomalyBase * (0.25 + 0.75 * sourceLit);
        const sourceGlow = 1.5 + 0.55 * sourceLit + 0.1 * Math.sin(t * 2.6) * motion;
        mixerSourceGlow.scale.set(sourceGlow, sourceGlow, 1);
        mixerSourceGlow.material.opacity = anomalyBase * (0.12 + 0.76 * sourceLit);

        mixerNodes.forEach((n, i) => {
          const lit = clamp01(mixerHead - i);
          const since = Math.max(0, mixerHead - i);
          const pulse = since > 0 ? Math.exp(-since * 1.0) * Math.sin(since * 2.2) : 0;
          const shimmer = 1 + 0.06 * Math.sin(t * 2.1 + i * 0.8) * motion;
          n.mesh.scale.setScalar((0.55 + 0.45 * lit + Math.max(0, pulse) * 0.22) * shimmer);
          n.mesh.material.opacity = anomalyBase * (0.14 + 0.8 * lit);
          const gs = (0.7 + 0.34 * lit + Math.max(0, pulse) * 0.3) * shimmer;
          n.glow.scale.set(gs, gs, 1);
          n.glow.material.opacity = anomalyBase * (0.05 + 0.62 * lit + Math.max(0, pulse) * 0.2);
        });

        anomalyEdges.material.opacity = anomalyBase * (0.25 + 0.34 * smoothstep(2.6, 3.5, T));

        const whaleAppear = smoothstep(3.05, 3.55, T);
        const whaleScale = 0.55 + 0.45 * whaleAppear + 0.045 * Math.sin(t * 1.7) * motion;
        whale.scale.setScalar(Math.max(0.001, whaleScale));
        whale.visible = whaleAppear > 0.003;
        whaleMesh.material.opacity = whaleAppear * 0.95;
        whaleWire.material.opacity = whaleAppear * 0.68;
        whaleGlow.material.opacity = whaleAppear * (0.72 + 0.14 * Math.sin(t * 2.0) * motion);
        whaleRing.material.opacity = whaleAppear * 0.55;
        whaleRing.rotation.z += dt * 0.45 * motion;
        whaleWire.rotation.y += dt * 0.28 * motion;
        whaleMesh.rotation.y -= dt * 0.2 * motion;
      }

      // ---- Chapter 4: evidence lens
      const evidenceAppear = smoothstep(3.46, 4.05, T);
      setGroupOpacity(evidence, evidenceAppear);
      if (evidence.visible) {
        const pulse = 1 + 0.035 * Math.sin(t * 2.1) * motion;
        evidence.scale.setScalar(0.72 + 0.28 * evidenceAppear);
        ringPivot1.rotation.z += dt * 0.16 * motion;
        ringPivot2.rotation.z -= dt * 0.1 * motion;
        ringPivot3.rotation.z += dt * 0.06 * motion;
        scanArc.rotation.z = t * 0.75 * motion;
        scanArc.material.opacity = scanArc.material.userData.baseOpacity * evidenceAppear * (0.8 + 0.2 * Math.sin(t * 2.8) * motion);
        lensCore.scale.setScalar(pulse);
        lensWire.rotation.y += dt * 0.24 * motion;
        lensWire.rotation.x += dt * 0.08 * motion;
        const glowSize = 5.2 * (0.94 + 0.06 * Math.sin(t * 1.8) * motion);
        lensGlow.scale.set(glowSize, glowSize, 1);
      }

      renderer.render(scene, camera);
    };

    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      if (reducedQuery.removeEventListener) reducedQuery.removeEventListener('change', onReducedChange);

      const geometries = new Set();
      const materials = new Set();
      const textures = new Set();
      scene.traverse((obj) => {
        if (obj.geometry) geometries.add(obj.geometry);
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((mat) => {
            materials.add(mat);
            if (mat.map) textures.add(mat.map);
            if (mat.uniforms) {
              Object.values(mat.uniforms).forEach((u) => {
                if (u && u.value && u.value.isTexture) textures.add(u.value);
              });
            }
          });
        }
      });
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((tex) => tex.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [progressRef]);

  return <div className="scene-canvas-mount" ref={mountRef} aria-hidden="true" />;
}
