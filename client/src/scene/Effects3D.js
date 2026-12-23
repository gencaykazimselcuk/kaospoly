// 3D Chaos & Celebration Visual Effects for KaosPoly
import * as THREE from 'three';

const CONFETTI_COLORS = [0xf43f5e, 0x38bdf8, 0x22c55e, 0xfacc15, 0xc084fc, 0xfb923c, 0x14b8a6];

function toVec3(pos) {
  if (!pos) return new THREE.Vector3(0, 0.55, 0);
  if (pos.isVector3) return pos.clone();
  return new THREE.Vector3(pos.x || 0, pos.y ?? 0.55, pos.z || 0);
}

export class Effects3D {
  constructor({ onShake } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'Effects3D';
    this._onShake = typeof onShake === 'function' ? onShake : () => {};
    this._active = [];

    // Shared reusable lightweight geometries
    this._geoCoin = new THREE.CylinderGeometry(0.14, 0.14, 0.04, 12);
    this._geoCoin.rotateX(Math.PI / 2);
    this._geoSpark = new THREE.OctahedronGeometry(0.08, 0);
    this._geoDebris = new THREE.DodecahedronGeometry(0.14, 0);
    this._geoPuff = new THREE.SphereGeometry(0.28, 10, 10);
    this._geoConfetti = new THREE.PlaneGeometry(0.16, 0.09);
    this._geoRing = new THREE.RingGeometry(0.25, 0.42, 32);
    this._geoRing.rotateX(-Math.PI / 2);

    this._matGold = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#d97706',
      emissiveIntensity: 0.35,
      metalness: 0.88,
      roughness: 0.18,
    });
  }

  _addEffect(effect) {
    this.group.add(effect.root);
    this._active.push(effect);
  }

  // 1. UFO Tractor Beam
  playUfoBeam(pos) {
    const p = toVec3(pos);
    const root = new THREE.Group();
    root.position.set(p.x, 0, p.z);

    // Saucer group
    const saucer = new THREE.Group();
    saucer.position.set(0, 8.5, 0);

    const discMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      metalness: 0.8,
      roughness: 0.2,
      emissive: '#0284c7',
      emissiveIntensity: 0.4,
    });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.05, 0.26, 20), discMat);
    saucer.add(disc);

    const underDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.38, 0.16, 20), discMat);
    underDisc.position.y = -0.18;
    saucer.add(underDisc);

    const domeMat = new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#38bdf8',
      emissiveIntensity: 0.7,
      roughness: 0.1,
      metalness: 0.2,
      transparent: true,
      opacity: 0.85,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), domeMat);
    dome.position.y = 0.08;
    saucer.add(dome);

    // Rim lights
    const rimLightMat = new THREE.MeshBasicMaterial({ color: '#67e8f9' });
    const rimBulbGeo = new THREE.SphereGeometry(0.07, 8, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bulb = new THREE.Mesh(rimBulbGeo, rimLightMat);
      bulb.position.set(Math.cos(a) * 0.96, -0.05, Math.sin(a) * 0.96);
      saucer.add(bulb);
    }
    root.add(saucer);

    // Glowing translucent tractor beam cone
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.15, 4.1, 24, 1, true), beamMat);
    beam.position.set(0, 2.55, 0);
    root.add(beam);

    // Rising sparkles
    const sparkMat = new THREE.MeshBasicMaterial({
      color: '#a5f3fc',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    const sparks = [];
    for (let i = 0; i < 22; i++) {
      const s = new THREE.Mesh(this._geoSpark, sparkMat);
      const ang = Math.random() * Math.PI * 2;
      const rad = 0.15 + Math.random() * 0.82;
      s.position.set(Math.cos(ang) * rad, 0.6 + Math.random() * 1.4, Math.sin(ang) * rad);
      s.userData = { ang, rad, speed: 1.8 + Math.random() * 2.2, spin: 3 + Math.random() * 3 };
      root.add(s);
      sparks.push(s);
    }

    const duration = 2.0;
    this._addEffect({
      root,
      elapsed: 0,
      duration,
      disposables: [
        disc.geometry, underDisc.geometry, dome.geometry, rimBulbGeo, beam.geometry,
        discMat, domeMat, rimLightMat, beamMat, sparkMat,
      ],
      update(dt, t) {
        saucer.rotation.y += dt * 4.5;
        if (t < 0.22) {
          const u = t / 0.22;
          const ease = 1 - Math.pow(1 - u, 3);
          saucer.position.y = THREE.MathUtils.lerp(9.0, 4.55, ease);
          beamMat.opacity = 0;
        } else if (t < 0.78) {
          const u = (t - 0.22) / 0.56;
          saucer.position.y = 4.55 + Math.sin(u * Math.PI * 4) * 0.12;
          beamMat.opacity = Math.sin(u * Math.PI) * 0.42;
          const pulseScale = 0.92 + Math.sin(u * Math.PI * 6) * 0.1;
          beam.scale.set(pulseScale, 1, pulseScale);
        } else {
          const u = (t - 0.78) / 0.22;
          saucer.position.y = THREE.MathUtils.lerp(4.55, 11.5, u * u);
          beamMat.opacity = Math.max(0, (1 - u) * 0.25);
        }

        for (const s of sparks) {
          s.userData.ang += dt * s.userData.spin;
          s.position.y += dt * s.userData.speed;
          if (s.position.y > 4.4) s.position.y = 0.6;
          const shrink = Math.max(0.2, 1 - (s.position.y - 0.6) / 4.2);
          s.position.x = Math.cos(s.userData.ang) * s.userData.rad * shrink;
          s.position.z = Math.sin(s.userData.ang) * s.userData.rad * shrink;
          s.rotation.y += dt * 5;
        }
        sparkMat.opacity = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 0.9;
      },
    });
  }

  // 2. Gold Coin Rain
  playGoldRain(pos) {
    const p = toVec3(pos);
    const root = new THREE.Group();
    root.position.set(p.x, 0, p.z);

    const coins = [];
    const floorY = Math.max(0.54, p.y);
    for (let i = 0; i < 30; i++) {
      const c = new THREE.Mesh(this._geoCoin, this._matGold);
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 2.1;
      c.position.set((Math.random() - 0.5) * 0.4, floorY + 0.5 + Math.random() * 1.4, (Math.random() - 0.5) * 0.4);
      c.userData = {
        vx: Math.cos(ang) * spd,
        vy: 3.4 + Math.random() * 3.8,
        vz: Math.sin(ang) * spd,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
      };
      c.castShadow = true;
      root.add(c);
      coins.push(c);
    }

    this._addEffect({
      root,
      elapsed: 0,
      duration: 1.9,
      disposables: [],
      update(dt, t) {
        const scale = t > 0.72 ? Math.max(0.01, 1 - (t - 0.72) / 0.28) : 1;
        for (const c of coins) {
          c.userData.vy -= 14.5 * dt;
          c.position.x += c.userData.vx * dt;
          c.position.y += c.userData.vy * dt;
          c.position.z += c.userData.vz * dt;
          if (c.position.y < floorY) {
            c.position.y = floorY;
            c.userData.vy = Math.abs(c.userData.vy) * 0.44;
            c.userData.vx *= 0.78;
            c.userData.vz *= 0.78;
          }
          c.rotation.x += c.userData.rx * dt;
          c.rotation.y += c.userData.ry * dt;
          c.scale.setScalar(scale);
        }
      },
    });
  }

  // 3. Demolition Debris + Dust Puff + Camera Shake
  playDemolition(pos) {
    const p = toVec3(pos);
    this._onShake(0.42, 0.55);

    const root = new THREE.Group();
    root.position.set(p.x, 0, p.z);

    const brickMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.85 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.9 });
    const dustMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 1,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    const floorY = Math.max(0.55, p.y);
    const chunks = [];
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Mesh(this._geoDebris, i % 2 === 0 ? brickMat : concreteMat);
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 2.8;
      const s = 0.55 + Math.random() * 0.85;
      m.scale.setScalar(s);
      m.position.set((Math.random() - 0.5) * 0.5, floorY + 0.35 + Math.random() * 0.7, (Math.random() - 0.5) * 0.5);
      m.userData = {
        vx: Math.cos(ang) * spd,
        vy: 3.2 + Math.random() * 4.0,
        vz: Math.sin(ang) * spd,
        rx: (Math.random() - 0.5) * 12,
        rz: (Math.random() - 0.5) * 12,
        baseScale: s,
      };
      root.add(m);
      chunks.push(m);
    }

    const puffs = [];
    for (let i = 0; i < 10; i++) {
      const puff = new THREE.Mesh(this._geoPuff, dustMat);
      const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
      puff.position.set(Math.cos(ang) * 0.25, floorY + 0.2, Math.sin(ang) * 0.25);
      puff.userData = {
        vx: Math.cos(ang) * (0.9 + Math.random() * 0.8),
        vy: 0.9 + Math.random() * 0.9,
        vz: Math.sin(ang) * (0.9 + Math.random() * 0.8),
      };
      root.add(puff);
      puffs.push(puff);
    }

    this._addEffect({
      root,
      elapsed: 0,
      duration: 1.55,
      disposables: [brickMat, concreteMat, dustMat],
      update(dt, t) {
        const fadeScale = t > 0.7 ? Math.max(0.01, 1 - (t - 0.7) / 0.3) : 1;
        for (const m of chunks) {
          m.userData.vy -= 15.5 * dt;
          m.position.x += m.userData.vx * dt;
          m.position.y += m.userData.vy * dt;
          m.position.z += m.userData.vz * dt;
          if (m.position.y < floorY) {
            m.position.y = floorY;
            m.userData.vy = Math.abs(m.userData.vy) * 0.35;
            m.userData.vx *= 0.72;
            m.userData.vz *= 0.72;
          }
          m.rotation.x += m.userData.rx * dt;
          m.rotation.z += m.userData.rz * dt;
          m.scale.setScalar(m.userData.baseScale * fadeScale);
        }

        dustMat.opacity = Math.max(0, (1 - t) * 0.7);
        for (const pf of puffs) {
          pf.position.x += pf.userData.vx * dt;
          pf.position.y += pf.userData.vy * dt;
          pf.position.z += pf.userData.vz * dt;
          const grow = 0.8 + t * 2.6;
          pf.scale.setScalar(grow);
        }
      },
    });
  }

  // 4. Board-wide Earthquake
  playEarthquake() {
    this._onShake(0.65, 1.35);

    const root = new THREE.Group();
    const rings = [];
    const mats = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i === 0 ? '#f59e0b' : '#cbd5e1',
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(this._geoRing, mat);
      ring.position.set(0, 0.56 + i * 0.02, 0);
      ring.userData = { delay: i * 0.22 };
      root.add(ring);
      rings.push(ring);
      mats.push(mat);
    }

    this._addEffect({
      root,
      elapsed: 0,
      duration: 1.5,
      disposables: mats,
      update(dt, t, elapsed) {
        rings.forEach((ring, i) => {
          const local = (elapsed - ring.userData.delay) / 1.05;
          if (local < 0 || local > 1) {
            ring.visible = false;
            return;
          }
          ring.visible = true;
          const s = 1 + local * 26;
          ring.scale.set(s, 1, s);
          mats[i].opacity = Math.max(0, (1 - local) * 0.65);
        });
      },
    });
  }

  // 5. Confetti Burst
  playConfetti(pos) {
    const p = toVec3(pos);
    const root = new THREE.Group();
    root.position.set(p.x, 0, p.z);

    const mats = CONFETTI_COLORS.map((hex) => new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 0.25,
      roughness: 0.4,
      side: THREE.DoubleSide,
    }));

    const pieces = [];
    const floorY = Math.max(0.54, p.y);
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(this._geoConfetti, mats[i % mats.length]);
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 2.4;
      m.position.set(0, floorY + 0.5, 0);
      m.userData = {
        vx: Math.cos(ang) * spd,
        vy: 3.6 + Math.random() * 3.4,
        vz: Math.sin(ang) * spd,
        swayPhase: Math.random() * Math.PI * 2,
        rx: (Math.random() - 0.5) * 10,
        ry: (Math.random() - 0.5) * 10,
        rz: (Math.random() - 0.5) * 10,
      };
      root.add(m);
      pieces.push(m);
    }

    this._addEffect({
      root,
      elapsed: 0,
      duration: 2.2,
      disposables: mats,
      update(dt, t, elapsed) {
        const scale = t > 0.75 ? Math.max(0.01, 1 - (t - 0.75) / 0.25) : 1;
        for (const m of pieces) {
          m.userData.vy = Math.max(-2.2, m.userData.vy - 6.8 * dt);
          m.userData.vx *= 1 - dt * 0.9;
          m.userData.vz *= 1 - dt * 0.9;
          m.position.x += (m.userData.vx + Math.sin(elapsed * 6 + m.userData.swayPhase) * 0.6) * dt;
          m.position.y = Math.max(floorY, m.position.y + m.userData.vy * dt);
          m.position.z += (m.userData.vz + Math.cos(elapsed * 5 + m.userData.swayPhase) * 0.6) * dt;
          m.rotation.x += m.userData.rx * dt;
          m.rotation.y += m.userData.ry * dt;
          m.rotation.z += m.userData.rz * dt;
          m.scale.setScalar(scale);
        }
      },
    });
  }

  // 6. Giant Red Seal Stamp Slam
  playSealStamp(pos) {
    const p = toVec3(pos);
    const root = new THREE.Group();
    root.position.set(p.x, 0, p.z);

    const stampGroup = new THREE.Group();
    stampGroup.position.set(0, 6.2, 0);

    const woodMat = new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.45, metalness: 0.1 });
    const redMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#991b1b',
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.85, roughness: 0.25 });

    const pad = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.22, 0.92), redMat);
    pad.position.y = 0.11;
    stampGroup.add(pad);

    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.12, 0.82), brassMat);
    plate.position.y = 0.28;
    stampGroup.add(plate);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.95, 16), woodMat);
    handle.position.y = 0.82;
    stampGroup.add(handle);

    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), woodMat);
    knob.position.y = 1.38;
    stampGroup.add(knob);
    root.add(stampGroup);

    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this._geoRing, ringMat);
    ring.position.y = Math.max(0.55, p.y);
    root.add(ring);

    const floorY = Math.max(0.54, p.y);
    let slammed = false;
    const triggerShake = () => this._onShake(0.35, 0.35);

    this._addEffect({
      root,
      elapsed: 0,
      duration: 1.45,
      disposables: [pad.geometry, plate.geometry, handle.geometry, knob.geometry, woodMat, redMat, brassMat, ringMat],
      update(dt, t) {
        if (t < 0.22) {
          const u = t / 0.22;
          stampGroup.position.y = THREE.MathUtils.lerp(6.4, floorY, u * u * u);
        } else if (t < 0.72) {
          if (!slammed) {
            slammed = true;
            triggerShake();
          }
          const u = (t - 0.22) / 0.50;
          stampGroup.position.y = floorY;
          const ringS = 1 + u * 5.2;
          ring.scale.set(ringS, 1, ringS);
          ringMat.opacity = Math.max(0, (1 - u) * 0.85);
        } else {
          const u = (t - 0.72) / 0.28;
          stampGroup.position.y = THREE.MathUtils.lerp(floorY, 7.5, u * u);
          stampGroup.scale.setScalar(Math.max(0.01, 1 - u));
          ringMat.opacity = 0;
        }
      },
    });
  }

  // 7. Crackling Electric Wire Zap between two positions
  playWireZap(fromPos, toPos) {
    const a = toVec3(fromPos);
    const b = toVec3(toPos || fromPos);
    if (a.distanceTo(b) < 0.2) {
      b.x += 0.2;
      b.y += 2.6;
    }

    const root = new THREE.Group();
    const segments = 16;
    const positions = new Float32Array((segments + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const lineMat = new THREE.LineBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 1,
    });
    const bolt = new THREE.Line(geo, lineMat);
    root.add(bolt);

    const corePositions = new Float32Array((segments + 1) * 3);
    const coreGeo = new THREE.BufferGeometry();
    coreGeo.setAttribute('position', new THREE.BufferAttribute(corePositions, 3));
    const coreMat = new THREE.LineBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 1,
    });
    const coreBolt = new THREE.Line(coreGeo, coreMat);
    root.add(coreBolt);

    const orbMat = new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    const orbA = new THREE.Mesh(this._geoSpark, orbMat);
    orbA.position.copy(a).add(new THREE.Vector3(0, 0.7, 0));
    const orbB = new THREE.Mesh(this._geoSpark, orbMat);
    orbB.position.copy(b).add(new THREE.Vector3(0, 0.7, 0));
    root.add(orbA, orbB);

    const pA = orbA.position.clone();
    const pB = orbB.position.clone();
    const midArc = Math.min(3.2, 1.1 + pA.distanceTo(pB) * 0.18);

    const updateBolt = (arr, amp) => {
      for (let i = 0; i <= segments; i++) {
        const u = i / segments;
        const x = THREE.MathUtils.lerp(pA.x, pB.x, u);
        const z = THREE.MathUtils.lerp(pA.z, pB.z, u);
        const y = THREE.MathUtils.lerp(pA.y, pB.y, u) + Math.sin(u * Math.PI) * midArc;
        const jitter = i === 0 || i === segments ? 0 : amp;
        arr[i * 3 + 0] = x + (Math.random() - 0.5) * jitter;
        arr[i * 3 + 1] = y + (Math.random() - 0.5) * jitter;
        arr[i * 3 + 2] = z + (Math.random() - 0.5) * jitter;
      }
    };

    this._addEffect({
      root,
      elapsed: 0,
      duration: 1.05,
      disposables: [geo, coreGeo, lineMat, coreMat, orbMat],
      update(dt, t) {
        updateBolt(positions, 0.42);
        updateBolt(corePositions, 0.22);
        geo.attributes.position.needsUpdate = true;
        coreGeo.attributes.position.needsUpdate = true;

        const alpha = t < 0.75 ? 1 : (1 - t) / 0.25;
        lineMat.opacity = alpha;
        coreMat.opacity = alpha;
        orbMat.opacity = alpha;
        const s = 1.6 + Math.sin(t * 28) * 0.5;
        orbA.scale.setScalar(s);
        orbB.scale.setScalar(s);
      },
    });
  }

  // 8. Hexagonal Energy Shield Dome
  playShield(pos) {
    const p = toVec3(pos);
    const root = new THREE.Group();
    root.position.set(p.x, Math.max(0.55, p.y) + 0.55, p.z);

    const domeGeo = new THREE.IcosahedronGeometry(0.92, 1);
    const shellMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const wireMat = new THREE.MeshBasicMaterial({
      color: '#bae6fd',
      wireframe: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const shell = new THREE.Mesh(domeGeo, shellMat);
    const wire = new THREE.Mesh(domeGeo, wireMat);
    wire.scale.setScalar(1.015);
    root.add(shell, wire);

    this._addEffect({
      root,
      elapsed: 0,
      duration: 1.45,
      disposables: [domeGeo, shellMat, wireMat],
      update(dt, t) {
        root.rotation.y += dt * 1.8;
        const pop = t < 0.2 ? THREE.MathUtils.lerp(0.15, 1.05, t / 0.2) : 1.0 + Math.sin(t * 14) * 0.05;
        root.scale.setScalar(pop);
        const fade = t > 0.72 ? (1 - t) / 0.28 : 1;
        shellMat.opacity = 0.26 * fade;
        wireMat.opacity = 0.85 * fade;
      },
    });
  }

  // Bonus: General Sparkle / Magic Pop (Perks, Purchases, Builds)
  playSparkle(pos, colorHex = '#facc15') {
    const p = toVec3(pos);
    const root = new THREE.Group();
    root.position.set(p.x, Math.max(0.56, p.y), p.z);

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
    });
    const sparks = [];
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(this._geoSpark, mat);
      const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 0.9 + Math.random() * 1.4;
      m.position.set(0, 0.25, 0);
      m.userData = {
        vx: Math.cos(ang) * spd,
        vy: 1.6 + Math.random() * 2.2,
        vz: Math.sin(ang) * spd,
      };
      root.add(m);
      sparks.push(m);
    }

    this._addEffect({
      root,
      elapsed: 0,
      duration: 0.95,
      disposables: [mat],
      update(dt, t) {
        mat.opacity = Math.max(0, 1 - t);
        const s = Math.max(0.01, (1 - t) * 1.3);
        for (const m of sparks) {
          m.position.x += m.userData.vx * dt;
          m.position.y += m.userData.vy * dt;
          m.position.z += m.userData.vz * dt;
          m.userData.vy -= 2.4 * dt;
          m.rotation.y += dt * 7;
          m.scale.setScalar(s);
        }
      },
    });
  }

  update(dt) {
    for (let i = this._active.length - 1; i >= 0; i--) {
      const fx = this._active[i];
      fx.elapsed += dt;
      const t = Math.min(1, fx.elapsed / fx.duration);
      fx.update(dt, t, fx.elapsed);

      if (fx.elapsed >= fx.duration) {
        this.group.remove(fx.root);
        for (const d of fx.disposables) {
          if (d && typeof d.dispose === 'function') d.dispose();
        }
        this._active.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const fx of this._active) {
      this.group.remove(fx.root);
      for (const d of fx.disposables) {
        if (d && typeof d.dispose === 'function') d.dispose();
      }
    }
    this._active = [];
    this._geoCoin.dispose();
    this._geoSpark.dispose();
    this._geoDebris.dispose();
    this._geoPuff.dispose();
    this._geoConfetti.dispose();
    this._geoRing.dispose();
    this._matGold.dispose();
  }
}
