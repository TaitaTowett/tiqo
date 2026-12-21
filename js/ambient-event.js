const COUNTIES = [
  "Mombasa", "Kwale", "Kilifi", "Tana River", "Lamu", "Taita Taveta", "Garissa", "Wajir", "Mandera", "Marsabit",
  "Isiolo", "Meru", "Tharaka Nithi", "Embu", "Kitui", "Machakos", "Makueni", "Nyandarua", "Nyeri", "Kirinyaga",
  "Murang’a", "Kiambu", "Turkana", "West Pokot", "Samburu", "Trans Nzoia", "Uasin Gishu", "Elgeyo Marakwet", "Nandi", "Baringo",
  "Laikipia", "Nakuru", "Narok", "Kajiado", "Kericho", "Bomet", "Kakamega", "Vihiga", "Bungoma", "Busia",
  "Siaya", "Kisumu", "Homa Bay", "Migori", "Kisii", "Nyamira", "Nairobi"
];

export function startAmbientEventGraphics() {
  const canvas = document.getElementById("ambient-event-canvas");
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let width = 0;
  let height = 0;
  let frame = 0;
  const countyPoints = COUNTIES.map((name, index) => {
    const y = 1 - 2 * ((index + 0.5) / COUNTIES.length);
    const radius = Math.sqrt(1 - y * y);
    const longitude = index * Math.PI * (3 - Math.sqrt(5));
    return { name, x: Math.cos(longitude) * radius, y, z: Math.sin(longitude) * radius };
  });

  function resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    const t = reduceMotion.matches ? 0 : frame / 60;
    drawSpectrum(t);
    drawGlobe(t);
    if (!reduceMotion.matches) frame += 1;
  }

  function drawSpectrum(t) {
    const count = Math.min(72, Math.max(36, Math.floor(width / 18)));
    const centerX = width * 0.5;
    const baseline = height * 0.72;
    const spacing = Math.min(16, width * 0.78 / count);
    const startX = centerX - spacing * count / 2;
    for (let i = 0; i < count; i += 1) {
      const wave = Math.abs(Math.sin(i * 0.27 + t * 1.2) * Math.cos(i * 0.11 - t * 0.7));
      const heightPx = 16 + wave * (height < 650 ? 132 : 210);
      const fade = 0.32 + 0.48 * Math.sin((i / count) * Math.PI);
      ctx.fillStyle = `rgba(255, 90, 31, ${fade})`;
      ctx.beginPath();
      ctx.roundRect(startX + i * spacing, baseline - heightPx, Math.max(4, spacing * 0.62), heightPx, 5);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(255,90,31,.34)";
    ctx.beginPath();
    ctx.moveTo(startX, baseline + 2);
    ctx.lineTo(startX + spacing * count, baseline + 2);
    ctx.stroke();
  }

  function drawGlobe(t) {
    const radius = Math.min(372, Math.max(234, width * 0.273));
    const cx = width * 0.79;
    const cy = height * 0.62;
    const spin = t * 0.24;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    const glow = ctx.createRadialGradient(cx - radius * 0.4, cy - radius * 0.48, 3, cx, cy, radius);
    glow.addColorStop(0, "rgba(255,90,31,.12)");
    glow.addColorStop(1, "rgba(255,90,31,.035)");
    ctx.fillStyle = glow;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,90,31,.62)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.clip();

    ctx.strokeStyle = "rgba(255,90,31,.3)";
    for (const factor of [-0.55, 0, 0.55]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, radius * Math.sqrt(1 - factor * factor), radius * 0.22, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const factor of [-0.55, 0, 0.55]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, radius * 0.22, radius * Math.sqrt(1 - factor * factor), 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const projected = countyPoints.map((point) => {
      const x = point.x * Math.cos(spin) - point.z * Math.sin(spin);
      const z = point.x * Math.sin(spin) + point.z * Math.cos(spin);
      return { name: point.name, x: cx + x * radius * 0.9, y: cy + point.y * radius * 0.9, z };
    }).filter((point) => point.z > -0.18).sort((a, b) => a.z - b.z);

    for (const point of projected) {
      const alpha = 0.72 + (point.z + 0.18) * 0.28;
      ctx.fillStyle = `rgba(124,45,18,${alpha})`;
      ctx.font = `${point.z > 0.55 ? 12 : 10}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(point.name, point.x, point.y, radius * 0.72);
    }
    ctx.restore();
    ctx.fillStyle = "rgba(124,45,18,.82)";
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("KENYA · 47 COUNTIES", cx, cy + radius + 18);
  }

  let animationId = 0;
  function animate() {
    draw();
    if (!reduceMotion.matches) animationId = requestAnimationFrame(animate);
  }
  resize();
  if (!reduceMotion.matches) animationId = requestAnimationFrame(animate);
  window.addEventListener("resize", resize, { passive: true });
  reduceMotion.addEventListener?.("change", () => {
    cancelAnimationFrame(animationId);
    if (!reduceMotion.matches) animationId = requestAnimationFrame(animate);
    else draw();
  });
}
