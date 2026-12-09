(() => {
// 50 base hues, each offered as a dark and a light theme: [name, hue, saturation].
const BASE_COLORS = [
  ["Red", 0, 80], ["Scarlet", 8, 85], ["Crimson", 350, 78], ["Ruby", 342, 74], ["Rose", 334, 70],
  ["Pink", 326, 72], ["Magenta", 308, 70], ["Fuchsia", 296, 72], ["Orchid", 284, 52], ["Purple", 274, 62],
  ["Violet", 264, 68], ["Indigo", 252, 64], ["Periwinkle", 236, 58], ["Royal Blue", 226, 74], ["Blue", 218, 80],
  ["Cobalt", 211, 78], ["Azure", 204, 82], ["Sky", 198, 78], ["Ocean", 192, 76], ["Cyan", 185, 80],
  ["Aqua", 178, 74], ["Teal", 172, 70], ["Turquoise", 164, 68], ["Mint", 154, 58], ["Jade", 147, 62],
  ["Emerald", 140, 68], ["Green", 128, 60], ["Forest", 118, 48], ["Fern", 106, 44], ["Lime", 92, 68],
  ["Pear", 76, 56], ["Olive", 64, 42], ["Lemon", 56, 80], ["Yellow", 50, 84], ["Gold", 44, 80],
  ["Amber", 38, 84], ["Honey", 33, 68], ["Orange", 28, 84], ["Tangerine", 21, 84], ["Coral", 12, 74],
  ["Salmon", 6, 64], ["Terracotta", 14, 50], ["Brown", 24, 38], ["Chocolate", 18, 42], ["Coffee", 30, 28],
  ["Sand", 40, 26], ["Slate", 215, 18], ["Steel", 205, 14], ["Charcoal", 220, 6], ["Gray", 0, 0]
];

function hslToRgb(hue, saturation, lightness) {
  const h = ((hue % 360) + 360) % 360;
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)].map((value) => Math.round(value * 255));
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

// Shifts lightness in `step` increments until the color reads clearly on `background`.
function readable(hue, saturation, lightness, step, background) {
  let l = lightness;
  let rgb = hslToRgb(hue, saturation, l);
  while (contrast(rgb, background) < 4.5 && l > 4 && l < 96) {
    l += step;
    rgb = hslToRgb(hue, saturation, l);
  }
  return rgb;
}

const toHex = (rgb) => `#${rgb.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
const toRgba = (rgb, alpha) => `rgba(${rgb.join(", ")}, ${alpha})`;

function buildColors(hue, saturation, dark) {
  const bg1 = hslToRgb(hue, saturation * 0.5, dark ? 6 : 96);
  const bg2 = hslToRgb(hue, saturation * 0.45, dark ? 12 : 90);
  const panel = hslToRgb(hue, saturation * 0.4, dark ? 11 : 99);
  const panelAlt = hslToRgb(hue, saturation * 0.4, dark ? 8 : 95);
  const text = hslToRgb(hue, Math.min(saturation, 30) * (dark ? 0.6 : 1), dark ? 95 : 11);
  // bg2 is the surface with the least contrast against text, so accents are checked against it.
  const step = dark ? 2 : -2;
  const accentStart = dark ? 64 : 38;
  const primary = readable(hue, saturation, accentStart, step, bg2);
  const secondary = readable(hue + 35, saturation, accentStart, step, bg2);
  const tertiary = readable(hue - 35, saturation, accentStart, step, bg2);
  const muted = readable(hue, Math.min(saturation, 20), dark ? 62 : 40, step, bg2);
  const warning = readable(dark ? 45 : 35, 90, dark ? 62 : 34, step, bg2);

  return {
    "--bg-1": toHex(bg1),
    "--bg-2": toHex(bg2),
    "--panel": toRgba(panel, 0.94),
    "--panel-alt": toRgba(panelAlt, 0.96),
    "--grid-line": toRgba(primary, dark ? 0.22 : 0.3),
    "--text": toHex(text),
    "--muted": toHex(muted),
    "--green": toHex(primary),
    "--cyan": toHex(secondary),
    "--pink": toHex(tertiary),
    "--warning": toHex(warning),
    "--shadow-green": toRgba(primary, 0.4),
    "--shadow-cyan": toRgba(secondary, 0.35)
  };
}

const themes = [];
for (const [name, hue, saturation] of BASE_COLORS) {
  for (const dark of [true, false]) {
    const label = `${name} ${dark ? "Dark" : "Light"}`;
    const colors = buildColors(hue, saturation, dark);
    themes.push(Object.freeze({
      id: label.toLowerCase().replace(/\s+/g, "-"),
      name: label,
      dark,
      colors: Object.freeze(colors),
      css: `body[data-theme] { ${Object.entries(colors).map(([property, value]) => `${property}: ${value}`).join("; ")}; }`
    }));
  }
}

globalThis.PRISMBasicThemes = Object.freeze({
  list: Object.freeze(themes),
  find: (id) => themes.find((theme) => theme.id === id) || null
});
})();
