/**
 * Color interpolation helper & hand-crafted miniature diorama palettes
 * (Day pastel paper-map <-> Golden Dusk <-> Illuminated Busan Harbor Night).
 */

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function rgbCss(rgb, alpha = 1) {
  return alpha >= 1
    ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
    : `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

const DAY = {
  seaDeep: hexToRgb("#79aec2"),
  seaMid: hexToRgb("#8ec0d1"),
  seaShallow: hexToRgb("#a8d3df"),
  land: hexToRgb("#eae2d1"),
  landStroke: hexToRgb("#b9ae99"),
  portYard: hexToRgb("#d6d0c3"),
  industrial: hexToRgb("#ded8cb"),
  park: hexToRgb("#bdd1a4"),
  pier: hexToRgb("#ccc6b8"),
  breakwater: hexToRgb("#9da4aa"),
  roadMajor: hexToRgb("#f6f0e2"),
  roadMinor: hexToRgb("#e4ddd0"),
  roadCasing: hexToRgb("#b8b0a1"),
  rail: hexToRgb("#7c7a74"),
  bridgeDeck: hexToRgb("#ebe6dc"),
  bridgeTower: hexToRgb("#ffffff"),
  building: hexToRgb("#d9cfbe"),
  buildingRoof: hexToRgb("#c6bba7"),
  buildingShadow: hexToRgb("#a99e8b"),
  crane: hexToRgb("#d9534f"),
  labelText: hexToRgb("#293847"),
  labelHalo: hexToRgb("#f7f4ec"),
};

const DUSK = {
  seaDeep: hexToRgb("#3a5a78"),
  seaMid: hexToRgb("#4c6c8a"),
  seaShallow: hexToRgb("#698299"),
  land: hexToRgb("#7c7168"),
  landStroke: hexToRgb("#5b514a"),
  portYard: hexToRgb("#6e6865"),
  industrial: hexToRgb("#736b66"),
  park: hexToRgb("#586954"),
  pier: hexToRgb("#6a6665"),
  breakwater: hexToRgb("#535963"),
  roadMajor: hexToRgb("#b89c80"),
  roadMinor: hexToRgb("#8a7d72"),
  roadCasing: hexToRgb("#564e48"),
  rail: hexToRgb("#585452"),
  bridgeDeck: hexToRgb("#9a8d82"),
  bridgeTower: hexToRgb("#f2d6b3"),
  building: hexToRgb("#6e6560"),
  buildingRoof: hexToRgb("#5e5754"),
  buildingShadow: hexToRgb("#403a38"),
  crane: hexToRgb("#d4604a"),
  labelText: hexToRgb("#f3ece0"),
  labelHalo: hexToRgb("#232d3d"),
};

const NIGHT = {
  seaDeep: hexToRgb("#0d1c2e"),
  seaMid: hexToRgb("#13273e"),
  seaShallow: hexToRgb("#1a3552"),
  land: hexToRgb("#1c2635"),
  landStroke: hexToRgb("#2c3c52"),
  portYard: hexToRgb("#212d3f"),
  industrial: hexToRgb("#1e2939"),
  park: hexToRgb("#182c2b"),
  pier: hexToRgb("#263447"),
  breakwater: hexToRgb("#2b394d"),
  roadMajor: hexToRgb("#465061"),
  roadMinor: hexToRgb("#2d394b"),
  roadCasing: hexToRgb("#141c28"),
  rail: hexToRgb("#394659"),
  bridgeDeck: hexToRgb("#33445a"),
  bridgeTower: hexToRgb("#8ab4d6"),
  building: hexToRgb("#263347"),
  buildingRoof: hexToRgb("#2d3c52"),
  buildingShadow: hexToRgb("#0b121c"),
  crane: hexToRgb("#e06b58"),
  labelText: hexToRgb("#dce9f5"),
  labelHalo: hexToRgb("#0b1523"),
};

export function resolvePalette({ night = 0, dusk = 0 }) {
  const out = {};
  for (const key of Object.keys(DAY)) {
    let rgb = mixRgb(DAY[key], NIGHT[key], night);
    if (dusk > 0.02) {
      rgb = mixRgb(rgb, DUSK[key], dusk * 0.65);
    }
    out[key] = rgbCss(rgb);
    out[`${key}Rgb`] = rgb;
  }
  out.night = night;
  out.dusk = dusk;
  return out;
}
