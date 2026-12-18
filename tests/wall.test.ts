import { describe, expect, it } from "vitest";
import { wallFor } from "@/lib/wall";
import { bearing, compass, distanceParts, walkMinutes } from "@/lib/text";

const art = (category: string, year: number | null, medium: string | null = null) => ({ kind: "artwork" as const, category, year, medium });

describe("wallFor", () => {
  it("gives landmarks no wall", () => {
    expect(wallFor({ kind: "landmark", category: "tower", year: 1515 })).toBeNull();
  });
  it("hangs paintings by period", () => {
    expect(wallFor(art("painting", 1485))?.key).toBe("renaissance");
    expect(wallFor(art("painting", 1642))?.key).toBe("golden");
    expect(wallFor(art("painting", 1818))?.key).toBe("romantic");
    expect(wallFor(art("painting", 1889))?.key).toBe("salon");
    expect(wallFor(art("painting", 1937))?.key).toBe("modern");
    expect(wallFor(art("painting", null))?.key).toBe("golden");
  });
  it("puts sculpture on stone, by category or by medium", () => {
    expect(wallFor(art("sculpture", 1504))?.key).toBe("stone");
    expect(wallFor(art("colossal statue", -280))?.key).toBe("stone");
    expect(wallFor(art("work of art", 1880, "bronze"))?.key).toBe("stone");
    // A fresco is painted on plaster, not carved.
    expect(wallFor(art("fresco", 1510, "plaster"))?.key).toBe("renaissance");
  });
  it("frames old paintings in gilt and leaves modern and sculpture unframed", () => {
    expect(wallFor(art("painting", 1485))?.frame).toBe("gilt");
    expect(wallFor(art("painting", 1889))?.frame).toBe("dark");
    expect(wallFor(art("painting", 1937))?.frame).toBe("none");
    expect(wallFor(art("statue", 1504))?.frame).toBe("none");
  });
});

describe("distances", () => {
  it("rounds metres the way a sign would", () => {
    expect(distanceParts(0.012)).toEqual({ value: "10", unit: "metres" });
    expect(distanceParts(0.347)).toEqual({ value: "350", unit: "metres" });
    expect(distanceParts(0.99)).toEqual({ value: "1.0", unit: "km" });
    expect(distanceParts(1.06)).toEqual({ value: "1.1", unit: "km" });
    expect(distanceParts(23.4)).toEqual({ value: "23", unit: "km" });
  });
  it("estimates walking minutes, and stops past 3 km", () => {
    expect(walkMinutes(0.35)).toBe(5);
    expect(walkMinutes(0.01)).toBe(1);
    expect(walkMinutes(4)).toBeNull();
  });
  it("names the direction", () => {
    // Belém Tower to the Monument to the Discoveries: east.
    expect(compass(bearing(38.6916, -9.216, 38.6936, -9.2057))).toBe("east");
    expect(compass(bearing(0, 0, 1, 0))).toBe("north");
    expect(compass(bearing(0, 0, -1, -1))).toBe("south-west");
  });
});
