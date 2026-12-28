/**
 * AI Office: the view layer for the NEXVORA floor.
 * ----------------------------------------------------------------------------
 * This file draws the room, the eight desks and the eight people, and plays the
 * animations. It does NOT think and it does NOT invent state. Everything it
 * shows arrives through one call:
 *
 *     office.apply({ '<employee-id>': { state: 'working', label: 'The brief' } })
 *
 * The React component next to this file polls `/api/world/office` and calls
 * `apply` with what the database said. There is no timer in here that changes a
 * state, no random task and no demo loop: if the database says nothing is
 * running, nobody moves.
 *
 * The look: a night floor in a tower. Dark stone, walnut and black metal, a
 * glass wall onto the city, curved LED coves in the ceiling, glowing desks, and
 * people built from real 3D bodies rather than blocks. Everything is drawn from
 * code and procedural textures, so the page ships no model files and nothing in
 * it carries a third-party licence.
 */

import * as THREE from 'three';
import { lookFor } from './roster.ts';
import { createPost, loadEnvironment, loadSurfaces, applySurfaces } from './photoreal.js';

/* ---------------------------------------------------------------- states */
/* Colours are the console's, plus one for a run that ended badly: a green
   "done" on a failed task would be a lie the room tells. */
const STATES = {
  idle: { ar: 'فاضي', en: 'idle', color: '#8a94a6', hex: 0x8a94a6 },
  thinking: { ar: 'بيفكر', en: 'thinking', color: '#f2b544', hex: 0xf2b544 },
  working: { ar: 'بيشتغل', en: 'working', color: '#37b6ff', hex: 0x37b6ff },
  done: { ar: 'خلص', en: 'done', color: '#43d17c', hex: 0x43d17c },
  failed: { ar: 'اتوقفت', en: 'stopped', color: '#ff6b6b', hex: 0xff6b6b },
  /* not a database state: the owner's colour, and the word on his tag */
  owner: { ar: 'المالك', en: 'owner', color: '#e8c877', hex: 0xe8c877 },
};

const IDLE_WORDS = { ar: 'مستني شغل', en: 'waiting for work' };

/* ------------------------------------------------------------------ room */
/* A floor, not a corridor: the CEO at the head, three desks down each wall,
   the COO at the desk facing the room. */
const ROOM = { w: 17, d: 14, h: 7.2 };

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

/* -------------------------------------------------------- the owner, MY */
/* MY is the owner of the company, not a member of the roster: no department,
   no budget and no task history, so he is not in the eight-person dock and no
   database row feeds him. He has his own office on the floor, and a panel that
   says what he is. */
export const OWNER_ID = 'owner-my';
const OWNER = { id: OWNER_ID, slug: 'owner', name: 'MY', nameAr: 'MY' };
const OWNER_WORDS = { ar: 'المكتب الخاص', en: 'private office' };

/* His corner office: the building's two walls (the city glass and the stone
   back wall) plus two new glass walls onto the floor, one step up. */
const OFFICE = { x0: -8.5, x1: -4.35, z0: -7, z1: -3.65, step: 0.14 };
const OWNER_SEAT = { x: -6.45, z: -5.55, ry: Math.PI, owner: true };

/* The meeting room, on the same floor: glass on the two sides that face the
   floor, stone on the wall the board hangs from. */
const MEETING = { x0: 8.5, x1: 14.6, z0: -7, z1: 2.6 };
const MEETING_DOOR = { z: 0.4, w: 1.4 };

const CHAIR_OFFSET = 0.82;
const SEAT_Y = 0.46;
const BASE_DIST = 11.9;
const MIN_DIST = 6;
/* How many device pixels the room is drawn with. A retina laptop reports 2,
   which quadruples the fragment work of every pass; 1.25 keeps the edges
   clean and gives the frame rate back. */
const DPR_CAP = 1.25;
/* Eye height and walking speed for the free-navigation mode. */
const EYE_HEIGHT = 1.62;
const WALK_SPEED = 2.8;
const MAX_DIST = 28;

/* --------------------------------------------------------------- helpers */
/* A fixed seed: the grain in the wood and the windows in the towers have to be
   the same on every load, or the room flickers between frames of a reload. */
function seeded(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return function () {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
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

/* ------------------------------------------------------------------ maps */
/* Every surface in the room is painted here, on a 2D canvas, then handed to
   the renderer as a texture. No image files, no downloads. */

function canvasTexture(width, height, draw, options) {
  const opts = options || {};
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  if (opts.srgb !== false) texture.encoding = THREE.sRGBEncoding;
  if (opts.repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Walnut: warm, open grain, a few darker veins. Used on every desk top. */
function woodMap() {
  return canvasTexture(1024, 512, function (ctx, w, h) {
    const rand = seeded(7);
    ctx.fillStyle = '#5a3a25';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const y = rand() * h;
      const amp = 6 + rand() * 26;
      const dark = rand() > 0.55;
      ctx.beginPath();
      ctx.strokeStyle = dark
        ? 'rgba(46,27,16,' + (0.1 + rand() * 0.35).toFixed(3) + ')'
        : 'rgba(140,95,58,' + (0.06 + rand() * 0.22).toFixed(3) + ')';
      ctx.lineWidth = 0.6 + rand() * 3.4;
      ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 24) {
        ctx.lineTo(x, y + Math.sin((x / w) * Math.PI * 2 + i) * amp * 0.12 + Math.sin(x * 0.011 + i) * amp * 0.06);
      }
      ctx.stroke();
    }
    /* a couple of knots, so the grain is not uniform across eight desks */
    for (let k = 0; k < 3; k++) {
      const cx = 120 + rand() * (w - 240);
      const cy = 80 + rand() * (h - 160);
      for (let r = 26; r > 2; r -= 3) {
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(40,23,13,' + (0.05 + (26 - r) / 90).toFixed(3) + ')';
        ctx.lineWidth = 1.4;
        ctx.ellipse(cx, cy, r * 1.9, r, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const sheen = ctx.createLinearGradient(0, 0, 0, h);
    sheen.addColorStop(0, 'rgba(255,225,190,0.10)');
    sheen.addColorStop(0.5, 'rgba(0,0,0,0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
  }, { repeat: [1, 1] });
}

/** Polished stone floor: dark, with faint veining and a wide soft mottle. */
function floorMap() {
  return canvasTexture(1024, 1024, function (ctx, w, h) {
    const rand = seeded(23);
    ctx.fillStyle = '#23262e';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 60 + rand() * 220;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(58,63,74,' + (0.05 + rand() * 0.07).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 26; i++) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(150,160,178,' + (0.02 + rand() * 0.05).toFixed(3) + ')';
      ctx.lineWidth = 0.6 + rand() * 2.2;
      let px = rand() * w;
      let py = rand() * h;
      ctx.moveTo(px, py);
      for (let k = 0; k < 5; k++) {
        const nx = px + (rand() - 0.5) * 320;
        const ny = py + (rand() - 0.5) * 320;
        ctx.quadraticCurveTo(nx + 60, ny + 20, nx, ny);
        px = nx;
        py = ny;
      }
      ctx.stroke();
    }
    /* stone joints, 1.7m apart on the real floor */
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 3;
    for (let g = 0; g <= 4; g++) {
      ctx.beginPath();
      ctx.moveTo((g * w) / 4, 0);
      ctx.lineTo((g * w) / 4, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, (g * h) / 4);
      ctx.lineTo(w, (g * h) / 4);
      ctx.stroke();
    }
  }, { repeat: [4.5, 3.7] });
}

/** Roughness for the floor: polished in the traffic lanes, satin everywhere else. */
function floorRoughMap() {
  return canvasTexture(512, 512, function (ctx, w, h) {
    const rand = seeded(41);
    ctx.fillStyle = '#6a6a6a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 10 + rand() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const v = rand() > 0.5 ? 255 : 0;
      g.addColorStop(0, 'rgba(' + v + ',' + v + ',' + v + ',0.10)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, { srgb: false, repeat: [3, 3] });
}

/** The dark stone the back wall is clad in: quiet, slightly veined. */
function stoneMap() {
  return canvasTexture(512, 512, function (ctx, w, h) {
    const rand = seeded(63);
    ctx.fillStyle = '#20232a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(126,136,152,' + (0.02 + rand() * 0.05).toFixed(3) + ')';
      ctx.lineWidth = 0.5 + rand() * 1.8;
      let px = rand() * w;
      let py = rand() * h;
      ctx.moveTo(px, py);
      for (let k = 0; k < 4; k++) {
        const nx = px + (rand() - 0.5) * 200;
        const ny = py + (rand() - 0.5) * 200;
        ctx.quadraticCurveTo(nx + 30, ny + 10, nx, ny);
        px = nx;
        py = ny;
      }
      ctx.stroke();
    }
  }, { repeat: [2, 1] });
}

/**
 * A monitor: the console's own dashboard, drawn small.
 *
 * `variant` changes the arrangement so eight desks are not eight copies of the
 * same picture, and `accent` is the state colour, so a screen turns blue while
 * the person behind it is working.
 */
function screenMap(accent, variant) {
  return canvasTexture(768, 480, function (ctx, w, h) {
    const rand = seeded(100 + variant * 17);
    ctx.fillStyle = '#070d18';
    ctx.fillRect(0, 0, w, h);

    /* the window chrome */
    ctx.fillStyle = 'rgba(10,18,32,0.95)';
    ctx.fillRect(0, 0, w, 46);
    [0, 1, 2].forEach(function (i) {
      ctx.beginPath();
      ctx.fillStyle = ['#ff6b6b', '#f2b544', '#43d17c'][i];
      ctx.globalAlpha = 0.55;
      ctx.arc(24 + i * 20, 23, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    });
    ctx.fillStyle = 'rgba(226,233,244,0.6)';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText('NEXVORA', 92, 30);
    ctx.fillStyle = 'rgba(226,233,244,0.25)';
    ctx.fillRect(210, 16, 120, 14);

    /* left column: the live chart */
    const cx = 28;
    const cy = 78;
    const cw = w * 0.52;
    const chh = 190;
    ctx.fillStyle = 'rgba(14,23,40,0.9)';
    roundRect(ctx, cx, cy, cw, chh, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,110,140,0.18)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + 12, cy + (chh / 5) * i);
      ctx.lineTo(cx + cw - 12, cy + (chh / 5) * i);
      ctx.stroke();
    }
    const points = [];
    const n = 18;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const value = 0.35 + Math.sin(t * 5 + variant) * 0.16 + rand() * 0.14 + t * 0.12;
      points.push([cx + 16 + t * (cw - 32), cy + chh - 18 - Math.min(0.92, value) * (chh - 44)]);
    }
    const area = ctx.createLinearGradient(0, cy, 0, cy + chh);
    area.addColorStop(0, accent + '66');
    area.addColorStop(1, accent + '00');
    ctx.beginPath();
    ctx.moveTo(points[0][0], cy + chh - 12);
    points.forEach(function (p) { ctx.lineTo(p[0], p[1]); });
    ctx.lineTo(points[points.length - 1][0], cy + chh - 12);
    ctx.closePath();
    ctx.fillStyle = area;
    ctx.fill();
    ctx.beginPath();
    points.forEach(function (p, i) { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.shadowBlur = 0;

    /* right column: three figures and a bar strip */
    const rx = cx + cw + 18;
    const rw = w - rx - 28;
    for (let i = 0; i < 3; i++) {
      const ry = cy + i * 64;
      ctx.fillStyle = 'rgba(14,23,40,0.9)';
      roundRect(ctx, rx, ry, rw, 54, 10);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.85;
      roundRect(ctx, rx + 12, ry + 14, 5, 26, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(226,233,244,0.55)';
      ctx.fillRect(rx + 26, ry + 14, rw * 0.5, 7);
      ctx.fillStyle = 'rgba(226,233,244,0.9)';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText(['$' + (2 + Math.round(rand() * 40)), (20 + Math.round(rand() * 70)) + ' ms', (60 + Math.round(rand() * 40)) + '%'][i], rx + 26, ry + 42);
    }

    /* the table under the chart */
    const ty = cy + chh + 22;
    for (let i = 0; i < 4; i++) {
      const yy = ty + i * 34;
      ctx.fillStyle = i % 2 ? 'rgba(16,26,44,0.55)' : 'rgba(12,20,34,0.85)';
      roundRect(ctx, cx, yy, w - cx - 28, 28, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(226,233,244,0.42)';
      ctx.fillRect(cx + 14, yy + 10, 90 + rand() * 120, 8);
      ctx.fillStyle = i === 0 ? accent : 'rgba(226,233,244,0.22)';
      ctx.fillRect(w - 132, yy + 10, 40, 8);
      ctx.fillStyle = 'rgba(226,233,244,0.16)';
      ctx.fillRect(w - 78, yy + 10, 46, 8);
    }

    /* scanline glass, so the screen reads as a lit surface from a distance */
    const glass = ctx.createLinearGradient(0, 0, w, h);
    glass.addColorStop(0, 'rgba(255,255,255,0.05)');
    glass.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    glass.addColorStop(1, 'rgba(255,255,255,0.04)');
    ctx.fillStyle = glass;
    ctx.fillRect(0, 0, w, h);
  });
}

/** The city, seen through the glass wall: a night skyline with lit windows. */
function skylineMap() {
  return canvasTexture(2048, 1024, function (ctx, w, h) {
    const rand = seeded(91);
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#050912');
    sky.addColorStop(0.45, '#0a1220');
    sky.addColorStop(0.72, '#16263a');
    sky.addColorStop(1, '#2a3a4e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    /* the far haze the city throws up */
    const haze = ctx.createRadialGradient(w * 0.5, h * 0.95, 0, w * 0.5, h * 0.95, h * 0.85);
    haze.addColorStop(0, 'rgba(120,170,220,0.28)');
    haze.addColorStop(0.5, 'rgba(60,100,150,0.10)');
    haze.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, w, h);

    /* three ranks of towers: far ones lighter and hazier, near ones black */
    const ranks = [
      { count: 46, minH: 0.22, maxH: 0.5, base: '#0d1726', alpha: 0.95, light: 0.35 },
      { count: 34, minH: 0.3, maxH: 0.72, base: '#0a111d', alpha: 1, light: 0.5 },
      { count: 22, minH: 0.42, maxH: 0.95, base: '#060a12', alpha: 1, light: 0.75 },
    ];
    ranks.forEach(function (rank, ri) {
      for (let i = 0; i < rank.count; i++) {
        const bw = 30 + rand() * 110;
        const bh = h * (rank.minH + rand() * (rank.maxH - rank.minH));
        const bx = rand() * (w - bw);
        const by = h - bh - 20 - ri * 6;
        ctx.globalAlpha = rank.alpha;
        ctx.fillStyle = rank.base;
        ctx.fillRect(bx, by, bw, bh);
        ctx.globalAlpha = 1;
        /* a lit crown on some towers */
        if (rand() > 0.72) {
          ctx.fillStyle = 'rgba(150,200,255,' + (0.18 + rand() * 0.25).toFixed(2) + ')';
          ctx.fillRect(bx + bw * 0.2, by - 4, bw * 0.6, 4);
        }
        /* windows */
        const cols = Math.max(2, Math.floor(bw / 13));
        const rows = Math.max(3, Math.floor(bh / 17));
        for (let cxi = 0; cxi < cols; cxi++) {
          for (let ryi = 0; ryi < rows; ryi++) {
            if (rand() > 0.42 + rank.light * 0.2) continue;
            const warm = rand() > 0.45;
            const a = (0.12 + rand() * 0.6) * rank.light;
            ctx.fillStyle = warm
              ? 'rgba(255,214,150,' + a.toFixed(3) + ')'
              : 'rgba(168,214,255,' + a.toFixed(3) + ')';
            ctx.fillRect(bx + 6 + cxi * 13, by + 10 + ryi * 17, 7, 9);
          }
        }
      }
    });

    /* the street: a warm band of light at the bottom of the frame */
    const street = ctx.createLinearGradient(0, h - 90, 0, h);
    street.addColorStop(0, 'rgba(255,190,120,0)');
    street.addColorStop(1, 'rgba(255,190,120,0.22)');
    ctx.fillStyle = street;
    ctx.fillRect(0, h - 90, w, 90);
  });
}

/** A tower face for the buildings that stand outside the glass, for parallax. */
function facadeMap() {
  return canvasTexture(256, 512, function (ctx, w, h) {
    const rand = seeded(131);
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, w, h);
    const cols = 8;
    const rows = 20;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (rand() > 0.34) continue;
        const warm = rand() > 0.5;
        const a = 0.25 + rand() * 0.65;
        ctx.fillStyle = warm
          ? 'rgba(255,208,140,' + a.toFixed(2) + ')'
          : 'rgba(150,205,255,' + a.toFixed(2) + ')';
        ctx.fillRect(6 + c * 31, 8 + r * 25, 20, 15);
      }
    }
  }, { repeat: [1, 1] });
}

/** The soft pool of colour a desk throws on the floor. */
function glowMap() {
  return canvasTexture(256, 256, function (ctx, w, h) {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** The company mark, backlit on the wall behind the CEO. */
function signMap() {
  return canvasTexture(1024, 320, function (ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(232,238,248,0.92)';
    ctx.font = '600 96px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('NEXVORA', 40, h * 0.42);
    ctx.fillStyle = 'rgba(120,190,255,0.65)';
    ctx.font = '500 30px system-ui, sans-serif';
    ctx.fillText('AI WORLD', 44, h * 0.72);
    ctx.fillStyle = 'rgba(120,190,255,0.9)';
    ctx.fillRect(44, h * 0.6, 210, 4);
  });
}

/** The keyboard: a grid of keys, so a desk has detail at close range. */
function keyMap() {
  return canvasTexture(256, 128, function (ctx, w, h) {
    ctx.fillStyle = '#0d1016';
    ctx.fillRect(0, 0, w, h);
    const cols = 14;
    const rows = 5;
    const kw = w / cols;
    const kh = h / rows;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        ctx.fillStyle = 'rgba(48,55,68,' + (0.55 + (r === rows - 1 ? 0.2 : 0)).toFixed(2) + ')';
        roundRect(ctx, c * kw + 1.6, r * kh + 1.6, kw - 3.2, kh - 3.2, 2);
        ctx.fill();
      }
    }
  });
}

/**
 * The meeting room's board: an agenda somebody actually wrote on it, with the
 * week's shape in three lines, a small chart and three stickies. Drawn here so
 * the room ships no images.
 */
function boardMap() {
  return canvasTexture(1024, 512, function (ctx, w, h) {
    const rand = seeded(303);
    ctx.fillStyle = '#e8edf2';
    ctx.fillRect(0, 0, w, h);

    /* the ghost of everything wiped off before */
    for (let i = 0; i < 46; i++) {
      ctx.strokeStyle = 'rgba(96,116,138,0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rand() * w, rand() * h);
      ctx.lineTo(rand() * w, rand() * h);
      ctx.stroke();
    }

    ctx.fillStyle = '#1b2735';
    ctx.font = '700 40px system-ui, sans-serif';
    ctx.fillText('NEXVORA', 44, 70);
    ctx.fillStyle = 'rgba(27,39,53,0.55)';
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillText('weekly · الأسبوعي', 44, 106);

    const items = ['Shipped this week', 'In flight', 'Blocked · needs the owner'];
    items.forEach(function (label, i) {
      const y = 186 + i * 80;
      ctx.beginPath();
      ctx.fillStyle = ['#2b7bd6', '#2aa36b', '#c8553d'][i];
      ctx.arc(60, y - 10, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(27,39,53,0.88)';
      ctx.font = '500 29px system-ui, sans-serif';
      ctx.fillText(label, 86, y);
      ctx.fillStyle = 'rgba(27,39,53,0.16)';
      ctx.fillRect(86, y + 12, 300 + (i % 2) * 80, 5);
    });

    /* the chart on the right: a week of cost, drawn as bars */
    const bx = 560;
    const by = 150;
    const bw = 400;
    const bh = 260;
    ctx.strokeStyle = 'rgba(27,39,53,0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, by + bh);
    ctx.lineTo(bx + bw, by + bh);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx, by + bh);
    ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const value = 0.25 + rand() * 0.7;
      const barW = bw / 9;
      const x = bx + 18 + i * (bw / 7.6);
      ctx.fillStyle = i === 6 ? '#2b7bd6' : 'rgba(43,123,214,0.45)';
      ctx.fillRect(x, by + bh - value * bh, barW, value * bh);
    }

    /* stickies, slightly crooked */
    [['#f4d06a', 640, 40, -0.05], ['#8fd6a8', 800, 60, 0.04], ['#f2a4a4', 900, 150, -0.02]].forEach(function (note) {
      ctx.save();
      ctx.translate(note[1], note[2]);
      ctx.rotate(note[3]);
      ctx.fillStyle = note[0];
      ctx.fillRect(0, 0, 96, 96);
      ctx.fillStyle = 'rgba(27,39,53,0.35)';
      for (let i = 0; i < 4; i++) ctx.fillRect(12, 22 + i * 18, 60 - i * 6, 4);
      ctx.restore();
    });
  });
}

/** The plate on the owner's glass door: his name, and what he is. */
function plateMap() {
  return canvasTexture(512, 192, function (ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(6,10,17,0.92)';
    roundRect(ctx, 4, 4, w - 8, h - 8, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,200,119,0.85)';
    ctx.lineWidth = 4;
    roundRect(ctx, 10, 10, w - 20, h - 20, 14);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f6e6bd';
    ctx.font = '700 78px system-ui, sans-serif';
    ctx.fillText('MY', w / 2, h * 0.42);
    ctx.fillStyle = 'rgba(232,200,119,0.85)';
    ctx.font = '500 30px system-ui, sans-serif';
    ctx.fillText('OWNER · المالك', w / 2, h * 0.76);
  });
}

/* ========================================================================== */
/*                                   the scene                                 */
/* ========================================================================== */

/**
 * Draw the floor, seat everyone, and return the handle the page talks to.
 *
 * `employees` is the roster in the order the database returned it; each entry
 * needs `{ id, slug, name, nameAr }`. `onSelect` fires with an employee id when
 * someone is clicked, and with null when the floor itself is clicked.
 */
export function createOfficeScene(canvas, options) {
  const onWalkChange = options && typeof options.onWalkChange === 'function' ? options.onWalkChange : null;
  let lang = options.lang === 'ar' ? 'ar' : 'en';
  const onSelect = typeof options.onSelect === 'function' ? options.onSelect : function () {};
  const clock = new THREE.Clock();

  if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

  /* ------------------------------------------------------------- renderer */
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.84;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070b);
  scene.fog = new THREE.FogExp2(0x080c14, 0.0026);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  /* The floor is wider now: MY's office on the left, the meeting room on the
     right. The room camera sits back and centres between them. */
  const target = new THREE.Vector3(0.5, 1.7, 0.3);
  const cam = { az: 0.22, el: 0.185, dist: 11.9 };
  const target0 = target.clone();
  const camGoal = { target: target.clone(), dist: null, el: null };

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

  const disposables = [];
  function keep(object) {
    disposables.push(object);
    return object;
  }

  /* ---------------------------------------------------------- environment */
  /* A dark room with one cold window wall and a warm ceiling: what the glass,
     the chrome and the polished floor reflect. Generated here, then baked into
     a cube map, so there is no HDRI file to ship or license. */
  function buildEnvironment() {
    const envScene = new THREE.Scene();
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(60, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x05070c, side: THREE.BackSide }),
    );
    envScene.add(shell);

    const cold = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 34),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.95, 1.6) }),
    );
    cold.position.set(-34, 10, -4);
    cold.rotation.y = Math.PI / 2;
    envScene.add(cold);

    const warm = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 4),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.9, 1.2) }),
    );
    warm.position.set(0, 20, 0);
    warm.rotation.x = Math.PI / 2;
    envScene.add(warm);

    const accent = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 2.4),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.85, 1.7) }),
    );
    accent.position.set(0, 9, -28);
    envScene.add(accent);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const texture = pmrem.fromScene(envScene, 0.03).texture;
    pmrem.dispose();
    shell.geometry.dispose();
    shell.material.dispose();
    [cold, warm, accent].forEach(function (m) { m.geometry.dispose(); m.material.dispose(); });
    return texture;
  }

  scene.environment = keep(buildEnvironment());

  /* The pipeline that turns a lit room into a photograph: ACES, ambient
     occlusion, bloom on the emissives, a shallow depth of field. */
  const post = createPost(renderer, scene, camera, { focus: BASE_DIST });

  /* ------------------------------------------------------------ perf probe
     Open the page with ?perf=1 to get a measurement API on window.__nxPerf.
     It renders synchronously and waits for the GPU, so the numbers are real
     frame costs rather than whatever requestAnimationFrame was allowed to do.
     Nothing here runs without the query parameter. */
  if (new URLSearchParams(location.search).has('perf')) {
    const gl = renderer.getContext();
    const sync = function () { if (gl.finish) gl.finish(); };
    const stats = function (times) {
      const a = times.slice().sort(function (x, y) { return x - y; });
      const mean = a.reduce(function (s2, v) { return s2 + v; }, 0) / a.length;
      return {
        n: a.length,
        p50: +a[Math.floor(a.length * 0.5)].toFixed(2),
        p95: +a[Math.floor(a.length * 0.95)].toFixed(2),
        min: +a[0].toFixed(2),
        mean: +mean.toFixed(2),
      };
    };
    window.__nxPerf = {
      info: function () {
        return {
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          programs: renderer.info.programs ? renderer.info.programs.length : -1,
          textures: renderer.info.memory.textures,
          geometries: renderer.info.memory.geometries,
          dpr: renderer.getPixelRatio(),
          quality: post.getQuality(),
          shadows: renderer.shadowMap.enabled && !!(keyLight && keyLight.castShadow),
        };
      },
      /* the whole frame: scene + post */
      full: function (n) {
        const t = [];
        for (let i = 0; i < n; i++) {
          const t0 = performance.now();
          post.render();
          sync();
          t.push(performance.now() - t0);
        }
        return stats(t);
      },
      /* the scene alone, no post: tells scene cost from post cost */
      sceneOnly: function (n) {
        const t = [];
        for (let i = 0; i < n; i++) {
          const t0 = performance.now();
          renderer.render(scene, camera);
          sync();
          t.push(performance.now() - t0);
        }
        return stats(t);
      },
      set: function (name, on) {
        const p = post.passes;
        if (name === 'ssao' && p.ssao) p.ssao.enabled = on;
        else if (name === 'bloom' && p.bloom) p.bloom.enabled = on;
        else if (name === 'bokeh' && p.bokeh) p.bokeh.enabled = on;
        else if (name === 'smaa' && p.smaa) p.smaa.enabled = on;
        else if (name === 'grade' && p.grade) p.grade.enabled = on;
        else if (name === 'shadows') {
          renderer.shadowMap.enabled = on;
          if (keyLight) keyLight.castShadow = on;
          scene.traverse(function (o) { if (o.isMesh && o.material) o.material.needsUpdate = true; });
        } else if (name === 'dpr') {
          renderer.setPixelRatio(on);
          const r = canvas.getBoundingClientRect();
          renderer.setSize(Math.round(r.width), Math.round(r.height), false);
          post.setSize(Math.round(r.width * on), Math.round(r.height * on));
        } else return { ok: false };
        return { ok: true, info: window.__nxPerf.info() };
      },
    };
  }

  keep({ dispose: function () { post.dispose(); } });

  /* ------------------------------------------------------------ materials */
  const TEX = {
    wood: keep(woodMap()),
    floor: keep(floorMap()),
    floorRough: keep(floorRoughMap()),
    stone: keep(stoneMap()),
    skyline: keep(skylineMap()),
    facade: keep(facadeMap()),
    glow: keep(glowMap()),
    sign: keep(signMap()),
    keys: keep(keyMap()),
    board: keep(boardMap()),
    plate: keep(plateMap()),
  };

  const MAT = {
    wood: keep(new THREE.MeshPhysicalMaterial({
      map: TEX.wood, color: 0xb98a63, roughness: 0.42, metalness: 0.0,
      clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.5,
    })),
    woodDark: keep(new THREE.MeshPhysicalMaterial({
      map: TEX.wood, color: 0x6d4a30, roughness: 0.55, metalness: 0.0, envMapIntensity: 0.4,
    })),
    floor: keep(new THREE.MeshPhysicalMaterial({
      map: TEX.floor, roughnessMap: TEX.floorRough, color: 0xffffff,
      roughness: 1.0, metalness: 0.3, clearcoat: 0.55, clearcoatRoughness: 0.34,
      envMapIntensity: 0.85,
    })),
    stone: keep(new THREE.MeshStandardMaterial({
      map: TEX.stone, color: 0xffffff, roughness: 0.62, metalness: 0.12, envMapIntensity: 0.6,
    })),
    wallDark: keep(new THREE.MeshStandardMaterial({ color: 0x1b212b, roughness: 0.74, metalness: 0.08, envMapIntensity: 0.75 })),
    blackMetal: keep(new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.34, metalness: 0.92, envMapIntensity: 0.9 })),
    steel: keep(new THREE.MeshStandardMaterial({ color: 0x9aa3b0, roughness: 0.28, metalness: 1.0, envMapIntensity: 1.1 })),
    chrome: keep(new THREE.MeshStandardMaterial({ color: 0xc9d2df, roughness: 0.12, metalness: 1.0, envMapIntensity: 1.3 })),
    glass: keep(new THREE.MeshPhysicalMaterial({
      color: 0xcfe4ff, roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.11,
      envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.04,
    })),
    glassTint: keep(new THREE.MeshPhysicalMaterial({
      color: 0x7fa6c8, roughness: 0.1, metalness: 0.0, transparent: true, opacity: 0.2,
      envMapIntensity: 1.2, side: THREE.DoubleSide, depthWrite: false,
    })),
    fabric: keep(new THREE.MeshStandardMaterial({ color: 0x1c2029, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.25 })),
    leather: keep(new THREE.MeshPhysicalMaterial({
      color: 0x2b2119, roughness: 0.52, metalness: 0.0, clearcoat: 0.34, clearcoatRoughness: 0.5, envMapIntensity: 0.5,
    })),
    plastic: keep(new THREE.MeshStandardMaterial({ color: 0x0f1218, roughness: 0.5, metalness: 0.25, envMapIntensity: 0.7 })),
    rubber: keep(new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.95, metalness: 0.0 })),
    gold: keep(new THREE.MeshStandardMaterial({ color: 0xd8b25e, roughness: 0.3, metalness: 1.0, envMapIntensity: 1.1 })),
    leaf: keep(new THREE.MeshStandardMaterial({ color: 0x1e4a30, roughness: 0.72, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.5 })),
    leafLight: keep(new THREE.MeshStandardMaterial({ color: 0x2c6b44, roughness: 0.68, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.5 })),
    soil: keep(new THREE.MeshStandardMaterial({ color: 0x241d16, roughness: 1.0 })),
  };

  /* Real surfaces and a real sky arrive after the first frame. Until they do,
     the procedural maps above are what the room draws, so nothing waits on a
     download and nothing breaks if one fails. */
  loadSurfaces(renderer)
    .then(function (surfaces) { applySurfaces(MAT, surfaces, renderer); })
    .catch(function () {});
  loadEnvironment(renderer, scene, { background: true }).catch(function () {});

  /* A lit strip: emissive, and bright enough that ACES tone mapping still reads
     it as a light source rather than a white box. */
  function led(color, intensity) {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color) });
    material.color.multiplyScalar(intensity === undefined ? 2.2 : intensity);
    return keep(material);
  }

  const LED_COOL = led(0x9fd8ff, 2.4);
  const LED_WARM = led(0xffe2bb, 1.9);
  const LED_WHITE = led(0xdfeaff, 2.0);

  /* ----------------------------------------------------------------- room */
  function buildRoom() {
    const g = new THREE.Group();
    const halfW = ROOM.w / 2;
    const halfD = ROOM.d / 2;

    /* the floor, and the slab edge that stops it floating in space */
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), MAT.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    g.add(floor);

    /* one plate for the whole floor: the room, MY's corner office and the
       meeting room stand on the same floor, not on three islands */
    const plateW = MEETING.x1 - OFFICE.x0 + 0.7;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(plateW, 0.3, ROOM.d + 0.7), MAT.wallDark);
    slab.position.set((OFFICE.x0 + MEETING.x1) / 2, -0.16, 0);
    g.add(slab);

    const sideFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(MEETING.x1 - ROOM.w / 2 + 0.2, ROOM.d),
      MAT.floor,
    );
    sideFloor.rotation.x = -Math.PI / 2;
    sideFloor.position.set((ROOM.w / 2 + MEETING.x1) / 2, -0.002, 0);
    sideFloor.receiveShadow = true;
    g.add(sideFloor);

    /* two lit lanes down the floor, the way the reference plan shows them */
    [-2.05, 2.05].forEach(function (x) {
      const lane = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, ROOM.d - 2.6), LED_COOL);
      lane.position.set(x, 0.008, 0);
      g.add(lane);
    });

    /* ---- the back wall: stone, a lit sign, a cove above it ---- */
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w, ROOM.h, 0.24), MAT.stone);
    backWall.position.set(0, ROOM.h / 2, -halfD - 0.12);
    backWall.receiveShadow = true;
    g.add(backWall);

    const signPanel = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.6, 0.08), MAT.wallDark);
    signPanel.position.set(0, 2.55, -halfD + 0.03);
    g.add(signPanel);

    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 1.44),
      keep(new THREE.MeshBasicMaterial({ map: TEX.sign, transparent: true, opacity: 0.95 })),
    );
    signFace.position.set(0, 2.55, -halfD + 0.08);
    g.add(signFace);

    const signFrame = new THREE.Mesh(new THREE.BoxGeometry(5.16, 0.05, 0.1), LED_COOL);
    signFrame.position.set(0, 1.72, -halfD + 0.06);
    g.add(signFrame);

    /* a warm cove washing the top of the stone: the strip itself is thin and
       sits inside a hood, so it reads as light on the wall rather than a white
       bar across the top of the frame */
    const coveHood = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w - 1.2, 0.16, 0.22), MAT.wallDark);
    coveHood.position.set(0, ROOM.h - 0.08, -halfD + 0.2);
    g.add(coveHood);
    const backCove = new THREE.Mesh(
      new THREE.BoxGeometry(ROOM.w - 1.4, 0.03, 0.03),
      keep(new THREE.MeshBasicMaterial({ color: 0x6f5334 })),
    );
    backCove.position.set(0, ROOM.h - 0.2, -halfD + 0.12);
    g.add(backCove);

    /* vertical walnut fins on the back wall, either side of the sign */
    [-1, 1].forEach(function (side) {
      for (let i = 0; i < 7; i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 0.12), MAT.woodDark);
        fin.position.set(side * (3.6 + i * 0.42), 1.35, -halfD + 0.1);
        fin.castShadow = false;
        g.add(fin);
      }
    });

    /* ---- the right side: one glass wall, the meeting room behind it ---- */
    g.add(buildGlassWall());
    g.add(buildMeetingRoom());
    g.add(buildLounge());

    /* ---- the left wall: glass from floor to ceiling, the city behind it ---- */
    const glassX = -halfW - 0.06;
    const cityGroup = new THREE.Group();
    g.add(cityGroup);

    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 46),
      keep(new THREE.MeshBasicMaterial({ map: TEX.skyline, fog: false, color: new THREE.Color(2.9, 3.0, 3.2) })),
    );
    TEX.skyline.repeat.set(14, 7);
    TEX.skyline.needsUpdate = true;
    sky.rotation.y = Math.PI / 2;
    sky.position.set(glassX - 62, 15, 0);
    cityGroup.add(sky);

    /* a handful of towers between the glass and the backdrop: parallax as the
       camera orbits, which is what makes the window read as a window */
    const towerGeometry = new THREE.BoxGeometry(1, 1, 1);
    TEX.facade.repeat.set(3, 7);
    TEX.facade.needsUpdate = true;
    const towerMaterial = keep(new THREE.MeshBasicMaterial({ map: TEX.facade, fog: false, color: new THREE.Color(1.35, 1.4, 1.5) }));
    const towers = [
      [-22, -16, 5, 12, 6], [-30, -4, 7, 18, 8], [-20, 9, 4.5, 10, 5],
      [-36, 14, 6, 16, 7], [-27, 22, 5, 11, 6], [-42, -8, 8, 22, 9],
      [-19, 18, 3.6, 7, 4.4],
    ];
    towers.forEach(function (t) {
      const tower = new THREE.Mesh(towerGeometry, towerMaterial);
      tower.position.set(t[0], t[3] / 2 - 6, t[1]);
      tower.scale.set(t[2], t[3], t[4]);
      cityGroup.add(tower);
    });

    /* A second, denser band of towers behind the first: the city needs depth
       behind the glass or it reads as wallpaper. Deterministic, so the skyline
       is the same on every load. */
    const cityRand = seeded(77);
    const farTint = keep(new THREE.MeshBasicMaterial({
      map: TEX.facade, fog: false, color: new THREE.Color(0.75, 0.82, 0.95),
    }));
    const nearTint = keep(new THREE.MeshBasicMaterial({
      map: TEX.facade, fog: false, color: new THREE.Color(1.1, 0.95, 0.8),
    }));
    for (let i = 0; i < 34; i++) {
      const depth = 26 + cityRand() * 40;
      const z = -46 + cityRand() * 92;
      const w = 3.5 + cityRand() * 6;
      const h = 10 + cityRand() * 34;
      const d = 3.5 + cityRand() * 6;
      const tower = new THREE.Mesh(towerGeometry, cityRand() > 0.55 ? nearTint : farTint);
      tower.position.set(-depth, h / 2 - 9, z);
      tower.scale.set(w, h, d);
      cityGroup.add(tower);
    }

    /* a haze sheet between the near towers and the far ones: without it the
       city is one flat field of dots */
    const haze = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 60),
      keep(new THREE.MeshBasicMaterial({
        color: 0x0b1420, transparent: true, opacity: 0.55, depthWrite: false, fog: false,
      })),
    );
    haze.rotation.y = Math.PI / 2;
    haze.position.set(-38, 12, 0);
    cityGroup.add(haze);

    /* the glass itself: four panes, a mullion between each, a lit head */
    for (let i = 0; i <= 4; i++) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.12, ROOM.h, 0.12), MAT.blackMetal);
      mullion.position.set(glassX, ROOM.h / 2, -halfD + (i * ROOM.d) / 4);
      g.add(mullion);
    }
    const glassHead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, ROOM.d), MAT.blackMetal);
    glassHead.position.set(glassX, ROOM.h - 0.08, 0);
    g.add(glassHead);
    const glassFoot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, ROOM.d), MAT.blackMetal);
    glassFoot.position.set(glassX, 0.06, 0);
    g.add(glassFoot);

    const pane = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.d, ROOM.h - 0.2), MAT.glass);
    pane.rotation.y = Math.PI / 2;
    pane.position.set(glassX + 0.02, ROOM.h / 2, 0);
    pane.renderOrder = 4;
    g.add(pane);

    /* ---- the front: one wall return on the window side, so the wide shot is
       framed without a wall standing in front of the meeting room ---- */
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.6, ROOM.h, 0.24), MAT.wallDark);
    wing.position.set(-(halfW - 1.3), ROOM.h / 2, halfD + 0.1);
    wing.receiveShadow = true;
    g.add(wing);

    const frontHead = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w, 0.5, 0.24), MAT.wallDark);
    frontHead.position.set(0, ROOM.h - 0.25, halfD + 0.1);
    g.add(frontHead);

    /* ---- the ceiling: a soffit round the edge only ----
       The camera looks down into the room, so a solid slab would hide the whole
       floor. What is left is the structure you would actually see from a low
       angle: a dark band round the perimeter, and the light coves hanging in
       the middle of it. */
    [-1, 1].forEach(function (side) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w, 0.26, 1.9), MAT.wallDark);
      band.position.set(0, ROOM.h + 0.13, side * (halfD - 0.95));
      g.add(band);
      const bandSide = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.26, ROOM.d), MAT.wallDark);
      bandSide.position.set(side * (halfW - 0.95), ROOM.h + 0.13, 0);
      g.add(bandSide);
    });

    /* With the camera at eye level the soffit alone leaves the sky open above
       the room: the frame reads as a dark band over a beige box. A full lid
       closes it, and gives the coves something to hang from. */
    const lid = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w + 0.8, 0.2, ROOM.d + 0.8), MAT.wallDark);
    lid.position.set(0, ROOM.h + 0.1, 0);
    lid.receiveShadow = true;
    g.add(lid);

    /* the coves: a curve across the ceiling, swept into a tube */
    [-1, 1].forEach(function (side) {
      const points = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const z = -halfD + 1.2 + t * (ROOM.d - 2.4);
        const x = side * (1.6 + Math.sin(t * Math.PI) * 2.1);
        points.push(new THREE.Vector3(x, ROOM.h - 0.16 - Math.sin(t * Math.PI) * 0.1, z));
      }
      const curve = new THREE.CatmullRomCurve3(points);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.045, 8, false), LED_COOL);
      g.add(tube);
      const halo = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 60, 0.16, 8, false),
        keep(new THREE.MeshBasicMaterial({
          color: 0x7fc4ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false,
        })),
      );
      g.add(halo);
    });

    /* straight warm strips along the ceiling edges */
    [-1, 1].forEach(function (side) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, ROOM.d - 2), LED_WARM);
      strip.position.set(side * (halfW - 0.6), ROOM.h - 0.06, 0);
      g.add(strip);
    });

    /* three long slots across the ceiling: at 7.2m the lid is a dark band in
       every frame unless something is lighting it */
    [-4.2, 0.2, 4.4].forEach(function (z) {
      /* the slots wash the lid right above them: at full white the ceiling read
         as a blown band over the back wall, so they run dimmer and cooler */
      const slot = new THREE.Mesh(
        new THREE.BoxGeometry(12.5, 0.05, 0.1),
        keep(new THREE.MeshBasicMaterial({ color: 0x9fb6d4 })),
      );
      slot.position.set(0, ROOM.h - 0.04, z);
      g.add(slot);
      const glow = new THREE.Mesh(
        new THREE.BoxGeometry(12.5, 0.02, 0.6),
        keep(new THREE.MeshBasicMaterial({
          color: 0xbfd8ff, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false,
        })),
      );
      glow.position.set(0, ROOM.h - 0.06, z);
      g.add(glow);
    });

    /* recessed downlights over the aisles */
    for (let i = 0; i < 4; i++) {
      [-1, 1].forEach(function (side) {
        const disc = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), LED_WHITE);
        disc.rotation.x = Math.PI / 2;
        disc.position.set(side * 4.2, ROOM.h - 0.005, -4.4 + i * 2.9);
        g.add(disc);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.17, 20), MAT.blackMetal);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(side * 4.2, ROOM.h - 0.006, -4.4 + i * 2.9);
        g.add(ring);
      });
    }

    /* ---- the mezzanine: a second level over the right of the plate ----
       What makes the reference read as a building rather than a room is the
       volume: a floor that is twice as tall as the people in it, with a level
       hanging over part of it. The slab leaves the back wall, the sign and MY's
       office open, so the eye still runs to the end of the floor. */
    const mez = { x0: 1.2, x1: halfW, z0: -halfD, z1: -0.4, y: 3.75 };
    const mezSlab = new THREE.Mesh(
      new THREE.BoxGeometry(mez.x1 - mez.x0, 0.24, mez.z1 - mez.z0),
      MAT.stone,
    );
    mezSlab.position.set((mez.x0 + mez.x1) / 2, mez.y, (mez.z0 + mez.z1) / 2);
    mezSlab.castShadow = true;
    mezSlab.receiveShadow = true;
    g.add(mezSlab);

    /* a fascia under the open edges: without it the slab floats */
    /* the fascia is dark, not stone: lit from below by the cool strip it went
       pure white and the level read as a glowing shelf */
    const mezFascia = new THREE.Mesh(new THREE.BoxGeometry(mez.x1 - mez.x0, 0.42, 0.16), MAT.wallDark);
    mezFascia.position.set((mez.x0 + mez.x1) / 2, mez.y - 0.21, mez.z1 - 0.08);
    mezFascia.castShadow = true;
    g.add(mezFascia);
    const mezFasciaSide = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, mez.z1 - mez.z0), MAT.wallDark);
    mezFasciaSide.position.set(mez.x0 + 0.08, mez.y - 0.21, (mez.z0 + mez.z1) / 2);
    g.add(mezFasciaSide);

    /* the edge, lit, so the slab has a line instead of a lip */
    const mezEdge = new THREE.Mesh(new THREE.BoxGeometry(mez.x1 - mez.x0, 0.03, 0.05), LED_WARM);
    mezEdge.position.set((mez.x0 + mez.x1) / 2, mez.y + 0.13, mez.z1 - 0.03);
    g.add(mezEdge);
    const mezEdgeSide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, mez.z1 - mez.z0), LED_WARM);
    mezEdgeSide.position.set(mez.x0 + 0.03, mez.y + 0.13, (mez.z0 + mez.z1) / 2);
    g.add(mezEdgeSide);

    /* a glass balustrade on the two open edges */
    const rail = new THREE.Mesh(new THREE.PlaneGeometry(mez.x1 - mez.x0, 1.0), MAT.glass);
    rail.position.set((mez.x0 + mez.x1) / 2, mez.y + 0.62, mez.z1);
    g.add(rail);
    const railSide = new THREE.Mesh(new THREE.PlaneGeometry(mez.z1 - mez.z0, 1.0), MAT.glass);
    railSide.rotation.y = Math.PI / 2;
    railSide.position.set(mez.x0, mez.y + 0.62, (mez.z0 + mez.z1) / 2);
    g.add(railSide);
    const railCap = new THREE.Mesh(new THREE.BoxGeometry(mez.x1 - mez.x0, 0.06, 0.08), MAT.blackMetal);
    railCap.position.set((mez.x0 + mez.x1) / 2, mez.y + 1.12, mez.z1);
    g.add(railCap);
    const railCapSide = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, mez.z1 - mez.z0), MAT.blackMetal);
    railCapSide.position.set(mez.x0, mez.y + 1.12, (mez.z0 + mez.z1) / 2);
    g.add(railCapSide);

    /* two columns holding it up, and a strip of light under the slab */
    [2.4, 7.4].forEach(function (cx) {
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, mez.y, 16), MAT.blackMetal);
      column.position.set(cx, mez.y / 2, mez.z1 - 0.35);
      column.castShadow = true;
      g.add(column);
    });
    const underGlow = new THREE.Mesh(
      new THREE.BoxGeometry(mez.x1 - mez.x0 - 0.4, 0.025, 0.04),
      keep(new THREE.MeshBasicMaterial({ color: 0x9fc0e0 })),
    );
    underGlow.position.set((mez.x0 + mez.x1) / 2, mez.y - 0.16, mez.z1 - 0.2);
    g.add(underGlow);

    /* ---- the stair: a straight flight up the right-hand wall, so the
       mezzanine is a level people use and not a shelf ---- */
    const stair = { x: mez.x1 - 0.85, z0: mez.z1 + 0.1, steps: 13, rise: mez.y / 13, run: 0.34, w: 1.5 };
    for (let i = 0; i < stair.steps; i++) {
      const top = (i + 1) * stair.rise;
      const step = new THREE.Mesh(new THREE.BoxGeometry(stair.w, top, stair.run + 0.01), MAT.wallDark);
      step.position.set(stair.x, top / 2, stair.z0 + i * stair.run);
      step.castShadow = true;
      step.receiveShadow = true;
      g.add(step);
      /* a nosing of light on every other step, so the flight reads at a glance */
      if (i % 3 === 0) {
        const nosing = new THREE.Mesh(new THREE.BoxGeometry(stair.w - 0.06, 0.012, 0.03), LED_WARM);
        nosing.position.set(stair.x, top + 0.006, stair.z0 + i * stair.run - stair.run / 2);
        g.add(nosing);
      }
    }
    const landing = new THREE.Mesh(new THREE.BoxGeometry(stair.w, 0.16, 0.7), MAT.stone);
    landing.position.set(stair.x, mez.y - 0.08, mez.z1 - 0.35);
    landing.castShadow = true;
    landing.receiveShadow = true;
    g.add(landing);
    const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.12, mez.y + 0.1, stair.steps * stair.run), MAT.wallDark);
    stringer.position.set(stair.x + stair.w / 2 - 0.06, mez.y / 2, stair.z0 + (stair.steps * stair.run) / 2);
    g.add(stringer);

    const stairGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(stair.steps * stair.run, 1.0),
      MAT.glass,
    );
    stairGlass.rotation.y = Math.PI / 2;
    stairGlass.position.set(stair.x - stair.w / 2, mez.y / 2 + 0.55, stair.z0 + (stair.steps * stair.run) / 2);
    stairGlass.rotation.z = 0;
    g.add(stairGlass);
    const stairRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, stair.steps * stair.run), MAT.blackMetal);
    stairRail.position.set(stair.x - stair.w / 2, mez.y / 2 + 1.05, stair.z0 + (stair.steps * stair.run) / 2);
    stairRail.rotation.x = -Math.atan2(mez.y, stair.steps * stair.run);
    g.add(stairRail);

    /* three desks up there, so the level reads as a floor and not a shelf */
    [[3.0, -5.0, 0], [5.2, -5.0, 0], [7.2, -5.0, 0]].forEach(function (d, i) {
      const desk = buildDesk({ x: d[0], z: d[1], ry: Math.PI, lead: false }, 20 + i);
      desk.group.position.y = mez.y + 0.12;
      /* seen from the floor these screens are 4m up against the night glass,
         and at full emissive they burn out into white silhouettes: half power
         keeps the desks lit without turning them into lamps */
      desk.group.traverse(function (node) {
        if (node.isMesh && node.material && node.material.emissiveIntensity !== undefined) {
          node.material.emissiveIntensity *= 0.4;
        }
      });
      g.add(desk.group);
      const chair = buildMeetingChair();
      chair.position.set(d[0], mez.y + 0.12, d[1] + 0.85);
      g.add(chair);
    });

    /* a little life up there: two planters and a bench along the rail */
    g.add(planter(2.2, -5.4, true));
    g.add(planter(7.4, -5.4, false));
    const mezBench = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 0.62), MAT.wood);
    mezBench.position.set(4.6, mez.y + 0.45, -1.4);
    mezBench.castShadow = true;
    g.add(mezBench);
    [3.2, 6.0].forEach(function (bx) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.5), MAT.blackMetal);
      leg.position.set(bx, mez.y + 0.17, -1.4);
      g.add(leg);
    });

    /* the right-hand row gets the same treatment as the middle of the plate:
       a runner under the desks, so that side of the floor is a zone instead of
       a bright empty run of stone */
    const rightRunner = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 7.6), keep(new THREE.MeshStandardMaterial({
      color: 0x2b2721, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.2,
    })));
    rightRunner.rotation.x = -Math.PI / 2;
    rightRunner.position.set(6.85, 0.026, 0.6);
    rightRunner.receiveShadow = true;
    g.add(rightRunner);
    const rightRunnerEdge = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 7.8), keep(new THREE.MeshStandardMaterial({
      color: 0x39332a, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.18,
    })));
    rightRunnerEdge.rotation.x = -Math.PI / 2;
    rightRunnerEdge.position.set(6.85, 0.014, 0.6);
    g.add(rightRunnerEdge);

    /* ---- the middle of the plate: a runner and two planters, so the floor
       between the desks is a place and not leftover space ---- */
    const runner = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 7.4), keep(new THREE.MeshStandardMaterial({
      color: 0x2b2721, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.2,
    })));
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(2.4, 0.03, 1.6);
    runner.receiveShadow = true;
    g.add(runner);
    const runnerEdge = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 7.6), keep(new THREE.MeshStandardMaterial({
      color: 0x39332a, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.18,
    })));
    runnerEdge.rotation.x = -Math.PI / 2;
    runnerEdge.position.set(2.4, 0.018, 1.6);
    g.add(runnerEdge);

    /* ---- a communal table on the runner: the middle of the plate is where
       people talk, not a runway ---- */
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.07, 1.15), MAT.wood);
    tableTop.position.set(2.4, 0.74, 1.6);
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    g.add(tableTop);
    [-0.95, 0.95].forEach(function (tx) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.71, 0.9), MAT.blackMetal);
      leg.position.set(2.4 + tx, 0.355, 1.6);
      leg.castShadow = true;
      g.add(leg);
    });
    const tableStrip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.015, 0.05), LED_COOL);
    tableStrip.position.set(2.4, 0.745, 1.6);
    g.add(tableStrip);
    /* four chairs, two a side, on the long edges */
    [[-0.85, -0.95], [0.15, -0.95], [-0.85, 0.95], [0.15, 0.95]].forEach(function (c) {
      const chair = buildMeetingChair();
      chair.position.set(2.4 + c[0], 0, 1.6 + c[1]);
      chair.rotation.y = c[1] > 0 ? Math.PI : 0;
      g.add(chair);
    });

    /* the front-left corner: a bench and a planter, so the approach to the
       floor is furnished and not a stretch of empty stone */
    const frontBench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.55), MAT.wood);
    frontBench.position.set(-4.2, 0.46, 6.1);
    frontBench.castShadow = true;
    g.add(frontBench);
    [-5.3, -3.1].forEach(function (bx) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 0.45), MAT.blackMetal);
      leg.position.set(bx, 0.2, 6.1);
      g.add(leg);
    });
    const benchStrip = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.012, 0.04), LED_WARM);
    benchStrip.position.set(-4.2, 0.465, 6.36);
    g.add(benchStrip);

    /* ---- plants: four tall planters, the only green in the room ---- */
    [[-7.6, 6.1], [7.6, -6.1], [7.6, 6.1], [-7.6, -6.1], [-6.9, 3.2]].forEach(function (p, i) {
      g.add(planter(p[0], p[1], i % 2 === 0));
    });

    /* MY's own office, in the corner where the city glass meets the back wall */
    g.add(buildOwnerOffice());

    return g;
  }

  /* A planter with a monstera-ish plant: a tapered pot, a few stems, and leaves
     built from a scaled sphere so they curve instead of being flat cards. */
  function planter(x, z, tall) {
    const g = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.27, 0.56, 24), MAT.wallDark);
    pot.position.y = 0.28;
    pot.castShadow = true;
    pot.receiveShadow = true;
    g.add(pot);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 8, 28), MAT.blackMetal);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 0.55;
    g.add(lip);
    const soil = new THREE.Mesh(new THREE.CircleGeometry(0.32, 20), MAT.soil);
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = 0.5;
    g.add(soil);

    const rand = seeded(11 + Math.round(Math.abs(x * 3 + z * 5)));
    const count = tall ? 11 : 8;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + rand() * 0.6;
      const height = (tall ? 1.05 : 0.72) + rand() * 0.55;
      const lean = 0.18 + rand() * 0.34;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, height, 6), MAT.leaf);
      stem.position.set(Math.cos(angle) * 0.06, 0.5 + height / 2, Math.sin(angle) * 0.06);
      stem.rotation.z = Math.cos(angle) * lean;
      stem.rotation.x = -Math.sin(angle) * lean;
      g.add(stem);

      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), i % 3 === 0 ? MAT.leafLight : MAT.leaf);
      leaf.scale.set(1.05, 0.16, 0.62);
      const lx = Math.cos(angle) * (0.1 + lean * height);
      const lz = Math.sin(angle) * (0.1 + lean * height);
      leaf.position.set(lx, 0.55 + height, lz);
      leaf.rotation.set(-Math.sin(angle) * 0.5, -angle, Math.cos(angle) * 0.5);
      leaf.castShadow = true;
      g.add(leaf);
    }
    g.position.set(x, 0, z);
    return g;
  }


  /* ---------------------------------------------------------- glass wall */
  /* One glass wall down the right side of the floor. The meeting room is
     behind it, and the door into it is a real opening in the wall. */
  function buildGlassWall() {
    const g = new THREE.Group();
    const x = MEETING.x0;
    const z0 = -ROOM.d / 2;
    const z1 = ROOM.d / 2;
    const doorL = MEETING_DOOR.z - MEETING_DOOR.w / 2;
    const doorR = MEETING_DOOR.z + MEETING_DOOR.w / 2;

    const header = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, z1 - z0), MAT.blackMetal);
    header.position.set(x, ROOM.h - 0.25, 0);
    g.add(header);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, z1 - z0), MAT.blackMetal);
    sill.position.set(x, 0.08, 0);
    g.add(sill);

    const bays = 8;
    for (let i = 0; i <= bays; i++) {
      const z = z0 + ((z1 - z0) * i) / bays;
      if (z > doorL - 0.12 && z < doorR + 0.12) continue;
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.1, ROOM.h - 0.5, 0.1), MAT.blackMetal);
      mullion.position.set(x, (ROOM.h - 0.5) / 2 + 0.16, z);
      g.add(mullion);
    }

    [[z0, doorL], [doorR, z1]].forEach(function (span) {
      const width = span[1] - span[0];
      if (width <= 0.2) return;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(width, ROOM.h - 0.66), MAT.glass);
      pane.rotation.y = -Math.PI / 2;
      pane.position.set(x - 0.03, (ROOM.h - 0.66) / 2 + 0.16, (span[0] + span[1]) / 2);
      pane.renderOrder = 3;
      g.add(pane);
    });

    /* the doorway: two posts, a lintel, and the door standing open */
    [doorL, doorR].forEach(function (z) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, ROOM.h - 0.5, 0.12), MAT.blackMetal);
      post.position.set(x, (ROOM.h - 0.5) / 2 + 0.16, z);
      g.add(post);
    });
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, MEETING_DOOR.w), MAT.blackMetal);
    lintel.position.set(x, ROOM.h - 0.62, MEETING_DOOR.z);
    g.add(lintel);

    const door = new THREE.Group();
    const leafW = MEETING_DOOR.w - 0.12;
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(leafW, ROOM.h - 0.92), MAT.glass);
    leaf.rotation.y = Math.PI / 2;
    leaf.position.set(0, (ROOM.h - 0.92) / 2, -leafW / 2);
    leaf.renderOrder = 3;
    door.add(leaf);
    const stile = new THREE.Mesh(new THREE.BoxGeometry(0.045, ROOM.h - 0.92, 0.045), MAT.blackMetal);
    stile.position.set(0, (ROOM.h - 0.92) / 2, -leafW);
    door.add(stile);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, leafW), MAT.blackMetal);
    rail.position.set(0, ROOM.h - 0.94, -leafW / 2);
    door.add(rail);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.36, 0.035), MAT.chrome);
    handle.position.set(0.06, 1.02, -leafW + 0.14);
    door.add(handle);
    door.position.set(x - 0.02, 0.16, doorL);
    door.rotation.y = -1.18;
    g.add(door);

    return g;
  }

  /* -------------------------------------------------------- meeting room */
  /* A real room on the same floor: a long walnut table, eight chairs, a board
     with the week on it, a screen at the head, and the same warm/cold lighting
     language as the rest of the floor. */
  function buildMeetingRoom() {
    const g = new THREE.Group();
    const { x0, x1, z0, z1 } = MEETING;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    /* the table runs away from the glass, not across it, so the room reads
       down its length from the floor camera instead of edge-on */
    const tableX = x0 + 2.9;
    const tableZ = cz + 0.4;
    const tW = 1.55;
    const tL = 4.0;

    /* the walls that are not glass */
    const boardWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, ROOM.h, z1 - z0), MAT.stone);
    boardWall.position.set(x1 + 0.12, ROOM.h / 2, cz);
    boardWall.receiveShadow = true;
    g.add(boardWall);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.24, ROOM.h, 0.24), MAT.stone);
    backWall.position.set(cx, ROOM.h / 2, z0 - 0.12);
    backWall.receiveShadow = true;
    g.add(backWall);

    /* the lounge side: glass, so the room reads from the front of the floor */
    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, ROOM.h - 0.6), MAT.glass);
    frontGlass.position.set(cx, (ROOM.h - 0.6) / 2 + 0.16, z1);
    frontGlass.renderOrder = 3;
    g.add(frontGlass);
    const frontHead = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.16, 0.16), MAT.blackMetal);
    frontHead.position.set(cx, ROOM.h - 0.08, z1);
    g.add(frontHead);
    const frontFoot = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.16, 0.16), MAT.blackMetal);
    frontFoot.position.set(cx, 0.08, z1);
    g.add(frontFoot);
    for (let i = 0; i <= 3; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, ROOM.h - 0.3, 0.09), MAT.blackMetal);
      post.position.set(x0 + ((x1 - x0) * i) / 3, (ROOM.h - 0.3) / 2 + 0.14, z1);
      g.add(post);
    }

    /* the ceiling: a soffit round the edge, the way the main floor does it,
       so the camera can still look down into the room */
    [-1, 1].forEach(function (side) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.26, 1.0), MAT.wallDark);
      band.position.set(cx, ROOM.h + 0.13, side < 0 ? z0 + 0.5 : z1 - 0.5);
      g.add(band);
      const sideBand = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.26, z1 - z0), MAT.wallDark);
      sideBand.position.set(side < 0 ? x0 + 0.5 : x1 - 0.5, ROOM.h + 0.13, cz);
      g.add(sideBand);
    });

    /* the board on the far wall, with a steel frame and a tray */
    const boardW = 3.5;
    const boardH = 1.75;
    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, boardH + 0.12, boardW + 0.12), MAT.steel);
    boardFrame.position.set(x1 - 0.02, 1.85, tableZ);
    g.add(boardFrame);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW, boardH),
      keep(new THREE.MeshStandardMaterial({ map: TEX.board, roughness: 0.42, metalness: 0.0, envMapIntensity: 0.4 })),
    );
    board.rotation.y = -Math.PI / 2;
    board.position.set(x1 - 0.06, 1.85, tableZ);
    g.add(board);
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, boardW), MAT.steel);
    tray.position.set(x1 - 0.08, 0.95, tableZ);
    g.add(tray);
    const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 8), MAT.blackMetal);
    marker.rotation.z = Math.PI / 2;
    marker.position.set(x1 - 0.08, 0.97, tableZ - 0.3);
    g.add(marker);

    /* the screen at the head of the table, on the back wall */
    const tvFrame = new THREE.Mesh(new THREE.BoxGeometry(1.98, 1.16, 0.06), MAT.plastic);
    tvFrame.position.set(tableX, 1.86, z0 + 0.05);
    g.add(tvFrame);
    const tv = new THREE.Mesh(
      new THREE.PlaneGeometry(1.86, 1.04),
      keep(new THREE.MeshStandardMaterial({
        map: screenMap('#4a7ec8', 9),
        emissive: new THREE.Color(0x2b5fa8),
        emissiveMap: screenMap('#4a7ec8', 9),
        emissiveIntensity: 0.7,
        roughness: 0.3,
        metalness: 0.0,
        envMapIntensity: 0.4,
      })),
    );
    tv.position.set(tableX, 1.86, z0 + 0.09);
    g.add(tv);
    const tvBar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.04, 0.04), LED_COOL);
    tvBar.position.set(tableX, 1.26, z0 + 0.09);
    g.add(tvBar);

    /* the table: walnut on a black spine, a cable tray, 4.4 m of it */
    const top = new THREE.Mesh(new THREE.BoxGeometry(tL, 0.07, tW), MAT.wood);
    top.position.set(tableX, 0.74, tableZ);
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);
    const underTop = new THREE.Mesh(new THREE.BoxGeometry(tL - 0.08, 0.05, tW - 0.08), MAT.blackMetal);
    underTop.position.set(tableX, 0.69, tableZ);
    g.add(underTop);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(tL - 0.9, 0.66, 0.26), MAT.blackMetal);
    spine.position.set(tableX, 0.35, tableZ);
    g.add(spine);
    [-1, 1].forEach(function (side) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.9), MAT.blackMetal);
      foot.position.set(tableX + side * (tL / 2 - 0.75), 0.03, tableZ);
      g.add(foot);
    });
    /* a tray of power and ports in the middle of the table */
    const tray2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.012, 0.22), MAT.plastic);
    tray2.position.set(tableX, 0.777, tableZ);
    g.add(tray2);

    /* eight chairs: three a side, one at each end */
    [-1, 1].forEach(function (side) {
      [-1.35, 0, 1.35].forEach(function (offset) {
        const chair = buildMeetingChair();
        chair.position.set(tableX + offset, 0, tableZ + side * (tW / 2 + 0.42));
        chair.rotation.y = side > 0 ? Math.PI : 0;
        g.add(chair);
      });
    });
    [-1, 1].forEach(function (end) {
      const chair = buildMeetingChair();
      chair.position.set(tableX + end * (tL / 2 + 0.5), 0, tableZ);
      chair.rotation.y = end > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(chair);
    });

    /* the pendants: three warm bars over the table, on cables */
    [-1.35, 0, 1.35].forEach(function (offset) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.09, 0.13), MAT.blackMetal);
      bar.position.set(tableX + offset, 2.28, tableZ);
      g.add(bar);
      const glowBar = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.012, 0.09), LED_WARM);
      glowBar.position.set(tableX + offset, 2.23, tableZ);
      g.add(glowBar);
      [-0.42, 0.42].forEach(function (end) {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.66, 6), MAT.blackMetal);
        cable.position.set(tableX + offset + end, 3.11, tableZ);
        g.add(cable);
      });
    });

    /* the light the room actually gets: one soft warm point over the table */
    const lamp = new THREE.PointLight(0xffd9b0, 2.4, 17, 2);
    lamp.position.set(tableX, 2.6, tableZ);
    g.add(lamp);
    /* the far-end lamp is emissive only: see the note in the owner's office */

    /* a cove along the board wall, and downlights in the soffit */
    const cove = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, z1 - z0 - 1.6), LED_COOL);
    cove.position.set(x1 - 0.22, ROOM.h - 0.36, cz);
    g.add(cove);
    for (let i = 0; i < 3; i++) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.11, 18), LED_WHITE);
      disc.rotation.x = Math.PI / 2;
      disc.position.set(x0 + 0.7 + i * 2.4, ROOM.h - 0.005, z0 + 0.6);
      g.add(disc);
    }

    /* a rug under the table, a credenza, a plant in the corner */
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(tL + 1.2, tW + 2.2),
      keep(new THREE.MeshStandardMaterial({ color: 0x1a1f2a, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.2 })),
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(tableX, 0.006, tableZ);
    rug.receiveShadow = true;
    g.add(rug);

    const credenza = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 2.0), MAT.woodDark);
    credenza.position.set(x1 - 0.34, 0.31, z0 + 1.5);
    credenza.castShadow = true;
    g.add(credenza);
    const credenzaTop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 2.06), MAT.wood);
    credenzaTop.position.set(x1 - 0.34, 0.64, z0 + 1.5);
    g.add(credenzaTop);

    g.add(planter(x1 - 0.7, z1 - 0.7, true));

    return g;
  }

  /* A meeting chair: light on purpose, eight of them around the table. */
  function buildMeetingChair() {
    const g = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.44), MAT.fabric);
    seat.position.y = 0.45;
    seat.castShadow = true;
    g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.055), MAT.fabric);
    back.position.set(0, 0.68, -0.2);
    back.rotation.x = -0.12;
    back.castShadow = true;
    g.add(back);
    [-1, 1].forEach(function (side) {
      [-1, 1].forEach(function (end) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.45, 8), MAT.blackMetal);
        leg.position.set(side * 0.19, 0.225, end * 0.17);
        g.add(leg);
      });
    });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.02), MAT.blackMetal);
    bar.position.set(0, 0.16, 0.17);
    g.add(bar);
    return g;
  }

  /* --------------------------------------------------------------- lounge */
  /* The front of the plate, between the meeting room and the window: two low
     chairs and a table, so the extension is a place and not leftover floor. */
  function buildLounge(originX, originZ) {
    const g = new THREE.Group();
    const cx = originX === undefined ? (MEETING.x0 + MEETING.x1) / 2 : originX;
    const cz = originZ === undefined ? (MEETING.z1 + ROOM.d / 2) / 2 : originZ;

    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 3.0),
      keep(new THREE.MeshStandardMaterial({ color: 0x22262f, roughness: 0.97, metalness: 0.0, envMapIntensity: 0.2 })),
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(cx, 0.005, cz);
    g.add(rug);

    [-1, 1].forEach(function (side) {
      const chair = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.16, 0.72), MAT.fabric);
      seat.position.y = 0.42;
      seat.castShadow = true;
      chair.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.5, 0.16), MAT.fabric);
      back.position.set(0, 0.62, -0.32);
      back.castShadow = true;
      chair.add(back);
      [-1, 1].forEach(function (arm) {
        const side2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.72), MAT.fabric);
        side2.position.set(arm * 0.44, 0.5, 0);
        chair.add(side2);
      });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.3, 0.64), MAT.blackMetal);
      plinth.position.y = 0.19;
      chair.add(plinth);
      chair.position.set(cx + side * 1.35, 0, cz);
      chair.rotation.y = side * -0.35;
      g.add(chair);
    });

    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 28), MAT.wood);
    tableTop.position.set(cx, 0.4, cz);
    tableTop.castShadow = true;
    g.add(tableTop);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.38, 14), MAT.blackMetal);
    stem.position.set(cx, 0.19, cz);
    g.add(stem);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.03, 24), MAT.blackMetal);
    foot.position.set(cx, 0.015, cz);
    g.add(foot);

    g.add(planter(MEETING.x1 - 0.7, ROOM.d / 2 - 0.9, false));
    return g;
  }

  /* --------------------------------------------------------- MY's office */
  /* The corner where the city glass meets the back wall: a glass-walled room
     of his own, one step up, with the room's best view behind him. */
  function buildOwnerOffice() {
    const g = new THREE.Group();
    const { x0, x1, z0, z1, step } = OFFICE;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;

    /* the step up, its lit nosing, and the stone floor it carries */
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, step, z1 - z0), MAT.wallDark);
    plinth.position.set(cx, step / 2, cz);
    plinth.receiveShadow = true;
    g.add(plinth);
    const nosing = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.06, 0.018, 0.03), LED_WARM);
    nosing.position.set(cx, step - 0.004, z1 - 0.015);
    g.add(nosing);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.03, z1 - z0 - 0.03), MAT.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, step + 0.002, cz);
    floor.receiveShadow = true;
    g.add(floor);

    /* ---- the front: glass, with the door at the end nearest the room ---- */
    const doorL = x1 - 1.35;
    const doorR = x1 - 0.15;
    const head = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.14, 0.14), MAT.blackMetal);
    head.position.set(cx, ROOM.h - 0.07, z1);
    g.add(head);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.16, 0.14), MAT.blackMetal);
    foot.position.set(cx, step + 0.08, z1);
    g.add(foot);

    [[x0, doorL], [doorR, x1]].forEach(function (span) {
      const width = span[1] - span[0];
      if (width <= 0.2) return;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(width, ROOM.h - 0.28 - step), MAT.glass);
      pane.position.set((span[0] + span[1]) / 2, (ROOM.h - 0.28 - step) / 2 + step + 0.14, z1);
      pane.renderOrder = 3;
      g.add(pane);
    });
    [x0 + 0.03, doorL, doorR, x1 - 0.03].forEach(function (x) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, ROOM.h - 0.2, 0.09), MAT.blackMetal);
      post.position.set(x, (ROOM.h - 0.2) / 2 + 0.1, z1);
      g.add(post);
    });

    /* the door, standing open into the floor */
    const door = new THREE.Group();
    const leafW = doorR - doorL - 0.1;
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(leafW, ROOM.h - 0.55 - step), MAT.glass);
    leaf.position.set(leafW / 2, (ROOM.h - 0.55 - step) / 2 + step + 0.14, 0);
    leaf.renderOrder = 3;
    door.add(leaf);
    const stile = new THREE.Mesh(new THREE.BoxGeometry(0.045, ROOM.h - 0.55 - step, 0.045), MAT.blackMetal);
    stile.position.set(leafW, (ROOM.h - 0.55 - step) / 2 + step + 0.14, 0);
    door.add(stile);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.34, 0.035), MAT.chrome);
    handle.position.set(leafW - 0.14, 1.02, 0.05);
    door.add(handle);
    door.position.set(doorL, 0, z1);
    door.rotation.y = -1.15;
    g.add(door);

    /* ---- the side: glass onto the floor ---- */
    const sideHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, z1 - z0), MAT.blackMetal);
    sideHead.position.set(x1, ROOM.h - 0.07, cz);
    g.add(sideHead);
    const sideFoot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, z1 - z0), MAT.blackMetal);
    sideFoot.position.set(x1, step + 0.08, cz);
    g.add(sideFoot);
    const sidePane = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, ROOM.h - 0.28 - step), MAT.glass);
    sidePane.rotation.y = Math.PI / 2;
    sidePane.position.set(x1 - 0.02, (ROOM.h - 0.28 - step) / 2 + step + 0.14, cz);
    sidePane.renderOrder = 3;
    g.add(sidePane);
    [z0 + 0.03, cz, z1 - 0.03].forEach(function (z) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, ROOM.h - 0.2, 0.09), MAT.blackMetal);
      post.position.set(x1, (ROOM.h - 0.2) / 2 + 0.1, z);
      g.add(post);
    });

    /* ---- his name, on the glass by the door ---- */
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.375),
      keep(new THREE.MeshBasicMaterial({ map: TEX.plate, transparent: true })),
    );
    plate.position.set(doorR + 0.62, 1.66, z1 + 0.04);
    g.add(plate);

    /* ---- a lit ceiling over his desk: the room reads as his from the floor ---- */
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.8, 0.07, z1 - z0 - 0.9), MAT.wallDark);
    ceiling.position.set(cx, ROOM.h - 0.46, cz + 0.15);
    g.add(ceiling);
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(x1 - x0 - 1.0, z1 - z0 - 1.1),
      led(0xdfeaff, 0.95),
    );
    panel.rotation.x = Math.PI / 2;
    panel.position.set(cx, ROOM.h - 0.5, cz + 0.15);
    g.add(panel);
    const panelWarm = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.95, 0.03, z1 - z0 - 1.05), LED_WARM);
    panelWarm.position.set(cx, ROOM.h - 0.505, cz + 0.15);
    g.add(panelWarm);

    /* ---- the light: a warm cove over the back wall, one downlight on the desk ---- */
    const cove = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.5, 0.05, 0.05), LED_WARM);
    cove.position.set(cx, ROOM.h - 0.22, z0 + 0.22);
    g.add(cove);
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 20), LED_WHITE);
    spot.rotation.x = Math.PI / 2;
    spot.position.set(cx, ROOM.h - 0.01, cz + 0.4);
    g.add(spot);
    const warm = new THREE.PointLight(0xffd9ae, 2.6, 11, 2);
    warm.position.set(cx, 2.5, cz + 0.6);
    g.add(warm);
    /* Two more lights used to stand here. Every point light is evaluated for
       every lit pixel of the frame, and this room had fifteen of them: the
       owner's office now keeps its key light and lets the emissive fittings
       carry the rest. */
    g.add(new THREE.Object3D());

    /* ---- the wall behind him: walnut panels, a low credenza, a plant ---- */
    [-1, 1].forEach(function (side) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.2, 1.4), MAT.woodDark);
      panel.position.set(x0 + 1.0 + (side > 0 ? 1.5 : 0), 1.3, z0 + 0.1);
      g.add(panel);
    });

    const credenza = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.58, 0.42), MAT.woodDark);
    credenza.position.set(cx - 0.2, step + 0.29, z0 + 0.32);
    credenza.castShadow = true;
    g.add(credenza);
    const credenzaTop = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.04, 0.46), MAT.wood);
    credenzaTop.position.set(cx - 0.2, step + 0.6, z0 + 0.32);
    g.add(credenzaTop);

    /* plants in the two back corners, clear of the door and of the sight line
       from the floor to his desk */
    g.add(planter(x0 + 0.62, z0 + 0.75, true));
    g.add(planter(x1 - 0.62, z0 + 0.85, false));

    return g;
  }

  /* ---------------------------------------------------------------- desk */
  /* One screen per state per desk shape, drawn once and reused: a state change
     is a few times a minute, not a few times a frame. */
  const screenCache = {};
  function screenFor(state, variant) {
    const key = state + ':' + variant;
    if (!screenCache[key]) {
      const st = STATES[state] || STATES.idle;
      screenCache[key] = keep(screenMap(st.color, variant));
    }
    return screenCache[key];
  }

  function buildDesk(seat, variant) {
    const g = new THREE.Group();
    g.position.set(seat.x, 0, seat.z);
    g.rotation.y = seat.ry;

    const w = seat.owner ? 2.95 : seat.lead ? 2.7 : 2.1;
    const d = 1.05;
    const topY = 0.74;

    /* the top: walnut, with a shadow line under it */
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), MAT.wood);
    top.position.y = topY;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    const underTop = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.05, d - 0.06), MAT.blackMetal);
    underTop.position.y = topY - 0.05;
    g.add(underTop);

    /* trestle legs: a black frame, not four sticks */
    [-1, 1].forEach(function (side) {
      const x = side * (w / 2 - 0.2);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, topY - 0.06, d - 0.14), MAT.blackMetal);
      leg.position.set(x, (topY - 0.06) / 2, 0);
      leg.castShadow = true;
      g.add(leg);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, d - 0.06), MAT.blackMetal);
      foot.position.set(x, 0.015, 0);
      g.add(foot);
    });

    const modesty = new THREE.Mesh(new THREE.BoxGeometry(w - 0.5, 0.34, 0.03), MAT.wallDark);
    modesty.position.set(0, topY - 0.28, -d / 2 + 0.08);
    g.add(modesty);

    /* ---- monitors: a clamped arm, a main screen, a second one angled in ----
       The owner's screen sits smaller and off to one side of the desk, the way
       a desk with a visitor in front of it is arranged, so his face is not
       hidden behind the panel when the camera comes to him. */
    const monX = seat.owner ? -w * 0.37 : -w * 0.24;
    const monY = seat.owner ? topY + 0.3 : topY + 0.44;
    const monS = seat.owner ? 0.78 : 1.0;

    const armBase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.03, 16), MAT.blackMetal);
    armBase.position.set(monX, topY + 0.03, -d * 0.36);
    g.add(armBase);

    const armPost = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.42, 12), MAT.blackMetal);
    armPost.position.set(monX, topY + 0.24, -d * 0.36);
    g.add(armPost);

    const armBar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.035, 0.035), MAT.blackMetal);
    armBar.position.set(monX + 0.18, topY + 0.44, -d * 0.36);
    g.add(armBar);

    const screenMat = keep(new THREE.MeshStandardMaterial({
      map: screenFor('idle', variant),
      emissive: new THREE.Color(STATES.idle.hex),
      emissiveMap: screenFor('idle', variant),
      emissiveIntensity: 0.55,
      roughness: 0.28,
      metalness: 0.0,
      envMapIntensity: 0.4,
    }));

    const main = new THREE.Group();
    main.position.set(monX + 0.02, monY, -d * 0.34);
    const mainBezel = new THREE.Mesh(new THREE.BoxGeometry(monS, monS * 0.58, 0.03), MAT.plastic);
    mainBezel.position.y = 0.12;
    mainBezel.castShadow = true;
    main.add(mainBezel);
    const mainScreen = new THREE.Mesh(new THREE.PlaneGeometry(monS * 0.95, monS * 0.53), screenMat);
    mainScreen.position.set(0, 0.12, 0.017);
    main.add(mainScreen);
    main.rotation.y = 0.16;
    g.add(main);

    /* the owner gets one screen: a desk with visitors in front of it does not
       want a second panel facing them */
    if (!seat.owner) {
      const second = new THREE.Group();
      second.position.set(w * 0.3, topY + 0.4, -d * 0.3);
      const secondBezel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.025), MAT.plastic);
      second.add(secondBezel);
      const secondScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.28), screenMat);
      secondScreen.position.z = 0.014;
      second.add(secondScreen);
      const secondPost = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 10), MAT.blackMetal);
      secondPost.position.set(0, -0.32, -0.02);
      second.add(secondPost);
      const secondFoot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.015, 0.14), MAT.blackMetal);
      secondFoot.position.set(0, -0.48, 0.02);
      second.add(secondFoot);
      second.rotation.y = -0.42;
      g.add(second);
    }

    /* ---- keyboard, mouse, mug, notebook ---- */
    const keys = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.016, 0.15),
      keep(new THREE.MeshStandardMaterial({ map: TEX.keys, roughness: 0.6, metalness: 0.1 })),
    );
    keys.position.set(0.06, topY + 0.04, 0.3);
    keys.rotation.y = 0.02;
    g.add(keys);

    const mouse = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 10), MAT.plastic);
    mouse.scale.set(1, 0.5, 1.45);
    mouse.position.set(0.44, topY + 0.05, 0.3);
    g.add(mouse);

    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.1, 16), MAT.wallDark);
    mug.position.set(-w * 0.42, topY + 0.08, 0.24);
    mug.castShadow = true;
    g.add(mug);
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.034, 16), keep(new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.4 })));
    coffee.rotation.x = -Math.PI / 2;
    coffee.position.set(-w * 0.42, topY + 0.126, 0.24);
    g.add(coffee);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.008, 0.3), MAT.wallDark);
    pad.position.set(w * 0.36, topY + 0.034, 0.26);
    pad.rotation.y = -0.1;
    g.add(pad);

    /* a desk lamp, the one warm light on the floor besides the ceiling */
    const lamp = new THREE.Group();
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.02, 18), MAT.blackMetal);
    lamp.add(lampBase);
    const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 10), MAT.blackMetal);
    lampPost.position.set(0, 0.21, 0);
    lamp.add(lampPost);
    const lampHead = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.1, 18, 1, true), MAT.blackMetal);
    lampHead.position.set(0, 0.44, 0.03);
    lampHead.rotation.x = 0.5;
    lamp.add(lampHead);
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), LED_WARM);
    bulb.position.set(0, 0.415, 0.055);
    bulb.rotation.x = -1.1;
    lamp.add(bulb);
    lamp.position.set(w * 0.42, topY + 0.03, -d * 0.34);
    g.add(lamp);

    /* ---- the owner's plate, on the side the room sees ---- */
    if (seat.owner) {
      const brass = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.11, 0.02), MAT.gold);
      brass.position.set(0, topY - 0.3, -d / 2 + 0.06);
      brass.rotation.y = Math.PI;
      g.add(brass);
      const brassFace = new THREE.Mesh(
        new THREE.PlaneGeometry(0.58, 0.09),
        keep(new THREE.MeshBasicMaterial({ map: TEX.plate, transparent: true })),
      );
      brassFace.position.set(0, topY - 0.3, -d / 2 + 0.048);
      brassFace.rotation.y = Math.PI;
      g.add(brassFace);
    }

    /* ---- the state light: a strip under the desk edge, a pool on the floor,
       and one point light so the person's face picks it up ---- */
    const stripMat = led(STATES.idle.hex, 1.6);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w - 0.24, 0.02, 0.015), stripMat);
    strip.position.set(0, topY - 0.1, d / 2 - 0.02);
    g.add(strip);

    const glowMat = keep(new THREE.MeshBasicMaterial({
      map: TEX.glow, color: new THREE.Color(STATES.idle.hex), transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.6), glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.014, 0.45);
    glow.renderOrder = 1;
    g.add(glow);

    const light = new THREE.PointLight(0xffd6ac, 0.0, 5.4, 2);
    light.position.set(0, 1.15, 0.5);
    g.add(light);

    g.add(buildChair(!!seat.owner));

    if (seat.lead) {
      /* the CEO's platform: one step up, a lit nosing, and a wider desk */
      const plat = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 3.1), MAT.wallDark);
      plat.position.set(0, 0.08, -0.4);
      plat.receiveShadow = true;
      plat.castShadow = true;
      g.add(plat);
      const nosing = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.02, 0.03), LED_COOL);
      nosing.position.set(0, 0.165, 1.14);
      g.add(nosing);
      g.position.y = 0.16;
    }

    scene.add(g);

    return {
      group: g,
      screenMat: screenMat,
      stripMat: stripMat,
      glowMat: glowMat,
      light: light,
      variant: variant,
      seatY: SEAT_Y + (seat.lead ? 0.16 : 0),
    };
  }

  /* An ergonomic chair: mesh back, arms, gas lift, five-star base. */
  function buildChair(exec) {
    const chair = new THREE.Group();
    const shell = exec ? MAT.leather : MAT.fabric;
    chair.position.set(0, 0, CHAIR_OFFSET);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.5), MAT.fabric);
    seat.position.y = SEAT_Y;
    seat.castShadow = true;
    seat.receiveShadow = true;
    chair.add(seat);

    const seatFront = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.09, 20, 1, false, 0, Math.PI), MAT.fabric);
    seatFront.rotation.set(Math.PI / 2, 0, 0);
    seatFront.scale.set(1.04, 1, 0.4);
    seatFront.position.set(0, SEAT_Y, 0.25);
    chair.add(seatFront);

    const back = new THREE.Mesh(new THREE.BoxGeometry(exec ? 0.56 : 0.5, exec ? 0.84 : 0.66, 0.07), shell);
    back.position.set(0, SEAT_Y + 0.4, 0.24);
    back.rotation.x = -0.12;
    back.castShadow = true;
    chair.add(back);

    const backFrame = new THREE.Mesh(new THREE.BoxGeometry(exec ? 0.58 : 0.52, exec ? 0.86 : 0.68, 0.02), MAT.blackMetal);
    backFrame.position.set(0, SEAT_Y + 0.4, 0.28);
    backFrame.rotation.x = -0.12;
    chair.add(backFrame);

    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.06), shell);
    headrest.position.set(0, SEAT_Y + (exec ? 0.96 : 0.82), 0.2);
    headrest.rotation.x = -0.2;
    chair.add(headrest);

    [-1, 1].forEach(function (side) {
      const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.05), MAT.blackMetal);
      armPost.position.set(side * 0.27, SEAT_Y + 0.06, 0.04);
      chair.add(armPost);
      const armTop = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.34), MAT.plastic);
      armTop.position.set(side * 0.27, SEAT_Y + 0.17, 0.04);
      chair.add(armTop);
    });

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 12), MAT.chrome);
    post.position.y = 0.28;
    chair.add(post);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14), MAT.blackMetal);
    hub.position.y = 0.1;
    chair.add(hub);

    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.05), MAT.blackMetal);
      spoke.position.set(Math.cos(angle) * 0.14, 0.09, Math.sin(angle) * 0.14);
      spoke.rotation.y = -angle;
      chair.add(spoke);
      const caster = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), MAT.rubber);
      caster.position.set(Math.cos(angle) * 0.27, 0.04, Math.sin(angle) * 0.27);
      chair.add(caster);
    }

    return chair;
  }

  /* ----------------------------------------------------------- character */
  /* A person, built from bodies rather than boxes: a chest that tapers, real
     shoulders, two-bone arms and legs on joints, a face with eyes and brows.
     Seated pose is the rest pose, because that is how they spend the day. */
  const SKIN = [0xf4d3b4, 0xe6bd97, 0xd3a27c, 0xba8459, 0x8f6144];

  function hashOf(text) {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 100000;
    return h;
  }

  function buildCharacter(person, seat) {
    const look = lookFor(person.slug);
    const rand = seeded(3 + hashOf(person.slug || person.name || 'x'));
    const skinTone = SKIN[Math.floor(rand() * SKIN.length)];
    const style = Math.floor(rand() * 4);

    const skin = keep(new THREE.MeshPhysicalMaterial({
      color: skinTone, roughness: 0.68, metalness: 0.0, clearcoat: 0.06, clearcoatRoughness: 0.75, envMapIntensity: 0.3,
    }));
    const hairMat = keep(new THREE.MeshPhysicalMaterial({
      color: look.hair, roughness: 0.62, metalness: 0.02, clearcoat: 0.1, clearcoatRoughness: 0.5, envMapIntensity: 0.4,
    }));
    const suitMat = keep(new THREE.MeshPhysicalMaterial({
      color: look.suit, roughness: 0.78, metalness: 0.02, clearcoat: 0.12, clearcoatRoughness: 0.7, envMapIntensity: 0.35,
    }));
    const shirtMat = keep(new THREE.MeshStandardMaterial({ color: look.shirt, roughness: 0.66, metalness: 0.0, envMapIntensity: 0.3 }));
    const trouserMat = keep(new THREE.MeshStandardMaterial({ color: 0x1b2030, roughness: 0.85, metalness: 0.0 }));
    const shoeMat = keep(new THREE.MeshPhysicalMaterial({ color: 0x0e1016, roughness: 0.32, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.3 }));
    const accentMat = keep(new THREE.MeshStandardMaterial({
      color: look.color, roughness: 0.42, metalness: 0.3,
      emissive: new THREE.Color(look.color), emissiveIntensity: 0.22,
    }));
    const eyeWhiteMat = keep(new THREE.MeshStandardMaterial({ color: 0xf7f7fa, roughness: 0.18, metalness: 0.0 }));
    const irisMat = keep(new THREE.MeshPhysicalMaterial({ color: 0x2a2318, roughness: 0.08, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 }));
    const lipMat = keep(new THREE.MeshStandardMaterial({ color: 0x9b5b52, roughness: 0.55 }));

    const root = new THREE.Group();
    root.userData.employeeId = person.id;
    const facing = seat.ry + Math.PI;
    root.rotation.y = facing;

    /* ---- hips and legs ---- */
    const hips = new THREE.Group();
    hips.position.y = 0.55;
    root.add(hips);

    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), trouserMat);
    pelvis.scale.set(1.1, 0.78, 0.85);
    pelvis.position.y = -0.01;
    pelvis.castShadow = true;
    hips.add(pelvis);

    const legs = [];
    [-1, 1].forEach(function (side) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.085, -0.02, 0.02);
      hip.rotation.x = -1.44;
      hip.rotation.z = side * 0.05;
      hips.add(hip);

      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.072, 0.42, 14), trouserMat);
      thigh.position.y = -0.21;
      thigh.castShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.y = -0.42;
      knee.rotation.x = 1.42;
      hip.add(knee);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.05, 0.4, 14), trouserMat);
      shin.position.y = -0.2;
      shin.castShadow = true;
      knee.add(shin);

      const ankle = new THREE.Group();
      ankle.position.y = -0.4;
      knee.add(ankle);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.26), shoeMat);
      shoe.position.set(0, -0.02, 0.06);
      shoe.castShadow = true;
      ankle.add(shoe);
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), shoeMat);
      toe.scale.set(1, 0.7, 1.3);
      toe.position.set(0, -0.02, 0.17);
      ankle.add(toe);

      legs.push({ hip: hip, knee: knee, ankle: ankle });
    });

    /* ---- torso ---- */
    const torso = new THREE.Group();
    torso.position.y = 0.02;
    hips.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.17, 22, 18), suitMat);
    belly.scale.set(1.02, 0.9, 0.78);
    belly.position.y = 0.14;
    belly.castShadow = true;
    torso.add(belly);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.19, 24, 20), suitMat);
    chest.scale.set(1.12, 1.18, 0.72);
    chest.position.y = 0.34;
    chest.castShadow = true;
    torso.add(chest);

    /* shoulders, so the arms come out of a body and not out of a box */
    [-1, 1].forEach(function (side) {
      const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.083, 16, 14), suitMat);
      deltoid.scale.set(1, 0.95, 0.95);
      deltoid.position.set(side * 0.175, 0.43, 0);
      deltoid.castShadow = true;
      torso.add(deltoid);
    });

    /* the shirt in the V of the jacket, and the tie */
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.3, 0.04), shirtMat);
    shirt.position.set(0, 0.37, 0.115);
    torso.add(shirt);
    [-1, 1].forEach(function (side) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.3, 0.03), suitMat);
      lapel.position.set(side * 0.075, 0.36, 0.128);
      lapel.rotation.z = side * 0.12;
      torso.add(lapel);
    });
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.2, 0.016), accentMat);
    tie.position.set(0, 0.33, 0.132);
    torso.add(tie);

    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.07, 0.012), accentMat);
    badge.position.set(-0.115, 0.24, 0.128);
    badge.rotation.z = 0.1;
    torso.add(badge);

    const lanyard = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.006, 6, 20, Math.PI), accentMat);
    lanyard.position.set(0, 0.37, 0.09);
    lanyard.rotation.x = 0.25;
    torso.add(lanyard);

    /* ---- arms ---- */
    const arms = [];
    [-1, 1].forEach(function (side) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.19, 0.42, 0.0);
      shoulder.rotation.set(-0.5, 0, side * 0.1);
      torso.add(shoulder);

      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.27, 12), suitMat);
      upper.position.y = -0.135;
      upper.castShadow = true;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.y = -0.27;
      elbow.rotation.x = -0.85;
      shoulder.add(elbow);

      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.25, 12), suitMat);
      fore.position.y = -0.125;
      fore.castShadow = true;
      elbow.add(fore);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 12), shirtMat);
      cuff.position.y = -0.245;
      elbow.add(cuff);

      const wrist = new THREE.Group();
      wrist.position.y = -0.26;
      elbow.add(wrist);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), skin);
      hand.scale.set(1.0, 0.72, 1.25);
      hand.position.y = -0.03;
      hand.castShadow = true;
      wrist.add(hand);
      [-1, 1].forEach(function (fingerSide) {
        const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.05, 4, 8), skin);
        finger.position.set(fingerSide * 0.016, -0.06, 0.02);
        finger.rotation.x = 0.2;
        wrist.add(finger);
      });
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.04, 4, 8), skin);
      thumb.position.set(side * -0.035, -0.03, 0.02);
      thumb.rotation.z = side * 0.9;
      wrist.add(thumb);

      arms.push({ shoulder: shoulder, elbow: elbow, wrist: wrist });
    });

    /* ---- neck and head ---- */
    const neck = new THREE.Group();
    neck.position.y = 0.51;
    torso.add(neck);

    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.1, 14), skin);
    neckMesh.position.y = 0.02;
    neck.add(neckMesh);

    const head = new THREE.Group();
    head.position.y = 0.13;
    neck.add(head);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 32, 26), skin);
    skull.scale.set(0.95, 1.12, 1.0);
    skull.castShadow = true;
    head.add(skull);

    /* jaw and chin: a second, smaller sphere pulls the face out of a ball */
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.082, 24, 20), skin);
    jaw.scale.set(0.92, 0.78, 0.95);
    jaw.position.set(0, -0.06, 0.012);
    head.add(jaw);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.05, 12), skin);
    nose.rotation.x = Math.PI / 2.1;
    nose.position.set(0, -0.012, 0.104);
    head.add(nose);

    [-1, 1].forEach(function (side) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), skin);
      ear.scale.set(0.5, 1.1, 0.8);
      ear.position.set(side * 0.098, -0.005, -0.004);
      head.add(ear);
    });

    const eyes = [];
    [-1, 1].forEach(function (side) {
      const eye = new THREE.Group();
      eye.position.set(side * 0.042, 0.012, 0.086);
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.024, 18, 16), eyeWhiteMat);
      white.scale.set(1.0, 0.92, 0.62);
      eye.add(white);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 16, 14), irisMat);
      iris.position.z = 0.013;
      iris.scale.set(1, 1, 0.6);
      eye.add(iris);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 12, 10), keep(new THREE.MeshBasicMaterial({ color: 0x08080a })));
      pupil.position.z = 0.019;
      eye.add(pupil);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 8, 8), keep(new THREE.MeshBasicMaterial({ color: 0xffffff })));
      glint.position.set(0.006, 0.007, 0.022);
      eye.add(glint);
      head.add(eye);
      eyes.push(eye);

      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0255, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), skin);
      lid.position.set(side * 0.042, 0.012, 0.086);
      lid.scale.set(1.02, 0.9, 0.66);
      lid.rotation.x = -0.1;
      head.add(lid);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.009, 0.014), hairMat);
      brow.position.set(side * 0.043, 0.048, 0.094);
      brow.rotation.z = side * -0.16;
      head.add(brow);
    });

    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), lipMat);
    mouth.scale.set(1.35, 0.32, 0.4);
    mouth.position.set(0, -0.062, 0.092);
    head.add(mouth);

    /* ---- hair: four cuts, so eight people are not eight clones ---- */
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.108, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    cap.scale.set(0.99, 1.12, 1.03);
    cap.position.y = 0.008;
    head.add(cap);

    if (style === 1) {
      /* a bun at the back */
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.052, 18, 14), hairMat);
      bun.position.set(0, 0.02, -0.105);
      head.add(bun);
    } else if (style === 2) {
      /* longer hair over the shoulders */
      [-1, 1].forEach(function (side) {
        const fall = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.16, 5, 12), hairMat);
        fall.position.set(side * 0.088, -0.06, -0.03);
        fall.rotation.z = side * 0.08;
        head.add(fall);
      });
    } else if (style === 3) {
      /* a short fringe, swept */
      const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), hairMat);
      fringe.scale.set(1.05, 0.5, 1.0);
      fringe.position.set(0.012, 0.055, 0.03);
      fringe.rotation.z = -0.16;
      head.add(fringe);
    }

    /* ---- the bubble above the head: name, state, task ---- */
    const bcanvas = document.createElement('canvas');
    bcanvas.width = 640;
    bcanvas.height = 256;
    const bctx = bcanvas.getContext('2d');
    const btex = keep(new THREE.CanvasTexture(bcanvas));
    btex.encoding = THREE.sRGBEncoding;
    const bmat = keep(new THREE.SpriteMaterial({ map: btex, transparent: true, depthTest: false, depthWrite: false }));
    const bubble = new THREE.Sprite(bmat);
    bubble.scale.set(1.25, 0.5, 1);
    bubble.position.set(0, 1.72, 0);
    bubble.renderOrder = 20;
    root.add(bubble);

    /* ---- the ring on the floor under the chair ---- */
    const haloMat = keep(new THREE.MeshBasicMaterial({
      color: STATES.idle.hex, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.018;
    scene.add(halo);

    scene.add(root);

    return {
      id: person.id,
      slug: person.slug,
      name: person.name,
      nameAr: person.nameAr,
      root: root,
      hips: hips,
      torso: torso,
      neck: neck,
      head: head,
      arms: arms,
      legs: legs,
      eyes: eyes,
      bubble: bubble,
      bctx: bctx,
      btex: btex,
      halo: halo,
      haloMat: haloMat,
      state: 'idle',
      task: '',
      phase: rand() * 10,
      mode: 'idle',
      walk: null,
      blinkAt: 1 + rand() * 3,
      seated: false,
      seat: new THREE.Vector3(),
      seatY: SEAT_Y,
      facing: facing,
      /* the pose the joints are easing toward, one set per state */
      pose: { lean: 0, headX: 0, headY: 0, headZ: 0, armX: -0.5, elbowX: -0.85, spread: 0.1 },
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

    const boxH = 176;
    roundRect(ctx, 10, 8, W - 20, boxH, 34);
    ctx.fillStyle = 'rgba(7,11,18,0.86)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = st.color;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(W / 2 - 22, boxH + 6);
    ctx.lineTo(W / 2, boxH + 48);
    ctx.lineTo(W / 2 + 22, boxH + 6);
    ctx.closePath();
    ctx.fillStyle = 'rgba(7,11,18,0.86)';
    ctx.fill();
    ctx.strokeStyle = st.color;
    ctx.stroke();

    /* the state dot, at the leading edge of the box */
    ctx.beginPath();
    ctx.fillStyle = st.color;
    ctx.arc(arabic ? W - 54 : 54, 46, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(206,216,232,0.95)';
    ctx.font = '500 32px ' + fontFamily;
    ctx.fillText(arabic ? ch.nameAr || ch.name : ch.name, W / 2, 46);

    ctx.fillStyle = st.color;
    ctx.font = '700 46px ' + fontFamily;
    ctx.fillText(arabic ? st.ar : st.en, W / 2, 100);

    ctx.fillStyle = 'rgba(222,231,244,0.9)';
    ctx.font = '400 28px ' + fontFamily;
    const idle = arabic ? IDLE_WORDS.ar : IDLE_WORDS.en;
    ctx.fillText(truncate(ch.task || idle, 32), W / 2, 152);

    ch.btex.needsUpdate = true;
  }

  /* --------------------------------------------------------------- build */
  scene.add(buildRoom());

  let keyLight = null;
  function buildLights() {
    scene.add(new THREE.HemisphereLight(0x9db8d8, 0x141a24, 0.4));
    scene.add(new THREE.AmbientLight(0x3a4763, 0.18));

    /* the window: a cold, high key from the city side, and the only shadow
       caster in the room, so eight desks stay cheap */
    const moon = new THREE.DirectionalLight(0xc4d8ff, 1.45);
    moon.position.set(-15, 13, -7);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.left = -18;
    moon.shadow.camera.right = 18;
    moon.shadow.camera.top = 18;
    moon.shadow.camera.bottom = -18;
    moon.shadow.camera.near = 1;
    moon.shadow.camera.far = 60;
    moon.shadow.bias = -0.0009;
    moon.shadow.radius = 2;
    scene.add(moon);
    keyLight = moon;

    /* the ceiling coves: two soft warm fills, no shadows */
    const warmA = new THREE.PointLight(0xffdcb4, 0.52, 24, 2);
    warmA.position.set(0, 5.6, -2.4);
    scene.add(warmA);

    const warmB = new THREE.PointLight(0xffdcb4, 0.46, 22, 2);
    warmB.position.set(0, 5.6, 3.2);
    scene.add(warmB);

    /* a cool wash off the glass, so the left side of every face is not black */
    const city = new THREE.DirectionalLight(0x8fb6e6, 1.15);
    city.position.set(-18, 6, 6);
    scene.add(city);

    /* a soft fill from the front, so a face is never a silhouette against the
       window; no shadows, so it costs almost nothing */
    const front = new THREE.DirectionalLight(0xa9c2e4, 0.32);
    front.position.set(6, 5, 14);
    scene.add(front);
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
    const desk = buildDesk(seat, i);
    const ch = buildCharacter(person, seat);
    desk.group.userData.employeeId = person.id;

    const v = new THREE.Vector3(0, 0, CHAIR_OFFSET);
    v.applyAxisAngle(new THREE.Vector3(0, 1, 0), seat.ry);
    v.x += seat.x;
    v.z += seat.z;
    ch.seat.set(v.x, 0, v.z);
    ch.seatY = desk.seatY;

    const spawnAngle = Math.PI * 0.62 + i * 0.12;
    ch.root.position.set(Math.cos(spawnAngle) * 5.6, 0.35, 3.4 + Math.sin(spawnAngle) * 1.2);
    ch.root.rotation.y = ch.facing;
    ch.halo.position.set(ch.root.position.x, 0.018, ch.root.position.z);
    ch.desk = desk;

    desks[person.id] = desk;
    chars.push(ch);
  });

  /* MY: the owner, in his own office. He is not a row, so nothing polls him and
     no task ever moves him: he is always the owner, and his panel says so. */
  const ownerDesk = buildDesk(OWNER_SEAT, 8);
  const owner = buildCharacter(OWNER, OWNER_SEAT);
  ownerDesk.group.userData.employeeId = OWNER.id;
  const ownerChair = new THREE.Vector3(0, 0, CHAIR_OFFSET)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), OWNER_SEAT.ry);
  owner.seat.set(OWNER_SEAT.x + ownerChair.x, 0, OWNER_SEAT.z + ownerChair.z);
  owner.seatY = ownerDesk.seatY;
  owner.desk = ownerDesk;
  owner.isOwner = true;
  owner.state = 'owner';
  setState(owner, 'owner', OWNER_WORDS[lang]);
  sit(owner);
  owner.halo.position.set(owner.seat.x, 0.018, owner.seat.z);
  chars.push(owner);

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
    d.stripMat.color.multiplyScalar(state === 'idle' ? 0.9 : 2.0);
    d.glowMat.color.setHex(st.hex);
    d.glowMat.opacity = state === 'idle' ? 0.12 : 0.34;
    d.light.color.setHex(state === 'idle' ? 0xffd6ac : st.hex);
    d.light.intensity = state === 'idle' ? 0.95 : 1.55;

    if (changed) {
      const map = screenFor(state, d.variant);
      d.screenMat.map = map;
      d.screenMat.emissiveMap = map;
      d.screenMat.emissive.setHex(st.hex);
      d.screenMat.needsUpdate = true;
    }
    d.screenMat.emissiveIntensity = state === 'idle' ? 0.5 : 1.0;

    ch.haloMat.color.setHex(st.hex);
    ch.haloMat.opacity = state === 'idle' ? 0.14 : 0.4;
  }

  /* ------------------------------------------------------------- walking */
  function walkTo(ch, vec, done) {
    ch.mode = 'walk';
    ch.walk = {
      from: ch.root.position.clone(),
      to: new THREE.Vector3(vec.x, 0, vec.z),
      t0: clock.elapsedTime,
      dur: Math.max(1.0, ch.root.position.distanceTo(new THREE.Vector3(vec.x, 0, vec.z)) / 1.9),
      done: done,
    };
    ch.seated = false;
    ch.root.position.y = 0.35;
    ch.root.rotation.y = Math.atan2(ch.walk.to.x - ch.walk.from.x, ch.walk.to.z - ch.walk.from.z);
    ch.legs.forEach(function (leg) {
      leg.hip.rotation.x = 0;
      leg.knee.rotation.x = 0.12;
    });
    ch.arms.forEach(function (arm) {
      arm.shoulder.rotation.x = -0.1;
      arm.elbow.rotation.x = -0.25;
    });
  }

  function sit(ch) {
    ch.mode = 'sit';
    ch.seated = true;
    ch.root.position.set(ch.seat.x, ch.seatY - SEAT_Y, ch.seat.z);
    ch.root.rotation.y = ch.facing;
    ch.legs.forEach(function (leg) {
      leg.hip.rotation.x = -1.44;
      leg.knee.rotation.x = 1.42;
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
    down = {
      x: event.clientX, y: event.clientY, t: Date.now(), az: cam.az, el: cam.el,
      yaw: walkState.yaw, pitch: walkState.pitch,
    };
    canvas.classList.add('dragging');
  }
  function onPointerMove(event) {
    if (down) {
      if (walking) {
        /* on foot, the drag turns his head; the same gesture that orbits the
           room from the fixed camera */
        walkState.yaw = down.yaw - (event.clientX - down.x) * 0.0034;
        walkState.pitch = Math.max(-1.1, Math.min(1.1, down.pitch - (event.clientY - down.y) * 0.0030));
        return;
      }
      cam.az = down.az - (event.clientX - down.x) * 0.006;
      cam.el = Math.max(0.24, Math.min(1.15, down.el + (event.clientY - down.y) * 0.004));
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
    const picked = pickAt(event.clientX, event.clientY);
    if (picked) exitWalk();
    onSelect(picked);
  }
  function onWheel(event) {
    event.preventDefault();
    if (walking) {
      /* a step forward or back, along the way he is facing */
      const step = -Math.sign(event.deltaY) * 0.7;
      walkState.pos.x += -Math.sin(walkState.yaw) * step;
      walkState.pos.z += -Math.cos(walkState.yaw) * step;
      return;
    }
    cam.dist = Math.max(MIN_DIST, Math.min(MAX_DIST, cam.dist + Math.sign(event.deltaY) * 1.6));
    placeCamera();
  }

  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  /* ------------------------------------------------------------ animation */
  /* The pose each state asks for. Joints ease toward it, so a state change is a
     person shifting in a chair, not a snap to a new rig. */
  function poseFor(ch, t) {
    const ph = ch.phase;
    switch (ch.state) {
      case 'working':
        return {
          lean: 0.12, headX: 0.2, headY: Math.sin(t * 1.7 + ph) * 0.05, headZ: 0,
          arms: [
            { x: -0.6, z: 0.16, e: -1.0 + Math.sin(t * 9) * 0.05 },
            { x: -0.62, z: -0.16, e: -1.0 + Math.sin(t * 9 + 2.1) * 0.05 },
          ],
        };
      case 'thinking':
        return {
          lean: -0.08, headX: -0.1 + Math.sin(t * 0.9) * 0.04, headY: Math.sin(t * 0.6 + ph) * 0.22, headZ: Math.sin(t * 0.5) * 0.05,
          arms: [
            { x: -0.52, z: 0.14, e: -0.95 },
            { x: -0.95, z: -0.3, e: -1.85 },
          ],
        };
      case 'done':
        return {
          lean: -0.16, headX: -0.14, headY: Math.sin(t * 0.4 + ph) * 0.08, headZ: 0,
          arms: [
            { x: -0.85, z: 0.34, e: -0.5 },
            { x: -0.85, z: -0.34, e: -0.5 },
          ],
        };
      case 'failed':
        return {
          lean: 0.22, headX: 0.34, headY: 0, headZ: 0.04,
          arms: [
            { x: -0.42, z: 0.26, e: -0.8 },
            { x: -0.42, z: -0.26, e: -0.8 },
          ],
        };
      case 'owner':
        /* leaning back, one hand on the desk, looking round the floor he owns */
        return {
          lean: -0.14, headX: -0.06 + Math.sin(t * 0.55 + ph) * 0.03,
          headY: Math.sin(t * 0.32 + ph) * 0.3, headZ: 0,
          arms: [
            { x: -0.98, z: 0.44, e: -0.52 },
            { x: -0.66, z: -0.2, e: -1.02 },
          ],
        };
      default:
        return {
          lean: 0.02 + Math.sin(t * 1.5 + ph) * 0.012, headX: 0.06 + Math.sin(t * 0.8 + ph) * 0.05,
          headY: Math.sin(t * 0.45 + ph) * 0.3, headZ: 0,
          arms: [
            { x: -0.56, z: 0.15, e: -1.02 },
            { x: -0.58, z: -0.15, e: -1.02 },
          ],
        };
    }
  }

  /* ---------------------------------------------------------- walk mode
     The camera can leave its rails. WASD or the arrow keys put the camera on
     the floor at eye height, the drag that normally orbits turns the head
     instead, and a click on a person still flies to them and opens the panel.
     Collision is the room box: he cannot leave the floor or pass a wall, and
     the floor is flat, so there is nothing to fall through. */
  let walking = false;
  const walkState = {
    pos: new THREE.Vector3(),
    yaw: 0,
    pitch: 0,
    keys: { w: false, a: false, s: false, d: false, shift: false },
  };

  function enterWalk() {
    if (walking) return;
    walking = true;
    walkState.pos.copy(camera.position);
    walkState.pos.y = EYE_HEIGHT;
    const d = new THREE.Vector3();
    camera.getWorldDirection(d);
    walkState.yaw = Math.atan2(-d.x, -d.z);
    walkState.pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
    if (canvas) canvas.classList.add('walking');
    if (typeof onWalkChange === 'function') onWalkChange(true);
  }

  function exitWalk() {
    if (!walking) return;
    walking = false;
    /* hand the rig back from wherever he is standing, so the orbit resumes
       around the point he was looking at instead of jumping home */
    const flat = Math.hypot(camera.position.x - target.x, camera.position.z - target.z);
    cam.az = Math.atan2(camera.position.x - target.x, camera.position.z - target.z);
    cam.el = Math.atan2(camera.position.y - target.y, flat);
    cam.dist = Math.max(MIN_DIST, Math.min(MAX_DIST, camera.position.distanceTo(target)));
    camGoal.dist = null;
    camGoal.el = null;
    if (canvas) canvas.classList.remove('walking');
    if (typeof onWalkChange === 'function') onWalkChange(false);
  }

  function stepWalk(dt) {
    const k = walkState.keys;
    const fwd = (k.w ? 1 : 0) - (k.s ? 1 : 0);
    const side = (k.d ? 1 : 0) - (k.a ? 1 : 0);
    if (fwd || side) {
      const speed = WALK_SPEED * (k.shift ? 1.7 : 1);
      const sin = Math.sin(walkState.yaw);
      const cos = Math.cos(walkState.yaw);
      const dx = -sin * fwd + cos * side;
      const dz = -cos * fwd - sin * side;
      const len = Math.hypot(dx, dz) || 1;
      walkState.pos.x += (dx / len) * speed * dt;
      walkState.pos.z += (dz / len) * speed * dt;
    }
    const mx = ROOM.w / 2 - 0.55;
    const mz = ROOM.d / 2 - 0.55;
    walkState.pos.x = Math.max(-mx, Math.min(mx, walkState.pos.x));
    walkState.pos.z = Math.max(-mz, Math.min(mz, walkState.pos.z));
    walkState.pos.y = EYE_HEIGHT;
    camera.position.copy(walkState.pos);
    const cp = Math.cos(walkState.pitch);
    camera.lookAt(
      walkState.pos.x - Math.sin(walkState.yaw) * cp,
      walkState.pos.y + Math.sin(walkState.pitch),
      walkState.pos.z - Math.cos(walkState.yaw) * cp,
    );
  }

  const MOVE_KEYS = {
    KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd',
    ArrowUp: 'w', ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd',
  };

  function onKeyDown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === 'Escape') { exitWalk(); return; }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      walkState.keys.shift = true;
      return;
    }
    const k = MOVE_KEYS[event.code];
    if (!k) return;
    event.preventDefault();
    walkState.keys[k] = true;
    enterWalk();
  }

  function onKeyUp(event) {
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      walkState.keys.shift = false;
      return;
    }
    const k = MOVE_KEYS[event.code];
    if (k) walkState.keys[k] = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  let frames = 0;
  /* ?nogov=1 pins the quality for a screenshot: the governor is a live-frame
     control and there is nothing live about a headless still. */
  let perfDone = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nogov');
  let raf = 0;
  let perfAccum = 0;
  let perfLast = 0;
  let goodStreak = 0;
  let lastFps = 0;
  let qLevel = 1;

  /* The ladder, best first. Each rung is a whole quality state, so stepping is
     one assignment rather than a pile of ifs scattered through the loop. */
  const Q_STEPS = [
    { label: 'full', dpr: DPR_CAP, ssao: true, bokeh: true, smaa: true, bloom: true, shadows: true },
    { label: 'no-dof', dpr: DPR_CAP, ssao: true, bokeh: false, smaa: true, bloom: true, shadows: true },
    { label: 'no-ssao', dpr: DPR_CAP, ssao: false, bokeh: false, smaa: true, bloom: true, shadows: true },
    { label: 'dpr-1', dpr: 1.0, ssao: false, bokeh: false, smaa: true, bloom: true, shadows: true },
    { label: 'no-smaa', dpr: 1.0, ssao: false, bokeh: false, smaa: false, bloom: true, shadows: true },
    { label: 'lean', dpr: 0.85, ssao: false, bokeh: false, smaa: false, bloom: true, shadows: false },
    { label: 'floor', dpr: 0.7, ssao: false, bokeh: false, smaa: false, bloom: false, shadows: false },
  ];

  function applyQuality(level) {
    const step = Q_STEPS[Math.max(0, Math.min(Q_STEPS.length - 1, level))];
    qLevel = level;
    const pp = post.passes;
    if (pp.ssao) pp.ssao.enabled = step.ssao;
    if (pp.bokeh) pp.bokeh.enabled = step.bokeh;
    if (pp.smaa) pp.smaa.enabled = step.smaa;
    if (pp.bloom) pp.bloom.enabled = step.bloom;
    if (keyLight) keyLight.castShadow = step.shadows;
    renderer.shadowMap.enabled = step.shadows;
    if (Math.abs(renderer.getPixelRatio() - step.dpr) > 0.01) {
      renderer.setPixelRatio(step.dpr);
      const rect = canvas.getBoundingClientRect();
      renderer.setSize(Math.round(rect.width), Math.round(rect.height), false);
      post.setSize(Math.round(rect.width * step.dpr), Math.round(rect.height * step.dpr));
    }
    post.setQuality(step.ssao && step.bokeh && step.smaa ? 'high' : 'low');
  }

  function animate() {
    raf = requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    /* the camera easing toward wherever it was sent */
    if (!walking && (camGoal.dist !== null || camGoal.el !== null || !camGoal.target.equals(target))) {
      const k = 1 - Math.exp(-dt * 3.2);
      target.lerp(camGoal.target, k);
      if (camGoal.dist !== null) cam.dist += (camGoal.dist - cam.dist) * k;
      if (camGoal.el !== null) cam.el += (camGoal.el - cam.el) * k;
      if (target.distanceTo(camGoal.target) < 0.01 && camGoal.dist !== null && Math.abs(camGoal.dist - cam.dist) < 0.02) {
        target.copy(camGoal.target);
        cam.dist = camGoal.dist;
        camGoal.dist = null;
        if (camGoal.el !== null && Math.abs(camGoal.el - cam.el) < 0.02) {
          cam.el = camGoal.el;
          camGoal.el = null;
        }
      }
      placeCamera();
    }

    /* ---- walk mode: the camera on foot, not on rails ---- */
    if (walking) stepWalk(dt);

    /* ---- the frame-rate governor ----
       One look at the clock every 1.2s, not every frame. It steps down a
       defined ladder when the frame is slow and back up when there is room,
       so a laptop loses depth of field before it loses the room. */
    if (!perfDone) {
      /* real elapsed time, not the clamped frame delta: a frame that took two
         seconds must count as two seconds, or a slow machine never trips the
         governor at all */
      const nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      if (!perfLast) perfLast = nowMs;
      const elapsed = (nowMs - perfLast) / 1000;
      perfLast = nowMs;
      frames++;
      perfAccum += elapsed;
      if (perfAccum >= 1.0) {
        const fps = frames / perfAccum;
        frames = 0;
        perfAccum = 0;
        if (fps < (walking ? 50 : 42) && qLevel < Q_STEPS.length - 1) {
          applyQuality(qLevel + 1);
          goodStreak = 0;
        } else if (fps > 56 && qLevel > 0) {
          goodStreak++;
          if (goodStreak >= 3) { applyQuality(qLevel - 1); goodStreak = 0; }
        } else if (fps <= 56) {
          goodStreak = 0;
        }
        lastFps = fps;
        if (window.__nxPerf) window.__nxPerf.fps = fps;
      }
    }

    const ease = 1 - Math.exp(-dt * 7);

    chars.forEach(function (ch) {
      const ph = ch.phase;

      if (ch.mode === 'walk' && ch.walk) {
        const w = ch.walk;
        const p = Math.min((t - w.t0) / w.dur, 1);
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        ch.root.position.x = w.from.x + (w.to.x - w.from.x) * e;
        ch.root.position.z = w.from.z + (w.to.z - w.from.z) * e;
        ch.root.position.y = 0.35 + Math.abs(Math.sin(p * Math.PI * w.dur * 3.6)) * 0.035;
        ch.legs.forEach(function (leg, i) {
          leg.hip.rotation.x = Math.sin(t * 9 + (i ? Math.PI : 0)) * 0.5;
          leg.knee.rotation.x = 0.2 + Math.max(0, Math.sin(t * 9 + (i ? Math.PI : 0))) * 0.6;
        });
        ch.arms.forEach(function (arm, i) {
          arm.shoulder.rotation.x = -0.1 + Math.sin(t * 9 + (i ? 0 : Math.PI)) * 0.42;
          arm.elbow.rotation.x = -0.3 - Math.max(0, Math.sin(t * 9 + (i ? 0 : Math.PI))) * 0.4;
        });
        ch.head.rotation.y = Math.sin(t * 2.2) * 0.06;
        ch.head.rotation.x = 0;
        ch.torso.rotation.x = 0.03;
        if (p >= 1) {
          const cb = w.done;
          ch.walk = null;
          if (cb) cb();
        }
      } else if (ch.seated) {
        const pose = poseFor(ch, t);
        ch.torso.rotation.x += (pose.lean - ch.torso.rotation.x) * ease;
        ch.torso.rotation.y += (Math.sin(t * 0.5 + ph) * 0.03 - ch.torso.rotation.y) * ease;
        ch.head.rotation.x += (pose.headX - ch.head.rotation.x) * ease;
        ch.head.rotation.y += (pose.headY - ch.head.rotation.y) * ease;
        ch.head.rotation.z += (pose.headZ - ch.head.rotation.z) * ease;
        ch.arms.forEach(function (arm, i) {
          const target = pose.arms[i];
          arm.shoulder.rotation.x += (target.x - arm.shoulder.rotation.x) * ease;
          arm.shoulder.rotation.z += (target.z - arm.shoulder.rotation.z) * ease;
          arm.elbow.rotation.x += (target.e - arm.elbow.rotation.x) * ease;
        });
        /* breathing, and a little weight shifting, so nobody is a statue */
        ch.torso.scale.y = 1 + Math.sin(t * 1.6 + ph) * 0.008;
        ch.root.position.y = ch.seatY - SEAT_Y;
      } else {
        ch.root.position.y = 0.35 + Math.sin(t * 1.8 + ph) * 0.02;
        ch.head.rotation.y = Math.sin(t * 0.7 + ph) * 0.2;
        ch.head.rotation.z = Math.sin(t * 0.5 + ph) * 0.04;
        ch.arms.forEach(function (arm, i) {
          arm.shoulder.rotation.x = -0.1 + Math.sin(t * 1.2 + ph + i) * 0.06;
        });
      }

      if (t > ch.blinkAt) {
        const b = (t - ch.blinkAt) / 0.14;
        const k = b < 1 ? 1 - Math.sin(b * Math.PI) * 0.9 : 1;
        ch.eyes.forEach(function (e) { e.scale.y = k; });
        if (b > 1) {
          ch.eyes.forEach(function (e) { e.scale.y = 1; });
          ch.blinkAt = t + 2.4 + Math.random() * 3.6;
        }
      }

      ch.halo.position.x = ch.root.position.x;
      ch.halo.position.z = ch.root.position.z;
      const pulse = ch.state === 'working' ? 0.34 + Math.sin(t * 5) * 0.12
        : ch.state === 'thinking' ? 0.3 + Math.sin(t * 3) * 0.1
          : ch.state === 'done' ? 0.42
            : ch.state === 'failed' ? 0.34 : 0.14;
      ch.haloMat.opacity = pulse;
      ch.halo.scale.setScalar(ch.state === 'done' ? 1.06 + Math.sin(t * 4) * 0.04 : 1);

      const d = ch.desk;
      if (d && d.light.intensity > 0) {
        const base = ch.state === 'idle' ? 0.95 : 1.5;
        d.light.intensity = base + Math.sin(t * 3 + ph) * 0.08;
      }

      ch.bubble.position.y = (ch.seated ? 1.62 : 1.95) + Math.sin(t * 1.4 + ph) * 0.02;

      /* A tag holds its size on screen instead of growing as the camera comes
         in, and it is gone when the camera is on top of someone: at a desk the
         tag of the person behind them would otherwise fill the frame. */
      const dx = camera.position.x - ch.root.position.x;
      const dy = camera.position.y - (ch.root.position.y + ch.bubble.position.y);
      const dz = camera.position.z - ch.root.position.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const shrink = Math.min(1, Math.max(0.34, dist / 13));
      ch.bubble.scale.set(1.25 * shrink, 0.5 * shrink, 1);
      const fade = (dist - 2.6) / 2.4;
      ch.bubble.material.opacity = Math.max(0, Math.min(1, fade));
      ch.bubble.visible = ch.bubble.material.opacity > 0.03;
    });

    post.setFocus(camera.position.distanceTo(target));
    post.render();
  }

  /* -------------------------------------------------------------- resize */
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const dpr = renderer.getPixelRatio();
    post.setSize(Math.round(w * dpr), Math.round(h * dpr));
    /* keep the whole floor in frame on a narrow window */
    cam.dist = BASE_DIST * Math.max(1, Math.min(1.9, 1.55 / camera.aspect));
    placeCamera();
  }

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  if (observer) observer.observe(canvas);
  window.addEventListener('resize', resize);

  /* ----------------------------------------------------------------- init */
  readFontFamily();
  resize();
  placeCamera();
  applyQuality(qLevel);
  animate();

  chars.forEach(function (ch, i) {
    if (ch.isOwner) return;
    setTimeout(function () {
      walkTo(ch, ch.seat, function () { sit(ch); });
    }, 200 + i * 170);
  });

  function redrawAll() {
    chars.forEach(function (ch) {
      if (ch.isOwner) ch.task = OWNER_WORDS[lang];
      drawBubble(ch);
    });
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
    /* Move the camera to one person, or back to the room with `focus(null)`.
       It eases rather than jumps, so a click in the dock is a camera move and
       not a cut. */
    focus: function (id) {
      const ch = id ? byId[id] : null;
      if (ch && ch.isOwner) {
        camGoal.target.set(ch.root.position.x + 0.3, 1.15, ch.root.position.z + 1.0);
        camGoal.dist = 5.4;
        camGoal.el = 0.26;
      } else if (ch) {
        camGoal.target.set(ch.root.position.x * 0.72, 1.0, ch.root.position.z * 0.72);
        camGoal.dist = 6.4;
        camGoal.el = 0.17;
      } else {
        camGoal.target.set(target0.x, target0.y, target0.z);
        camGoal.dist = BASE_DIST;
camGoal.el = 0.17;
      }
    },
    /* Drop an external figure into the room at a point, scaled to human
       height. Used by the still harness to stand a scanned person next to one
       of ours; nothing in the app calls it. */
    addFigure: function (object, x, z, ry) {
      const box = new THREE.Box3().setFromObject(object);
      const size = box.getSize(new THREE.Vector3());
      const scale = size.y > 0.001 ? 1.76 / size.y : 1;
      object.scale.setScalar(scale);
      const box2 = new THREE.Box3().setFromObject(object);
      object.position.set(x, -box2.min.y, z);
      object.rotation.y = ry === undefined ? 0 : ry;
      object.traverse(function (node) {
        if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; }
      });
      scene.add(object);
      return object;
    },
    /* A camera preset, for a still: the room, two desks side by side, the
       meeting room. Used by the screenshot harness and by the owner panel. */
    /* free navigation, driven by the keys, the hint, or a button in the UI */
    startWalk: function () { enterWalk(); },
    stopWalk: function () { exitWalk(); },
    isWalking: function () { return walking; },
    setView: function (name) {
      exitWalk();
      if (name === 'desks') {
        camGoal.target.set(-5.9, 1.05, -0.6);
        camGoal.dist = 4.6;
        camGoal.el = 0.09;
        cam.az = 1.02;
      } else if (name === 'mezz') {
        camGoal.target.set(7.2, 2.2, -2.2);
        camGoal.dist = 8.0;
        camGoal.el = 0.06;
        cam.az = -1.05;
      } else if (name === 'owner') {
        camGoal.target.set(-6.45, 1.12, -5.45);
        camGoal.dist = 3.3;
        camGoal.el = 0.11;
        cam.az = 0.42;
      } else {
        camGoal.target.set(target0.x, target0.y, target0.z);
        camGoal.dist = BASE_DIST;
camGoal.el = 0.17;
        cam.az = 0.3;
      }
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
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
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
