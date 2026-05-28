function roundToTwo(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function normalizeSimulationSpeedFactor(value, fallback = 1) {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return fallback;
  }

  return Math.max(1, Math.min(100, Math.round(numericValue)));
}

export function applySimulationSpeedFactor(minutes, speedFactor = 1) {
  const baseMinutes = Number(minutes);

  if (!Number.isFinite(baseMinutes) || baseMinutes < 0) {
    return 0;
  }

  return roundToTwo(baseMinutes / normalizeSimulationSpeedFactor(speedFactor, 1));
}
