export interface OutputTimestamp { contextTime: number; performanceTime: number }
export function contextTimeToPerformanceMs(onsetContextTime: number, stamp: OutputTimestamp): number { return stamp.performanceTime + 1000 * (onsetContextTime - stamp.contextTime) }
export function responseTimeMs(eventTimestampMs: number, onsetPerformanceMs: number): number { return eventTimestampMs - onsetPerformanceMs }
export function currentOutputTimestamp(context: AudioContext): OutputTimestamp {
  const stamp = context.getOutputTimestamp?.()
  return stamp && typeof stamp.contextTime === 'number' && typeof stamp.performanceTime === 'number'
    ? { contextTime: stamp.contextTime, performanceTime: stamp.performanceTime }
    : { contextTime: context.currentTime, performanceTime: performance.now() }
}
