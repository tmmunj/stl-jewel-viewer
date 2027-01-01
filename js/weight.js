export function mm3ToCm3(volumeMm3) {
  return volumeMm3 / 1000;
}

export function calculateWeights(volumeCm3, alloys) {
  return alloys
    .filter((item) => item.enabled)
    .map((item) => ({
      name: item.name,
      density: item.density,
      grams: volumeCm3 * item.density,
    }));
}
