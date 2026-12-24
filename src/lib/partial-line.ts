type Point = [number, number];

const lengthOf = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * The first `share` (0 to 1) of several joined paths, by length. Paths not
 * reached yet come back as their starting point, twice, so each stays a line.
 */
export function partialLine(paths: Point[][], share: number): Point[][] {
  const lengths = paths.map((path) => path.slice(1).reduce((sum, point, i) => sum + lengthOf(path[i], point), 0));
  let left = Math.min(Math.max(share, 0), 1) * lengths.reduce((sum, length) => sum + length, 0);
  return paths.map((path, index) => {
    if (share >= 1 || left >= lengths[index]) {
      left -= lengths[index];
      return path;
    }
    const drawn: Point[] = [path[0]];
    for (let i = 1; i < path.length && left > 0; i++) {
      const step = lengthOf(path[i - 1], path[i]);
      const part = step === 0 ? 1 : Math.min(left / step, 1);
      drawn.push([path[i - 1][0] + (path[i][0] - path[i - 1][0]) * part, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * part]);
      left -= step;
    }
    left = 0;
    return drawn.length > 1 ? drawn : [path[0], path[0]];
  });
}
