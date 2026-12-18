import { describe, expect, it } from "vitest";
import { cleanExtract, formatDistance, formatYear, paragraphs, summarize } from "@/lib/text";

describe("text helpers", () => {
  it("summarizes to whole sentences", () => {
    const text = "First sentence here. Second one is also fine. " + "Third is long ".repeat(30) + ".";
    expect(summarize(text, 60)).toBe("First sentence here. Second one is also fine.");
  });
  it("splits paragraphs", () => {
    expect(paragraphs("a\n\nb\n c ")).toEqual(["a", "b", "c"]);
  });
  it("formats years and distances", () => {
    expect(formatYear(-2560)).toBe("2560 BC");
    expect(formatYear(200)).toBe("AD 200");
    expect(formatYear(1503)).toBe("1503");
    expect(formatYear(null)).toBeNull();
    expect(formatDistance(0.25)).toBe("250 m");
    expect(formatDistance(3.24)).toBe("3.2 km");
    expect(formatDistance(42.6)).toBe("43 km");
  });
});

describe("cleanExtract", () => {
  it("removes pronunciation and language glosses from the first paragraph", () => {
    expect(cleanExtract("The Eiffel Tower ( EYE-fəl; French: Tour Eiffel [tuʁ ɛfɛl] ) is a lattice tower.\nIt (the tower) is tall.")).toBe(
      "The Eiffel Tower is a lattice tower.\nIt (the tower) is tall.",
    );
    expect(cleanExtract("Neuschwanstein Castle (German: Schloss Neuschwanstein, pronounced [ʃlɔs nɔʏˈʃvaːnʃtaɪn] ), is a palace.")).toBe(
      "Neuschwanstein Castle, is a palace.",
    );
  });
  it("keeps ordinary asides", () => {
    expect(cleanExtract("Leonardo da Vinci (1452–1519) painted it.")).toBe("Leonardo da Vinci (1452–1519) painted it.");
  });
});
