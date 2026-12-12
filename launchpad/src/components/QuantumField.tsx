import { useEffect, useRef } from 'react';

/**
 * A d-orbital probability cloud: a few thousand sampled positions of an electron, rotating in 3D around the coin.
 * Orange near the nucleus, quantum green at the edges. Static under reduced motion, paused off screen.
 */
export function QuantumField({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext('2d');
    if (!g) return;
    let seed = 20091103;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const N = window.innerWidth < 700 ? 2200 : 4200;
    const pts: [number, number, number, number][] = [];
    while (pts.length < N) {
      const r = rnd() * 14, u = rnd() * 2 - 1, f = rnd() * Math.PI * 2;
      const p = r ** 6 * Math.exp((-2 * r) / 1.75) * (3 * u * u - 1) ** 2;
      if (rnd() * 5200 < p) { const q = Math.sqrt(1 - u * u); pts.push([r * q * Math.cos(f), r * u, r * q * Math.sin(f), r]); }
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, raf = 0, vis = true, t = 0, last = 0;
    const size = () => {
      const d = Math.min(2, devicePixelRatio || 1);
      W = c.clientWidth; H = c.clientHeight; c.width = W * d; c.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
    };
    const draw = () => {
      g.clearRect(0, 0, W, H);
      const s = Math.min(W, H) / 21, cx = W / 2, cy = H / 2, a = t * 0.18, b = 0.45 + Math.sin(t * 0.13) * 0.12;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      for (const [x, y, z, r] of pts) {
        const x1 = x * ca - z * sa, z1 = x * sa + z * ca, y1 = y * cb - z1 * sb, z2 = y * sb + z1 * cb;
        const k = 22 / (22 + z2), px = cx + x1 * s * k, py = cy + y1 * s * k;
        const warm = r < 4.2;
        g.fillStyle = warm ? `rgba(254,128,2,${0.25 + 0.5 * k})` : `rgba(18,201,119,${0.3 + 0.5 * (k - 0.75)})`;
        const d = (warm ? 2.2 : 1.7) * k;
        g.fillRect(px - d / 2, py - d / 2, d, d);
      }
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!vis) return;
      t += Math.min(0.05, (now - last) / 1000 || 0); last = now;
      draw();
    };
    size(); draw();
    const ro = new ResizeObserver(() => { size(); draw(); });
    ro.observe(c);
    const io = new IntersectionObserver(([e]) => { vis = e.isIntersecting; });
    io.observe(c);
    if (!calm) raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, []);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
