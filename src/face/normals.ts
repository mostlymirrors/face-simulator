/**
 * Smooth vertex normals straight from typed arrays. This runs every animated frame, and
 * doing it without per-vertex object access is several times faster than the general
 * purpose routine in Three.js.
 */
export function computeNormals(positions: Float32Array, index: Uint32Array, out: Float32Array): void {
  out.fill(0);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3;
    const b = index[t + 1] * 3;
    const c = index[t + 2] * 3;
    const ax = positions[a];
    const ay = positions[a + 1];
    const az = positions[a + 2];
    const e1x = positions[b] - ax;
    const e1y = positions[b + 1] - ay;
    const e1z = positions[b + 2] - az;
    const e2x = positions[c] - ax;
    const e2y = positions[c + 1] - ay;
    const e2z = positions[c + 2] - az;
    // Unnormalised cross product: larger triangles weigh more, as they should.
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    out[a] += nx;
    out[a + 1] += ny;
    out[a + 2] += nz;
    out[b] += nx;
    out[b + 1] += ny;
    out[b + 2] += nz;
    out[c] += nx;
    out[c + 1] += ny;
    out[c + 2] += nz;
  }
  for (let i = 0; i < out.length; i += 3) {
    const x = out[i];
    const y = out[i + 1];
    const z = out[i + 2];
    const length = Math.sqrt(x * x + y * y + z * z);
    if (length > 0) {
      const inv = 1 / length;
      out[i] = x * inv;
      out[i + 1] = y * inv;
      out[i + 2] = z * inv;
    } else {
      // A degenerate vertex still needs a valid normal for the shader.
      out[i + 1] = 1;
    }
  }
}
