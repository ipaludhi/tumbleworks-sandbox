// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. Flat shapes, gradients and canvas text for the HUD panels.
import { FIELD, PALETTE, PHYSICS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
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
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(1, PALETTE.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    // Sun.
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath(); ctx.arc(1120, 90, 42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,217,77,0.35)';
    ctx.beginPath(); ctx.arc(1120, 90, 58, 0, Math.PI * 2); ctx.fill();
    // Drifting clouds.
    ctx.fillStyle = PALETTE.cloud;
    for (const c of clouds) {
      const x = ((c.x + t * 6) % 1400) - 60;
      ctx.beginPath();
      ctx.arc(x, c.y, 26 * c.s, 0, Math.PI * 2);
      ctx.arc(x + 26 * c.s, c.y + 4, 20 * c.s, 0, Math.PI * 2);
      ctx.arc(x - 26 * c.s, c.y + 5, 18 * c.s, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hills.
    ctx.fillStyle = PALETTE.hillFar;
    ctx.beginPath(); ctx.moveTo(0, 640);
    ctx.quadraticCurveTo(320, 520, 640, 620);
    ctx.quadraticCurveTo(960, 700, 1280, 580);
    ctx.lineTo(1280, 640); ctx.lineTo(0, 640); ctx.fill();
    ctx.fillStyle = PALETTE.hillNear;
    ctx.beginPath(); ctx.moveTo(0, 640);
    ctx.quadraticCurveTo(420, 580, 820, 630);
    ctx.quadraticCurveTo(1080, 660, 1280, 620);
    ctx.lineTo(1280, 640); ctx.lineTo(0, 640); ctx.fill();
  }

  function drawGround(chasm) {
    ctx.fillStyle = PALETTE.ground;
    if (!chasm) {
      ctx.fillRect(0, FIELD.groundY, W, H - FIELD.groundY);
    } else {
      ctx.fillRect(0, FIELD.groundY, chasm.x0, H - FIELD.groundY);
      ctx.fillRect(chasm.x1, FIELD.groundY, W - chasm.x1, H - FIELD.groundY);
      ctx.fillStyle = PALETTE.chasm;
      ctx.fillRect(chasm.x0, FIELD.groundY, chasm.x1 - chasm.x0, H - FIELD.groundY);
      ctx.fillStyle = '#4a3421';
      ctx.fillRect(chasm.x0 - 6, FIELD.groundY - 6, 12, 10);
      ctx.fillRect(chasm.x1 - 6, FIELD.groundY - 6, 12, 10);
    }
    ctx.fillStyle = PALETTE.groundTop;
    if (!chasm) ctx.fillRect(0, FIELD.groundY, W, 10);
    else {
      ctx.fillRect(0, FIELD.groundY, chasm.x0, 10);
      ctx.fillRect(chasm.x1, FIELD.groundY, W - chasm.x1, 10);
    }
  }

  function drawStick(s) {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len = Math.hypot(dx, dy) || 1;
    ctx.strokeStyle = s.color;
    ctx.lineCap = 'round';
    if (s.type === 'rope') {
      ctx.lineWidth = s.width;
      ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
      return;
    }
    if (s.type === 'spring') {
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
      return;
    }
    // Beam / plank: a thick bar with a darker edge and end caps.
    ctx.lineWidth = s.width + 3;
    ctx.strokeStyle = s.dark;
    ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
    ctx.lineWidth = s.width;
    ctx.strokeStyle = s.color;
    ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
    ctx.fillStyle = s.dark;
    ctx.beginPath(); ctx.arc(s.a.x, s.a.y, s.width / 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s.b.x, s.b.y, s.width / 2, 0, Math.PI * 2); ctx.fill();
  }

  function drawParticle(p) {
    ctx.fillStyle = p.color;
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (p.kind === 'ball') {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.35, p.r * 0.28, 0, Math.PI * 2); ctx.fill();
    }
    if (p.kind === 'wheel') {
      ctx.fillStyle = '#dfe6ee';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2f3542';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x - p.r * 0.7, p.y); ctx.lineTo(p.x + p.r * 0.7, p.y); ctx.stroke();
    }
    if (p.kind === 'barrel') {
      // A powder keg: the red body is already the fill; two dark hoops and a
      // fuse sticking out of the top say "this one goes bang". A lit fuse gets
      // a spark that the world sets with p.fuseLit when the 0.14 s countdown
      // starts, so the player sees which barrel is about to go off.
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
    for (const s of sparks) {
      ctx.globalAlpha = Math.max(0, s.life * 1.6);
      ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.strokeStyle = 'rgba(28,43,51,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill(); ctx.stroke();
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
