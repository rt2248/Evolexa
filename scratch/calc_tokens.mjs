function hexToHsl(hex) {
  let r = parseInt(hex.slice(1, 3), 16) / 255;
  let g = parseInt(hex.slice(3, 5), 16) / 255;
  let b = parseInt(hex.slice(5, 7), 16) / 255;
  let max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s, l = (max + min) / 2;
  if (max === min) { h = s = 0; }
  else {
    let d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return {
    h: (h * 360).toFixed(1),
    s: (s * 100).toFixed(1),
    l: (l * 100).toFixed(1),
    exactHsl: `${(h * 360).toFixed(1)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}%`,
    integerHsl: `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`
  };
}

const darkTokens = {
  Root: '#090A0C',
  Surface: '#15181D',
  ElevatedSurface: '#20252D',
  Border: '#343B46',
  PrimaryText: '#F5F5F5',
  SecondaryText: '#A1A7B0',
  MutedText: '#737D89',
  BrandPrimary: '#FDE047',
  BrandInformation: '#76D9F5',
  Success: '#36C98F',
  Danger: '#F05B61',
  Warning: '#FDE047'
};

const lightTokens = {
  Root: '#F5F6F8',
  Surface: '#FFFFFF',
  ElevatedSurface: '#ECEFF3',
  Border: '#D8DEE7',
  PrimaryText: '#17191E',
  SecondaryText: '#68717D',
  MutedText: '#89929F',
  BrandPrimary: '#946B00',
  BrandInformation: '#087FAD',
  Success: '#14875F',
  Danger: '#D63F49',
  Warning: '#946B00'
};

console.log('--- DARK TOKENS (HSL) ---');
for (const [k, v] of Object.entries(darkTokens)) {
  const res = hexToHsl(v);
  console.log(`${k.padEnd(16)}: ${v} -> ${res.exactHsl.padEnd(18)} (rounded: ${res.integerHsl})`);
}

console.log('\n--- LIGHT TOKENS (HSL) ---');
for (const [k, v] of Object.entries(lightTokens)) {
  const res = hexToHsl(v);
  console.log(`${k.padEnd(16)}: ${v} -> ${res.exactHsl.padEnd(18)} (rounded: ${res.integerHsl})`);
}
