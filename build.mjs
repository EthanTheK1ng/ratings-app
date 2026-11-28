// Vercel build: copies the site into dist/ and draws the app icons from icons/ratings.svg.
import { mkdir, cp, readFile, rm } from "node:fs/promises";
import sharp from "sharp";

const files = ["index.html", "style.css", "app.js", "auth.js", "lookup.js", "manifest.json", "sw.js"];
await rm("dist", { recursive: true, force: true });
await mkdir("dist/icons", { recursive: true });
for (const file of files) await cp(file, `dist/${file}`);
await cp("icons/ratings.svg", "dist/icons/ratings.svg");
const svg = await readFile("icons/ratings.svg");
for (const size of [180, 192, 512]) {
    await sharp(svg, { density: 300 }).resize(size, size).flatten({ background: "#16120f" }).png().toFile(`dist/icons/ratings-${size}.png`);
}
console.log("Built dist/");
