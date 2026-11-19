const epoch = Date.now(), monotonic = performance.now();
export const serverNow = () => Math.floor(epoch + performance.now() - monotonic);
export type Clock = () => number;
