// Animated galaxy background. Plain JavaScript, no dependencies.
// A tilted spiral galaxy that slowly turns, with nebula haze, twinkling
// background stars, an occasional shooting star and a light mouse parallax.
(() => {
  const canvas = document.getElementById("galaxy");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d", { alpha: false });
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const BRANCHES = 4; // spiral arms
  const SPIN = 4.6; // how far the arms wind from core to rim, radians
  const RANDOMNESS = 0.26; // how far stars stray from their arm
  const RANDOM_POWER = 3.2; // above 1 keeps most stars close to the arm
  const TILT = 0.45; // 0 = seen edge-on, 1 = seen face-on
  const PERSPECTIVE = 0.22; // the near side of the disc looks a bit larger
  const ROT = -0.3; // tilt of the disc on screen, radians
  const SPEED = 0.03; // rotation, radians per second
  let inside = [236, 240, 255]; // core colour: silver-white
  let outside = [88, 108, 255]; // rim colour: cool blue
  const STEPS = 12; // colour steps from core to rim
  const COS = Math.cos(ROT);
  const SIN = Math.sin(ROT);

  let w = 0;
  let h = 0;
  let R = 0;
  let bands = [];
  let haze = [];
  let stars = [];
  let sprites = [];
  let colors = [];
  let coreStops = [];
  let tx = 0; // pointer target, -1..1
  let ty = 0;
  let px = 0; // eased parallax
  let py = 0;
  let meteor = null;
  let nextMeteor = 4;
  let last = 0;

  // Seeded random numbers: the galaxy has the same shape on every visit.
  let seed = 33;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sign = () => (rand() < 0.5 ? -1 : 1);
  const gauss = () => {
    let u = 0;
    let v = 0;
    while (u === 0) u = rand();
    while (v === 0) v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  const mix = (t) => inside.map((c, i) => Math.round(c + (outside[i] - c) * t));

  // colours derived from the core and rim colours
  function paint() {
    colors = Array.from({ length: STEPS }, (_, i) => {
      const [r, g, b] = mix(i / (STEPS - 1));
      return `rgb(${r}, ${g}, ${b})`;
    });
    sprites = [sprite(outside), sprite([150, 110, 255]), sprite(inside)];
    const light = (k) => inside.map((c) => Math.round(c + (255 - c) * k)).join(", ");
    coreStops = [
      [0, `rgba(${light(0.45)}, 0.6)`],
      [0.05, `rgba(${light(0.2)}, 0.38)`],
      [0.2, `rgba(${inside.join(", ")}, 0.12)`],
      [0.55, `rgba(${outside.join(", ")}, 0.035)`],
      [1, "rgba(0, 0, 0, 0)"],
    ];
  }

  function sprite([r, g, b]) {
    const s = document.createElement("canvas");
    s.width = s.height = 64;
    const c = s.getContext("2d");
    const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
    grad.addColorStop(0.4, `rgba(${r}, ${g}, ${b}, 0.35)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    c.fillStyle = grad;
    c.fillRect(0, 0, 64, 64);
    return s;
  }

  // one point of the galaxy in disc coordinates (radius 1 = rim)
  function armPoint(i, power, spread) {
    const r = Math.pow(rand(), 1.12);
    const branch = ((i % BRANCHES) / BRANCHES) * Math.PI * 2;
    const angle = branch + r * SPIN;
    // the small constant keeps the arms from starting as hard lines at the centre
    const off = () => Math.pow(rand(), power) * sign() * (spread * r + 0.03);
    return {
      r,
      x: Math.cos(angle) * r + off(),
      z: Math.sin(angle) * r + off(),
      y: off() * 0.35, // the disc is thin
    };
  }

  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    seed = 33;
    const small = w < 700;
    R = Math.min(Math.max(w, h) * 0.6, 1100);

    paint();

    bands = colors.map(() => []);
    const count = small ? 6500 : 16000;
    for (let i = 0; i < count; i++) {
      const p = armPoint(i, RANDOM_POWER, RANDOMNESS);
      const step = Math.min(STEPS - 1, Math.floor(p.r * STEPS * (0.85 + rand() * 0.3)));
      p.s = (rand() < 0.03 ? 2 : 1) * (0.6 + rand() * 0.8);
      p.o = (0.3 + rand() * 0.6) * (1 - 0.2 * p.r);
      bands[step].push(p);
    }

    // round, dense bulge at the centre
    const bulge = small ? 1200 : 2800;
    for (let i = 0; i < bulge; i++) {
      const x = gauss() * 0.075;
      const z = gauss() * 0.075;
      const r = Math.hypot(x, z);
      bands[Math.min(STEPS - 1, Math.floor(r * STEPS * 1.5))].push({
        r,
        x,
        z,
        y: gauss() * 0.03,
        s: 0.5 + rand() * 0.7,
        o: 0.25 + rand() * 0.5,
      });
    }

    haze = [];
    const hazeCount = small ? 110 : 240;
    for (let i = 0; i < hazeCount; i++) {
      const p = armPoint(i, 1.6, 0.22);
      if (p.r < 0.12) continue;
      p.k = p.r < 0.3 ? 2 : rand() < 0.3 ? 1 : 0; // warm near the core, blue/violet outside
      p.size = (0.05 + rand() * 0.09) * R;
      p.o = 0.035 + rand() * 0.05;
      haze.push(p);
    }

    stars = [];
    const starCount = small ? 260 : 600;
    for (let i = 0; i < starCount; i++) {
      stars.push({
        x: rand() * w,
        y: rand() * h,
        s: 0.3 + rand() * 1.1,
        o: 0.12 + rand() * 0.6,
        f: 0.3 + rand() * 1.4, // twinkle speed
        p: rand() * Math.PI * 2, // twinkle phase
        d: 0.2 + rand() * 0.8, // parallax depth
      });
    }
  }

  function draw(time, dt) {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);

    px += (tx - px) * 0.035;
    py += (ty - py) * 0.035;

    // distant twinkling stars
    ctx.fillStyle = "#fff";
    for (const st of stars) {
      ctx.globalAlpha = st.o * (0.55 + 0.45 * Math.sin(time * st.f + st.p));
      ctx.fillRect(st.x + px * 10 * st.d, st.y + py * 10 * st.d, st.s, st.s);
    }

    ctx.globalCompositeOperation = "lighter";
    const cx = w / 2 + px * 24;
    const cy = h / 2 + py * 24;
    const a = time * SPEED;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    // disc coordinates to screen coordinates
    const project = (p, out) => {
      const xr = p.x * ca - p.z * sa;
      const zr = p.x * sa + p.z * ca;
      const k = R / (1 - zr * PERSPECTIVE);
      const X = xr * k;
      const Y = (zr * TILT + p.y) * k;
      out.x = cx + X * COS - Y * SIN;
      out.y = cy + X * SIN + Y * COS;
      out.k = k / R;
      return out;
    };
    const q = { x: 0, y: 0, k: 1 };

    // glowing core, squashed to the tilt of the disc
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ROT);
    ctx.scale(1, TILT * 1.3);
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.55);
    for (const [at, color] of coreStops) core.addColorStop(at, color);
    ctx.globalAlpha = 1;
    ctx.fillStyle = core;
    ctx.fillRect(-R, -R, 2 * R, 2 * R);
    ctx.restore();

    // nebula haze along the arms
    for (const p of haze) {
      project(p, q);
      const size = p.size * q.k;
      ctx.globalAlpha = p.o;
      ctx.drawImage(sprites[p.k], q.x - size / 2, q.y - size / 2, size, size);
    }

    // stars of the spiral arms, grouped by colour
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = colors[i];
      for (const p of bands[i]) {
        project(p, q);
        const size = p.s * q.k;
        ctx.globalAlpha = p.o;
        ctx.fillRect(q.x, q.y, size, size);
      }
    }

    if (!reduceMotion) drawMeteor(time, dt);
  }

  // an occasional shooting star
  function drawMeteor(time, dt) {
    if (!meteor && time > nextMeteor) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      meteor = {
        x: w * (0.2 + Math.random() * 0.6),
        y: h * (0.06 + Math.random() * 0.28),
        vx: dir * (380 + Math.random() * 260),
        vy: 150 + Math.random() * 140,
        life: 0,
        max: 0.9 + Math.random() * 0.5,
      };
    }
    if (!meteor) return;

    meteor.life += dt;
    meteor.x += meteor.vx * dt;
    meteor.y += meteor.vy * dt;
    const k = Math.min(meteor.life / meteor.max, 1);
    const fade = Math.sin(Math.PI * k);
    const tail = 0.16;
    const x2 = meteor.x - meteor.vx * tail;
    const y2 = meteor.y - meteor.vy * tail;
    const grad = ctx.createLinearGradient(meteor.x, meteor.y, x2, y2);
    grad.addColorStop(0, `rgba(255, 245, 225, ${0.9 * fade})`);
    grad.addColorStop(1, "rgba(255, 245, 225, 0)");
    ctx.globalAlpha = 1;
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(meteor.x, meteor.y);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    if (k >= 1) {
      meteor = null;
      nextMeteor = time + 6 + Math.random() * 8;
    }
  }

  function loop(ms) {
    const time = ms / 1000;
    const dt = Math.min(0.05, Math.max(0, time - last));
    last = time;
    draw(time, dt);
    requestAnimationFrame(loop);
  }

  build();

  // lets a page recolour the galaxy: setTheme([r, g, b] core, [r, g, b] rim)
  window.gt33Galaxy = {
    setTheme(core, rim) {
      inside = core;
      outside = rim;
      paint();
      if (reduceMotion) draw(20, 0);
    },
  };

  if (reduceMotion) {
    draw(20, 0); // a single still frame
  } else {
    window.addEventListener(
      "pointermove",
      (e) => {
        tx = (e.clientX / w - 0.5) * 2;
        ty = (e.clientY / h - 0.5) * 2;
      },
      { passive: true }
    );
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(() => canvas.classList.add("is-ready"));

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      build();
      if (reduceMotion) draw(20, 0);
    }, 150);
  });
})();
