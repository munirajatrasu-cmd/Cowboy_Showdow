/* Side-view cowboy drawn in code, with knees and elbows. Faces right; (0,0) is between the feet. */
const Toon = (() => {
  const INK = '#24140c', SKIN = '#f6c193', SKIN_D = '#dc9d70', SHIRT = '#edcf7c', SHIRT_D = '#cfae5c',
    VEST = '#2b2523', PANTS = '#6b5138', PANTS_D = '#4e3a28', BOOT = '#231a17', LEATHER = '#8a4f22', HAT = '#35302e', HAIR = '#6a3a1c';
  const L1 = 23, L2 = 23, A1 = 19, A2 = 18;

  function limb(c, pts, w, col) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [width, style] of [[w + 5, INK], [w, col]]) {
      c.lineWidth = width; c.strokeStyle = style; c.beginPath();
      pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); c.stroke();
    }
  }
  function shape(c, col, build, lw) {
    c.beginPath(); build(); c.closePath(); c.fillStyle = col; c.fill();
    c.lineWidth = lw || 2.6; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
  }
  const oval = (c, col, x, y, rx, ry, rot, lw) => shape(c, col, () => c.ellipse(x, y, rx, ry, rot || 0, 0, 7), lw);
  // angle 0 = straight down, positive = forward
  const joint = (p, ang, len) => [p[0] + Math.sin(ang) * len, p[1] + Math.cos(ang) * len];

  function leg(c, hip, a, bend, col) {
    const knee = joint(hip, a, L1), foot = joint(knee, a - bend, L2);
    limb(c, [hip, knee, foot], 11, col);
    c.save(); c.translate(foot[0], foot[1]); c.rotate(-(a - bend) * 0.45);
    shape(c, BOOT, () => { c.moveTo(-7, -9); c.lineTo(5, -9); c.quadraticCurveTo(6, -2, 14, -1); c.quadraticCurveTo(19, 2, 17, 7); c.lineTo(-7, 7); });
    c.restore();
  }
  function gun(c) {
    shape(c, LEATHER, () => { c.moveTo(-4, 0); c.lineTo(3, -1); c.lineTo(1, 10); c.lineTo(-6, 9); });
    shape(c, '#c9ced4', () => c.roundRect(-3, -7, 14, 9, 3));
    shape(c, '#aab1b8', () => c.rect(10, -7, 15, 5));
    c.fillStyle = INK; c.fillRect(1, -5, 6, 1.6);
  }

  // s: { mode: 'idle'|'run'|'jump'|'fall'|'dead', t, aim, recoil, reload }
  function draw(ctx, x, y, h, o, s) {
    o = o || {}; const k = h / 150, t = s.t || 0;
    let legs, lean = 0, breathe = 0, backArm = [0.15, -0.5], swing = 0;
    if (s.mode === 'run') {
      const p = t * 13.5;
      legs = [p + Math.PI, p].map(q => ({ a: Math.sin(q) * 0.72, b: 0.18 + Math.max(0, Math.cos(q)) * 1.35 }));
      lean = 0.13; swing = Math.sin(p); backArm = [-swing * 0.9, -0.9];
    } else if (s.mode === 'jump') { legs = [{ a: -0.35, b: 0.7 }, { a: 0.85, b: 1.5 }]; lean = 0.06; backArm = [-1.1, -0.6]; }
    else if (s.mode === 'fall' || s.mode === 'dead') { legs = [{ a: -0.4, b: 0.35 }, { a: 0.45, b: 0.55 }]; lean = -0.03; backArm = [-1.9, -0.4]; }
    else { legs = [{ a: -0.14, b: 0.04 }, { a: 0.18, b: 0.08 }]; breathe = Math.sin(t * 3); }

    // keep the lowest boot on the ground
    const drop = Math.max(...legs.map(l => Math.cos(l.a) * L1 + Math.cos(l.a - l.b) * L2));
    const hip = [0, -drop - 7];
    const chest = joint(hip, Math.PI - lean, 34 + breathe * 0.6);
    const sh = [chest[0], chest[1] + 5];
    const head = [chest[0] + 3 + lean * 10, chest[1] - 22 + breathe * 0.5];

    ctx.save(); ctx.translate(x, y);
    if (o.rot) ctx.rotate(o.rot);
    ctx.scale((o.flip ? -1 : 1) * k * (o.sx || 1), k * (o.sy || 1));
    if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;

    // far arm and far leg
    const be = joint([sh[0] - 5, sh[1]], backArm[0], A1), bh = joint(be, backArm[0] - backArm[1], A2);
    limb(ctx, [[sh[0] - 5, sh[1]], be, bh], 8, SHIRT_D); oval(ctx, SKIN_D, bh[0], bh[1], 5.5, 5.5);
    leg(ctx, [hip[0] - 3, hip[1]], legs[0].a, legs[0].b, PANTS_D);
    leg(ctx, [hip[0] + 3, hip[1]], legs[1].a, legs[1].b, PANTS);

    // torso
    ctx.save(); ctx.translate(hip[0], hip[1]); ctx.rotate(lean);
    const H = 34 + breathe * 0.6;
    shape(ctx, SHIRT, () => { ctx.moveTo(-12, 2); ctx.quadraticCurveTo(-16, -H * 0.6, -10, -H); ctx.lineTo(9, -H); ctx.quadraticCurveTo(17, -H * 0.55, 12, 2); });
    shape(ctx, VEST, () => { ctx.moveTo(-12, 1); ctx.quadraticCurveTo(-16, -H * 0.6, -10, -H); ctx.lineTo(1, -H); ctx.quadraticCurveTo(-1, -H * 0.5, 5, 1); });
    ctx.fillStyle = INK; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(9, -H + 9 + i * 8, 1.5, 0, 7); ctx.fill(); }
    shape(ctx, LEATHER, () => ctx.roundRect(-13, -2, 26, 8, 2));
    shape(ctx, '#e8b632', () => ctx.rect(5, -2.5, 8, 9), 1.8);
    shape(ctx, LEATHER, () => { ctx.moveTo(-9, 5); ctx.lineTo(3, 5); ctx.lineTo(0, 21); ctx.lineTo(-7, 21); });
    ctx.restore();

    // head
    ctx.save(); ctx.translate(head[0], head[1]); ctx.rotate(s.mode === 'run' ? Math.sin(t * 27) * 0.025 : Math.sin(t * 1.4) * 0.035);
    oval(ctx, HAIR, -9, 2, 13, 17);
    oval(ctx, SKIN, 2, 0, 19, 20);
    oval(ctx, SKIN_D, -8, 5, 4, 5.5, 0, 1.8); ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(-8, 5, 2, 1.2, 4.6); ctx.stroke();
    oval(ctx, SKIN, 21, 4, 5, 4, 0, 2.2);
    const blink = (t % 3.2) < 0.12;
    if (blink || s.mode === 'dead') { ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(7, -1); ctx.lineTo(16, -1); ctx.stroke(); }
    else { oval(ctx, '#fff', 11, -1, 4.6, 5.6, 0, 1.8); ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(13, 0, 3, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(13.5, -2, 1.6, 1.6); }
    ctx.strokeStyle = INK; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(6, -9); ctx.lineTo(17, -8); ctx.stroke();
    ctx.beginPath(); if (s.mode === 'dead') ctx.arc(11, 14, 4, 3.5, 5.9); else ctx.arc(10, 8, 6, 0.4, 1.9); ctx.stroke();
    // hat
    shape(ctx, HAT, () => { ctx.moveTo(-18, -14); ctx.quadraticCurveTo(-17, -40, -4, -39); ctx.quadraticCurveTo(2, -33, 8, -39); ctx.quadraticCurveTo(20, -38, 18, -14); });
    shape(ctx, LEATHER, () => { ctx.moveTo(-18, -20); ctx.quadraticCurveTo(0, -17, 18, -20); ctx.lineTo(18, -14); ctx.quadraticCurveTo(0, -11, -18, -14); }, 2);
    shape(ctx, HAT, () => { ctx.moveTo(-34, -20); ctx.quadraticCurveTo(-18, -8, 0, -13); ctx.quadraticCurveTo(22, -12, 34, -22); ctx.quadraticCurveTo(28, -6, 0, -6); ctx.quadraticCurveTo(-28, -5, -34, -20); });
    ctx.restore();

    // gun arm (nearest to the viewer)
    const recoil = s.recoil || 0;
    let upper, fore;
    if (s.reload) { upper = 0.35; fore = 1.45; }
    else { const aim = Math.PI / 2 - (s.aim || 0); upper = aim - 0.42 + recoil * 0.1 + swing * 0.05; fore = aim + recoil * 0.55; }
    const el = joint([sh[0] + 2, sh[1]], upper, A1), hand = joint(el, fore, A2);
    limb(ctx, [[sh[0] + 2, sh[1]], el, hand], 9, SHIRT);
    ctx.save(); ctx.translate(hand[0], hand[1]); ctx.rotate(s.reload ? t * 22 : Math.PI / 2 - fore); gun(ctx);
    if (recoil > 0.55) {
      ctx.translate(30, -5); ctx.fillStyle = '#ffd24a'; ctx.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 4 : 13, a = i * Math.PI / 5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill(); ctx.fillStyle = '#fff6d0'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
    }
    ctx.restore();
    oval(ctx, SKIN, hand[0], hand[1], 6, 6);
    ctx.restore();
  }
  return { draw };
})();
