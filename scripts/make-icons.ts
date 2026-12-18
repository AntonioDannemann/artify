// Regenerates public/icons from the Artify lens mark: npx tsx scripts/make-icons.ts
import sharp from "sharp";
const out = "public/icons";
// The lens mark on a wall-coloured tile, with padding for maskable icons.
const svg = (pad: number) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
<rect width="48" height="48" fill="#14213d"/>
<g transform="translate(${pad} ${pad}) scale(${(48 - 2 * pad) / 48})">
<circle cx="24" cy="24" r="23" fill="#c9962e"/><circle cx="24" cy="24" r="18.5" fill="#14213d"/>
<circle cx="24" cy="24" r="11" fill="none" stroke="#f6ecd6" stroke-width="2"/><circle cx="24" cy="24" r="4.5" fill="#f6ecd6"/>
<circle cx="30.5" cy="17.5" r="2" fill="#f6ecd6" opacity="0.7"/></g></svg>`);
for (const [name, size, pad] of <[string, number, number][]>[["icon-32.png", 32, 2], ["icon-96.png", 96, 4], ["apple-icon-180.png", 180, 6], ["icon-192.png", 192, 6], ["icon-512.png", 512, 6], ["maskable-512.png", 512, 10]]) {
  await sharp(svg(pad), { density: 600 }).resize(size, size).png().toFile(`${out}/${name}`);
}
