import { describe, expect, it } from "vitest";
import { artworkFromRow, cityName, countryName, museumName, displayName, uniqueNames, groupFor, landmarkFromRow, parsePoint, parseYear, pickCategory, slugify, stripHtml } from "@/lib/normalize";

describe("parsePoint", () => {
  it("reads WKT points as lat, lng", () => {
    expect(parsePoint("POINT(2.294444 48.858222)")).toEqual([48.858222, 2.294444]);
    expect(parsePoint("POINT(-74.044425 40.689209)")).toEqual([40.689209, -74.044425]);
  });
  it("rejects missing or out-of-range coordinates", () => {
    expect(parsePoint(undefined)).toEqual([null, null]);
    expect(parsePoint("POINT(200 10)")).toEqual([null, null]);
  });
});

describe("parseYear", () => {
  it("handles AD and BC dates", () => {
    expect(parseYear("1889-03-31T00:00:00Z")).toBe(1889);
    expect(parseYear("-0500-01-01T00:00:00Z")).toBe(-500);
    expect(parseYear(undefined)).toBeNull();
  });
});

describe("names and slugs", () => {
  it("drops Wikipedia disambiguation suffixes", () => {
    expect(displayName("Atlas (statue)")).toBe("Atlas");
    expect(displayName("Pantheon, Rome")).toBe("Pantheon, Rome");
  });
  it("makes ASCII slugs", () => {
    expect(slugify("Sagrada Família")).toBe("sagrada-familia");
    expect(slugify("Arc de Triomphe & Champs-Élysées")).toBe("arc-de-triomphe-and-champs-elysees");
  });
  it("strips Commons HTML", () => {
    expect(stripHtml('<a href="//x">Jane&nbsp;Doe</a> &amp; co')).toBe("Jane Doe & co");
  });
});

describe("categories", () => {
  it("prefers specific, short labels over generic ones", () => {
    expect(pickCategory("building|tourist attraction|Gothic cathedral|cathedral")).toBe("cathedral");
    expect(pickCategory("Q12345|building")).toBe("building");
  });
  it("groups landmarks and artworks", () => {
    expect(groupFor("landmark", "Catholic cathedral")).toBe("religious");
    expect(groupFor("landmark", "suspension bridge")).toBe("bridge");
    expect(groupFor("landmark", "stratovolcano")).toBe("nature");
    expect(groupFor("artwork", "painting")).toBe("painting");
    expect(groupFor("artwork", "statue")).toBe("sculpture");
  });
});

describe("rows", () => {
  it("builds a landmark from a Wikidata row", () => {
    const s = landmarkFromRow({
      item: "http://www.wikidata.org/entity/Q243",
      wikiTitle: "Eiffel Tower",
      coordinates: "POINT(2.294444 48.858222)",
      image: "http://commons.wikimedia.org/wiki/Special:FilePath/Tour%20Eiffel.jpg",
      sitelinks: "180",
      categories: "observation tower|lattice tower|tourist attraction",
      inceptionDate: "1889-03-31T00:00:00Z",
      country: "France",
      countryCode: "FR",
      city: "Paris",
    });
    expect(s).toMatchObject({
      wikidataId: "Q243",
      name: "Eiffel Tower",
      lat: 48.858222,
      group: "tower",
      imageFile: "Tour Eiffel.jpg",
      year: 1889,
      popularity: 180,
      unesco: false,
    });
  });
  it("skips landmarks without coordinates", () => {
    expect(landmarkFromRow({ item: "x/Q1", wikiTitle: "X" })).toBeNull();
  });
  it("drops artworks with no location and unlabeled creators", () => {
    expect(artworkFromRow({ item: "x/Q45585", wikiTitle: "The Starry Night", category: "painting" })).toBeNull();
    const a = artworkFromRow({
      item: "x/Q45585",
      wikiTitle: "The Starry Night",
      category: "painting",
      creator: "Q5582",
      venue: "1|Museum of Modern Art|POINT(-73.9776 40.7614)|New York City|United States of America|US",
    });
    expect(a).toMatchObject({ kind: "artwork", lat: 40.7614, creator: null, group: "painting", museum: "Museum of Modern Art", city: "New York City", country: "United States" });
  });
  it("places a museum piece at its museum, and anything else where it stands", () => {
    const held = artworkFromRow({
      item: "x/Q179900",
      wikiTitle: "David (Michelangelo)",
      ownCoordinates: "POINT(11.2559 43.7695)",
      venue: "1|Galleria dell'Accademia|POINT(11.2588 43.7768)|Florence|Italy|IT",
    });
    expect(held).toMatchObject({ museum: "Galleria dell'Accademia", lat: 43.7768, city: "Florence" });
    const outdoor = artworkFromRow({
      item: "x/Q1",
      wikiTitle: "Manneken Pis",
      ownCoordinates: "POINT(4.3499 50.845)",
      venue: "3|Brussels|POINT(4.35 50.85)|Brussels|Belgium|BE",
    });
    expect(outdoor).toMatchObject({ lat: 50.845, lng: 4.3499 });
  });
});

describe("uniqueNames", () => {
  const s = (name: string, wikiTitle: string, popularity: number, city: string | null = null) => ({ name, wikiTitle, popularity, city });
  it("lets the most famous keep the short name", () => {
    const out = uniqueNames([s("David", "David (Donatello)", 40), s("David", "David (Michelangelo)", 120), s("Mona Lisa", "Mona Lisa", 200)]);
    expect(out.map((x) => x.name)).toEqual(["David (Donatello)", "David", "Mona Lisa"]);
  });
  it("falls back to the city when titles collide too", () => {
    const out = uniqueNames([s("Old Town", "Old Town", 30, "Tallinn"), s("Old Town", "Old Town", 20, "Prague")]);
    expect(out.map((x) => x.name)).toEqual(["Old Town", "Old Town, Prague"]);
  });
});

describe("countryName", () => {
  it("uses everyday names", () => {
    expect(countryName("People's Republic of China")).toBe("China");
    expect(countryName("France")).toBe("France");
    expect(countryName(undefined)).toBeNull();
  });
});

describe("museumName and cityName", () => {
  it("uses the names visitors know", () => {
    expect(museumName("Department of Paintings of the Louvre")).toBe("Louvre");
    expect(museumName("Rijksmuseum")).toBe("Rijksmuseum");
    expect(cityName("Roma Capitale")).toBe("Rome");
    expect(cityName("Copenhagen Municipality")).toBe("Copenhagen");
    expect(cityName("Florence")).toBe("Florence");
  });
});

describe("cityName for London", () => {
  it("calls London boroughs London, and nothing else", () => {
    expect(cityName("London Borough of Camden")).toBe("London");
    expect(cityName("Royal Borough of Greenwich")).toBe("London");
    expect(cityName("City of Westminster")).toBe("London");
    expect(cityName("Royal Borough of Windsor and Maidenhead")).toBe("Royal Borough of Windsor and Maidenhead");
  });
});

describe("cityName for merged parishes", () => {
  it("keeps the town and drops the list of parishes", () => {
    expect(cityName("Évora (São Mamede, Sé, São Pedro e Santo Antão)")).toBe("Évora");
    expect(cityName("Tomar (São João Baptista) e Santa Maria dos Olivais")).toBe("Tomar");
    expect(cityName("Coimbra")).toBe("Coimbra");
  });
});
