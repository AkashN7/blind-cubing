export interface CardTimer {
  start: () => void;
  stop: () => number;
  read: () => number;
  reset: () => number;
}

export function createCardTimer(): CardTimer {
  let startedAt: number | null = null;

  return {
    start() {
      startedAt = performance.now();
    },
    stop() {
      if (startedAt === null) return 0;
      const elapsed = performance.now() - startedAt;
      startedAt = null;
      return elapsed;
    },
    read() {
      if (startedAt === null) return 0;
      return performance.now() - startedAt;
    },
    reset() {
      startedAt = performance.now();
      return 0;
    },
  };
}
