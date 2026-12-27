/**
 * AI Office: the view layer for the NEXVORA floor.
 * ----------------------------------------------------------------------------
 * This file draws the room, the eight desks and the eight characters, and plays
 * the animations. It does NOT think and it does NOT invent state. Everything it
 * shows arrives through one call:
 *
 *     office.apply({ '<employee-id>': { state: 'working', label: 'The brief' } })
 *
 * The React component next to this file polls `/api/world/office` and calls
 * `apply` with what the database said. There is no timer in here that changes a
 * state, no random task and no demo loop: if the database says nothing is
 * running, nobody moves.
 *
 * The screen started life as a standalone demo with four characters and a demo
 * loop (ai-office). The geometry, the materials, the walking and the state
 * palette are that screen's, kept as they were; the feed, the roster and the
 * selection are new.
 */

import * as THREE from 'three';
import { lookFor } from './roster.ts';

/* ---------------------------------------------------------------- states */
/* Colours are the demo's, plus one for a run that ended badly: a green
   "done" on a failed task would be a lie the room tells. */
const STATES = {
  idle: { ar: 'فاضي', en: 'idle', color: '#8a94a6', hex: 0x8a94a6 },
  thinking: { ar: 'بيفكر', en: 'thinking', color: '#f2b544', hex: 0xf2b544 },
  working: { ar: 'بيشتغل', en: 'working', color: '#37b6ff', hex: 0x37b6ff },
  done: { ar: 'خلص', en: 'done', color: '#43d17c', hex: 0x43d17c },
  failed: { ar: 'اتوقفت', en: 'stopped', color: '#ff6b6b', hex: 0xff6b6b },
};

const IDLE_WORDS = { ar: 'مستني شغل', en: 'waiting for work' };

/* ------------------------------------------------------------------ room */
const ROOM = { w: 17, d: 14, h: 3.4 };

/* The floor: the CEO at the head on a low platform, three desks down each wall,
   and the COO at the desk facing the room. Eight seats, one per employee. */
const DESKS = [
  { slug: 'ceo', x: 0, z: -4.9, ry: Math.PI, lead: true },
  { slug: 'cto', x: -6.7, z: -2.4, ry: -Math.PI / 2 },
  { slug: 'cmo', x: -6.7, z: 0.6, ry: -Math.PI / 2 },
  { slug: 'cfo', x: -6.7, z: 3.6, ry: -Math.PI / 2 },
  { slug: 'coo', x: 0, z: 3.5, ry: 0 },
  { slug: 'cdo', x: 6.7, z: -2.4, ry: Math.PI / 2 },
  { slug: 'cro', x: 6.7, z: 0.6, ry: Math.PI / 2 },
  { slug: 'clo', x: 6.7, z: 3.6, ry: Math.PI / 2 },
];

/* Suit colours live in roster.ts, next to the Arabic job titles, so the room
   and the panel cannot disagree about who wears what. */

const CHAIR_OFFSET = 1.05;
const SEAT_Y = 0.46;
const BASE_DIST = 31;
const MIN_DIST = 13;
const MAX_DIST = 42;

/* --------------------------------------------------------------- helpers */
function std(color, rough, metal) {
  return new THREE.MeshStandardMaterial({ color: color, roughness: rough === undefined ? 0.8 : rough, metalness: metal || 0 });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncate(text, max) {
  if (!text) return '';
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

/**
 * Draw the floor, seat everyone, and return the handle the page talks to.
 *
 * `employees` is the roster in the order the database returned it; each entry
 * needs `{ id, slug, name, nameAr }`. `onSelect` fires with an employee id when
 * someone is clicked, and with null when the floor itself is clicked.
 */
export function createOfficeScene(canvas, options) {
  let lang = options.lang === 'ar' ? 'ar' : 'en';
  const onSelect = typeof options.onSelect === 'function' ? options.onSelect : function () {};
  const clock = new THREE.Clock();

  if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

  /* ------------------------------------------------------------- renderer */
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080a0f);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 300);
  const target = new THREE.Vector3(0.1, 0.9, -0.3);
  const cam = { az: 0.2, el: 0.66, dist: BASE_DIST };

  function placeCamera() {
    const ce = Math.cos(cam.el);
    const se = Math.sin(cam.el);
    camera.position.set(
      target.x + cam.dist * ce * Math.sin(cam.az),
      target.y + cam.dist * se,
      target.z + cam.dist * ce * Math.cos(cam.az),
    );
    camera.lookAt(target);
  }

  /* ------------------------------------------------------------ materials */
  const MAT = {
    wall: std(0x272b33, 0.96),
    wallTrim: std(0x181b21, 0.9),
    walnut: std(0x5c3d27, 0.62, 0.04),
    walnutDk: std(0x3a2618, 0.68, 0.04),
    metal: std(0x9ba4ae, 0.32, 0.9),
    dark: std(0x14171d, 0.6, 0.2),
    plastic: std(0x1b1f26, 0.55),
    fabric: std(0x2b3140, 0.95),
    white: std(0xf1f3f7, 0.75),
    gold: std(0xd8b25e, 0.35, 0.85),
  };

  const disposables = [];
  function keep(object) {
    disposables.push(object);
    return object;
  }

  /* --------------------------------------------------------- floor tiles */
  function marbleTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#d5d8df';
    x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 90; i++) {
      const a = 0.03 + Math.random() * 0.09;
      x.beginPath();
      x.strokeStyle = 'rgba(146,152,166,' + a.toFixed(3) + ')';
      x.lineWidth = 1 + Math.random() * 9;
      let px = Math.random() * 512;
      let py = Math.random() * 512;
      x.moveTo(px, py);
      for (let k = 0; k < 4; k++) {
        const nx = px + (Math.random() - 0.5) * 240;
        const ny = py + (Math.random() - 0.5) * 240;
        x.quadraticCurveTo(nx + 40, ny + 40, nx, ny);
        px = nx;
        py = ny;
      }
      x.stroke();
    }
    x.strokeStyle = 'rgba(128,134,146,0.30)';
    x.lineWidth = 2;
    for (let g = 0; g <= 4; g++) {
      x.beginPath();
      x.moveTo(g * 128, 0);
      x.lineTo(g * 128, 512);
      x.stroke();
      x.beginPath();
      x.moveTo(0, g * 128);
      x.lineTo(512, g * 128);
      x.stroke();
    }
    const t = keep(new THREE.CanvasTexture(c));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(5.5, 4.5);
    t.anisotropy = 8;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* ---------------------------------------------------------------- room */
  function buildRoom() {
    const g = new THREE.Group();

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d),
      keep(new THREE.MeshStandardMaterial({ map: marbleTexture(), roughness: 0.28, metalness: 0.05, color: 0xffffff })));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    g.add(floor);

    const edge = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w + 0.5, 0.18, ROOM.d + 0.5), MAT.wallTrim);
    edge.position.y = -0.11;
    g.add(edge);

    const back = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w, ROOM.h, 0.22), MAT.wall);
    back.position.set(0, ROOM.h / 2, -ROOM.d / 2 - 0.11);
    back.receiveShadow = true;
    g.add(back);

    const left = new THREE.Mesh(new THREE.BoxGeometry(0.22, ROOM.h, ROOM.d), MAT.wall);
    left.position.set(-ROOM.w / 2 - 0.11, ROOM.h / 2, 0);
    left.receiveShadow = true;
    g.add(left);

    const right = new THREE.Mesh(new THREE.BoxGeometry(0.22, ROOM.h, ROOM.d), MAT.wall);
    right.position.set(ROOM.w / 2 + 0.11, ROOM.h / 2, 0);
    right.receiveShadow = true;
    g.add(right);

    // walnut slats on the back wall
    const slatCount = Math.floor((ROOM.w - 2.4) / 0.78);
    for (let i = 0; i < slatCount; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.5, 0.07), MAT.walnutDk);
      slat.position.set(-ROOM.w / 2 + 1.3 + i * 0.78, 1.35, -ROOM.d / 2 + 0.04);
      g.add(slat);
    }

    // baseboards
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w, 0.14, 0.05), MAT.wallTrim);
    b1.position.set(0, 0.07, -ROOM.d / 2 + 0.03);
    g.add(b1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, ROOM.d), MAT.wallTrim);
    b2.position.set(-ROOM.w / 2 + 0.03, 0.07, 0);
    g.add(b2);
    const b3 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, ROOM.d), MAT.wallTrim);
    b3.position.set(ROOM.w / 2 - 0.03, 0.07, 0);
    g.add(b3);

    // central rug
    const rug = new THREE.Mesh(new THREE.CircleGeometry(2.9, 48),
      keep(new THREE.MeshStandardMaterial({ color: 0x2a2f3b, roughness: 1 })));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.012, -0.6);
    rug.receiveShadow = true;
    g.add(rug);
    const rugRing = new THREE.Mesh(new THREE.RingGeometry(2.68, 2.84, 48),
      keep(new THREE.MeshStandardMaterial({ color: 0x4b4335, roughness: 0.9 })));
    rugRing.rotation.x = -Math.PI / 2;
    rugRing.position.set(0, 0.016, -0.6);
    g.add(rugRing);

    // the wall behind the CEO: a framed walnut panel with the company mark
    const panel = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.35, 0.06), MAT.walnutDk);
    panel.position.set(0, 2.45, -ROOM.d / 2 + 0.12);
    g.add(panel);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(4.56, 1.5, 0.03), MAT.gold);
    frame.position.set(0, 2.45, -ROOM.d / 2 + 0.07);
    g.add(frame);
    [0xe0b04a, 0x37b6ff, 0x35d0ba, 0x7d6cf0].forEach(function (c, i) {
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.04),
        keep(new THREE.MeshBasicMaterial({ color: c })));
      dot.position.set(-1.3 + i * 0.86, 2.45, -ROOM.d / 2 + 0.16);
      g.add(dot);
    });

    // plants in the corners
    [[-7.7, 6.2], [7.7, -6.2], [7.7, 6.2], [-7.7, -6.2]].forEach(function (p) {
      g.add(plant(p[0], p[1]));
    });

    return g;
  }

  function plant(x, z) {
    const g = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.44, 16), std(0x3a3f48, 0.85));
    pot.position.y = 0.22;
    pot.castShadow = true;
    pot.receiveShadow = true;
    g.add(pot);
    const leafMat = std(0x2f6b47, 0.85);
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.85, 7), leafMat);
      const a = (i / 7) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.13, 0.85 + Math.random() * 0.25, Math.sin(a) * 0.13);
      leaf.rotation.set(Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35);
      leaf.castShadow = true;
      g.add(leaf);
    }
    g.position.set(x, 0, z);
    return g;
  }

  /* ---------------------------------------------------------------- desk */
  function screenTexture(colorHex) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 160;
    const x = c.getContext('2d');
    x.fillStyle = '#0b1220';
    x.fillRect(0, 0, 256, 160);
    x.fillStyle = colorHex;
    x.fillRect(0, 0, 256, 18);
    x.fillStyle = 'rgba(255,255,255,0.16)';
    for (let i = 0; i < 7; i++) {
      const w = 40 + Math.random() * 170;
      x.fillRect(18, 38 + i * 16, w, 7);
    }
    x.fillStyle = 'rgba(255,255,255,0.30)';
    x.fillRect(18, 24, 90, 6);
    const t = keep(new THREE.CanvasTexture(c));
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function buildDesk(seat) {
    const g = new THREE.Group();
    g.position.set(seat.x, 0, seat.z);
    g.rotation.y = seat.ry;

    const w = seat.lead ? 2.45 : 1.95;
    const d = 1.0;

    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, d), MAT.walnut);
    top.position.y = 0.75;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    const apron = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.16, d - 0.1), MAT.walnutDk);
    apron.position.y = 0.66;
    g.add(apron);

    [-1, 1].forEach(function (s) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, d - 0.1), MAT.walnutDk);
      side.position.set(s * (w / 2 - 0.06), 0.36, 0);
      side.castShadow = true;
      g.add(side);
    });

    // monitor, pushed to one side so the character's face stays visible
    const mon = new THREE.Group();
    mon.position.set(-w * 0.3, 0.79, -0.28);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.2), MAT.metal);
    mon.add(foot);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.26, 10), MAT.metal);
    stem.position.y = 0.14;
    mon.add(stem);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.44, 0.04), MAT.plastic);
    bezel.position.y = 0.46;
    bezel.castShadow = true;
    mon.add(bezel);
    const screenMat = keep(new THREE.MeshStandardMaterial({
      map: screenTexture('#8a94a6'),
      emissive: new THREE.Color(0x8a94a6),
      emissiveIntensity: 0.55,
      roughness: 0.35,
    }));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.38), screenMat);
    screen.position.set(0, 0.46, 0.025);
    mon.add(screen);
    mon.rotation.x = -0.06;
    g.add(mon);

    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.025, 0.17), MAT.dark);
    kb.position.set(w * 0.16, 0.8, 0.06);
    g.add(kb);
    const mouse = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), MAT.dark);
    mouse.scale.set(1, 0.55, 1.4);
    mouse.position.set(w * 0.16 + 0.36, 0.81, 0.06);
    g.add(mouse);

    const stripMat = keep(new THREE.MeshBasicMaterial({ color: 0x8a94a6 }));
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.025, 0.02), stripMat);
    strip.position.set(0, 0.705, d / 2 - 0.02);
    g.add(strip);

    const glowMat = keep(new THREE.MeshBasicMaterial({
      color: 0x8a94a6, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1.15, 32), glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.02, 0.3);
    g.add(glow);

    const light = new THREE.PointLight(0x8a94a6, 0.0, 5.5, 2);
    light.position.set(0, 1.35, 0.35);
    g.add(light);

    const chair = new THREE.Group();
    chair.position.set(0, 0, CHAIR_OFFSET);
    const seatMesh = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.5), MAT.fabric);
    seatMesh.position.y = SEAT_Y;
    seatMesh.castShadow = true;
    chair.add(seatMesh);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.07), MAT.fabric);
    back.position.set(0, SEAT_Y + 0.36, 0.24);
    back.castShadow = true;
    chair.add(back);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 10), MAT.metal);
    post.position.y = 0.26;
    chair.add(post);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.04, 5), MAT.metal);
    base.position.y = 0.05;
    chair.add(base);
    g.add(chair);

    if (seat.lead) {
      const plat = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 2.9), MAT.walnut);
      plat.position.set(0, 0.08, -0.35);
      plat.receiveShadow = true;
      plat.castShadow = true;
      g.add(plat);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(4.44, 0.03, 0.05), MAT.gold);
      trim.position.set(0, 0.165, 1.24);
      g.add(trim);
      g.position.y = 0.16;
    }

    scene.add(g);

    return {
      group: g, screenMat: screenMat, stripMat: stripMat, glowMat: glowMat, light: light,
      seatY: SEAT_Y + (seat.lead ? 0.16 : 0),
    };
  }

  /* ----------------------------------------------------------- character */
  function buildCharacter(person, seat) {
    const look = lookFor(person.slug);
    const root = new THREE.Group();

    const skin = std(0xffdcc2, 0.72);
    const hairM = std(look.hair, 0.5);
    const suitM = std(look.suit, 0.72);
    const shirtM = std(look.shirt, 0.8);
    const accentM = keep(new THREE.MeshStandardMaterial({
      color: look.color, roughness: 0.45, emissive: new THREE.Color(look.color), emissiveIntensity: 0.35,
    }));
    const pantsM = std(0x22283a, 0.85);
    const shoeM = std(0x12141a, 0.45);

    const legs = new THREE.Group();
    legs.position.y = 0.62;
    root.add(legs);
    [-0.105, 0.105].forEach(function (dx) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.34, 4, 10), pantsM);
      leg.position.set(dx, -0.25, 0);
      leg.castShadow = true;
      legs.add(leg);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.25), shoeM);
      shoe.position.set(dx, -0.45, 0.05);
      shoe.castShadow = true;
      legs.add(shoe);
    });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.26, 6, 14), suitM);
    torso.position.y = 0.8;
    torso.castShadow = true;
    root.add(torso);

    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.3, 0.06), shirtM);
    shirt.position.set(0, 0.83, 0.14);
    root.add(shirt);

    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.02), accentM);
    badge.position.set(-0.12, 0.88, 0.15);
    root.add(badge);

    const arms = [];
    [-1, 1].forEach(function (s) {
      const arm = new THREE.Group();
      arm.position.set(s * 0.215, 0.94, 0);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.26, 4, 10), suitM);
      upper.position.y = -0.17;
      upper.castShadow = true;
      arm.add(upper);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), skin);
      hand.position.y = -0.35;
      arm.add(hand);
      arm.rotation.z = s * 0.1;
      root.add(arm);
      arms.push(arm);
    });

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.09, 10), skin);
    neck.position.y = 1.03;
    root.add(neck);

    const head = new THREE.Group();
    head.position.y = 1.28;
    root.add(head);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 24), skin);
    skull.scale.set(1, 1.06, 0.97);
    skull.castShadow = true;
    head.add(skull);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.313, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.42), hairM);
    cap.scale.set(1.02, 1.12, 1.04);
    cap.position.y = 0.01;
    head.add(cap);

    const nape = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.64), hairM);
    nape.position.set(0, 0, -0.08);
    nape.scale.set(0.98, 1.02, 0.84);
    head.add(nape);

    [[-0.2, 0.105], [-0.1, 0.165], [0, 0.185], [0.1, 0.165], [0.2, 0.105]].forEach(function (f) {
      const fr = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), hairM);
      fr.position.set(f[0], f[1], 0.225 - Math.abs(f[0]) * 0.22);
      fr.scale.set(1.05, 0.95, 0.55);
      fr.rotation.z = -f[0] * 1.1;
      head.add(fr);
    });

    [-1, 1].forEach(function (s) {
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.24, 4, 8), hairM);
      lock.position.set(s * 0.268, -0.03, 0.03);
      lock.rotation.z = s * 0.12;
      head.add(lock);
    });

    const eyes = [];
    [-0.105, 0.105].forEach(function (ex) {
      const eye = new THREE.Group();
      eye.position.set(ex, 0.012, 0.266);
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.076, 18, 16), keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 })));
      white.scale.set(0.95, 1.2, 0.42);
      eye.add(white);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.046, 18, 16), keep(new THREE.MeshStandardMaterial({ color: 0x1d2740, roughness: 0.1, metalness: 0.15 })));
      iris.position.set(0, -0.004, 0.024);
      iris.scale.set(1, 1.12, 0.32);
      eye.add(iris);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), keep(new THREE.MeshBasicMaterial({ color: 0xffffff })));
      glint.position.set(0.016, 0.026, 0.038);
      eye.add(glint);
      head.add(eye);
      eyes.push(eye);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.017, 0.02), hairM);
      brow.position.set(ex, 0.132, 0.262);
      brow.rotation.z = ex > 0 ? -0.13 : 0.13;
      head.add(brow);
    });

    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.013, 0.012), keep(new THREE.MeshStandardMaterial({ color: 0x9c4a45, roughness: 0.6 })));
    mouth.position.set(0, -0.112, 0.275);
    head.add(mouth);

    /* floating state bubble: name, state, task */
    const bcanvas = document.createElement('canvas');
    bcanvas.width = 640;
    bcanvas.height = 256;
    const bctx = bcanvas.getContext('2d');
    const btex = keep(new THREE.CanvasTexture(bcanvas));
    btex.encoding = THREE.sRGBEncoding;
    const bmat = keep(new THREE.SpriteMaterial({ map: btex, transparent: true, depthTest: false, depthWrite: false }));
    const bubble = new THREE.Sprite(bmat);
    bubble.scale.set(2.35, 0.94, 1);
    bubble.position.set(0, 2.3, 0);
    bubble.renderOrder = 10;
    root.add(bubble);

    const haloMat = keep(new THREE.MeshBasicMaterial({
      color: 0x8a94a6, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 36), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.022;
    scene.add(halo);

    scene.add(root);
    root.userData.employeeId = person.id;

    return {
      id: person.id,
      slug: person.slug,
      name: person.name,
      nameAr: person.nameAr,
      root: root, head: head, legs: legs, arms: arms, eyes: eyes,
      bubble: bubble, bctx: bctx, btex: btex, halo: halo, haloMat: haloMat,
      state: 'idle', task: '', phase: Math.random() * 10,
      mode: 'idle', walk: null, blinkAt: 1 + Math.random() * 3, seated: false,
      seat: new THREE.Vector3(),
      seatY: SEAT_Y,
      facing: seat.ry + Math.PI,
    };
  }

  /* --------------------------------------------------------- bubble text */
  let fontFamily = 'system-ui, sans-serif';
  function readFontFamily() {
    try {
      const family = window.getComputedStyle(document.body).fontFamily;
      if (family) fontFamily = family;
    } catch {
      /* keep the fallback */
    }
  }

  function drawBubble(ch) {
    const ctx = ch.bctx;
    const W = 640;
    const H = 256;
    const st = STATES[ch.state] || STATES.idle;
    const arabic = lang === 'ar';
    ctx.clearRect(0, 0, W, H);
    ctx.direction = arabic ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const boxH = 186;
    roundRect(ctx, 8, 6, W - 16, boxH, 30);
    ctx.fillStyle = 'rgba(9,12,19,0.90)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = st.color;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(W / 2 - 26, boxH + 2);
    ctx.lineTo(W / 2, boxH + 50);
    ctx.lineTo(W / 2 + 26, boxH + 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(9,12,19,0.90)';
    ctx.fill();
    ctx.strokeStyle = st.color;
    ctx.stroke();

    ctx.fillStyle = 'rgba(198,207,222,0.95)';
    ctx.font = '500 34px ' + fontFamily;
    ctx.fillText(arabic ? ch.nameAr || ch.name : ch.name, W / 2, 48);

    ctx.fillStyle = st.color;
    ctx.font = '700 52px ' + fontFamily;
    ctx.fillText(arabic ? st.ar : st.en, W / 2, 106);

    ctx.fillStyle = 'rgba(226,233,244,0.92)';
    ctx.font = '400 30px ' + fontFamily;
    const idle = arabic ? IDLE_WORDS.ar : IDLE_WORDS.en;
    ctx.fillText(truncate(ch.task || idle, 34), W / 2, 160);

    ch.btex.needsUpdate = true;
  }

  /* --------------------------------------------------------------- build */
  scene.add(buildRoom());

  let keyLight = null;
  function buildLights() {
    scene.add(new THREE.HemisphereLight(0xc3d4f2, 0x1b2029, 0.55));

    const key = new THREE.DirectionalLight(0xfff1d8, 1.15);
    key.position.set(11, 18, 13);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -16;
    key.shadow.camera.right = 16;
    key.shadow.camera.top = 16;
    key.shadow.camera.bottom = -16;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 70;
    key.shadow.bias = -0.0006;
    scene.add(key);
    keyLight = key;

    const fill = new THREE.DirectionalLight(0x8fb4ff, 0.28);
    fill.position.set(-14, 11, -7);
    scene.add(fill);

    const warm = new THREE.PointLight(0xffd2a0, 0.45, 24, 2);
    warm.position.set(-0.6, 3.1, 1.6);
    scene.add(warm);

    [[-4.4, 3.0, 0.4], [4.4, 3.0, 0.4], [0, 3.0, 5.4]].forEach(function (p) {
      const l = new THREE.PointLight(0xfff0d8, 0.5, 12, 2);
      l.position.set(p[0], p[1], p[2]);
      scene.add(l);
    });
  }
  buildLights();

  /* seat the roster: a known desk for a known role, then whatever is left */
  const roster = Array.isArray(options.employees) ? options.employees.slice() : [];
  const seats = [];
  const used = new Set();
  roster.forEach(function (person) {
    let index = DESKS.findIndex(function (d) { return d.slug === person.slug; });
    if (index < 0 || used.has(index)) index = DESKS.findIndex(function (d, i) { return !used.has(i) && !d.lead; });
    if (index < 0) return;
    used.add(index);
    seats.push({ person: person, seat: DESKS[index] });
  });

  const desks = {};
  const chars = [];

  seats.forEach(function (entry, i) {
    const person = entry.person;
    const seat = entry.seat;
    const desk = buildDesk(seat);
    const ch = buildCharacter(person, seat);
    desk.group.userData.employeeId = person.id;

    const v = new THREE.Vector3(0, 0, CHAIR_OFFSET);
    v.applyAxisAngle(new THREE.Vector3(0, 1, 0), seat.ry);
    v.x += seat.x;
    v.z += seat.z;
    ch.seat.set(v.x, 0, v.z);
    ch.seatY = desk.seatY;

    const spawnAngle = Math.PI * 0.15 + i * 0.22;
    ch.root.position.set(Math.cos(spawnAngle) * 2.4, 0, 0.2 + Math.sin(spawnAngle) * 1.8);
    ch.root.rotation.y = ch.facing;
    ch.halo.position.set(ch.root.position.x, 0.022, ch.root.position.z);
    ch.desk = desk;

    desks[person.id] = desk;
    chars.push(ch);
  });

  const byId = {};
  chars.forEach(function (ch) { byId[ch.id] = ch; });

  /* ---------------------------------------------------------- state feed */
  function setState(ch, state, label) {
    if (!STATES[state]) state = 'idle';
    const changed = ch.state !== state;
    ch.state = state;
    if (label !== undefined) ch.task = label || '';
    if (changed || label !== undefined) drawBubble(ch);

    const st = STATES[state];
    const d = ch.desk;
    if (!d) return;
    d.stripMat.color.setHex(st.hex);
    d.glowMat.color.setHex(st.hex);
    d.glowMat.opacity = state === 'idle' ? 0.06 : 0.4;
    d.light.color.setHex(st.hex);
    d.light.intensity = state === 'idle' ? 0.0 : 0.9;
    d.screenMat.emissive.setHex(st.hex);
    if (changed) {
      d.screenMat.map = screenTexture(st.color);
      d.screenMat.needsUpdate = true;
    }
    d.screenMat.emissiveIntensity = state === 'idle' ? 0.25 : 0.85;

    ch.haloMat.color.setHex(st.hex);
    ch.haloMat.opacity = state === 'idle' ? 0.18 : 0.5;
  }

  /* ------------------------------------------------------------- walking */
  function walkTo(ch, vec, done) {
    ch.mode = 'walk';
    ch.walk = {
      from: ch.root.position.clone(),
      to: new THREE.Vector3(vec.x, 0, vec.z),
      t0: clock.elapsedTime,
      dur: Math.max(0.9, ch.root.position.distanceTo(new THREE.Vector3(vec.x, 0, vec.z)) / 2.1),
      done: done,
    };
    ch.seated = false;
    ch.root.rotation.y = Math.atan2(ch.walk.to.x - ch.walk.from.x, ch.walk.to.z - ch.walk.from.z);
  }

  function sit(ch) {
    ch.mode = 'sit';
    ch.seated = true;
    ch.root.position.set(ch.seat.x, ch.seatY - 0.62, ch.seat.z);
    ch.root.rotation.y = ch.facing;
    ch.legs.rotation.x = -1.42;
    ch.arms.forEach(function (arm, i) {
      arm.rotation.x = -0.55;
      arm.rotation.z = (i === 0 ? -1 : 1) * 0.12;
    });
  }

  /* ------------------------------------------------------- selection */
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hovered = null;

  function pickAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const roots = chars.map(function (ch) { return ch.root; });
    const hits = raycaster.intersectObjects(roots, true);
    for (const hit of hits) {
      let node = hit.object;
      while (node) {
        if (node.userData && node.userData.employeeId) return node.userData.employeeId;
        node = node.parent;
      }
    }
    return null;
  }

  let down = null;
  function onPointerDown(event) {
    down = { x: event.clientX, y: event.clientY, t: Date.now(), az: cam.az, el: cam.el };
    canvas.classList.add('dragging');
  }
  function onPointerMove(event) {
    if (down) {
      cam.az = down.az - (event.clientX - down.x) * 0.006;
      cam.el = Math.max(0.28, Math.min(1.15, down.el + (event.clientY - down.y) * 0.004));
      placeCamera();
      return;
    }
    const now = Date.now();
    if (now - (onPointerMove.last || 0) < 140) return;
    onPointerMove.last = now;
    const id = pickAt(event.clientX, event.clientY);
    if (id !== hovered) {
      hovered = id;
      canvas.style.cursor = id ? 'pointer' : 'grab';
    }
  }
  function onPointerUp(event) {
    canvas.classList.remove('dragging');
    if (!down) return;
    const moved = Math.abs(event.clientX - down.x) + Math.abs(event.clientY - down.y);
    const quick = Date.now() - down.t < 500;
    down = null;
    if (moved > 8 || !quick) return;
    onSelect(pickAt(event.clientX, event.clientY));
  }
  function onWheel(event) {
    event.preventDefault();
    cam.dist = Math.max(MIN_DIST, Math.min(MAX_DIST, cam.dist + Math.sign(event.deltaY) * 1.6));
    placeCamera();
  }

  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  /* ------------------------------------------------------------ animation */
  let frames = 0;
  let perfDone = false;
  let raf = 0;

  function animate() {
    raf = requestAnimationFrame(animate);
    clock.getDelta(); // keeps clock.elapsedTime moving; the frame's delta is not used
    const t = clock.elapsedTime;

    // one look at the frame rate: a laptop that cannot hold 26fps loses the
    // shadows rather than the whole screen
    if (!perfDone) {
      frames++;
      if (t > 2.5) {
        if (frames / t < 26 && keyLight) {
          keyLight.castShadow = false;
          renderer.setPixelRatio(1);
          renderer.shadowMap.enabled = false;
        }
        perfDone = true;
      }
    }

    chars.forEach(function (ch) {
      const ph = ch.phase;

      if (ch.mode === 'walk' && ch.walk) {
        const w = ch.walk;
        const p = Math.min((t - w.t0) / w.dur, 1);
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        ch.root.position.x = w.from.x + (w.to.x - w.from.x) * e;
        ch.root.position.z = w.from.z + (w.to.z - w.from.z) * e;
        ch.root.position.y = Math.abs(Math.sin(p * Math.PI * w.dur * 4.2)) * 0.055;
        ch.legs.rotation.x = Math.sin(t * 13) * 0.55;
        ch.arms.forEach(function (arm, i) {
          arm.rotation.x = Math.sin(t * 13 + (i ? 0 : Math.PI)) * 0.45;
        });
        ch.head.rotation.z = Math.sin(t * 6) * 0.03;
        if (p >= 1) {
          const cb = w.done;
          ch.walk = null;
          if (cb) cb();
        }
      } else if (ch.seated) {
        ch.root.position.y = ch.seatY - 0.62 + Math.sin(t * 1.7 + ph) * 0.008;
        ch.head.rotation.y = Math.sin(t * 0.9 + ph) * 0.12;
        ch.head.rotation.x = 0.04 + Math.sin(t * 1.3 + ph) * 0.03;
        ch.arms.forEach(function (arm, i) {
          arm.rotation.x = -0.62 + Math.sin(t * 1.5 + ph + i) * 0.06;
        });
        if (ch.state === 'working') {
          ch.arms.forEach(function (arm, i) {
            arm.rotation.x = -0.72 + Math.sin(t * 9 + i * 2) * 0.09;
          });
          ch.head.rotation.x = 0.12 + Math.sin(t * 3) * 0.02;
        }
        if (ch.state === 'thinking') {
          ch.head.rotation.y = Math.sin(t * 1.4 + ph) * 0.3;
          ch.head.rotation.z = Math.sin(t * 1.1) * 0.07;
        }
      } else {
        ch.root.position.y = Math.sin(t * 1.8 + ph) * 0.022;
        ch.head.rotation.y = Math.sin(t * 0.7 + ph) * 0.22;
        ch.head.rotation.z = Math.sin(t * 0.5 + ph) * 0.04;
        ch.arms.forEach(function (arm, i) {
          arm.rotation.x = Math.sin(t * 1.2 + ph + i) * 0.07;
        });
      }

      if (t > ch.blinkAt) {
        const b = (t - ch.blinkAt) / 0.14;
        const k = b < 1 ? 1 - Math.sin(b * Math.PI) * 0.92 : 1;
        ch.eyes.forEach(function (e) { e.scale.y = k; });
        if (b > 1) {
          ch.eyes.forEach(function (e) { e.scale.y = 1; });
          ch.blinkAt = t + 2.2 + Math.random() * 3.5;
        }
      }

      ch.halo.position.x = ch.root.position.x;
      ch.halo.position.z = ch.root.position.z;
      const pulse = ch.state === 'working' ? 0.5 + Math.sin(t * 5) * 0.18
        : ch.state === 'thinking' ? 0.42 + Math.sin(t * 3) * 0.12
          : ch.state === 'done' ? 0.55
            : ch.state === 'failed' ? 0.45 : 0.18;
      ch.haloMat.opacity = pulse;
      ch.halo.scale.setScalar(ch.state === 'done' ? 1.08 + Math.sin(t * 4) * 0.05 : 1);

      const d = ch.desk;
      if (d && d.light.intensity > 0) d.light.intensity = 0.75 + Math.sin(t * 3 + ph) * 0.15;

      ch.bubble.position.y = (ch.seated ? 2.13 : 2.2) + Math.sin(t * 1.4 + ph) * 0.03;
    });

    renderer.render(scene, camera);
  }

  /* -------------------------------------------------------------- resize */
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // keep the whole floor in frame on a narrow window
    cam.dist = BASE_DIST * Math.max(1, Math.min(1.9, 1.5 / camera.aspect));
    placeCamera();
  }

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  if (observer) observer.observe(canvas);
  window.addEventListener('resize', resize);

  /* ----------------------------------------------------------------- init */
  readFontFamily();
  resize();
  placeCamera();
  animate();

  chars.forEach(function (ch, i) {
    setTimeout(function () {
      walkTo(ch, ch.seat, function () { sit(ch); });
    }, 200 + i * 180);
  });

  function redrawAll() {
    chars.forEach(drawBubble);
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      readFontFamily();
      redrawAll();
    }).catch(function () { redrawAll(); });
  } else {
    redrawAll();
  }

  /* ------------------------------------------------------------ the API */
  return {
    /** The only way state enters this scene: one entry per employee id. */
    apply: function (entries) {
      if (!entries) return;
      Object.keys(entries).forEach(function (id) {
        const ch = byId[id];
        const entry = entries[id];
        if (!ch || !entry) return;
        setState(ch, entry.state, entry.label);
      });
    },
    setLang: function (next) {
      const value = next === 'ar' ? 'ar' : 'en';
      if (value === lang) return;
      lang = value;
      redrawAll();
    },
    focus: function (id) {
      const ch = byId[id];
      if (!ch) return;
      target.set(ch.root.position.x * 0.5, 0.9, ch.root.position.z * 0.5 - 0.3);
      placeCamera();
    },
    resize: resize,
    dispose: function () {
      cancelAnimationFrame(raf);
      if (observer) observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('wheel', onWheel);
      disposables.forEach(function (item) {
        if (item && typeof item.dispose === 'function') item.dispose();
      });
      scene.traverse(function (object) {
        if (object.geometry) object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach(function (m) { if (m.dispose) m.dispose(); });
        else if (material && material.dispose) material.dispose();
      });
      renderer.dispose();
    },
  };
}
