export function analyzeMesh(geometry, tolerance = 1e-5) {
  const pos = geometry.attributes.position;
  const invTol = 1 / tolerance;

  const vertexMap = new Map();
  const uniqueCoords = [];

  function getVertexIndex(i) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * invTol)}_${Math.round(y * invTol)}_${Math.round(z * invTol)}`;

    if (vertexMap.has(key)) {
      return vertexMap.get(key);
    }
    const idx = uniqueCoords.length;
    uniqueCoords.push([x, y, z]);
    vertexMap.set(key, idx);
    return idx;
  }

  const edges = new Map();
  let signedVolumeMm3 = 0;

  function addEdge(u, v) {
    if (u === v) return;
    const forward = u < v;
    const a = forward ? u : v;
    const b = forward ? v : u;
    const key = `${a}_${b}`;

    let entry = edges.get(key);
    if (!entry) {
      entry = { a, b, fwd: 0, rev: 0 };
      edges.set(key, entry);
    }
    if (forward) entry.fwd += 1;
    else entry.rev += 1;
  }

  for (let i = 0; i < pos.count; i += 3) {
    const i0 = getVertexIndex(i);
    const i1 = getVertexIndex(i + 1);
    const i2 = getVertexIndex(i + 2);

    addEdge(i0, i1);
    addEdge(i1, i2);
    addEdge(i2, i0);

    const [x0, y0, z0] = uniqueCoords[i0];
    const [x1, y1, z1] = uniqueCoords[i1];
    const [x2, y2, z2] = uniqueCoords[i2];

    const cx = y1 * z2 - z1 * y2;
    const cy = z1 * x2 - x1 * z2;
    const cz = x1 * y2 - y1 * x2;
    signedVolumeMm3 += (x0 * cx + y0 * cy + z0 * cz) / 6;
  }

  let openEdges = 0;
  let flippedEdges = 0;
  let nonManifoldEdges = 0;
  const issueSegments = [];

  for (const edge of edges.values()) {
    const total = edge.fwd + edge.rev;
    let hasIssue = false;

    if (total === 1) {
      openEdges += 1;
      hasIssue = true;
    } else if (total === 2 && edge.fwd !== 1) {
      flippedEdges += 1;
      hasIssue = true;
    } else if (total > 2) {
      nonManifoldEdges += 1;
      hasIssue = true;
    }

    if (hasIssue) {
      issueSegments.push(...uniqueCoords[edge.a], ...uniqueCoords[edge.b]);
    }
  }

  const invertedShell = signedVolumeMm3 < 0;
  const isClean =
    openEdges === 0 &&
    flippedEdges === 0 &&
    nonManifoldEdges === 0 &&
    !invertedShell;

  return {
    openEdges,
    flippedEdges,
    nonManifoldEdges,
    invertedShell,
    isClean,
    volumeMm3: Math.abs(signedVolumeMm3),
    issueSegments: new Float32Array(issueSegments),
  };
}
