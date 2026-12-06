import { Browser } from '../Frontend/.agents/skills/design-taste-frontend/scripts/lib/cdp.mjs';
import fs from 'node:fs';

const avifPath = 'C:/Users/rt053/.gemini/antigravity/brain/b4776bf2-1944-4306-829e-7949ed4685e9/.user_uploaded/media_1796568486404_2ffe6d84.avif';
const b64 = fs.readFileSync(avifPath).toString('base64');
const html = `<!doctype html><html><body style="margin:0;background:#000;display:flex;align-items:center;justify-content:center;min-height:100vh"><img src="data:image/avif;base64,${b64}" style="max-width:100vw;max-height:100vh;object-fit:contain"/></body></html>`;
const b = await Browser.launch({ width: 1400, height: 900 });
const p = await b.newPage({ width: 1400, height: 900, dsf: 1 });
await p.goto(`data:text/html;base64,${Buffer.from(html).toString('base64')}`, { settleMs: 800 });
await p.screenshot({ path: './scratch/ref_glss.png' });
await b.close();
console.log('Decoded ref_glss.png');
