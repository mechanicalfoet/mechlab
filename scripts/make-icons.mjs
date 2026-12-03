// Draws the MechLab app icon (a white gear on navy) as PNG files, with no dependencies.
// Run: node scripts/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const NAVY = [7, 24, 39];
const BLUE = [20, 91, 157];
const WHITE = [255, 255, 255];

function crc32(buf) {
    let c, crc = 0xffffffff;
    for (let n = 0; n < buf.length; n++) {
        c = (crc ^ buf[n]) & 0xff;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crc = (crc >>> 8) ^ c;
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
}

function png(size, pixel) {
    const raw = Buffer.alloc(size * (size * 4 + 1));
    const SS = 4; // supersampling for smooth edges
    for (let y = 0; y < size; y++) {
        raw[y * (size * 4 + 1)] = 0;
        for (let x = 0; x < size; x++) {
            let r = 0, g = 0, b = 0, a = 0;
            for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
                const [pr, pg, pb, pa] = pixel((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
                r += pr * pa; g += pg * pa; b += pb * pa; a += pa;
            }
            const o = y * (size * 4 + 1) + 1 + x * 4;
            raw[o] = a ? Math.round(r / a) : 0;
            raw[o + 1] = a ? Math.round(g / a) : 0;
            raw[o + 2] = a ? Math.round(b / a) : 0;
            raw[o + 3] = Math.round((a / (SS * SS)) * 255);
        }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
    ]);
}

// scale: gear size relative to the icon (smaller for maskable icons, which get cropped).
function gearIcon({ rounded, scale }) {
    return (u, v) => {
        const x = u - 0.5, y = v - 0.5;
        if (rounded) {
            const R = 0.22, half = 0.5;
            const dx = Math.max(Math.abs(x) - (half - R), 0), dy = Math.max(Math.abs(y) - (half - R), 0);
            if (dx * dx + dy * dy > R * R) return [0, 0, 0, 0];
        }
        const bg = v < 0.5 ? NAVY : NAVY.map((c, i) => Math.round(c + (BLUE[i] - c) * (v - 0.5) * 0.9));
        const r = Math.hypot(x, y) / scale, t = Math.atan2(y, x);
        const teeth = 8;
        const phase = ((t / (2 * Math.PI)) * teeth % 1 + 1) % 1;
        const tooth = phase > 0.25 && phase < 0.75;
        const outer = tooth ? 0.34 : 0.27;
        const inGear = r < outer && r > 0.11;
        const inRing = r < 0.21 && r > 0.17; // thin inner ring for detail
        if (inGear && !inRing) return [...WHITE, 1];
        return [...bg, 1];
    };
}

mkdirSync('public/icons', { recursive: true });
const out = [
    ['public/icons/icon-192.png', 192, { rounded: false, scale: 1 }],
    ['public/icons/icon-512.png', 512, { rounded: false, scale: 1 }],
    ['public/icons/icon-maskable-512.png', 512, { rounded: false, scale: 0.78 }],
    ['public/icons/apple-touch-icon.png', 180, { rounded: false, scale: 0.92 }],
];
for (const [file, size, opts] of out) {
    writeFileSync(file, png(size, gearIcon(opts)));
    console.log('wrote', file);
}
