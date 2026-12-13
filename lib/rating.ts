export type RatingStat = { index: number; label: string; count: number; average: number | null; median: number | null; modes: number[] };
export type RatingSort = "original" | "average" | "median" | "mode";
export type RatingRound = "half" | "integer";

export function summarizeRatings(labels: string[], rows: Array<{item_index: number; value: number}>): RatingStat[] {
  const groups = labels.map(() => [] as number[]);
  for (const row of rows) if (groups[row.item_index] && Number.isFinite(row.value)) groups[row.item_index].push(row.value);
  return labels.map((label, index) => {
    const values = groups[index].sort((a, b) => a - b);
    if (!values.length) return { index, label, count: 0, average: null, median: null, modes: [] };
    const counts = new Map<number, number>();
    values.forEach(value => counts.set(value, (counts.get(value) ?? 0) + 1));
    const highest = Math.max(...counts.values());
    return {
      index, label, count: values.length,
      average: values.reduce((sum, value) => sum + value, 0) / values.length,
      median: values.length % 2 ? values[(values.length - 1) / 2] : (values[values.length / 2 - 1] + values[values.length / 2]) / 2,
      modes: highest === 1 && values.length > 1 ? [] : [...counts].filter(([, count]) => count === highest).map(([value]) => value),
    };
  });
}

export function sortRatings(stats: RatingStat[], sort: RatingSort): RatingStat[] {
  if (sort === "original") return stats;
  const score = (stat: RatingStat) => sort === "mode" ? stat.modes[0] : stat[sort];
  return [...stats].sort((a, b) => (score(b) ?? -Infinity) - (score(a) ?? -Infinity) || a.index - b.index);
}
export function formatRating(value: number | null) { return value == null ? "—" : Number.isInteger(value) ? String(value) : value.toFixed(1); }
export function formatRoundedAverage(value: number | null, round: RatingRound) {
  if (value == null) return "—";
  return round === "half" ? (Math.round(value * 2) / 2).toFixed(1) : String(Math.round(value));
}
export function formatAverageBeforeRounding(value: number | null) {
  return value == null ? "—" : value.toFixed(2);
}
