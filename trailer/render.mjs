// Renders the trailer to an MP4: npm run trailer -- [options]. See "The trailer" in the README.
import { spawn } from "node:child_process";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

const TICKS_PER_SECOND = 60;
/** Each job is a browser with its own copy of the game, so memory runs out before cores do. */
const MAX_JOBS = 5;
/** What streaming sites turn everything down to. */
const TARGET_LOUDNESS_LUFS = -14;
/** Compressing the audio can push peaks up by about a decibel. */
const PEAK_DBFS = -2;

const { values: options } = parseArgs({
  options: {
    out: { type: "string", default: "trailer/out/trailer.mp4" },
    size: { type: "string", default: "1920x1080" },
    fps: { type: "string", default: "60" },
    /** Renders only these shots, and reuses the rest from last time. */
    shots: { type: "string" },
    /** Saves pictures of these times, in seconds, and no film. */
    stills: { type: "string" },
    jobs: { type: "string", default: String(Math.min(MAX_JOBS, Math.max(1, Math.floor(availableParallelism() / 3)))) },
  },
});
const [width, height] = options.size.split("x").map(Number);
const fps = Number(options.fps);
const ticksPerFrame = TICKS_PER_SECOND / fps;
if (!width || !height || width % 2 || height % 2) throw new Error(`--size must be two even numbers such as 1920x1080, got "${options.size}"`);
if (!Number.isInteger(ticksPerFrame)) throw new Error(`--fps must divide ${TICKS_PER_SECOND}, got "${options.fps}"`);

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "trailer/out");
const segmentDir = path.join(outDir, `segments-${options.size}-${fps}`);
const segmentPath = (index, id) => path.join(segmentDir, `${String(index).padStart(2, "0")}-${id}.mp4`);

function ffmpeg(args, frames) {
  const child = spawn("ffmpeg", ["-hide_banner", "-y", ...args], { stdio: ["pipe", "ignore", "pipe"] });
  let log = "";
  child.stderr.on("data", (data) => (log += data));
  // Without this, ffmpeg exiting early would surface as a broken pipe and hide its own message.
  child.stdin.on("error", () => {});
  if (!frames) child.stdin.end();
  const done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(log) : reject(new Error(`ffmpeg ${args.join(" ")} failed:\n${log.slice(-2000)}`))));
  });
  return { stdin: child.stdin, done };
}

async function openTrailer(browser, url) {
  const page = await browser.newPage({ viewport: { width, height } });
  const failed = new Promise((_, reject) => page.on("pageerror", reject));
  failed.catch(() => {});
  await Promise.race([failed, page.goto(`${url}trailer/?render`).then(() => page.waitForFunction(() => window.trailer))]);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

async function photograph(page, tick, quality) {
  await page.evaluate((t) => window.trailer.show(t), tick);
  return page.screenshot({ type: "jpeg", quality });
}

async function renderShot(browser, url, { shot, index }) {
  const page = await openTrailer(browser, url);
  const encoder = ffmpeg([
    "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(fps), "-i", "-",
    "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-threads", "3", "-video_track_timescale", "15360", segmentPath(index, shot.id),
  ], true);
  for (let tick = shot.start; tick < shot.end; tick += ticksPerFrame) {
    if (!encoder.stdin.write(await photograph(page, tick, 96))) await new Promise((resolve) => encoder.stdin.once("drain", resolve));
  }
  encoder.stdin.end();
  await encoder.done;
  await page.close();
}

/** Raises or lowers the whole soundtrack by one amount, so its dynamics are left alone. */
async function loudnessGain(wav) {
  const log = await ffmpeg(["-i", wav, "-af", "loudnorm=print_format=json", "-f", "null", "-"]).done;
  const { input_i: loudness } = JSON.parse(log.slice(log.lastIndexOf("{"), log.lastIndexOf("}") + 1));
  return TARGET_LOUDNESS_LUFS - Number(loudness);
}

async function renderFilm(browsers, url, shots) {
  await mkdir(segmentDir, { recursive: true });
  const isKept = new Set(await readdir(segmentDir));
  const wanted = options.shots?.split(",");
  const unknown = wanted?.filter((id) => !shots.some((shot) => shot.id === id)) ?? [];
  if (unknown.length > 0) throw new Error(`No shot called ${unknown.join(", ")}. There are: ${shots.map(({ id }) => id).join(", ")}`);
  const todo = shots
    .map((shot, index) => ({ shot, index }))
    .filter(({ shot, index }) => !wanted || wanted.includes(shot.id) || !isKept.has(path.basename(segmentPath(index, shot.id))))
    .sort((a, b) => b.shot.end - b.shot.start - (a.shot.end - a.shot.start));

  const wav = path.join(outDir, "soundtrack.wav");
  const recordSound = async () => {
    const page = await openTrailer(browsers[0], url);
    await writeFile(wav, Buffer.from(await page.evaluate(() => window.trailer.soundtrack()), "base64"));
    await page.close();
    console.log("  soundtrack");
  };
  const work = async (browser) => {
    for (let job = todo.shift(); job; job = todo.shift()) {
      await renderShot(browser, url, job);
      console.log(`  ${job.shot.id}`);
    }
  };
  await Promise.all([recordSound(), ...browsers.map(work)]);

  const list = path.join(segmentDir, "list.txt");
  await writeFile(list, shots.map((shot, index) => `file '${segmentPath(index, shot.id)}'`).join("\n"));
  const gain = await loudnessGain(wav);
  await mkdir(path.dirname(path.resolve(options.out)), { recursive: true });
  await ffmpeg([
    "-f", "concat", "-safe", "0", "-i", list, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy",
    "-af", `volume=${gain.toFixed(2)}dB,alimiter=limit=${PEAK_DBFS}dB:level=false`, "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-movflags", "+faststart", options.out,
  ]).done;
}

async function renderStills(browser, url, times) {
  const dir = path.join(outDir, "stills");
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const page = await openTrailer(browser, url);
  for (const time of times) {
    await writeFile(path.join(dir, `${time.toFixed(2).padStart(5, "0")}.jpg`), await photograph(page, Math.round(time * TICKS_PER_SECOND), 90));
  }
}

const startedAt = Date.now();
const siteDir = path.join(outDir, "site");
await build({ root, base: "/", logLevel: "warn", build: { outDir: siteDir, emptyOutDir: true, chunkSizeWarningLimit: 2000, rolldownOptions: { input: path.join(root, "trailer/index.html") } } });
const server = await preview({ root, base: "/", logLevel: "warn", build: { outDir: siteDir }, preview: { port: 0, host: "127.0.0.1", strictPort: false } });
const url = server.resolvedUrls.local[0];
const jobs = options.stills ? 1 : Number(options.jobs);
const browsers = await Promise.all(Array.from({ length: jobs }, () =>
  chromium.launch({ channel: "chrome", args: ["--use-angle=gl-egl", "--enable-gpu", "--ignore-gpu-blocklist", "--force-color-profile=srgb"] })));
try {
  if (options.stills) {
    await renderStills(browsers[0], url, options.stills.split(",").map(Number));
  } else {
    const page = await openTrailer(browsers[0], url);
    const shots = await page.evaluate(() => window.trailer.shots);
    await page.close();
    console.log(`Rendering ${options.size} at ${fps} fps, ${jobs} shots at a time`);
    await renderFilm(browsers, url, shots);
    console.log(`${options.out} (${((Date.now() - startedAt) / 1000).toFixed(0)}s)`);
  }
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  await server.close();
}
