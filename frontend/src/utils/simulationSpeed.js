const STORAGE_KEY = 'cropshift_simulation_speed_factor';
const listeners = new Set();

function roundToOne(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10) / 10;
}

export function normalizeSimulationSpeedFactor(value, fallback = 1) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return fallback;
  }

  return Math.max(1, Math.min(100, Math.round(numericValue)));
}

export function getSimulationSpeedFactor() {
  if (typeof window === 'undefined') {
    return 1;
  }

  return normalizeSimulationSpeedFactor(window.localStorage.getItem(STORAGE_KEY), 1);
}

export function setSimulationSpeedFactor(value) {
  const nextValue = normalizeSimulationSpeedFactor(value, 1);

  if (typeof window === 'undefined') {
    return nextValue;
  }

  window.localStorage.setItem(STORAGE_KEY, String(nextValue));
  listeners.forEach((listener) => listener(nextValue));
  return nextValue;
}

export function subscribeSimulationSpeedFactor(listener) {
  listeners.add(listener);
  listener(getSimulationSpeedFactor());

  return () => {
    listeners.delete(listener);
  };
}

export function calculateSimulationEta(minutes, speedFactor = 1) {
  const baseMinutes = Number(minutes);
  const normalizedSpeedFactor = normalizeSimulationSpeedFactor(speedFactor, 1);

  if (!Number.isFinite(baseMinutes) || baseMinutes < 0) {
    return null;
  }

  const adjustedMinutes = roundToOne(baseMinutes / normalizedSpeedFactor);

  return {
    baseMinutes: roundToOne(baseMinutes),
    adjustedMinutes,
    reductionMinutes: roundToOne(baseMinutes - adjustedMinutes),
    reductionPercent: normalizedSpeedFactor > 1 ? roundToOne((1 - 1 / normalizedSpeedFactor) * 100) : 0,
    speedFactor: normalizedSpeedFactor,
  };
}

export function formatSimulationSpeedLabel(speedFactor) {
  return `${normalizeSimulationSpeedFactor(speedFactor, 1)}x`;
}
