// Badge definitions. Pure: progress is computed from a user's stats, so it can't drift out of sync.

export interface Stats {
  /** Distinct sights discovered */
  sights: number;
  landmarks: number;
  artworks: number;
  unesco: number;
  countries: number;
  /** Most sights found in a single 24-hour window */
  bestDay: number;
  /** City with the most discoveries */
  topCity: { name: string; count: number } | null;
}

export interface Badge {
  id: string;
  title: string;
  description: string;
  icon: string;
  /** Goals for each level; a badge with one goal has one level. */
  goals: number[];
  value: (s: Stats) => number;
}

export const BADGES: Badge[] = [
  {
    id: "first-find",
    title: "First Find",
    description: "Discover your first landmark or artwork",
    icon: "✦",
    goals: [1],
    value: (s) => s.sights,
  },
  {
    id: "explorer",
    title: "Explorer",
    description: "Discover landmarks and artworks",
    icon: "🧭",
    goals: [10, 25, 50, 100, 250],
    value: (s) => s.sights,
  },
  {
    id: "landmarks",
    title: "Sightseer",
    description: "Discover landmarks",
    icon: "🏛",
    goals: [5, 20, 75],
    value: (s) => s.landmarks,
  },
  {
    id: "art-lover",
    title: "Art Lover",
    description: "Discover artworks in museums and streets",
    icon: "🎨",
    goals: [3, 15, 50],
    value: (s) => s.artworks,
  },
  {
    id: "heritage",
    title: "Heritage Hunter",
    description: "Visit UNESCO World Heritage Sites",
    icon: "🌍",
    goals: [3, 10, 30],
    value: (s) => s.unesco,
  },
  {
    id: "traveller",
    title: "Traveller",
    description: "Discover sights in different countries",
    icon: "✈",
    goals: [3, 7, 15, 30],
    value: (s) => s.countries,
  },
  {
    id: "sprinter",
    title: "Sprinter",
    description: "Discover several sights within 24 hours",
    icon: "⚡",
    goals: [5, 10],
    value: (s) => s.bestDay,
  },
  {
    id: "local",
    title: "Local Expert",
    description: "Discover many sights in one city",
    icon: "📍",
    goals: [5, 15],
    value: (s) => s.topCity?.count ?? 0,
  },
];

export const ROMAN = ["", "I", "II", "III", "IV", "V", "VI"];

export interface BadgeProgress {
  badge: Badge;
  /** Levels reached, 0 if none */
  level: number;
  value: number;
  /** Next goal, or null when maxed out */
  next: number | null;
  /** 0–1 progress towards the next level */
  progress: number;
}

export function progressFor(badge: Badge, stats: Stats): BadgeProgress {
  const value = badge.value(stats);
  const level = badge.goals.filter((g) => value >= g).length;
  const next = badge.goals[level] ?? null;
  const previous = level > 0 ? badge.goals[level - 1] : 0;
  const progress = next === null ? 1 : Math.max(0, Math.min(1, (value - previous) / (next - previous)));
  return { badge, level, value, next, progress };
}

export function allProgress(stats: Stats): BadgeProgress[] {
  return BADGES.map((b) => progressFor(b, stats));
}

/** Every (badge, level) pair the stats have earned. */
export function earnedLevels(stats: Stats): { badge: string; level: number }[] {
  return allProgress(stats).flatMap((p) =>
    Array.from({ length: p.level }, (_, i) => ({ badge: p.badge.id, level: i + 1 })),
  );
}

export function badgeTitle(id: string, level: number): string {
  const badge = BADGES.find((b) => b.id === id);
  if (!badge) return id;
  return badge.goals.length > 1 ? `${badge.title} ${ROMAN[level] ?? level}` : badge.title;
}

/** The sliding-window maximum: most timestamps within any 24h span. */
export function bestDay(timestamps: Date[]): number {
  const t = timestamps.map((d) => d.getTime()).sort((a, b) => a - b);
  let best = 0;
  for (let i = 0, j = 0; j < t.length; j++) {
    while (t[j] - t[i] >= 24 * 60 * 60 * 1000) i++;
    best = Math.max(best, j - i + 1);
  }
  return best;
}
