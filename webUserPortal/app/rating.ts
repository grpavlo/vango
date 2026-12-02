// Real rating or null. The API still sends rating = 5 for users without ratings
// (older app versions rely on it); ratingCount, when present, decides.
export function realRating(value: unknown, ratingCount?: unknown): number | null {
  if (ratingCount !== undefined && ratingCount !== null) {
    const count = Number(ratingCount);
    if (Number.isFinite(count) && count <= 0) return null;
  }
  const rating = Number(value);
  return Number.isFinite(rating) && rating > 0 ? rating : null;
}

// «4,8»
export function formatRating(value: number) {
  return value.toFixed(1).replace(".", ",");
}
