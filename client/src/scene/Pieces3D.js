// 3D Sculpted Player Pawns, Tax Collector, Kenney GLB Buildings & Tile Status Props
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { soundFX } from '../audio.js';

const BUILDING_GLB_URLS = [
  '/assets/models/buildingSampleHouseA.glb', // Level 1: Gecekondu
  '/assets/models/buildingSampleHouseB.glb', // Level 2: Apartman
  '/assets/models/buildingSampleHouseC.glb', // Level 3: Rezidans
  '/assets/models/buildingSkyscraperA.glb',  // Level 4: Gökdelen
];

const BUILDING_TARGET_DIMS = [
  { maxFootprint: 0.78, targetHeight: 0.78 },
  { maxFootprint: 0.84, targetHeight: 1.08 },
  { maxFootprint: 0.90, targetHeight: 1.38 },
  { maxFootprint: 0.92, targetHeight: 2.08 },
];

function makePedestalGeometry() {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.27, 0.0),
    new THREE.Vector2(0.28, 0.045),
    new THREE.Vector2(0.24, 0.085),
    new THREE.Vector2(0.16, 0.135),
    new THREE.Vector2(0.125, 0.21),
    new THREE.Vector2(0.18, 0.245),
    new THREE.Vector2(0.17, 0.27),
    new THREE.Vector2(0.0, 0.27),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

function createSealedSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');

  // Hazard striped border
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = '#18181b';
  for (let x = -96; x < 320; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 14, 0);
    ctx.lineTo(x - 16, 96);
    ctx.lineTo(x - 30, 96);
    ctx.closePath();
    ctx.fill();
  }

  // Red center plaque
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(10, 12, 236, 72);
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 12, 236, 72);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 38px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MÜHÜRLÜ', 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAnvilMesh() {
  const group = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#27272a',
    metalness: 0.82,
    roughness: 0.36,
  });

  // Base foot
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.18), ironMat);
  base.position.y = 0.04;
  group.add(base);

  // Waist
  const waist = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.12, 0.14), ironMat);
  waist.position.y = 0.13;
  group.add(waist);

  // Top face
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.10, 0.18), ironMat);
  top.position.set(-0.02, 0.23, 0);
  group.add(top);

  // Horn (pointed cone on +X side)
  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 10), ironMat);
  horn.rotation.z = -Math.PI / 2;
  horn.position.set(0.24, 0.24, 0);
  group.add(horn);

  // Warning strap glow
  const weightTextMat = new THREE.MeshBasicMaterial({ color: '#f87171' });
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.19), weightTextMat);
  stripe.position.set(0, 0.23, 0);
  group.add(stripe);

  return group;
}

function createCrabArrowsMesh() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: '#c084fc',
    emissive: '#9333ea',
    emissiveIntensity: 0.7,
    roughness: 0.25,
    metalness: 0.2,
  });

  for (let i = 0; i < 2; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = i * Math.PI;

    const arcGeo = new THREE.TorusGeometry(0.34, 0.028, 8, 18, Math.PI * 0.65);
    arcGeo.rotateX(Math.PI / 2);
    const arc = new THREE.Mesh(arcGeo, mat);
    holder.add(arc);

    // Arrow head pointing backwards along the arc
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.14, 8), mat);
    head.position.set(0.34, 0, -0.02);
    head.rotation.x = -Math.PI / 2;
    holder.add(head);

    group.add(holder);
  }
  return group;
}

function buildSculptedPawn(style, colorHex) {
  const root = new THREE.Group();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex || '#38bdf8'),
    roughness: 0.22,
    metalness: 0.28,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: '#f3d27a',
    metalness: 0.88,
    roughness: 0.22,
  });

  const darkMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.55,
    roughness: 0.32,
  });

  const glowMat = new THREE.MeshStandardMaterial({
    color: '#e0f2fe',
    emissive: new THREE.Color(colorHex || '#38bdf8'),
    emissiveIntensity: 0.85,
    roughness: 0.15,
  });

  // Weighted sculpted metallic/enamel pedestal
  const pedestal = new THREE.Mesh(makePedestalGeometry(), bodyMat);
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  root.add(pedestal);

  // Brass collar ring
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.022, 10, 20), goldMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.26;
  root.add(collar);

  const fig = new THREE.Group();
  fig.position.y = 0.27;
  let animPart = null;

  switch (style) {
    case 'crown': {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.15, 0.22, 16), goldMat);
      band.position.y = 0.11;
      band.castShadow = true;
      fig.add(band);

      const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), bodyMat);
      cushion.position.y = 0.17;
      fig.add(cushion);

      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 6), goldMat);
        spire.position.set(Math.cos(a) * 0.165, 0.28, Math.sin(a) * 0.165);
        spire.rotation.z = -Math.cos(a) * 0.18;
        spire.rotation.x = Math.sin(a) * 0.18;
        spire.castShadow = true;
        fig.add(spire);

        const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), i % 2 === 0 ? glowMat : bodyMat);
        jewel.position.set(Math.cos(a) * 0.185, 0.37, Math.sin(a) * 0.185);
        fig.add(jewel);
      }
      const orbTop = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), goldMat);
      orbTop.position.y = 0.36;
      fig.add(orbTop);
      break;
    }

    case 'rocket': {
      const hullPts = [
        new THREE.Vector2(0.0, 0.06),
        new THREE.Vector2(0.11, 0.08),
        new THREE.Vector2(0.155, 0.22),
        new THREE.Vector2(0.145, 0.42),
        new THREE.Vector2(0.09, 0.56),
        new THREE.Vector2(0.0, 0.68),
      ];
      const hull = new THREE.Mesh(new THREE.LatheGeometry(hullPts, 18), bodyMat);
      hull.castShadow = true;
      fig.add(hull);

      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.092, 0.18, 16), goldMat);
      nose.position.y = 0.61;
      fig.add(nose);

      // 3 swept delta fins
      const finShape = new THREE.Shape();
      finShape.moveTo(0, 0);
      finShape.lineTo(0.17, -0.06);
      finShape.lineTo(0.14, 0.08);
      finShape.lineTo(0, 0.24);
      finShape.closePath();
      const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 });
      finGeo.translate(0.11, 0.08, -0.013);

      for (let i = 0; i < 3; i++) {
        const fin = new THREE.Mesh(finGeo, goldMat);
        fin.rotation.y = (i / 3) * Math.PI * 2;
        fin.castShadow = true;
        fig.add(fin);
      }

      // Porthole window
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.015, 8, 14), goldMat);
      rim.position.set(0, 0.36, 0.145);
      fig.add(rim);
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), glowMat);
      glass.position.set(0, 0.36, 0.135);
      fig.add(glass);

      // Glowing thruster ring
      const thruster = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.026, 8, 16), glowMat);
      thruster.rotation.x = Math.PI / 2;
      thruster.position.y = 0.05;
      fig.add(thruster);
      break;
    }

    case 'tower': {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.165, 0.42, 16), bodyMat);
      shaft.position.y = 0.21;
      shaft.castShadow = true;
      fig.add(shaft);

      const crownRing = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.11, 16), bodyMat);
      crownRing.position.y = 0.45;
      crownRing.castShadow = true;
      fig.add(crownRing);

      const trimBand = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.018, 8, 18), goldMat);
      trimBand.rotation.x = Math.PI / 2;
      trimBand.position.y = 0.41;
      fig.add(trimBand);

      // 6 crenellations (battlements)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.095, 0.06), i % 2 === 0 ? bodyMat : goldMat);
        merlon.position.set(Math.cos(a) * 0.145, 0.545, Math.sin(a) * 0.145);
        merlon.rotation.y = -a;
        merlon.castShadow = true;
        fig.add(merlon);
      }

      // Tiny arched dark door
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.04), darkMat);
      door.position.set(0, 0.09, 0.148);
      fig.add(door);
      break;
    }

    case 'duck': {
      // Chunky stylized rubber duck
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), bodyMat);
      body.scale.set(0.95, 0.82, 1.25);
      body.position.set(0, 0.16, -0.02);
      body.castShadow = true;
      fig.add(body);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 14), bodyMat);
      head.position.set(0, 0.36, 0.09);
      head.castShadow = true;
      fig.add(head);

      // Tail flick
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.16, 10), bodyMat);
      tail.position.set(0, 0.23, -0.22);
      tail.rotation.x = -Math.PI * 0.34;
      fig.add(tail);

      // Cute orange beak
      const beakMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.3, metalness: 0.1 });
      const beak = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), beakMat);
      beak.scale.set(1.1, 0.55, 1.35);
      beak.position.set(0, 0.345, 0.235);
      fig.add(beak);

      // Eyes
      const eyeGeo = new THREE.SphereGeometry(0.024, 8, 8);
      const eyeL = new THREE.Mesh(eyeGeo, darkMat);
      eyeL.position.set(-0.075, 0.39, 0.195);
      const eyeR = new THREE.Mesh(eyeGeo, darkMat);
      eyeR.position.set(0.075, 0.39, 0.195);
      fig.add(eyeL, eyeR);

      // Mini wings
      const wingGeo = new THREE.SphereGeometry(0.095, 12, 10);
      wingGeo.scale(0.42, 0.72, 1.2);
      const wingL = new THREE.Mesh(wingGeo, goldMat);
      wingL.position.set(-0.175, 0.17, -0.02);
      const wingR = new THREE.Mesh(wingGeo, goldMat);
      wingR.position.set(0.175, 0.17, -0.02);
      fig.add(wingL, wingR);
      break;
    }

    case 'gem': {
      // 4 gold claw prongs on pedestal
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.026, 0.22, 8), goldMat);
        prong.position.set(Math.cos(a) * 0.13, 0.09, Math.sin(a) * 0.13);
        prong.rotation.z = -Math.cos(a) * 0.32;
        prong.rotation.x = Math.sin(a) * 0.32;
        fig.add(prong);
      }

      // Floating multi-faceted crystal
      const crystalGroup = new THREE.Group();
      crystalGroup.position.y = 0.35;

      const crystalMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(colorHex || '#38bdf8'),
        emissive: new THREE.Color(colorHex || '#38bdf8'),
        emissiveIntensity: 0.32,
        roughness: 0.08,
        metalness: 0.18,
        clearcoat: 1.0,
        flatShading: true,
      });

      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), crystalMat);
      crystal.scale.set(0.88, 1.48, 0.88);
      crystal.castShadow = true;
      crystalGroup.add(crystal);

      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.014, 8, 20), goldMat);
      halo.rotation.x = Math.PI / 2;
      crystalGroup.add(halo);

      fig.add(crystalGroup);
      animPart = crystalGroup;
      break;
    }

    case 'ufo': {
      // Translucent tractor stem
      const stemMat = new THREE.MeshBasicMaterial({
        color: colorHex || '#38bdf8',
        transparent: true,
        opacity: 0.35,
      });
      const stem = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 14), stemMat);
      stem.position.y = 0.13;
      fig.add(stem);

      const saucerGroup = new THREE.Group();
      saucerGroup.position.y = 0.32;

      const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.29, 0.09, 20), bodyMat);
      saucer.castShadow = true;
      saucerGroup.add(saucer);

      const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.11, 0.06, 20), goldMat);
      bottom.position.y = -0.07;
      saucerGroup.add(bottom);

      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), glowMat);
      dome.position.y = 0.03;
      saucerGroup.add(dome);

      // Glowing rim lights
      const bulbGeo = new THREE.SphereGeometry(0.025, 8, 8);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const b = new THREE.Mesh(bulbGeo, glowMat);
        b.position.set(Math.cos(a) * 0.255, -0.02, Math.sin(a) * 0.255);
        saucerGroup.add(b);
      }

      fig.add(saucerGroup);
      animPart = saucerGroup;
      break;
    }

    case 'knight': {
      // Armored medieval helm + swept plume + front crest shield
      const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.16, 0.34, 16), bodyMat);
      helm.position.y = 0.18;
      helm.castShadow = true;
      fig.add(helm);

      const helmTop = new THREE.Mesh(new THREE.SphereGeometry(0.148, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), bodyMat);
      helmTop.position.y = 0.35;
      helmTop.castShadow = true;
      fig.add(helmTop);

      // T-visor cutout (dark metallic)
      const visorH = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.06), darkMat);
      visorH.position.set(0, 0.28, 0.135);
      const visorV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.06), darkMat);
      visorV.position.set(0, 0.20, 0.138);
      fig.add(visorH, visorV);

      // Gold faceplate trim
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.05), goldMat);
      brow.position.set(0, 0.315, 0.136);
      fig.add(brow);

      // Swept plume crest on top
      const plume = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.042, 8, 16, Math.PI * 1.15), goldMat);
      plume.rotation.y = Math.PI / 2;
      plume.rotation.z = -Math.PI * 0.15;
      plume.position.set(0, 0.42, -0.03);
      plume.castShadow = true;
      fig.add(plume);
      break;
    }

    case 'robot':
    default: {
      // Cute retro beveled bot head + glowing visor + antenna
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.09, 12), darkMat);
      neck.position.y = 0.04;
      fig.add(neck);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.26), bodyMat);
      head.position.y = 0.23;
      head.castShadow = true;
      fig.add(head);

      // Glowing cyan/color visor strip
      const visorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.10, 0.03), darkMat);
      visorFrame.position.set(0, 0.26, 0.125);
      fig.add(visorFrame);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.062, 0.032), glowMat);
      visor.position.set(0, 0.26, 0.132);
      fig.add(visor);

      // Side ear bolts
      const earGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.06, 12);
      earGeo.rotateZ(Math.PI / 2);
      const earL = new THREE.Mesh(earGeo, goldMat);
      earL.position.set(-0.18, 0.24, 0);
      const earR = new THREE.Mesh(earGeo, goldMat);
      earR.position.set(0.18, 0.24, 0);
      fig.add(earL, earR);

      // Antenna
      const antStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.16, 8), goldMat);
      antStem.position.y = 0.44;
      const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), glowMat);
      antTip.position.y = 0.53;
      fig.add(antStem, antTip);
      break;
    }
  }

  root.add(fig);

  // Active turn indicator ring (hidden unless active turn)
  const turnRingGroup = new THREE.Group();
  turnRingGroup.position.y = 0.025;
  turnRingGroup.visible = false;

  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex || '#facc15',
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.30, 0.37, 28), ringMat);
  innerRing.rotation.x = -Math.PI / 2;
  turnRingGroup.add(innerRing);

  const outerRingMat = new THREE.MeshBasicMaterial({
    color: '#fef08a',
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
  });
  const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.41, 0.45, 28), outerRingMat);
  outerRing.rotation.x = -Math.PI / 2;
  turnRingGroup.add(outerRing);
  root.add(turnRingGroup);

  // Debuff / buff attachments
  const anvil = createAnvilMesh();
  anvil.position.y = 1.05;
  anvil.visible = false;
  root.add(anvil);

  const crabArrows = createCrabArrowsMesh();
  crabArrows.position.y = 0.52;
  crabArrows.visible = false;
  root.add(crabArrows);

  const shieldMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    wireframe: true,
    transparent: true,
    opacity: 0.55,
  });
  const shieldHalo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.44, 1), shieldMat);
  shieldHalo.position.y = 0.45;
  shieldHalo.visible = false;
  root.add(shieldHalo);

  return {
    root,
    fig,
    animPart,
    turnRingGroup,
    anvil,
    crabArrows,
    shieldHalo,
  };
}

function buildTaxCollectorPawn() {
  const root = new THREE.Group();

  const coatMat = new THREE.MeshStandardMaterial({
    color: '#18181b',
    roughness: 0.52,
    metalness: 0.18,
  });
  const crimsonMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    emissive: '#991b1b',
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.4,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#d6d3d1', roughness: 0.55 });
  const redGlowMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });

  // Trench coat body
  const coatPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.28, 0.0),
    new THREE.Vector2(0.23, 0.26),
    new THREE.Vector2(0.18, 0.52),
    new THREE.Vector2(0.22, 0.58),
    new THREE.Vector2(0.12, 0.62),
    new THREE.Vector2(0.0, 0.62),
  ];
  const coat = new THREE.Mesh(new THREE.LatheGeometry(coatPts, 18), coatMat);
  coat.castShadow = true;
  root.add(coat);

  // Crimson tie
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.03), crimsonMat);
  tie.position.set(0, 0.44, 0.18);
  root.add(tie);

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), skinMat);
  head.position.y = 0.72;
  head.castShadow = true;
  root.add(head);

  // Glowing red sunglasses
  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.048, 0.05), redGlowMat);
  shades.position.set(0, 0.73, 0.115);
  root.add(shades);

  // Iconic tilted Fedora hat
  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, 0.82, 0);
  hatGroup.rotation.z = 0.1;
  hatGroup.rotation.x = 0.08;

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.26, 0.03, 18), coatMat);
  const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.14, 16), coatMat);
  hatCrown.position.y = 0.08;
  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.152, 0.032, 16), crimsonMat);
  hatBand.position.y = 0.035;
  hatGroup.add(brim, hatCrown, hatBand);
  root.add(hatGroup);

  // Glowing red tax briefcase held on the right side
  const briefcase = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.20, 0.26), crimsonMat);
  briefcase.position.set(0.26, 0.22, 0.05);
  briefcase.castShadow = true;
  root.add(briefcase);

  // Ominous red floor aura ring
  const auraMat = new THREE.MeshBasicMaterial({
    color: '#ef4444',
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
  });
  const aura = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.40, 24), auraMat);
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.03;
  root.add(aura);

  root.visible = false;
  return { root, aura };
}

function buildProceduralBuilding(level, ownerColor) {
  const group = new THREE.Group();
  const accent = new THREE.Color(ownerColor || '#38bdf8');
  const wallMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.55, metalness: 0.08 });
  const roofMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.35, metalness: 0.22 });
  const winMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.25,
    roughness: 0.14,
    metalness: 0.72,
  });

  if (level === 1) {
    // Cozy cottage (Gecekondu)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.48), wallMat);
    body.position.y = 0.21;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.32, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 0.58;
    roof.castShadow = true;
    group.add(roof);

    const win = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.02), winMat);
    win.position.set(0, 0.23, 0.245);
    group.add(win);
  } else if (level === 2) {
    // 2-story apartment (Apartman)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.84, 0.54), wallMat);
    body.position.y = 0.42;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.10, 0.60), roofMat);
    trim.position.y = 0.88;
    trim.castShadow = true;
    group.add(trim);

    for (let r = 0; r < 2; r++) {
      for (let c = -1; c <= 1; c += 2) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.02), winMat);
        w.position.set(c * 0.16, 0.26 + r * 0.34, 0.275);
        group.add(w);
      }
    }
  } else if (level === 3) {
    // Modern Residence (Rezidans)
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.72, 0.62), wallMat);
    lower.position.y = 0.36;
    lower.castShadow = true;
    group.add(lower);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.58, 0.50), glassMat);
    upper.position.y = 0.98;
    upper.castShadow = true;
    group.add(upper);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 0.54), roofMat);
    crown.position.y = 1.30;
    group.add(crown);
  } else {
    // Iconic Skyscraper (Gökdelen)
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.55, 0.68), wallMat);
    base.position.y = 0.275;
    base.castShadow = true;
    group.add(base);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.12, 0.52), glassMat);
    shaft.position.y = 1.10;
    shaft.castShadow = true;
    group.add(shaft);

    const topTier = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.34, 0.36), roofMat);
    topTier.position.y = 1.82;
    topTier.castShadow = true;
    group.add(topTier);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.036, 0.36, 8), roofMat);
    spire.position.y = 2.15;
    group.add(spire);
  }

  return group;
}

function getSlotOffsets(count, index, isPropertyWithBuilding) {
  // Neat non-overlapping layout for up to 8 pawns on a single tile
  const centerZ = isPropertyWithBuilding ? 0.44 : 0.04;
  if (count <= 1) return { x: 0, z: centerZ };
  if (count === 2) {
    return { x: index === 0 ? -0.42 : 0.42, z: centerZ };
  }
  if (count <= 4) {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const zSpan = isPropertyWithBuilding ? 0.34 : 0.44;
    return {
      x: col === 0 ? -0.44 : 0.44,
      z: centerZ + (row === 0 ? -zSpan * 0.5 : zSpan * 0.5),
    };
  }
  // 5..8 pawns: crisp 2-row grid or ring
  const cols = 4;
  const col = index % cols;
  const row = Math.floor(index / cols);
  const xStep = 0.46;
  const xStart = -((cols - 1) * xStep) * 0.5;
  const zSpan = isPropertyWithBuilding ? 0.36 : 0.52;
  return {
    x: xStart + col * xStep,
    z: centerZ + (row === 0 ? -zSpan * 0.5 : zSpan * 0.5),
  };
}

export class Pieces3D {
  constructor(getTileTransform, { loadModels = true } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'Pieces3D';
    // Callback returning { pos: Vector3, rotY: number, type: string }
    this._getTileTransform = getTileTransform;

    this._pawns = new Map();        // playerId -> pawn record
    this._buildings = new Map();    // tileId -> building record
    this._statusProps = new Map();  // tileId -> { seal, festival, wiretap }
    this._glbTemplates = [null, null, null, null];
    this._glbLoadedFlags = [false, false, false, false];

    this._sealedTex = createSealedSignTexture();
    this._taxCollector = buildTaxCollectorPawn();
    this._taxVisualPos = new THREE.Vector3();
    this._taxTargetPos = new THREE.Vector3();
    this._taxInitialized = false;
    this.group.add(this._taxCollector.root);

    this._elapsed = 0;
    if (loadModels) this._loadBuildingGLBs();
  }

  _loadBuildingGLBs() {
    const loader = new GLTFLoader();
    BUILDING_GLB_URLS.forEach((url, idx) => {
      loader.load(
        url,
        (gltf) => {
          const model = gltf.scene;
          // Normalize bottom-center pivot and footprint
          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          const target = BUILDING_TARGET_DIMS[idx];
          const maxHoriz = Math.max(size.x, size.z, 0.001);
          const scaleByFootprint = target.maxFootprint / maxHoriz;
          const scaleByHeight = target.targetHeight / Math.max(size.y, 0.001);
          const uniformScale = Math.min(scaleByFootprint, scaleByHeight * 1.15);

          const wrapper = new THREE.Group();
          model.position.set(-center.x, -box.min.y, -center.z);
          model.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
          wrapper.add(model);
          wrapper.scale.setScalar(uniformScale);

          this._glbTemplates[idx] = wrapper;
          this._glbLoadedFlags[idx] = true;
          this._upgradeFallbackBuildings(idx + 1);
        },
        undefined,
        () => {
          // Graceful fallback already in place; ignore load error silently
        }
      );
    });
  }

  _upgradeFallbackBuildings(level) {
    for (const [, rec] of this._buildings.entries()) {
      if (rec.level === level && !rec.usesGlb) {
        this._rebuildBuildingVisual(rec);
      }
    }
  }

  _rebuildBuildingVisual(rec) {
    if (rec.modelChild) {
      rec.root.remove(rec.modelChild);
      rec.modelChild = null;
    }

    const template = this._glbTemplates[rec.level - 1];
    let child;
    if (template) {
      child = template.clone(true);
      // Clone materials so mortgaging tint on one tile doesn't tint others
      child.traverse((obj) => {
        if (obj.isMesh && obj.material) {
          obj.material = Array.isArray(obj.material)
            ? obj.material.map((m) => m.clone())
            : obj.material.clone();
        }
      });
      rec.usesGlb = true;
    } else {
      child = buildProceduralBuilding(rec.level, rec.ownerColor);
      rec.usesGlb = false;
    }
    child.position.y = 0.075;
    rec.root.add(child);
    rec.modelChild = child;
    this._applyMortgageVisual(rec);
  }

  _applyMortgageVisual(rec) {
    if (!rec.modelChild) return;
    rec.root.rotation.z = rec.mortgaged ? 0.11 : 0;
    rec.modelChild.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m.userData._origColor === undefined && m.color) {
            m.userData._origColor = m.color.clone();
          }
          if (m.color && m.userData._origColor) {
            if (rec.mortgaged) {
              m.color.copy(m.userData._origColor).multiplyScalar(0.45);
            } else {
              m.color.copy(m.userData._origColor);
            }
          }
        }
      }
    });
  }

  _tileLocalToWorld(tileId, localX, localY, localZ) {
    const tr = this._getTileTransform(tileId);
    const cos = Math.cos(tr.rotY);
    const sin = Math.sin(tr.rotY);
    return new THREE.Vector3(
      tr.pos.x + localX * cos + localZ * sin,
      tr.pos.y + localY,
      tr.pos.z - localX * sin + localZ * cos
    );
  }

  getPlayerWorldPos(playerId) {
    const rec = this._pawns.get(playerId);
    if (rec) return rec.root.position.clone();
    return null;
  }

  triggerTeleport(playerId, toTileId) {
    const rec = this._pawns.get(playerId);
    if (!rec) return;
    rec.hopQueue = [];
    rec.activeHop = null;
    rec.visualTileId = ((toTileId % 32) + 32) % 32;
    rec.teleportDrop = 1.0; // triggers crisp drop-in animation
  }

  syncPlayers(players = [], activePlayerId = null, tileBuildingsMap = new Map()) {
    const seen = new Set();

    // Group alive players per tile to assign non-overlapping slots
    const tileBuckets = new Map();
    for (const p of players) {
      if (!p || !p.id) continue;
      seen.add(p.id);
      if (p.bankrupt) continue;
      const tid = ((Number(p.position) || 0) % 32 + 32) % 32;
      if (!tileBuckets.has(tid)) tileBuckets.set(tid, []);
      tileBuckets.get(tid).push(p);
    }

    // Remove pawns no longer in game
    for (const [id, rec] of this._pawns.entries()) {
      if (!seen.has(id)) {
        this.group.remove(rec.root);
        this._pawns.delete(id);
      }
    }

    for (const p of players) {
      if (!p || !p.id) continue;
      const style = p.pawn || p.pawnStyle || 'crown';
      const color = p.color || '#38bdf8';
      const targetTile = ((Number(p.position) || 0) % 32 + 32) % 32;

      let rec = this._pawns.get(p.id);
      if (!rec || rec.style !== style || rec.color !== color) {
        if (rec) this.group.remove(rec.root);
        const built = buildSculptedPawn(style, color);
        rec = {
          id: p.id,
          style,
          color,
          ...built,
          visualTileId: targetTile,
          targetTileId: targetTile,
          hopQueue: [],
          activeHop: null,
          slotPos: new THREE.Vector3(),
          teleportDrop: 0,
        };
        const initPos = this._computePawnSlotWorld(p, targetTile, tileBuckets, tileBuildingsMap);
        rec.root.position.copy(initPos);
        rec.slotPos.copy(initPos);
        this.group.add(rec.root);
        this._pawns.set(p.id, rec);
      }

      // Bankrupt handling
      rec.root.visible = !p.bankrupt;
      if (p.bankrupt) continue;

      // Turn indicator & debuff/buff visuals
      rec.turnRingGroup.visible = p.id === activePlayerId;
      const heavyTurns = p.debuffs?.heavyWeightTurns ?? p.heavyWeightTurns ?? 0;
      const crabTurns = p.debuffs?.crabWalkTurns ?? p.crabWalkTurns ?? 0;
      const hasShield = Boolean(p.buffs?.mafiaShield ?? p.mafiaShield ?? p.shieldActive);

      rec.anvil.visible = heavyTurns > 0;
      rec.crabArrows.visible = crabTurns > 0;
      rec.shieldHalo.visible = hasShield;

      // Target slot world position
      const destSlot = this._computePawnSlotWorld(p, targetTile, tileBuckets, tileBuildingsMap);
      rec.slotPos.copy(destSlot);

      // Enqueue hop-by-hop movement if tile changed
      if (targetTile !== rec.targetTileId) {
        const fromTile = rec.targetTileId;
        rec.targetTileId = targetTile;

        const fwdDist = (targetTile - fromTile + 32) % 32;
        const bwdDist = (fromTile - targetTile + 32) % 32;

        // Decide direction: prefer backward if crabWalk active or backward distance is small (1..12) while forward is huge (>20)
        const preferBack = crabTurns > 0 ? (bwdDist > 0 && bwdDist <= 14) : (bwdDist > 0 && bwdDist <= 12 && fwdDist > 16);
        const steps = preferBack ? bwdDist : fwdDist;
        const dir = preferBack ? -1 : 1;

        if (steps > 14 || rec.teleportDrop > 0) {
          // Instant teleport / long jump (e.g. UFO, Secret Tunnel, Musical Chairs, Forced Quarantine)
          rec.hopQueue = [];
          rec.activeHop = null;
          rec.visualTileId = targetTile;
          rec.teleportDrop = 1.0;
        } else {
          for (let s = 1; s <= steps; s++) {
            const stepTile = (fromTile + dir * s + 32) % 32;
            rec.hopQueue.push(stepTile);
          }
        }
      }
    }
  }

  _computePawnSlotWorld(player, tileId, tileBuckets, tileBuildingsMap) {
    const tr = this._getTileTransform(tileId);
    const bucket = tileBuckets.get(tileId) || [player];
    const idx = Math.max(0, bucket.findIndex((x) => x.id === player.id));
    const hasBuilding = (tileBuildingsMap.get(tileId) || 0) > 0;

    // Special jail quadrant separation on tile 8
    const inJail = Boolean(player.inJail || (player.jailTurns && player.jailTurns > 0));
    if (tileId === 8 && inJail) {
      const jailedList = bucket.filter((x) => x.inJail || (x.jailTurns && x.jailTurns > 0));
      const jIdx = Math.max(0, jailedList.findIndex((x) => x.id === player.id));
      const angle = (jIdx / Math.max(1, jailedList.length)) * Math.PI * 2;
      const r = jailedList.length > 1 ? 0.25 : 0;
      return this._tileLocalToWorld(tileId, Math.cos(angle) * r - 0.18, 0.01, Math.sin(angle) * r - 0.18);
    }

    const offset = getSlotOffsets(bucket.length, idx, hasBuilding || tr.type === 'property');
    return this._tileLocalToWorld(tileId, offset.x, 0.01, offset.z);
  }

  syncTaxCollector(taxCollector) {
    const active = Boolean(taxCollector && (taxCollector.active !== false));
    this._taxCollector.root.visible = active;
    if (!active) {
      this._taxInitialized = false;
      return;
    }
    const rawTile = taxCollector.tileId ?? taxCollector.position ?? 0;
    const tid = ((Number(rawTile) || 0) % 32 + 32) % 32;
    const pos = this._tileLocalToWorld(tid, -0.58, 0.02, 0.56);
    this._taxTargetPos.copy(pos);
    if (!this._taxInitialized) {
      this._taxVisualPos.copy(pos);
      this._taxCollector.root.position.copy(pos);
      this._taxInitialized = true;
    }
  }

  syncBuildings(tileRuntimes, playersById) {
    const activeIds = new Set();

    for (const rt of tileRuntimes) {
      const level = Math.max(0, Math.min(4, Math.round(Number(rt.level) || 0)));
      if (level <= 0 || !rt.ownerId) continue;

      activeIds.add(rt.tileId);
      const owner = playersById.get(rt.ownerId);
      const ownerColor = owner?.color || '#eab308';
      const mortgaged = Boolean(rt.mortgaged);

      let rec = this._buildings.get(rt.tileId);
      if (!rec) {
        const root = new THREE.Group();
        const worldPos = this._tileLocalToWorld(rt.tileId, 0, 0.01, -0.56);
        const tr = this._getTileTransform(rt.tileId);
        root.position.copy(worldPos);
        root.rotation.y = tr.rotY;

        // Owner-colored glowing plinth base
        const plinthMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(ownerColor),
          emissive: new THREE.Color(ownerColor),
          emissiveIntensity: 0.25,
          roughness: 0.3,
          metalness: 0.35,
        });
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.075, 0.86), plinthMat);
        plinth.position.y = 0.0375;
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        root.add(plinth);

        rec = {
          tileId: rt.tileId,
          level,
          ownerColor,
          mortgaged,
          root,
          plinth,
          plinthMat,
          modelChild: null,
          usesGlb: false,
          popAnim: 0,
        };
        this._rebuildBuildingVisual(rec);
        this.group.add(root);
        this._buildings.set(rt.tileId, rec);
      } else {
        const levelChanged = rec.level !== level;
        const colorChanged = rec.ownerColor !== ownerColor;
        const mortgageChanged = rec.mortgaged !== mortgaged;

        if (colorChanged) {
          rec.ownerColor = ownerColor;
          rec.plinthMat.color.set(ownerColor);
          rec.plinthMat.emissive.set(ownerColor);
        }
        if (levelChanged) {
          rec.level = level;
          rec.popAnim = 0; // trigger elastic pop-in
          this._rebuildBuildingVisual(rec);
        } else if (colorChanged && !rec.usesGlb) {
          this._rebuildBuildingVisual(rec);
        }
        if (mortgageChanged) {
          rec.mortgaged = mortgaged;
          this._applyMortgageVisual(rec);
        }
      }
    }

    // Remove demolished / sold buildings
    for (const [tid, rec] of this._buildings.entries()) {
      if (!activeIds.has(tid)) {
        this.group.remove(rec.root);
        rec.plinth.geometry.dispose();
        rec.plinthMat.dispose();
        this._buildings.delete(tid);
      }
    }
  }

  syncTileStatusProps(tileRuntimes, playersById) {
    for (const rt of tileRuntimes) {
      const sealed = (rt.sealedTurns || 0) > 0;
      const festival = (rt.festivalTurns || 0) > 0;
      const wiretapOwner = rt.wiretapOwnerId ? playersById.get(rt.wiretapOwnerId) : null;
      const wiretap = Boolean(rt.wiretapOwnerId);

      let props = this._statusProps.get(rt.tileId);
      if (!sealed && !festival && !wiretap) {
        if (props) {
          this.group.remove(props.root);
          this._statusProps.delete(rt.tileId);
        }
        continue;
      }

      if (!props) {
        const tr = this._getTileTransform(rt.tileId);
        const root = new THREE.Group();
        root.position.copy(tr.pos);
        root.rotation.y = tr.rotY;
        this.group.add(root);
        props = { root, sealGroup: null, festivalGroup: null, wireGroup: null };
        this._statusProps.set(rt.tileId, props);
      }

      // 1. Sealed hazard barricade + "MÜHÜRLÜ" sign
      if (sealed && !props.sealGroup) {
        const sg = new THREE.Group();
        const barMat1 = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35 });
        const barMat2 = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35 });

        const beamA = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 0.10), barMat1);
        beamA.position.set(0, 0.14, 0.05);
        beamA.rotation.y = Math.PI / 4;
        const beamB = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 0.10), barMat2);
        beamB.position.set(0, 0.17, 0.05);
        beamB.rotation.y = -Math.PI / 4;

        const signMat = new THREE.MeshBasicMaterial({ map: this._sealedTex, side: THREE.DoubleSide });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.42), signMat);
        sign.position.set(0, 0.92, 0);
        sg.add(beamA, beamB, sign);
        sg.userData.sign = sign;
        props.root.add(sg);
        props.sealGroup = sg;
      } else if (!sealed && props.sealGroup) {
        props.root.remove(props.sealGroup);
        props.sealGroup = null;
      }

      // 2. Festival colorful arch + animated lights
      if (festival && !props.festivalGroup) {
        const fg = new THREE.Group();
        const archMat = new THREE.MeshStandardMaterial({
          color: '#f472b6',
          emissive: '#db2777',
          emissiveIntensity: 0.35,
          roughness: 0.3,
        });
        const arch = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.04, 8, 24, Math.PI), archMat);
        arch.position.set(0, 0.06, -0.05);
        fg.add(arch);

        const bulbColors = ['#f43f5e', '#facc15', '#38bdf8', '#22c55e', '#c084fc', '#fb923c', '#fde047'];
        const bulbs = [];
        for (let i = 0; i < 7; i++) {
          const a = ((i + 0.5) / 7) * Math.PI;
          const bm = new THREE.MeshBasicMaterial({ color: bulbColors[i % bulbColors.length] });
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), bm);
          bulb.position.set(Math.cos(a) * 0.76, 0.06 + Math.sin(a) * 0.76, -0.05);
          fg.add(bulb);
          bulbs.push(bulb);
        }
        fg.userData.bulbs = bulbs;
        props.root.add(fg);
        props.festivalGroup = fg;
      } else if (!festival && props.festivalGroup) {
        props.root.remove(props.festivalGroup);
        props.festivalGroup = null;
      }

      // 3. Wiretap electric pylon + crackling arc
      if (wiretap && !props.wireGroup) {
        const wg = new THREE.Group();
        const wireColor = wiretapOwner?.color || '#38bdf8';
        const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.8, roughness: 0.3 });
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.92, 8), poleMat);
        pole.position.set(0.72, 0.46, -0.52);
        wg.add(pole);

        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.08, 10, 10),
          new THREE.MeshBasicMaterial({ color: wireColor })
        );
        orb.position.set(0.72, 0.94, -0.52);
        wg.add(orb);

        const pts = new Float32Array(8 * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
        const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#7dd3fc' }));
        wg.add(line);
        wg.userData.arcGeo = geo;
        wg.userData.arcPts = pts;

        props.root.add(wg);
        props.wireGroup = wg;
      } else if (!wiretap && props.wireGroup) {
        props.root.remove(props.wireGroup);
        props.wireGroup = null;
      }
    }
  }

  update(dt) {
    this._elapsed += dt;

    // 1. Update Pawns (hop animations, idle animations, debuffs)
    for (const rec of this._pawns.values()) {
      if (!rec.root.visible) continue;

      // Active turn halo pulse & spin
      if (rec.turnRingGroup.visible) {
        rec.turnRingGroup.rotation.y += dt * 1.6;
        const s = 1 + Math.sin(this._elapsed * 4.5) * 0.08;
        rec.turnRingGroup.scale.set(s, 1, s);
      }

      // Sculpted animated parts (floating gem, hovering ufo)
      if (rec.animPart) {
        rec.animPart.rotation.y += dt * 1.4;
        rec.animPart.position.y = (rec.style === 'gem' ? 0.36 : 0.33) + Math.sin(this._elapsed * 3.2) * 0.035;
      }

      // Anvil bob
      if (rec.anvil.visible) {
        rec.anvil.position.y = 1.04 + Math.abs(Math.sin(this._elapsed * 4.2)) * 0.14;
        rec.anvil.rotation.y = Math.sin(this._elapsed * 1.8) * 0.25;
      }

      // Reverse arrows orbit
      if (rec.crabArrows.visible) {
        rec.crabArrows.rotation.y -= dt * 3.2;
      }

      // Shield shimmer
      if (rec.shieldHalo.visible) {
        rec.shieldHalo.rotation.y += dt * 1.2;
        rec.shieldHalo.rotation.x += dt * 0.6;
      }

      // Teleport drop-in
      if (rec.teleportDrop > 0) {
        rec.teleportDrop = Math.max(0, rec.teleportDrop - dt * 2.4);
        const u = 1 - rec.teleportDrop;
        rec.root.position.set(rec.slotPos.x, rec.slotPos.y + rec.teleportDrop * rec.teleportDrop * 4.5, rec.slotPos.z);
        const scale = Math.min(1, 0.25 + u * 0.75);
        rec.root.scale.setScalar(scale);
        continue;
      }

      // Hop-by-hop movement queue
      if (!rec.activeHop && rec.hopQueue.length > 0) {
        const nextTile = rec.hopQueue.shift();
        const isLast = rec.hopQueue.length === 0;
        const endPos = isLast
          ? rec.slotPos.clone()
          : this._tileLocalToWorld(nextTile, 0, 0.01, 0.25);

        rec.activeHop = {
          from: rec.root.position.clone(),
          to: endPos,
          nextTile,
          t: 0,
          duration: 0.165,
        };
        soundFX.playHop();
      }

      if (rec.activeHop) {
        const hop = rec.activeHop;
        hop.t += dt / hop.duration;
        const u = Math.min(1, hop.t);
        const x = THREE.MathUtils.lerp(hop.from.x, hop.to.x, u);
        const z = THREE.MathUtils.lerp(hop.from.z, hop.to.z, u);
        const y = THREE.MathUtils.lerp(hop.from.y, hop.to.y, u) + Math.sin(u * Math.PI) * 0.76;
        rec.root.position.set(x, y, z);

        // Subtle squash & stretch
        const stretchY = 1 + Math.sin(u * Math.PI) * 0.16;
        const squashXZ = 1 / Math.sqrt(stretchY);
        rec.root.scale.set(squashXZ, stretchY, squashXZ);

        // Face movement direction smoothly
        const dx = hop.to.x - hop.from.x;
        const dz = hop.to.z - hop.from.z;
        if (dx * dx + dz * dz > 0.001) {
          rec.fig.rotation.y = Math.atan2(dx, dz);
        }

        if (u >= 1) {
          rec.visualTileId = hop.nextTile;
          rec.root.position.copy(hop.to);
          rec.root.scale.set(1, 1, 1);
          rec.activeHop = null;
        }
      } else {
        // Smooth glide into updated multi-pawn slot offset
        rec.root.position.lerp(rec.slotPos, Math.min(1, dt * 8));
        rec.root.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 10));
      }
    }

    // 2. Tax collector menacing hover & glide
    if (this._taxCollector.root.visible) {
      this._taxVisualPos.lerp(this._taxTargetPos, Math.min(1, dt * 5));
      const hover = Math.sin(this._elapsed * 3.5) * 0.05;
      this._taxCollector.root.position.set(this._taxVisualPos.x, this._taxVisualPos.y + hover + 0.04, this._taxVisualPos.z);
      this._taxCollector.root.rotation.y = Math.sin(this._elapsed * 1.4) * 0.35;
      const pulse = 1 + Math.sin(this._elapsed * 5) * 0.12;
      this._taxCollector.aura.scale.set(pulse, 1, pulse);
    }

    // 3. Building elastic pop-in animation
    for (const rec of this._buildings.values()) {
      if (rec.popAnim < 1) {
        rec.popAnim = Math.min(1, rec.popAnim + dt * 2.6);
        const t = rec.popAnim;
        // Elastic ease-out overshoot
        const s = t === 1 ? 1 : 1 - Math.pow(2, -9 * t) * Math.cos(t * Math.PI * 3.2);
        rec.root.scale.set(Math.max(0.05, s), Math.max(0.05, s), Math.max(0.05, s));
      } else {
        rec.root.scale.set(1, 1, 1);
      }
    }

    // 4. Status prop animations (sealed sign sway, festival lights, crackling wiretap arc)
    for (const props of this._statusProps.values()) {
      if (props.sealGroup?.userData.sign) {
        props.sealGroup.userData.sign.position.y = 0.90 + Math.sin(this._elapsed * 3) * 0.05;
        props.sealGroup.userData.sign.rotation.y = Math.sin(this._elapsed * 1.5) * 0.25;
      }
      if (props.festivalGroup?.userData.bulbs) {
        props.festivalGroup.userData.bulbs.forEach((b, idx) => {
          const s = 0.85 + Math.sin(this._elapsed * 7 + idx * 1.1) * 0.32;
          b.scale.setScalar(s);
        });
      }
      if (props.wireGroup?.userData.arcPts) {
        const pts = props.wireGroup.userData.arcPts;
        for (let i = 0; i < 8; i++) {
          const u = i / 7;
          const x = THREE.MathUtils.lerp(0.72, -0.42, u);
          const z = THREE.MathUtils.lerp(-0.52, -0.52, u);
          const y = THREE.MathUtils.lerp(0.94, 0.55, u) + Math.sin(u * Math.PI) * 0.32;
          const j = i === 0 || i === 7 ? 0 : 0.14;
          pts[i * 3 + 0] = x + (Math.random() - 0.5) * j;
          pts[i * 3 + 1] = y + (Math.random() - 0.5) * j;
          pts[i * 3 + 2] = z + (Math.random() - 0.5) * j;
        }
        props.wireGroup.userData.arcGeo.attributes.position.needsUpdate = true;
      }
    }
  }

  dispose() {
    this._sealedTex.dispose();
    this.group.traverse((obj) => {
      if (obj.isMesh) {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m.dispose());
        }
      }
    });
  }
}
