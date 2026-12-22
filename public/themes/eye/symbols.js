// Five iris symbols stored as signed distance fields (one per colour channel, three to a
// tile, two tiles side by side), so the shader can melt one outline cleanly into the next.
window.irisSymbols = function irisSymbols() {
  const N = 256, SPREAD = 20;
  const paper = () => {
    const pen = Object.assign(document.createElement("canvas"), { width: N, height: N }).getContext("2d", { willReadFrequently: true });
    // Drawing space is 1932 wide with the iris centred, white = black ink.
    pen.scale(N / 1932, N / 1932);
    return pen;
  };
  const turn = (pen, angle, draw) => {
    pen.save(); pen.translate(966, 966); pen.rotate(angle); pen.translate(-966, -966); draw(); pen.restore();
  };
  const disc = (pen, r, colour) => { pen.fillStyle = colour; pen.beginPath(); pen.arc(966, 966, r, 0, 7); pen.fill(); };
  const third = (Math.PI * 2) / 3;

  // Six-pointed atom with a three-bladed star.
  const atom = paper();
  disc(atom, 966, "#fff");
  const lens = new Path2D("M966 62C800 250 640 620 628 966C640 1320 800 1690 966 1870C1132 1690 1292 1320 1304 966C1292 620 1132 250 966 62Z");
  for (let k = 0; k < 3; k++) turn(atom, (k * Math.PI) / 3, () => { atom.fillStyle = "#000"; atom.fill(lens); });
  atom.strokeStyle = "#fff"; atom.lineWidth = 34;
  for (let k = 0; k < 3; k++) turn(atom, (k * Math.PI) / 3, () => atom.stroke(lens));
  const blade = new Path2D("M966 800L828 1045C848 1270 900 1550 966 1668C1032 1550 1084 1270 1104 1045Z");
  for (let k = 0; k < 3; k++) turn(atom, k * third, () => { atom.fillStyle = "#fff"; atom.fill(blade); });
  disc(atom, 129, "#000");

  // Sweeping three-armed pinwheel.
  const wheel = paper();
  disc(wheel, 966, "#fff");
  disc(wheel, 902, "#000");
  wheel.fillStyle = "#fff";
  wheel.fill(new Path2D("M1150 68C780 120 710 450 695 840C695 1180 450 1330 100 1268C300 1520 650 1500 1015 1258C1270 1110 1520 1220 1655 1580C1790 1300 1600 990 1157 763C940 610 920 380 1150 68Z"));
  disc(wheel, 129, "#000");

  // Four-pointed shuriken around a ringed pupil.
  const star = paper();
  disc(star, 966, "#fff");
  disc(star, 902, "#000");
  star.fillStyle = "#fff";
  star.fill(new Path2D("M1123 77C860 315 640 580 463 869C330 860 210 842 83 806C320 1070 585 1290 875 1466C866 1600 848 1726 812 1847C1075 1610 1296 1345 1473 1054C1600 1063 1728 1080 1855 1118C1616 855 1350 634 1061 457C1070 330 1088 204 1123 77Z"));
  disc(star, 206, "#000");
  disc(star, 77, "#fff");

  // Three rings carrying nine tomoe.
  const rings = paper();
  disc(rings, 966, "#000");
  rings.strokeStyle = "#fff"; rings.lineWidth = 24;
  [[330, -90], [555, 90], [780, -90]].forEach(([r, start]) => {
    rings.beginPath(); rings.arc(966, 966, r, 0, 7); rings.stroke();
    for (let k = 0; k < 3; k++) turn(rings, ((start + 90) * Math.PI) / 180 + k * third, () => {
      rings.fillStyle = "#fff";
      rings.beginPath(); rings.arc(966, 966 - r, 72, 0, 7); rings.fill();
      rings.fill(new Path2D(`M966 ${894 - r}C1062 ${882 - r} 1112 ${950 - r} 1090 ${1076 - r}C1072 ${1010 - r} 1040 ${992 - r} 1000 ${1000 - r}Z`));
    });
  });
  disc(rings, 90, "#fff");

  // Eight-pointed sun.
  const sun = paper();
  disc(sun, 966, "#fff");
  disc(sun, 902, "#000");
  for (let k = 0; k < 8; k++) turn(sun, (k * Math.PI) / 4, () => {
    sun.fillStyle = "#fff"; sun.fill(new Path2D("M966 66L1150 535L782 535Z"));
  });
  disc(sun, 190, "#fff");

  // Exact Euclidean distance transform (Felzenszwalb & Huttenlocher).
  const line = (f) => {
    const d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
    let k = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < N; q++) {
      let s;
      while ((s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k])) <= z[k]) k--;
      v[++k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    for (let q = 0, j = 0; q < N; q++) {
      while (z[j + 1] < q) j++;
      d[q] = (q - v[j]) ** 2 + f[v[j]];
    }
    return d;
  };
  const distance = (inside) => {
    const grid = Float64Array.from(inside, (on) => (on ? 0 : 1e9));
    for (let x = 0; x < N; x++) line(Array.from({ length: N }, (_, y) => grid[y * N + x])).forEach((v, y) => (grid[y * N + x] = v));
    for (let y = 0; y < N; y++) grid.set(line(grid.slice(y * N, y * N + N)), y * N);
    return grid.map(Math.sqrt);
  };
  const out = Object.assign(document.createElement("canvas"), { width: N * 2, height: N });
  const image = out.getContext("2d").createImageData(N * 2, N);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
  [atom, wheel, star, rings, sun].forEach((pen, index) => {
    const data = pen.getImageData(0, 0, N, N).data;
    const ink = Array.from({ length: N * N }, (_, i) => data[i * 4] > 127);
    const outside = distance(ink), inside = distance(ink.map((on) => !on));
    for (let i = 0; i < N * N; i++) {
      const at = (Math.floor(i / N) * N * 2 + Math.floor(index / 3) * N + (i % N)) * 4;
      image.data[at + (index % 3)] = 255 * Math.min(1, Math.max(0, 0.5 + (inside[i] - outside[i]) / (2 * SPREAD)));
    }
  });
  out.getContext("2d").putImageData(image, 0, 0);
  return out;
};
