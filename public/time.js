// Adapted from Videotape src/domain/time.ts.
const pad = (value, width = 2)=>String(value).padStart(width, "0");
function frameRate(fps) {
    return Number.isFinite(fps) && fps > 0 ? fps : 30;
}
function positiveSeconds(seconds) {
    return Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
}
export function formatTime(seconds, fps = 30) {
    const rate = frameRate(fps);
    const nominal = Math.max(1, Math.round(rate));
    const frames = Math.floor(positiveSeconds(seconds) * rate + 1e-7);
    const wholeSeconds = Math.floor(frames / nominal);
    return `${pad(Math.floor(wholeSeconds / 3600))}:${pad(Math.floor(wholeSeconds / 60) % 60)}:${pad(wholeSeconds % 60)}:${pad(frames % nominal)}`;
}
