import { describe, expect, it } from "vitest";
import { allProgress, badgeTitle, bestDay, earnedLevels, progressFor, BADGES, type Stats } from "@/lib/achievements";

const empty: Stats = { sights: 0, landmarks: 0, artworks: 0, unesco: 0, countries: 0, bestDay: 0, topCity: null };

describe("badges", () => {
  it("earns nothing with no discoveries", () => {
    expect(earnedLevels(empty)).toEqual([]);
    expect(allProgress(empty).every((p) => p.level === 0)).toBe(true);
  });

  it("earns First Find on the first discovery", () => {
    expect(earnedLevels({ ...empty, sights: 1, landmarks: 1 })).toEqual([{ badge: "first-find", level: 1 }]);
  });

  it("tracks levels and progress towards the next goal", () => {
    const explorer = BADGES.find((b) => b.id === "explorer")!;
    const p = progressFor(explorer, { ...empty, sights: 30 });
    expect(p.level).toBe(2); // 10 and 25 reached
    expect(p.next).toBe(50);
    expect(p.progress).toBeCloseTo(5 / 25);
  });

  it("is complete at the last goal", () => {
    const sprinter = BADGES.find((b) => b.id === "sprinter")!;
    expect(progressFor(sprinter, { ...empty, bestDay: 12 })).toMatchObject({ level: 2, next: null, progress: 1 });
  });

  it("lists every lower level once a high level is reached", () => {
    const levels = earnedLevels({ ...empty, countries: 8 }).filter((e) => e.badge === "traveller");
    expect(levels.map((l) => l.level)).toEqual([1, 2]);
  });

  it("names levels with roman numerals", () => {
    expect(badgeTitle("explorer", 3)).toBe("Explorer III");
    expect(badgeTitle("first-find", 1)).toBe("First Find");
  });
});

describe("bestDay", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 0, 1) + h * 3_600_000);
  it("finds the busiest 24-hour window", () => {
    expect(bestDay([])).toBe(0);
    expect(bestDay([at(0), at(1), at(2), at(30), at(31)])).toBe(3);
    expect(bestDay([at(0), at(23.9), at(24)])).toBe(2);
  });
});
