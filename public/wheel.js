// Videotape src/domain/wheel.ts
export function emptyWheelGesture() {
    return {
        direction: 0,
        remainder: 0,
        lastEvent: -Infinity
    };
}
export function consumeWheel(gesture, deltaY, deltaMode, now, threshold = 12) {
    if (!Number.isFinite(deltaY) || deltaY === 0 || !Number.isFinite(now)) return {
        gesture,
        direction: 0,
        steps: 0
    };
    const direction = deltaY < 0 ? 1 : -1;
    const pixels = Math.abs(deltaY) * (deltaMode === 1 ? 16 : deltaMode === 2 ? 120 : 1);
    const limit = Math.max(1, threshold);
    const fresh = direction !== gesture.direction || now - gesture.lastEvent > 180 || now < gesture.lastEvent;
    if (deltaMode !== 0 || pixels >= 60) {
        const steps = Math.min(8, Math.max(1, Math.round(pixels / 120)));
        return {
            gesture: {
                direction,
                remainder: 0,
                lastEvent: now
            },
            direction,
            steps
        };
    }
    if (fresh) return {
        gesture: {
            direction,
            remainder: 0,
            lastEvent: now
        },
        direction,
        steps: 1
    };
    const accumulated = gesture.remainder + pixels;
    const steps = Math.min(8, Math.floor(accumulated / limit));
    return {
        gesture: {
            direction,
            remainder: accumulated - steps * limit,
            lastEvent: now
        },
        direction,
        steps
    };
}
