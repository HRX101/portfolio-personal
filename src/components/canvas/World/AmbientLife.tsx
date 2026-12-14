import { useEffect, useMemo, useRef } from 'react';
import { useFrame, invalidate } from '@react-three/fiber';
import * as THREE from 'three';
import { COLORS, WORLD_SEED } from '../../../config/scene';
import { roadCenterZAtX, roadHeightAtX } from '../../../lib/track';
import { useReducedMotion } from '../../../hooks/useReducedMotion';

interface AmbientLifeProps {
  enabled: boolean;
  fps: number;
  scale: number; // 0..1 density
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const _obj = new THREE.Object3D();
const _color = new THREE.Color();
const _winOn = new THREE.Color('#ffe7a8');
const _winOff = new THREE.Color('#1a2038');
const _beaconA = new THREE.Color('#ff6a6a');
const _beaconB = new THREE.Color('#7ff6ff');

type Tower = { x: number; y: number; z: number; sx: number; sy: number; sz: number; phase: number };
type Mover = { base: number; span: number; y: number; z: number; speed: number; phase: number; scale: number; kind: number };
type Firefly = { x: number; y: number; z: number; phase: number; speed: number; amp: number; scale: number };

// Module-scope shared assets (built once, reused/cached across mounts).
let shared: {
  towerGeo: THREE.BoxGeometry; towerMat: THREE.MeshStandardMaterial;
  beaconGeo: THREE.SphereGeometry; beaconMat: THREE.MeshBasicMaterial;
  winGeo: THREE.PlaneGeometry; winMat: THREE.MeshBasicMaterial;
  droneGeo: THREE.SphereGeometry; droneMat: THREE.MeshStandardMaterial;
  trafficGeo: THREE.BoxGeometry; trafficMat: THREE.MeshBasicMaterial;
  starGeo: THREE.BoxGeometry; starMat: THREE.MeshBasicMaterial;
  trainGeo: THREE.BoxGeometry; trainMat: THREE.MeshStandardMaterial;
  fireflyGeo: THREE.SphereGeometry; fireflyMat: THREE.MeshBasicMaterial;
  birdGeo: THREE.ConeGeometry; birdMat: THREE.MeshStandardMaterial;
} | null = null;

const dataCache = new Map<string, { towers: Tower[]; drones: Mover[]; traffic: Mover[]; shooting: Mover[]; fireflies: Firefly[]; birds: Mover[] }>();

function getShared() {
  if (shared) return shared;
  shared = {
    towerGeo: new THREE.BoxGeometry(1, 1, 1),
    towerMat: new THREE.MeshStandardMaterial({ color: '#0f1426', roughness: 0.85, metalness: 0.18 }),
    beaconGeo: new THREE.SphereGeometry(0.35, 10, 10),
    beaconMat: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 }),
    winGeo: new THREE.PlaneGeometry(0.45, 0.55),
    winMat: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    droneGeo: new THREE.SphereGeometry(0.42, 12, 12),
    droneMat: new THREE.MeshStandardMaterial({ color: '#9befff', emissive: '#3ad7ff', emissiveIntensity: 1.8, roughness: 0.2, metalness: 0.15 }),
    trafficGeo: new THREE.BoxGeometry(2.4, 0.14, 0.5),
    trafficMat: new THREE.MeshBasicMaterial({ color: '#ffd38a', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
    starGeo: new THREE.BoxGeometry(3.6, 0.06, 0.06),
    starMat: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    trainGeo: new THREE.BoxGeometry(3.4, 1.0, 1.5),
    trainMat: new THREE.MeshStandardMaterial({ color: '#1e2438', emissive: '#f7d58a', emissiveIntensity: 0.45, roughness: 0.55, metalness: 0.1 }),
    fireflyGeo: new THREE.SphereGeometry(0.16, 8, 8),
    fireflyMat: new THREE.MeshBasicMaterial({ color: '#b9fff2', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    birdGeo: new THREE.ConeGeometry(0.28, 0.9, 3),
    birdMat: new THREE.MeshStandardMaterial({ color: '#1a1f33', roughness: 0.9, metalness: 0.05, flatShading: true }),
  };
  return shared;
}

/**
 * Animated city/sky life: towers with blinking beacons and changing windows,
 * drones/traffic streaks, shooting stars, and a slow horizon train.
 * Mounted only when quality allows; ticks at ~fps via throttled invalidate.
 */
export function AmbientLife({ enabled, fps, scale }: AmbientLifeProps) {
  const reducedMotion = useReducedMotion();
  const beaconRef = useRef<THREE.InstancedMesh>(null);
  const windowRef = useRef<THREE.InstancedMesh>(null);
  const droneRef = useRef<THREE.InstancedMesh>(null);
  const trafficRef = useRef<THREE.InstancedMesh>(null);
  const starRef = useRef<THREE.InstancedMesh>(null);
  const trainRef = useRef<THREE.InstancedMesh>(null);
  const fireflyRef = useRef<THREE.InstancedMesh>(null);
  const birdRef = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<THREE.Group>(null);
  const searchRef = useRef<THREE.Group>(null);

  const assets = useMemo(() => getShared(), []);
  const counts = useMemo(() => {
    const s = Math.max(0, Math.min(1, scale));
    return {
      towers: Math.max(6, Math.round(18 * s)),
      windowsPerTower: 10,
      drones: Math.max(4, Math.round(10 * s)),
      traffic: Math.max(6, Math.round(16 * s)),
      shooting: Math.max(2, Math.round(4 * s)),
      trainCars: Math.max(5, Math.round(10 * s)),
      fireflies: Math.max(8, Math.round(24 * s)),
      birds: Math.max(4, Math.round(9 * s)),
    };
  }, [scale]);

  const data = useMemo(() => {
    const key = `${counts.towers}|${counts.drones}|${counts.traffic}|${counts.shooting}|${counts.fireflies}|${counts.birds}`;
    const cached = dataCache.get(key);
    if (cached) return cached;
    const rand = mulberry32(WORLD_SEED + 91);
    const towers: Tower[] = [];
    for (let i = 0; i < counts.towers; i++) {
      const t = i / counts.towers;
      const x = -80 + t * 740 + (rand() - 0.5) * 30;
      const roadZ = roadCenterZAtX(x);
      const side = i % 2 === 0 ? 1 : -1;
      const z = roadZ + side * (70 + rand() * 120);
      const sx = 3 + rand() * 4;
      const sz = 3 + rand() * 4;
      const sy = 18 + rand() * 45;
      const y = roadHeightAtX(x) + sy / 2 - 1;
      towers.push({ x, y, z, sx, sy, sz, phase: rand() * Math.PI * 2 });
    }
    const drones: Mover[] = [];
    for (let i = 0; i < counts.drones; i++) {
      drones.push({ base: -60 + rand() * 680, span: 40 + rand() * 60, y: 18 + rand() * 28, z: (i % 2 === 0 ? 1 : -1) * (35 + rand() * 45), speed: 0.06 + rand() * 0.08, phase: rand() * Math.PI * 2, scale: 0.8 + rand() * 0.6, kind: i % 3 });
    }
    const traffic: Mover[] = [];
    for (let i = 0; i < counts.traffic; i++) {
      traffic.push({ base: -100 + rand() * 820, span: 820, y: roadHeightAtX(200) + 0.35 + rand() * 0.2, z: (i % 2 === 0 ? -1 : 1) * (22 + rand() * 18), speed: (i % 2 === 0 ? 1 : -1) * (7 + rand() * 10), phase: rand() * 10, scale: 0.9 + rand() * 0.9, kind: i % 2 });
    }
    const shooting: Mover[] = [];
    for (let i = 0; i < counts.shooting; i++) {
      shooting.push({ base: rand() * 600, span: 260, y: 55 + rand() * 35, z: -120 + rand() * 240, speed: 35 + rand() * 25, phase: rand() * 20, scale: 1.5 + rand() * 1.5, kind: 0 });
    }
    const fireflies: Firefly[] = [];
    for (let i = 0; i < counts.fireflies; i++) {
      const x = -40 + rand() * 700;
      fireflies.push({ x, y: roadHeightAtX(x) + 1.2 + rand() * 3.5, z: roadCenterZAtX(x) + (rand() - 0.5) * 36, phase: rand() * Math.PI * 2, speed: 0.25 + rand() * 0.45, amp: 0.5 + rand() * 1.2, scale: 0.6 + rand() * 0.8 });
    }
    const birds: Mover[] = [];
    for (let i = 0; i < counts.birds; i++) {
      birds.push({ base: -80 + rand() * 760, span: 220 + rand() * 180, y: 28 + rand() * 20, z: (i % 2 === 0 ? -1 : 1) * (55 + rand() * 80), speed: 6 + rand() * 5, phase: rand() * Math.PI * 2, scale: 0.8 + rand() * 0.6, kind: i % 2 });
    }
    const built = { towers, drones, traffic, shooting, fireflies, birds };
    dataCache.set(key, built);
    return built;
  }, [counts]);

  const windowColors = useMemo(
    () => new Float32Array(data.towers.length * counts.windowsPerTower * 3),
    [data.towers.length, counts.windowsPerTower],
  );
  const fireflyColors = useMemo(() => new Float32Array(data.fireflies.length * 3), [data.fireflies.length]);

  // Init static transforms/colors
  useEffect(() => {
    const b = beaconRef.current;
    const w = windowRef.current;
    if (b) {
      data.towers.forEach((t, i) => {
        _obj.position.set(t.x, t.y + t.sy / 2 + 0.4, t.z);
        _obj.rotation.set(0, 0, 0);
        _obj.scale.set(1, 1, 1);
        _obj.updateMatrix();
        b.setMatrixAt(i, _obj.matrix);
        b.setColorAt(i, i % 2 === 0 ? _beaconA : _beaconB);
      });
      b.instanceMatrix.needsUpdate = true;
      if (b.instanceColor) b.instanceColor.needsUpdate = true;
    }
    if (w) {
      let idx = 0;
      for (let ti = 0; ti < data.towers.length; ti++) {
        const t = data.towers[ti]!;
        for (let k = 0; k < counts.windowsPerTower; k++) {
          const row = Math.floor(k / 2);
          const col = k % 2 === 0 ? -1 : 1;
          _obj.position.set(t.x + col * t.sx * 0.18, t.y - t.sy * 0.25 + row * (t.sy * 0.12), t.z + (t.sz / 2 + 0.03) * (ti % 2 === 0 ? 1 : -1));
          _obj.rotation.set(0, ti % 2 === 0 ? 0 : Math.PI, 0);
          _obj.scale.set(1, 1, 1);
          _obj.updateMatrix();
          w.setMatrixAt(idx, _obj.matrix);
          w.setColorAt(idx, _winOff);
          idx++;
        }
      }
      w.instanceMatrix.needsUpdate = true;
      if (w.instanceColor) w.instanceColor.needsUpdate = true;
    }
  }, [data, counts.windowsPerTower]);

  // Init fireflies
  useEffect(() => {
    const ff = fireflyRef.current;
    if (!ff) return;
    for (let i = 0; i < data.fireflies.length; i++) {
      const f = data.fireflies[i]!;
      _obj.position.set(f.x, f.y, f.z);
      _obj.scale.setScalar(f.scale);
      _obj.updateMatrix();
      ff.setMatrixAt(i, _obj.matrix);
      ff.setColorAt(i, new THREE.Color('#9ffff0'));
    }
    ff.instanceMatrix.needsUpdate = true;
    if (ff.instanceColor) ff.instanceColor.needsUpdate = true;
  }, [data]);

  // Demand-mode pump: invalidate at ~fps while enabled and visible.
  useEffect(() => {
    if (!enabled || fps <= 0) return;
    let raf = 0;
    let last = performance.now();
    const interval = 1000 / fps;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      if (now - last >= interval) {
        last = now;
        invalidate();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled, fps]);

  const lastT = useRef(0);
  useFrame(({ clock }) => {
    if (!enabled) return;
    const t = clock.elapsedTime;
    if (fps > 0 && t - lastT.current < 1 / fps - 0.002) return;
    lastT.current = t;

    // Beacons: smooth pulse (no hard robotic blink)
    const b = beaconRef.current;
    if (b) {
      for (let i = 0; i < data.towers.length; i++) {
        const tower = data.towers[i]!;
        const pulse = smooth(-0.2, 0.6, Math.sin(t * 1.6 + tower.phase));
        _obj.position.set(tower.x, tower.y + tower.sy / 2 + 0.4, tower.z);
        const s = 0.25 + pulse * 0.9;
        _obj.scale.set(s, s, s);
        _obj.rotation.set(0, 0, 0);
        _obj.updateMatrix();
        b.setMatrixAt(i, _obj.matrix);
        _color.copy(i % 2 === 0 ? _beaconA : _beaconB).multiplyScalar(0.4 + pulse * 0.8);
        b.setColorAt(i, _color);
      }
      b.instanceMatrix.needsUpdate = true;
      if (b.instanceColor) b.instanceColor.needsUpdate = true;
    }

    // Windows: smooth fade/variation
    const w = windowRef.current;
    if (w) {
      let idx = 0;
      for (let ti = 0; ti < data.towers.length; ti++) {
        const tower = data.towers[ti]!;
        for (let k = 0; k < counts.windowsPerTower; k++) {
          const n = Math.sin(t * 0.35 + tower.phase + k * 1.3 + ti * 0.25) * 0.5 + 0.5;
          const on = smooth(0.25, 0.75, n);
          _color.copy(_winOff).lerp(_winOn, 0.15 + on * 0.85);
          w.setColorAt(idx, _color);
          idx++;
        }
      }
      if (w.instanceColor) w.instanceColor.needsUpdate = true;
    }

    // Rotating ring / searchlight: smooth motion
    if (ringRef.current) {
      ringRef.current.rotation.y = t * 0.35;
      ringRef.current.position.y = 22 + Math.sin(t * 0.5) * 1.2;
    }
    if (searchRef.current) {
      searchRef.current.rotation.y = Math.sin(t * 0.22) * 1.1;
      searchRef.current.rotation.z = -0.6 + Math.sin(t * 0.35) * 0.12;
    }

    // Drones: smooth hover/orbit (no hard spin)
    const d = droneRef.current;
    if (d) {
      for (let i = 0; i < data.drones.length; i++) {
        const m = data.drones[i]!;
        const p = t * m.speed + m.phase;
        const x = m.base + Math.sin(p) * m.span;
        const y = m.y + Math.sin(t * 0.9 + m.phase) * 1.4;
        const z = m.z + Math.cos(p * 0.7) * 4;
        _obj.position.set(x, y, z);
        _obj.rotation.set(0, Math.sin(p) * 0.4, Math.cos(p) * 0.15);
        const s = m.scale * (1 + Math.sin(t * 1.2 + m.phase) * 0.05);
        _obj.scale.set(s, s * 0.55, s);
        _obj.updateMatrix();
        d.setMatrixAt(i, _obj.matrix);
      }
      d.instanceMatrix.needsUpdate = true;
    }

    // Distant traffic streaks (smooth glide)
    const tr = trafficRef.current;
    if (tr) {
      for (let i = 0; i < data.traffic.length; i++) {
        const m = data.traffic[i]!;
        let x = m.base + ((t * m.speed) % m.span);
        if (m.speed > 0 && x > m.base + m.span) x -= m.span;
        if (m.speed < 0 && x < m.base) x += m.span;
        if (x < -120) x += m.span;
        if (x > 700) x -= m.span;
        _obj.position.set(x, roadHeightAtX(x) + 0.35, m.z);
        _obj.rotation.set(0, m.speed > 0 ? 0 : Math.PI, 0);
        _obj.scale.set(m.scale * 2.4, 1, 1);
        _obj.updateMatrix();
        tr.setMatrixAt(i, _obj.matrix);
      }
      tr.instanceMatrix.needsUpdate = true;
    }

    // Shooting stars (occasional, eased)
    const sRef = starRef.current;
    if (sRef) {
      for (let i = 0; i < data.shooting.length; i++) {
        const m = data.shooting[i]!;
        const cycle = (t * 0.22 + m.phase) % 14;
        const active = cycle < 1.4;
        const p = active ? cycle / 1.4 : 0;
        const e = p * p * (3 - 2 * p);
        _obj.position.set(m.base + e * m.span, m.y - e * 10, m.z);
        _obj.rotation.set(0, 0, -0.35);
        const fade = active ? Math.sin(p * Math.PI) : 0;
        _obj.scale.set(m.scale * fade, fade, fade);
        _obj.updateMatrix();
        sRef.setMatrixAt(i, _obj.matrix);
      }
      sRef.instanceMatrix.needsUpdate = true;
    }

    // Slow train on horizon
    const train = trainRef.current;
    if (train) {
      const z = -210;
      const baseX = ((t * 5) % 900) - 120;
      for (let i = 0; i < counts.trainCars; i++) {
        _obj.position.set(baseX - i * 3.6, roadHeightAtX(200) + 2.2, z);
        _obj.rotation.set(0, 0, 0);
        _obj.scale.set(1, 1, 1);
        _obj.updateMatrix();
        train.setMatrixAt(i, _obj.matrix);
      }
      train.instanceMatrix.needsUpdate = true;
    }

    // Fireflies near the road: gentle drift and pulse.
    const ff = fireflyRef.current;
    if (ff) {
      for (let i = 0; i < data.fireflies.length; i++) {
        const f = data.fireflies[i]!;
        const p = t * f.speed + f.phase;
        const bob = Math.sin(p * 1.7) * f.amp;
        const drift = Math.cos(p * 0.9) * f.amp * 0.8;
        _obj.position.set(f.x + drift, f.y + bob * 0.35, f.z + Math.sin(p) * f.amp);
        const pulse = reducedMotion ? 0.7 : 0.45 + (Math.sin(p * 2.2) * 0.5 + 0.5) * 0.75;
        const s = f.scale * pulse;
        _obj.scale.set(s, s, s);
        _obj.rotation.set(0, 0, 0);
        _obj.updateMatrix();
        ff.setMatrixAt(i, _obj.matrix);
        _color.setRGB(0.55 * pulse, 1 * pulse, 0.85 * pulse);
        ff.setColorAt(i, _color);
      }
      ff.instanceMatrix.needsUpdate = true;
      if (ff.instanceColor) ff.instanceColor.needsUpdate = true;
    }

    // Birds: slow gliding arcs in the distance.
    const birds = birdRef.current;
    if (birds) {
      for (let i = 0; i < data.birds.length; i++) {
        const m = data.birds[i]!;
        const p = t * (m.speed * 0.08) + m.phase;
        const x = m.base + ((p * 18) % (m.span + 120)) - 60;
        const y = m.y + Math.sin(p * 1.2) * 1.8;
        const z = m.z + Math.cos(p * 0.6) * 10;
        _obj.position.set(x, y, z);
        _obj.rotation.set(Math.PI / 2, 0, Math.sin(p * 1.2) * 0.25);
        const flap = reducedMotion ? 1 : 1 + Math.sin(t * 4.5 + m.phase) * 0.08;
        _obj.scale.set(m.scale * 1.2 * flap, m.scale * 0.35, m.scale);
        _obj.updateMatrix();
        birds.setMatrixAt(i, _obj.matrix);
      }
      birds.instanceMatrix.needsUpdate = true;
    }
  });

  if (!enabled) return null;

  const towerBodies = data.towers;
  const A = assets;
  return (
    <group name="ambient-life">
      <group>
        {towerBodies.map((t, i) => (
          <mesh key={i} position={[t.x, t.y, t.z]} geometry={A.towerGeo} material={A.towerMat} scale={[t.sx, t.sy, t.sz]} />
        ))}
      </group>
      <instancedMesh ref={beaconRef} args={[A.beaconGeo, A.beaconMat, data.towers.length]} frustumCulled={false} />
      <instancedMesh ref={windowRef} args={[A.winGeo, A.winMat, data.towers.length * counts.windowsPerTower]} frustumCulled={false}>
        <instancedBufferAttribute attach="instanceColor" args={[windowColors, 3]} />
      </instancedMesh>
      <group position={[420, 22, -120]}>
        <group ref={ringRef}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[6, 0.18, 8, 48]} />
            <meshBasicMaterial color={COLORS.accent} transparent opacity={0.7} />
          </mesh>
        </group>
        <group ref={searchRef} position={[0, 2, 0]}>
          <mesh position={[0, 0, 8]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[2.2, 16, 16, 1, true]} />
            <meshBasicMaterial color="#9fd8ff" transparent opacity={0.08} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        </group>
      </group>
      <instancedMesh ref={droneRef} args={[A.droneGeo, A.droneMat, data.drones.length]} frustumCulled={false} />
      <instancedMesh ref={trafficRef} args={[A.trafficGeo, A.trafficMat, data.traffic.length]} frustumCulled={false} />
      <instancedMesh ref={starRef} args={[A.starGeo, A.starMat, data.shooting.length]} frustumCulled={false} />
      <instancedMesh ref={trainRef} args={[A.trainGeo, A.trainMat, counts.trainCars]} frustumCulled={false} />
      <instancedMesh ref={fireflyRef} args={[A.fireflyGeo, A.fireflyMat, data.fireflies.length]} frustumCulled={false}>
        <instancedBufferAttribute attach="instanceColor" args={[fireflyColors, 3]} />
      </instancedMesh>
      <instancedMesh ref={birdRef} args={[A.birdGeo, A.birdMat, data.birds.length]} frustumCulled={false} />
    </group>
  );
}