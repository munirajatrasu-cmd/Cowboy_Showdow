/* Cut-out puppet animation: slices one PNG into jointed parts and poses them every frame.
   All coordinates are fractions of the source image (0..1). */
const Rig = (() => {
  const DEFS = {
    main_hero: [
      { n: 'legL', piv: [.31, .65], poly: [[.13,.64],[.47,.64],[.46,.80],[.43,1],[.08,1],[.13,.82]] },
      { n: 'legR', piv: [.54, .65], poly: [[.46,.64],[.66,.64],[.66,.82],[.75,.93],[.75,1],[.43,1],[.46,.80]] },
      { n: 'torso', piv: [.43, .66], poly: [[0,.31],[.62,.31],[.68,.40],[.74,.50],[.66,.68],[.30,.68],[.28,.76],[.12,.76],[.12,.62],[0,.52]] },
      { n: 'head', piv: [.40, .33], parent: 'torso', poly: [[0,0],[.72,0],[.72,.14],[.66,.20],[.62,.335],[0,.335]] },
      { n: 'arm', piv: [.65, .42], parent: 'torso', poly: [[.72,.10],[1,.10],[1,.22],[.90,.30],[.87,.38],[.78,.46],[.68,.48],[.60,.42],[.62,.34],[.66,.29],[.66,.22]] },
    ],
    outfit_sheriff: [
      { n: 'torso', piv: [.5, 1], poly: [[0,.48],[.30,.48],[.50,.52],[.72,.46],[1,.55],[1,1],[0,1]] },
      { n: 'head', piv: [.52, .54], parent: 'torso', poly: [[0,0],[1,0],[1,.40],[.80,.40],[.74,.55],[.52,.59],[.32,.53],[.22,.42],[0,.40]] },
    ],
    outfit_bandit_hunter: [
      { n: 'torso', piv: [.5, 1], poly: [[0,.30],[1,.30],[1,1],[0,1]] },
      { n: 'head', piv: [.47, .42], parent: 'torso', poly: [[0,0],[1,0],[1,.30],[.72,.31],[.62,.44],[.48,.52],[.36,.42],[.28,.28],[0,.24]] },
    ],
    eagle: [
      { n: 'wingL', piv: [.40, .50], poly: [[0,0],[.34,0],[.35,.30],[.42,.48],[.42,.68],[.30,.75],[0,.75]] },
      { n: 'wingR', piv: [.62, .50], poly: [[.68,0],[1,0],[1,.75],[.70,.75],[.60,.68],[.60,.48],[.67,.30]] },
      { n: 'body', piv: [.5, .5], poly: [[.34,0],[.68,0],[.67,.30],[.60,.48],[.62,.70],[.70,1],[.31,1],[.39,.70],[.42,.48],[.35,.30]] },
    ],
    cowboy_riding_horse: [
      { n: 'hindA', piv: [.14, .66], poly: [[.07,.69],[.20,.67],[.22,1],[0,1],[0,.80]] },
      { n: 'hindB', piv: [.25, .66], poly: [[.20,.66],[.32,.66],[.33,1],[.19,1]] },
      { n: 'foreA', piv: [.68, .62], poly: [[.64,.62],[.82,.62],[.82,.92],[.70,.92],[.64,.80]] },
      { n: 'body', piv: [.5, .65], poly: [[0,0],[1,0],[1,.66],[.66,.66],[.66,.70],[.30,.70],[.20,.70],[.07,.71],[0,.82]] },
      { n: 'man', piv: [.47, .68], poly: [[.31,.66],[.65,.66],[.65,.84],[.70,1],[.31,1]] },
    ],
  };
  const built = {};
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  function build(key, img) {
    const def = DEFS[key]; if (!def || !img) return;
    built[key] = { w: img.width, h: img.height, parts: def.map(d => {
      const c = mk(img.width, img.height), x = c.getContext('2d');
      x.beginPath(); d.poly.forEach(([px, py], i) => x[i ? 'lineTo' : 'moveTo'](px * img.width, py * img.height));
      x.closePath(); x.clip(); x.drawImage(img, 0, 0);
      const white = mk(img.width, img.height), y = white.getContext('2d');
      y.drawImage(c, 0, 0); y.globalCompositeOperation = 'source-in'; y.fillStyle = '#fff'; y.fillRect(0, 0, img.width, img.height);
      return Object.assign({ img: c, white }, d);
    }) };
  }

  // Same anchoring as a normal sprite: (x, y) is bottom-centre unless o.ay says otherwise.
  function draw(ctx, key, x, y, h, o, pose) {
    const r = built[key]; if (!r) return false;
    o = o || {}; pose = pose || {};
    const s = h / r.h, ay = o.ay === undefined ? 1 : o.ay;
    ctx.save(); ctx.translate(x, y);
    if (o.rot) ctx.rotate(o.rot);
    ctx.scale((o.flip ? -1 : 1) * (o.sx || 1) * s, (o.sy || 1) * s);
    ctx.translate(-r.w / 2, -r.h * ay);
    if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
    const apply = p => {
      const q = pose[p.n]; if (!q) return;
      const px = p.piv[0] * r.w, py = p.piv[1] * r.h;
      ctx.translate(px + (q.dx || 0) * r.w, py + (q.dy || 0) * r.h);
      ctx.rotate(q.rot || 0); ctx.scale(q.sx || 1, q.sy || 1); ctx.translate(-px, -py);
    };
    for (const p of r.parts) {
      ctx.save();
      if (p.parent) apply(r.parts.find(k => k.n === p.parent));
      apply(p);
      ctx.drawImage(p.img, 0, 0);
      if (o.flash > 0) { const a = ctx.globalAlpha; ctx.globalAlpha = Math.min(1, o.flash); ctx.drawImage(p.white, 0, 0); ctx.globalAlpha = a; }
      ctx.restore();
    }
    ctx.restore(); return true;
  }

  // Wavy strips: makes a single-piece sprite (the snake) slither.
  function wave(ctx, img, x, y, h, o, phase, amp) {
    if (!img) return;
    const s = h / img.height, N = 24, sh = img.height / N;
    ctx.save(); ctx.translate(x, y); ctx.scale((o.flip ? -1 : 1) * s, s);
    for (let i = 0; i < N; i++) {
      const up = 1 - i / (N - 1), dx = Math.sin(phase + i * 0.38) * amp * up;
      const sy = i * sh, dy = sy - img.height;
      const hh = Math.min(sh + 1, img.height - sy);
      ctx.drawImage(img, 0, sy, img.width, hh, -img.width / 2 + dx, dy, img.width, hh);
      if (o.flash > 0 && o.white) { ctx.globalAlpha = Math.min(1, o.flash); ctx.drawImage(o.white, 0, sy, img.width, hh, -img.width / 2 + dx, dy, img.width, hh); ctx.globalAlpha = 1; }
    }
    ctx.restore();
  }

  return { build, draw, wave, keys: Object.keys(DEFS) };
})();
