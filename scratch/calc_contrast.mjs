function luminance(hex) {
  const rgb = hex.replace('#', '').match(/.{2}/g).map(x => parseInt(x, 16) / 255);
  const a = rgb.map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
}
function contrast(hex1, hex2) {
  const l1 = luminance(hex1);
  const l2 = luminance(hex2);
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  return ratio.toFixed(2);
}

const darkSurfaces = {
  Root: '#090A0C',
  Surface: '#15181D',
  Elevated: '#20252D',
};

const darkFore = {
  PrimaryText: '#F5F5F5',
  SecondaryText: '#A1A7B0',
  MutedText: '#737D89',
  BrandPrimary: '#FDE047',
  BrandInfo: '#76D9F5',
  Success: '#36C98F',
  Danger: '#F05B61',
  Warning: '#FDE047',
  Border: '#343B46',
};

const lightSurfaces = {
  Root: '#F5F6F8',
  Surface: '#FFFFFF',
  Elevated: '#ECEFF3',
};

const lightFore = {
  PrimaryText: '#17191E',
  SecondaryText: '#68717D',
  MutedText: '#89929F',
  BrandPrimary: '#946B00',
  BrandInfo: '#087FAD',
  Success: '#14875F',
  Danger: '#D63F49',
  Warning: '#946B00',
  Border: '#D8DEE7',
};

console.log('=== DARK THEME CONTRASTS ===');
for (const [sName, sHex] of Object.entries(darkSurfaces)) {
  console.log(`\nOn ${sName} (${sHex}):`);
  for (const [fName, fHex] of Object.entries(darkFore)) {
    const cr = contrast(fHex, sHex);
    let note = '';
    if (cr >= 7.0) note = 'AAA';
    else if (cr >= 4.5) note = 'AA';
    else if (cr >= 3.0) note = 'AA Large / UI';
    else note = 'FAIL (< 3.0)';
    console.log(`  ${fName.padEnd(14)} (${fHex}): ${cr}:1 [${note}]`);
  }
}

console.log('\n=== LIGHT THEME CONTRASTS ===');
for (const [sName, sHex] of Object.entries(lightSurfaces)) {
  console.log(`\nOn ${sName} (${sHex}):`);
  for (const [fName, fHex] of Object.entries(lightFore)) {
    const cr = contrast(fHex, sHex);
    let note = '';
    if (cr >= 7.0) note = 'AAA';
    else if (cr >= 4.5) note = 'AA';
    else if (cr >= 3.0) note = 'AA Large / UI';
    else note = 'FAIL (< 3.0)';
    console.log(`  ${fName.padEnd(14)} (${fHex}): ${cr}:1 [${note}]`);
  }
}

console.log('\n=== INTERACTIVE BUTTON STATES ===');
console.log('Dark Primary Button (BrandPrimary #FDE047 with #090A0C):', contrast('#FDE047', '#090A0C'), ':1');
console.log('Dark Primary Button (BrandPrimary #FDE047 with #17191E):', contrast('#FDE047', '#17191E'), ':1');
console.log('Light Primary Button (BrandPrimary #946B00 with #FFFFFF):', contrast('#946B00', '#FFFFFF'), ':1');
console.log('Light Primary Button (BrandPrimary #946B00 with #17191E):', contrast('#946B00', '#17191E'), ':1');
console.log('Light Primary Button (BrandPrimary #946B00 with #F5F6F8):', contrast('#946B00', '#F5F6F8'), ':1');
