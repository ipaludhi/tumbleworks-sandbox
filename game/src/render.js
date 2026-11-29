// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. Textured shapes (procedural canvas textures from textures.js), gradients,
// soft shadows and canvas text for the HUD panels.
import { FIELD, PALETTE, PHYSICS } from './config.js';
import { createTextures, hash2 } from './textures.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const T = createTextures();
  const woodPat = ctx.createPattern(T.wood, 'repeat');
  const steelPat = ctx.createPattern(T.steel, 'repeat');
  const dirtPat = ctx.createPattern(T.dirt, 'repeat');
  const W = FIELD.width;
  const H = FIELD.height;
  let clouds = [];
  for (let i = 0; i < 6; i++) clouds.push({ x: (i * 227) % 1280, y: 40 + (i * 37) % 120, s: 0.7 + ((i * 13) % 10) / 14 });

  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = canvas.clientWidth || window.innerWidth;
    const ch = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    const scale = Math.min(canvas.width / W, canvas.height / H);
    ctx.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
  }

  function drawBackground(t) {
    // Richer sky: deep blue up top, pale mid, a warm band at the horizon so
    // the scene has a light source to sit under, not a flat two-stop wash.
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#4f9fe0');
    sky.addColorStop(0.55, '#8ecfee');
    sky.addColorStop(0.85, '#d6f0ff');
    sky.addColorStop(1, '#ffe6a8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    // Sun: a soft glow sprite behind a solid core, so the light blooms instead
    // of stopping at a hard circle edge.
    ctx.drawImage(T.glow, 1120 - 130, 90 - 130, 260, 260);
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath(); ctx.arc(1120, 90, 42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,246,200,0.9)';
    ctx.beginPath(); ctx.arc(1120, 90, 30, 0, Math.PI * 2); ctx.fill();
    // Drifting clouds: soft pre-rendered puffs, not flat white blobs.
    for (const c of clouds) {
      const x = ((c.x + t * 6) % 1400) - 60;
      ctx.drawImage(T.cloud, x - 110 * c.s, c.y - 65 * c.s, 220 * c.s, 130 * c.s);
    }
    // Hills: shaded gradients (light on top, darker at the base) with pines on
    // the far ridge and bushes on the near one, so the backdrop is a place.
    const far = ctx.createLinearGradient(0, 520, 0, 640);
    far.addColorStop(0, '#9ccb8e');
    far.addColorStop(1, '#79ad6c');
    ctx.fillStyle = far;
    ctx.beginPath(); ctx.moveTo(0, 640);
    ctx.quadraticCurveTo(320, 520, 640, 620);
    ctx.quadraticCurveTo(960, 700, 1280, 580);
    ctx.lineTo(1280, 640); ctx.lineTo(0, 640); ctx.fill();
    ctx.fillStyle = '#3e7a44';
    for (const [px, py, ph] of [[180, 598, 44], [420, 590, 36], [900, 612, 40], [1150, 592, 34]]) {
      ctx.beginPath();
      ctx.moveTo(px, py - ph);
      ctx.lineTo(px - ph * 0.42, py);
      ctx.lineTo(px + ph * 0.42, py);
      ctx.closePath(); ctx.fill();
    }
    const near = ctx.createLinearGradient(0, 580, 0, 640);
    near.addColorStop(0, '#6fae62');
    near.addColorStop(1, '#4f8a46');
    ctx.fillStyle = near;
    ctx.beginPath(); ctx.moveTo(0, 640);
    ctx.quadraticCurveTo(420, 580, 820, 630);
    ctx.quadraticCurveTo(1080, 660, 1280, 620);
    ctx.lineTo(1280, 640); ctx.lineTo(0, 640); ctx.fill();
    ctx.fillStyle = '#4a7d3f';
    for (const [bx, by, br] of [[120, 632, 16], [1040, 636, 20], [1240, 630, 14]]) {
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawGround(chasm) {
    // Dirt with speckles and pebbles, grass with blades along its top edge —
    // the ground is a surface now, not a brown bar. The grass strip is one
    // 1280-wide image, so it draws without a visible repeat.
    const gy = FIELD.groundY;
    const gh = H - gy;
    ctx.fillStyle = dirtPat;
    if (!chasm) {
      ctx.fillRect(0, gy, W, gh);
      ctx.drawImage(T.grass, 0, gy, W, 16);
    } else {
      ctx.fillRect(0, gy, chasm.x0, gh);
      ctx.fillRect(chasm.x1, gy, W - chasm.x1, gh);
      // Grass over each bank, clipped to the bank's width.
      ctx.drawImage(T.grass, 0, 0, chasm.x0, 16, 0, gy, chasm.x0, 16);
      ctx.drawImage(T.grass, chasm.x1, 0, W - chasm.x1, 16, chasm.x1, gy, W - chasm.x1, 16);
      // The chasm: a dark drop with rocky side walls and a lip on each edge.
      ctx.fillStyle = PALETTE.chasm;
      ctx.fillRect(chasm.x0, gy, chasm.x1 - chasm.x0, gh);
      ctx.fillStyle = '#4a3421';
      ctx.fillRect(chasm.x0 - 6, gy - 6, 12, 10);
      ctx.fillRect(chasm.x1 - 6, gy - 6, 12, 10);
      ctx.fillStyle = 'rgba(90,70,50,0.8)';
      for (const [sx, sy, sr] of [[chasm.x0 + 4, gy + 26, 5], [chasm.x0 + 8, gy + 52, 4], [chasm.x1 - 5, gy + 34, 5], [chasm.x1 - 9, gy + 60, 3]]) {
        ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // Soft contact shadows: every ball, wheel and barrel casts an ellipse on the
  // ground below it — wider and fainter the higher it flies, so a part in the
  // air reads as weight, not as a sticker. Drawn once per frame, before the
  // parts themselves. Skipped over the chasm (nothing to cast on) and for
  // parts already resting on the ground.
  function drawShadows(state) {
    const gy = FIELD.groundY;
    for (const p of state.particles) {
      if (p.kind !== 'ball' && p.kind !== 'wheel' && p.kind !== 'barrel') continue;
      const height = gy - (p.y + p.r);
      if (height <= 2) continue;
      if (state.chasm && p.x > state.chasm.x0 && p.x < state.chasm.x1) continue;
      const alpha = Math.max(0.05, 0.26 - height * 0.0006);
      const w = p.r * 2.4 * (1 + height * 0.0012);
      ctx.globalAlpha = alpha;
      ctx.drawImage(T.shadow, p.x - w / 2, gy + 2, w, w * 0.32);
    }
    ctx.globalAlpha = 1;
  }

  function drawStick(s) {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len = Math.hypot(dx, dy) || 1;
    ctx.lineCap = 'round';
    if (s.type === 'rope') {
      // Braided rope: two strands winding around each other, not one flat
      // line. The twist period is fixed, so every rope reads the same way.
      const nx = -dy / len;
      const ny = dx / len;
      const period = 15;
      for (let k = 0; k < 2; k++) {
        ctx.strokeStyle = k === 0 ? s.color : s.dark;
        ctx.lineWidth = k === 0 ? s.width : s.width * 0.6;
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const t = i / 24;
          const off = Math.sin(t * len / period * Math.PI * 2 + k * Math.PI) * 2.2;
          const px = s.a.x + dx * t + nx * off;
          const py = s.a.y + dy * t + ny * off;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      return;
    }
    if (s.type === 'spring') {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      const coils = 6;
      for (let i = 0; i <= coils * 2; i++) {
        const t = i / (coils * 2);
        const px = s.a.x + dx * t;
        const py = s.a.y + dy * t;
        const off = (i % 2 === 0 ? 1 : -1) * 5 * Math.sin(t * Math.PI);
        const nx = -dy / len * off;
        const ny = dx / len * off;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px + nx, py + ny);
      }
      ctx.stroke();
      // A pale highlight along the coil's top edge so the spring has a lit side.
      ctx.strokeStyle = 'rgba(220,200,255,0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= coils * 2; i++) {
        const t = i / (coils * 2);
        const px = s.a.x + dx * t;
        const py = s.a.y + dy * t - 2;
        const off = (i % 2 === 0 ? 1 : -1) * 5 * Math.sin(t * Math.PI);
        const nx = -dy / len * off;
        const ny = dx / len * off;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px + nx, py + ny);
      }
      ctx.stroke();
      return;
    }
    // Beam / plank: a rotated rectangle filled with the material's texture, so
    // a plank reads as a board with grain running along it, not a flat bar.
    // The grain phase comes from the plank's endpoints, so every plank's grain
    // sits differently and a tower does not look stamped from one tile.
    const mat = T.materialFor(s.color);
    const mx = (s.a.x + s.b.x) / 2;
    const my = (s.a.y + s.b.y) / 2;
    const ang = Math.atan2(dy, dx);
    const phase = hash2(s.a.x, s.a.y) * Math.PI * 2;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(ang);
    const w = s.width;
    ctx.fillStyle = mat === 'wood' ? woodPat : mat === 'steel' ? steelPat : s.color;
    ctx.beginPath();
    ctx.roundRect(-len / 2, -w / 2, len, w, w / 2);
    ctx.fill();
    if (mat === 'wood') {
      // Two grain lines along the board, waving gently, plus end-grain rings
      // on both caps so the plank ends read as cut wood, not painted ends.
      ctx.strokeStyle = 'rgba(125,84,38,0.45)';
      ctx.lineWidth = 1.2;
      for (const off of [-w * 0.22, w * 0.22]) {
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) {
          const t = i / 12;
          const px = -len / 2 + t * len;
          const py = off + Math.sin(t * Math.PI * 2 + phase) * 1.4;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = s.dark;
      ctx.lineWidth = 1.4;
      for (const ex of [-len / 2 + 1, len / 2 - 1]) {
        ctx.beginPath(); ctx.arc(ex, 0, w * 0.28, 0, Math.PI * 2); ctx.stroke();
      }
    }
    if (mat === 'steel') {
      // A lit top edge and a bolt at each end: plate steel, not grey paint.
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-len / 2 + 4, -w * 0.3); ctx.lineTo(len / 2 - 4, -w * 0.3); ctx.stroke();
      for (const ex of [-len / 2 + 6, len / 2 - 6]) {
        ctx.fillStyle = '#4a5568';
        ctx.beginPath(); ctx.arc(ex, 0, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath(); ctx.arc(ex - 0.8, -0.8, 1, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Dark edge all round, so the beam separates from the sky behind it.
    ctx.strokeStyle = s.dark;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-len / 2, -w / 2, len, w, w / 2);
    ctx.stroke();
    ctx.restore();
    // Joint bolts at both ends: a plank end is a bolted joint, and the bolt
    // is what the eye follows along a truss.
    ctx.fillStyle = s.dark;
    ctx.beginPath(); ctx.arc(s.a.x, s.a.y, Math.min(4, w / 2 - 0.5), 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s.b.x, s.b.y, Math.min(4, w / 2 - 0.5), 0, Math.PI * 2); ctx.fill();
  }

  function drawParticle(p) {
    if (p.kind === 'ball') {
      // A lit sphere: radial gradient with a highlight and a dark rim, drawn
      // from a cached sprite, so a ball reads round at a glance.
      ctx.drawImage(T.ballSprite(p.color), p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (p.kind === 'wheel') {
      // Tread marks around the tyre and a three-spoke hub: a wheel that looks
      // like it rolls, not a black disc.
      ctx.strokeStyle = '#dfe6ee';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(p.x + Math.cos(a) * p.r * 0.8, p.y + Math.sin(a) * p.r * 0.8);
        ctx.lineTo(p.x + Math.cos(a) * p.r, p.y + Math.sin(a) * p.r);
        ctx.stroke();
      }
      ctx.fillStyle = '#dfe6ee';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2f3542';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + Math.cos(a) * p.r * 0.7, p.y + Math.sin(a) * p.r * 0.7);
        ctx.stroke();
      }
    }
    if (p.kind === 'barrel') {
      // A powder keg: vertical staves under the paint, two metal bands with a
      // lit top edge, then the dark hoops and fuse that say "this one goes
      // bang". A lit fuse gets a spark that the world sets with p.fuseLit
      // when the 0.14 s countdown starts, so the player sees which barrel is
      // about to go off.
      ctx.save();
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.clip();
      ctx.strokeStyle = 'rgba(123,36,28,0.5)';
      ctx.lineWidth = 2;
      for (const off of [-p.r * 0.45, 0, p.r * 0.45]) {
        ctx.beginPath(); ctx.moveTo(p.x + off, p.y - p.r); ctx.lineTo(p.x + off, p.y + p.r); ctx.stroke();
      }
      ctx.restore();
      for (const by of [-p.r * 0.45, p.r * 0.45]) {
        const band = ctx.createLinearGradient(0, p.y + by - 4, 0, p.y + by + 4);
        band.addColorStop(0, '#5d4037');
        band.addColorStop(0.5, '#a1887f');
        band.addColorStop(1, '#4e342e');
        ctx.fillStyle = band;
        const hw = Math.sqrt(Math.max(0, p.r * p.r - by * by));
        ctx.fillRect(p.x - hw, p.y + by - 3, hw * 2, 6);
      }
      ctx.strokeStyle = '#7b241c';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(p.x - p.r * 0.9, p.y - p.r * 0.45); ctx.lineTo(p.x + p.r * 0.9, p.y - p.r * 0.45); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x - p.r * 0.9, p.y + p.r * 0.45); ctx.lineTo(p.x + p.r * 0.9, p.y + p.r * 0.45); ctx.stroke();
      ctx.strokeStyle = '#5d4037';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y - p.r); ctx.quadraticCurveTo(p.x + 4, p.y - p.r - 8, p.x + 9, p.y - p.r - 7); ctx.stroke();
      if (p.fuseLit) {
        ctx.fillStyle = '#ffd94d';
        ctx.beginPath(); ctx.arc(p.x + 9, p.y - p.r - 7, 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ff6b3d';
        ctx.beginPath(); ctx.arc(p.x + 9, p.y - p.r - 7, 2, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (p.kind === 'plank' || p.kind === 'box') {
      // Joint bolt: plank and box corners are bolted joints, and the bolt is
      // what the eye follows along a truss. (Stick ends already draw their own
      // bolts; the corner dot here is the same idea for the particle itself.)
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(p.x - 1, p.y - 1, 1.4, 0, Math.PI * 2); ctx.fill();
    }
    if (p.pinned) {
      ctx.fillStyle = '#2f3542';
      ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '700 8px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('×', p.x, p.y + 0.5);
    }
  }

  function drawTarget(target, flagX) {
    if (target) {
      ctx.strokeStyle = PALETTE.targetRing;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(target.x, target.y, target.r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(34,197,94,0.18)';
      ctx.beginPath(); ctx.arc(target.x, target.y, target.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PALETTE.targetRing;
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('TARGET', target.x, target.y - target.r - 14);
    }
    if (flagX !== null && flagX !== undefined) {
      ctx.strokeStyle = '#2f3542';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(flagX, FIELD.groundY); ctx.lineTo(flagX, FIELD.groundY - 64); ctx.stroke();
      ctx.fillStyle = PALETTE.target;
      ctx.beginPath(); ctx.moveTo(flagX, FIELD.groundY - 64); ctx.lineTo(flagX + 34, FIELD.groundY - 52); ctx.lineTo(flagX, FIELD.groundY - 40); ctx.closePath(); ctx.fill();
    }
  }

  function drawTowerLine() {
    ctx.strokeStyle = 'rgba(224,82,82,0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.moveTo(60, 400); ctx.lineTo(1220, 400); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e05252';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText('SKY-LINE — hold 6 parts above this line', 70, 392);
  }

  function drawGhost(ghost) {
    if (!ghost) return;
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#1c2b33';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    if (ghost.kind === 'plank' && ghost.x2 !== undefined) {
      ctx.beginPath(); ctx.moveTo(ghost.x, ghost.y); ctx.lineTo(ghost.x2, ghost.y2); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(ghost.x, ghost.y, ghost.r || 18, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  // Bomb blast preview: while the player is playing, a translucent circle
  // follows the cursor showing exactly where a bomb (E, or the Bomb button)
  // would go off and how far its blast reaches. The blast is linear falloff —
  // full power at the centre, nothing past the edge — so the circle also has
  // an inner ring at half radius marking the strong zone, where the push is
  // at least half strength. It is purely a hint: it never explodes anything,
  // and it is hidden on the title screen, while paused, and in staged
  // screenshots (main.js passes null there), so it can never leak into the
  // game's cover shots. The radius comes from PHYSICS.bombRadius, the same
  // number explode() uses, so the preview can never drift out of sync with
  // the real blast.
  function drawBlastPreview(preview) {
    if (!preview || !preview.show) return;
    const r = preview.radius || PHYSICS.bombRadius;
    const x = preview.x;
    const y = preview.y;
    // Soft outer wash for the whole blast zone.
    ctx.fillStyle = 'rgba(255,80,40,0.10)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    // Dashed edge: the blast stops exactly here.
    ctx.strokeStyle = 'rgba(255,80,40,0.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    // Inner ring: inside here the push is at least half strength.
    ctx.strokeStyle = 'rgba(255,80,40,0.35)';
    ctx.beginPath(); ctx.arc(x, y, r / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // Centre dot + a small label so the ring reads as a bomb, not a target.
    ctx.fillStyle = 'rgba(255,80,40,0.8)';
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(255,80,40,0.85)';
    ctx.fillText('BLAST', x, y - r - 6);
  }

  function drawSparks(sparks) {
    // Force that reads: hot sparks fly as glowing streaks along their motion,
    // grey ones hang as smoke puffs, and a fresh blast leaves a fireball halo
    // over its orange sparks until they die. The halo is derived from the
    // sparks themselves (centroid + spread), so it needs no engine hook.
    let ox = 0;
    let oy = 0;
    let on = 0;
    let spread = 0;
    let lifeSum = 0;
    for (const s of sparks) {
      if (s.color === '#ff9a3d' || s.color === '#ff6b3d') {
        ox += s.x; oy += s.y; on++;
        lifeSum += Math.max(0, s.life);
      }
    }
    if (on > 0) {
      ox /= on; oy /= on;
      for (const s of sparks) {
        if (s.color === '#ff9a3d' || s.color === '#ff6b3d') {
          spread = Math.max(spread, Math.hypot(s.x - ox, s.y - oy));
        }
      }
      const r = spread + 55;
      ctx.globalAlpha = Math.min(0.5, 0.14 + (lifeSum / on) * 0.3);
      ctx.drawImage(T.fire, ox - r, oy - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
    }
    for (const s of sparks) {
      const a = Math.max(0, s.life * 1.6);
      if (s.color === '#5b6470') {
        // Smoke: a soft grey puff that hangs and grows as it fades.
        ctx.globalAlpha = a * 0.45;
        const sz = 26 + (0.9 - s.life) * 30;
        ctx.drawImage(T.smoke, s.x - sz / 2, s.y - sz / 2, sz, sz);
        continue;
      }
      ctx.globalAlpha = a;
      if (s.color === '#ff9a3d' || s.color === '#ff6b3d') {
        ctx.globalAlpha = a * 0.6;
        ctx.drawImage(T.glow, s.x - 9, s.y - 9, 18, 18);
        ctx.globalAlpha = a;
      }
      // A streak along the spark's motion, not a dot: speed you can see.
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x - s.vx * 0.035, s.y - s.vy * 0.035);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function panel(x, y, w, h) {
    // A soft drop shadow so the panel floats above the game instead of
    // sitting flat on it; the shadow is cleared before the border strokes.
    ctx.save();
    ctx.shadowColor = 'rgba(10,20,30,0.35)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(28,43,51,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.stroke();
  }

  function drawTitle() {
    ctx.fillStyle = 'rgba(20,32,44,0.45)';
    ctx.fillRect(0, 0, W, H);
    panel(290, 150, 700, 330);
    ctx.fillStyle = '#1c2b33';
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '800 54px system-ui, sans-serif';
    ctx.fillText('TUMBLEWORKS', 640, 230);
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillStyle = '#44586a';
    ctx.fillText('A physics sandbox — build it, break it, launch it.', 640, 268);
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const lines = [
      'Drag to build: planks, boxes, balls, wheels, ropes, barrels.',
      '4 missions: Bridge the Gap · Sky Tower · Catapult Run · Powder Keg.',
      'Bomb (E) · Shake (Q) · Flip gravity (G) · Slow-mo (S) · Undo (Ctrl+Z).',
      'Click PLAY or press Space to start smashing.',
    ];
    lines.forEach((l, i) => ctx.fillText('•  ' + l, 330, 312 + i * 30));
    ctx.textAlign = 'center';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillStyle = '#e05252';
    ctx.fillText('CLICK PLAY  —  or press SPACE', 640, 452);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(20,32,44,0.5)';
    ctx.fillRect(0, 0, W, H);
    panel(440, 280, 400, 130);
    ctx.fillStyle = '#1c2b33';
    ctx.textAlign = 'center';
    ctx.font = '800 34px system-ui, sans-serif';
    ctx.fillText('PAUSED', 640, 330);
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillStyle = '#44586a';
    ctx.fillText('Space to resume · R to reset', 640, 368);
  }

  function drawBanner(text, sub) {
    panel(340, 60, 600, 84);
    ctx.fillStyle = '#1c2b33';
    ctx.textAlign = 'center';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(text, 640, 94);
    if (sub) {
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillStyle = '#44586a';
      ctx.fillText(sub, 640, 122);
    }
  }

  function draw(state) {
    fit();
    const t = state.time;
    drawBackground(t);
    drawGround(state.chasm);
    drawShadows(state);
    if (state.mode === 'tower') drawTowerLine();
    drawTarget(state.target, state.flagX);
    for (const s of state.sticks) if (!s.hidden) drawStick(s);
    for (const p of state.particles) drawParticle(p);
    drawSparks(state.sparks);
    drawGhost(state.ghost);
    drawBlastPreview(state.blastPreview);
    if (state.screen === SCREEN_TITLE) drawTitle();
    if (state.screen === SCREEN_PAUSED) drawPaused();
    if (state.banner) drawBanner(state.banner, state.bannerSub);
  }

  return { draw, fit };
}
