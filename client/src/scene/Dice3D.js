// 3D Tumbling Luxury Dice with deterministic landing on exact (d1, d2) faces
import * as THREE from 'three';

const DIE_SIZE = 0.82;
const DIE_HALF = DIE_SIZE * 0.5;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

// Face layout on BoxGeometry material indices:
// 0: +X (3), 1: -X (4), 2: +Y (1), 3: -Y (6), 4: +Z (2), 5: -Z (5)
// Every opposite pair sums to 7!
const FACE_VALUES = [3, 4, 1, 6, 2, 5];

function getFaceUpQuaternion(value) {
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'XYZ');
  switch (value) {
    case 1: euler.set(0, 0, 0); break;                // +Y is already up
    case 6: euler.set(Math.PI, 0, 0); break;          // -Y -> +Y
    case 2: euler.set(-Math.PI / 2, 0, 0); break;     // +Z -> +Y
    case 5: euler.set(Math.PI / 2, 0, 0); break;      // -Z -> +Y
    case 3: euler.set(0, 0, Math.PI / 2); break;      // +X -> +Y
    case 4: euler.set(0, 0, -Math.PI / 2); break;     // -X -> +Y
    default: euler.set(0, 0, 0); break;
  }
  q.setFromEuler(euler);
  return q;
}

const PIP_POSITIONS = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.26, 0.26], [0.5, 0.5], [0.74, 0.74]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.26, 0.26], [0.74, 0.26], [0.5, 0.5], [0.26, 0.74], [0.74, 0.74]],
  6: [[0.27, 0.23], [0.73, 0.23], [0.27, 0.5], [0.73, 0.5], [0.27, 0.77], [0.73, 0.77]],
};

function createPipTexture(value, isLoaded = false) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Rich ivory or radiant gold face gradient
  const grad = ctx.createRadialGradient(size * 0.45, size * 0.42, 16, size * 0.5, size * 0.5, size * 0.72);
  if (isLoaded) {
    grad.addColorStop(0, '#fff7cc');
    grad.addColorStop(0.65, '#f5c542');
    grad.addColorStop(1, '#c98a18');
  } else {
    grad.addColorStop(0, '#fffdf7');
    grad.addColorStop(0.7, '#f4ecdc');
    grad.addColorStop(1, '#ddd0b8');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle recessed inner bevel border
  ctx.strokeStyle = isLoaded ? 'rgba(255, 245, 190, 0.7)' : 'rgba(180, 152, 95, 0.45)';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  // Draw concave recessed pips
  const pips = PIP_POSITIONS[value] || PIP_POSITIONS[1];
  const radius = value === 1 ? 26 : 21;

  for (const [px, py] of pips) {
    const cx = px * size;
    const cy = py * size;

    // Subtle specular highlight rim on bottom-right of concave pip
    ctx.beginPath();
    ctx.arc(cx + 2, cy + 2, radius + 2, 0, Math.PI * 2);
    ctx.fillStyle = isLoaded ? 'rgba(255, 250, 210, 0.5)' : 'rgba(255, 255, 255, 0.65)';
    ctx.fill();

    // Main pip fill (crimson for 1, dark obsidian/burgundy for others)
    const pGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, radius);
    if (value === 1) {
      pGrad.addColorStop(0, '#ef4444');
      pGrad.addColorStop(0.65, '#b91c1c');
      pGrad.addColorStop(1, '#7f1d1d');
    } else if (isLoaded) {
      pGrad.addColorStop(0, '#451a03');
      pGrad.addColorStop(1, '#1c0a00');
    } else {
      pGrad.addColorStop(0, '#334155');
      pGrad.addColorStop(0.65, '#1e293b');
      pGrad.addColorStop(1, '#0f172a');
    }

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = pGrad;
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class Dice3D {
  constructor(arenaY = 0.24) {
    this.group = new THREE.Group();
    this.group.name = 'Dice3D';
    this.arenaY = arenaY;
    this.restY = arenaY + DIE_HALF;

    this._normalMats = FACE_VALUES.map((val) => new THREE.MeshStandardMaterial({
      map: createPipTexture(val, false),
      roughness: 0.24,
      metalness: 0.08,
    }));

    this._loadedMats = FACE_VALUES.map((val) => new THREE.MeshStandardMaterial({
      map: createPipTexture(val, true),
      roughness: 0.18,
      metalness: 0.42,
      emissive: new THREE.Color('#d97706'),
      emissiveIntensity: 0.22,
    }));

    this._trimMatNormal = new THREE.MeshStandardMaterial({
      color: '#d4af37',
      roughness: 0.26,
      metalness: 0.85,
    });

    this._trimMatLoaded = new THREE.MeshStandardMaterial({
      color: '#fde047',
      roughness: 0.16,
      metalness: 0.92,
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 0.45,
    });

    this._dice = [this._createDieMesh(-0.92, 0.72, 1), this._createDieMesh(0.92, 0.42, 6)];
    this._dice.forEach((d) => this.group.add(d.root));

    this._rolling = false;
    this._elapsed = 0;
    this._duration = 1.15;
    this._isLoaded = false;
    this._idleTime = 0;
  }

  _createDieMesh(x, z, initialVal) {
    const root = new THREE.Group();
    root.position.set(x, this.restY, z);

    // Core pip box slightly inset inside beveled metallic edge frame
    const coreGeo = new THREE.BoxGeometry(DIE_SIZE * 0.96, DIE_SIZE * 0.96, DIE_SIZE * 0.96);
    const core = new THREE.Mesh(coreGeo, this._normalMats);
    core.castShadow = true;
    core.receiveShadow = true;
    root.add(core);

    // Sleek brushed-gold beveled frame along all 12 edges + 8 rounded corners
    const trimGroup = new THREE.Group();
    const edgeR = 0.042;
    const edgeLen = DIE_SIZE - edgeR * 2;
    const offset = DIE_HALF - edgeR;

    const edgeGeoY = new THREE.CylinderGeometry(edgeR, edgeR, edgeLen, 10);
    const edgeGeoX = new THREE.CylinderGeometry(edgeR, edgeR, edgeLen, 10);
    edgeGeoX.rotateZ(Math.PI / 2);
    const edgeGeoZ = new THREE.CylinderGeometry(edgeR, edgeR, edgeLen, 10);
    edgeGeoZ.rotateX(Math.PI / 2);
    const cornerGeo = new THREE.SphereGeometry(edgeR, 10, 10);

    const trimMeshes = [];
    for (const s1 of [-1, 1]) {
      for (const s2 of [-1, 1]) {
        const my = new THREE.Mesh(edgeGeoY, this._trimMatNormal);
        my.position.set(s1 * offset, 0, s2 * offset);
        my.castShadow = true;
        trimGroup.add(my);
        trimMeshes.push(my);

        const mx = new THREE.Mesh(edgeGeoX, this._trimMatNormal);
        mx.position.set(0, s1 * offset, s2 * offset);
        mx.castShadow = true;
        trimGroup.add(mx);
        trimMeshes.push(mx);

        const mz = new THREE.Mesh(edgeGeoZ, this._trimMatNormal);
        mz.position.set(s1 * offset, s2 * offset, 0);
        mz.castShadow = true;
        trimGroup.add(mz);
        trimMeshes.push(mz);
      }
    }

    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const c = new THREE.Mesh(cornerGeo, this._trimMatNormal);
          c.position.set(sx * offset, sy * offset, sz * offset);
          trimGroup.add(c);
          trimMeshes.push(c);
        }
      }
    }
    root.add(trimGroup);

    const qYaw = new THREE.Quaternion().setFromAxisAngle(UP_AXIS, (Math.random() - 0.5) * 0.7);
    root.quaternion.copy(qYaw).multiply(getFaceUpQuaternion(initialVal));

    return {
      root,
      core,
      trimMeshes,
      startPos: new THREE.Vector3(x, this.restY, z),
      endPos: new THREE.Vector3(x, this.restY, z),
      targetQuat: root.quaternion.clone(),
      spinAxis: new THREE.Vector3(1, 0.6, 0.4).normalize(),
      spinSpeed: 12,
      phaseQuat: new THREE.Quaternion(),
      bounceOffset: 0,
    };
  }

  _applyStyle(isLoaded) {
    this._isLoaded = Boolean(isLoaded);
    const faceMats = this._isLoaded ? this._loadedMats : this._normalMats;
    const trimMat = this._isLoaded ? this._trimMatLoaded : this._trimMatNormal;
    for (const d of this._dice) {
      d.core.material = faceMats;
      for (const tm of d.trimMeshes) {
        tm.material = trimMat;
      }
    }
  }

  roll(d1 = 1, d2 = 1, isLoaded = false) {
    const v1 = Math.max(1, Math.min(6, Math.round(Number(d1) || 1)));
    const v2 = Math.max(1, Math.min(6, Math.round(Number(d2) || 1)));
    this._applyStyle(isLoaded);

    const vals = [v1, v2];
    // Ensure the two dice land clearly separated in the central arena
    const sideSign = Math.random() < 0.5 ? 1 : -1;
    const targets = [
      new THREE.Vector3(-1.05 * sideSign + (Math.random() - 0.5) * 0.45, this.restY, 0.55 + (Math.random() - 0.5) * 0.7),
      new THREE.Vector3(1.05 * sideSign + (Math.random() - 0.5) * 0.45, this.restY, 0.35 + (Math.random() - 0.5) * 0.7),
    ];

    this._dice.forEach((die, idx) => {
      const startX = (idx === 0 ? -3.4 : 3.4) * sideSign + (Math.random() - 0.5) * 0.8;
      const startZ = 3.2 + (Math.random() - 0.5) * 1.1;
      die.startPos.set(startX, this.restY + 4.4 + idx * 0.6, startZ);
      die.endPos.copy(targets[idx]);
      die.root.position.copy(die.startPos);

      // Compute exact target orientation: random yaw around world +Y * faceUpQuat
      const qYaw = new THREE.Quaternion().setFromAxisAngle(UP_AXIS, Math.random() * Math.PI * 2);
      die.targetQuat.copy(qYaw).multiply(getFaceUpQuaternion(vals[idx]));

      die.spinAxis.set(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 1.4,
        (Math.random() - 0.5) * 2
      ).normalize();
      if (die.spinAxis.lengthSq() < 0.01) die.spinAxis.set(1, 0.5, 0.3).normalize();
      die.spinSpeed = 14 + Math.random() * 5;
      die.bounceOffset = idx * 0.05;
      die.phaseQuat.copy(die.root.quaternion);
    });

    this._rolling = true;
    this._elapsed = 0;
    this._duration = 1.12;
  }

  _bounceHeight(t) {
    // 3-bounce damped parabolic trajectory in normalized time t in [0, 1]
    if (t < 0.48) {
      // Initial drop & parabolic arc
      const u = t / 0.48;
      return Math.max(0, 4.4 * (1 - u * u) + Math.sin(u * Math.PI) * 0.9);
    }
    if (t < 0.76) {
      const u = (t - 0.48) / 0.28;
      return Math.sin(u * Math.PI) * 1.45;
    }
    if (t < 0.93) {
      const u = (t - 0.76) / 0.17;
      return Math.sin(u * Math.PI) * 0.46;
    }
    const u = (t - 0.93) / 0.07;
    return Math.sin(u * Math.PI) * 0.09;
  }

  update(dt) {
    this._idleTime += dt;

    if (this._isLoaded) {
      const pulse = 0.2 + Math.sin(this._idleTime * 5.2) * 0.12;
      this._trimMatLoaded.emissiveIntensity = 0.35 + pulse;
      for (const m of this._loadedMats) {
        m.emissiveIntensity = 0.16 + pulse * 0.45;
      }
    }

    if (!this._rolling) return;

    this._elapsed += dt;
    const globalT = Math.min(1, this._elapsed / this._duration);

    let allDone = true;
    for (const die of this._dice) {
      const localT = Math.max(0, Math.min(1, (this._elapsed - die.bounceOffset) / (this._duration - die.bounceOffset)));
      if (localT < 1) allDone = false;

      // Ease-out horizontal glide
      const hEase = 1 - Math.pow(1 - localT, 2.3);
      const x = THREE.MathUtils.lerp(die.startPos.x, die.endPos.x, hEase);
      const z = THREE.MathUtils.lerp(die.startPos.z, die.endPos.z, hEase);
      const y = this.restY + this._bounceHeight(localT);
      die.root.position.set(x, y, z);

      if (localT < 0.62) {
        // Free chaotic tumble
        const stepQ = new THREE.Quaternion().setFromAxisAngle(die.spinAxis, die.spinSpeed * dt);
        die.root.quaternion.premultiply(stepQ);
        die.phaseQuat.copy(die.root.quaternion);
      } else {
        // Smooth deterministic settle onto exact top face
        const settleT = (localT - 0.62) / 0.38;
        const smooth = 1 - Math.pow(1 - settleT, 3);
        die.root.quaternion.slerpQuaternions(die.phaseQuat, die.targetQuat, smooth);
      }
    }

    if (allDone || globalT >= 1) {
      this._rolling = false;
      for (const die of this._dice) {
        die.root.position.copy(die.endPos);
        die.root.quaternion.copy(die.targetQuat);
      }
    }
  }

  dispose() {
    this._normalMats.forEach((m) => { m.map?.dispose(); m.dispose(); });
    this._loadedMats.forEach((m) => { m.map?.dispose(); m.dispose(); });
    this._trimMatNormal.dispose();
    this._trimMatLoaded.dispose();
    this._dice.forEach((d) => {
      d.root.traverse((obj) => {
        if (obj.isMesh && obj.geometry) obj.geometry.dispose();
      });
    });
  }
}
