// Adapted from Videotape src/domain/timeline.ts.
export function timelinePercent(time, range) {
    return range.end > range.start ? Math.max(0, Math.min(100, (time - range.start) / (range.end - range.start) * 100)) : 0;
}
const STEPS = [
    0.001,
    0.002,
    0.005,
    0.01,
    0.02,
    0.05,
    0.1,
    0.2,
    0.5,
    1,
    2,
    5,
    10,
    15,
    30,
    60,
    120,
    300,
    600,
    900,
    1800,
    3600,
    7200,
    18000,
    36000,
    86400,
    172800,
    432000,
    864000
];
function intervalAtLeast(minimum) {
    const common = STEPS.find((step)=>step >= minimum);
    if (common !== undefined) return common;
    const magnitude = 10 ** Math.floor(Math.log10(minimum));
    return [
        1,
        2,
        5,
        10
    ].map((factor)=>factor * magnitude).find((step)=>step >= minimum) ?? magnitude * 10;
}
function labelTime(seconds, interval) {
    const precision = interval < 1 ? Math.min(9, Math.max(0, Math.ceil(-Math.log10(interval)))) : 0;
    if (seconds < 60) {
        return Number(seconds.toFixed(precision)).toString();
    }
    const whole = Math.floor(seconds);
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor(whole % 3600 / 60);
    const remainder = (seconds - whole + whole % 60).toFixed(precision).padStart(precision ? precision + 3 : 2, "0");
    return hours ? `${hours}:${minutes.toString().padStart(2, "0")}:${remainder}` : `${minutes}:${remainder}`;
}
export function buildTimelineRuler(duration, width, range = {
    start: 0,
    end: duration
}) {
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(width) || width <= 0) return {
        interval: 0,
        majorInterval: 0,
        ticks: []
    };
    const maximumIntervals = Math.max(1, Math.min(199, Math.floor(width / 24)));
    const span = range.end - range.start;
    if (!(span > 0)) return {
        interval: 0,
        majorInterval: 0,
        ticks: []
    };
    const interval = intervalAtLeast(span / maximumIntervals);
    const first = Math.ceil(range.start / interval - 1e-9);
    const count = Math.min(199, Math.floor(range.end / interval + 1e-9) - first);
    const ticks = Array.from({
        length: count + 1
    }, (_, index)=>{
        const time = Number(((first + index) * interval).toPrecision(12));
        const major = (first + index) % 5 === 0;
        return {
            time,
            percent: timelinePercent(time, range),
            major,
            label: major ? labelTime(time, interval) : null
        };
    });
    return {
        interval,
        majorInterval: interval * 5,
        ticks
    };
}

export function frameTicks(frames,fps,width,left,visibleWidth){
    const px=width/frames;
    const steps=[1,2,5,10,...STEPS.filter(s=>s>=1).map(s=>Math.max(1,Math.round(s*fps)))].sort((a,b)=>a-b);
    const minor=steps.find(n=>n*px>=7)??steps.at(-1);
    const major=minor*( [1,2,5,10,20].find(n=>n*minor*px>=82)??20 );
    const start=Math.max(0,Math.floor(left/px/minor)-1)*minor;
    const end=Math.min(frames,Math.ceil((left+visibleWidth+90)/px));
    const ticks=[];
    for(let frame=start;frame<=end;frame+=minor)ticks.push({frame,major:frame%major===0});
    return ticks;
}
