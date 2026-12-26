/**
 * Gear outlines, shared by the SVG artwork (tokens, backdrop) and the 3D pieces.
 * Teeth are trapezoids: wide at the root, narrower at the tip, like a real spur gear.
 */
export function gearPoints(teeth: number, rOuter: number, rRoot: number, tipFrac = 0.42, rootFrac = 0.58): [number, number][] {
  const pts: [number, number][] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const rootHalf = (step * rootFrac) / 2;
    const tipHalf = (step * tipFrac) / 2;
    pts.push([Math.cos(a - rootHalf) * rRoot, Math.sin(a - rootHalf) * rRoot]);
    pts.push([Math.cos(a - tipHalf) * rOuter, Math.sin(a - tipHalf) * rOuter]);
    pts.push([Math.cos(a + tipHalf) * rOuter, Math.sin(a + tipHalf) * rOuter]);
    pts.push([Math.cos(a + rootHalf) * rRoot, Math.sin(a + rootHalf) * rRoot]);
    // follow the root circle to the next tooth
    const mid = a + step / 2;
    pts.push([Math.cos(mid) * rRoot, Math.sin(mid) * rRoot]);
  }
  return pts;
}

/** SVG path for a gear, optionally with a round hole and spoke cut-outs. */
export function gearPath(
  teeth: number,
  rOuter: number,
  rRoot: number,
  opts: { hole?: number; spokes?: number; rimWidth?: number; hubR?: number; spokeWidth?: number } = {},
): string {
  const pts = gearPoints(teeth, rOuter, rRoot);
  let d = `M${pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}Z`;
  const circle = (r: number) => `M${r},0A${r},${r} 0 1,0 ${-r},0A${r},${r} 0 1,0 ${r},0Z`;
  if (opts.spokes && opts.rimWidth) {
    // cut windows between spokes (evenodd fill makes them holes)
    const rIn = rRoot - opts.rimWidth;
    const hub = opts.hubR ?? rRoot * 0.28;
    const n = opts.spokes;
    const sw = opts.spokeWidth ?? rRoot * 0.12;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 + Math.asin(sw / 2 / rIn);
      const a1 = ((i + 1) / n) * Math.PI * 2 - Math.asin(sw / 2 / rIn);
      const b0 = (i / n) * Math.PI * 2 + Math.asin(Math.min(0.99, sw / 2 / hub));
      const b1 = ((i + 1) / n) * Math.PI * 2 - Math.asin(Math.min(0.99, sw / 2 / hub));
      const p = (r: number, a: number) => `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`;
      d += `M${p(rIn, a0)}A${rIn},${rIn} 0 0,1 ${p(rIn, a1)}L${p(hub, b1)}A${hub},${hub} 0 0,0 ${p(hub, b0)}Z`;
    }
  }
  if (opts.hole) d += circle(opts.hole);
  return d;
}
