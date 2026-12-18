import { cacheLife } from "next/cache";
import Link from "next/link";
import { Plan } from "@/components/plan";
import { ScanButton } from "@/components/scan-button";
import { makerLine, place, SightImage, SightRow, swatchColour } from "@/components/sight-bits";
import { catalogueCounts, featuredSight, popularSights } from "@/lib/queries";

async function homeData() {
  "use cache";
  cacheLife("hours");
  const [featured, landmarks, artworks, counts] = await Promise.all([
    featuredSight(),
    popularSights("landmark", 6),
    popularSights("artwork", 6),
    catalogueCounts(),
  ]);
  return { featured, landmarks, artworks, counts };
}

export default async function Home() {
  const { featured, landmarks, artworks, counts } = await homeData();

  const intro = (
    <section className="md:pt-8">
      <h2 className="font-serif text-[2.4rem] leading-[0.95] md:text-display">What am I looking at?</h2>
      <p className="mt-3 max-w-[38ch] text-soft">
        Photograph a building, painting or statue. Artify tells you what it is, who made it and its story, then shows you the
        next sight and how far it is.
      </p>
      <div className="mt-5 hidden md:block">
        <ScanButton variant="hero" />
      </div>
    </section>
  );

  const discover = (
    <div className="mt-8 space-y-8">
      {featured && (
        <section aria-labelledby="featured">
          <h2 id="featured" className="mb-3 text-label font-semibold text-soft">
            Today&apos;s pick
          </h2>
          <Link href={`/sights/${featured.slug}`} className="group grid grid-cols-[96px_1fr] gap-4">
            <span className="block border-l-[5px]" style={{ borderColor: swatchColour(featured) }}>
              <SightImage src={featured.imageThumbUrl} alt="" kind={featured.kind} className="aspect-[4/5]" sizes="96px" />
            </span>
            <span className="self-center">
              <span id="featured-name" className="block font-serif text-[1.7rem] leading-none group-hover:underline">
                {featured.name}
              </span>
              <span className="mt-1.5 block text-label text-soft">{makerLine(featured)}</span>
              <span className="block text-label text-soft">{place(featured)}</span>
            </span>
          </Link>
        </section>
      )}

      <section aria-labelledby="landmarks">
        <div className="flex items-baseline justify-between border-b-2 border-ink pb-1.5">
          <h2 id="landmarks" className="font-serif text-2xl">
            Most visited buildings
          </h2>
          <Link href="/explore?kind=landmark" className="text-label font-semibold underline decoration-line underline-offset-4 hover:decoration-ink">
            See all
          </Link>
        </div>
        <ul>
          {landmarks.map((s) => (
            <SightRow key={s.id} sight={s} thumb />
          ))}
        </ul>
      </section>

      <section aria-labelledby="artworks">
        <div className="flex items-baseline justify-between border-b-2 border-ink pb-1.5">
          <h2 id="artworks" className="font-serif text-2xl">
            Masterpieces
          </h2>
          <Link href="/explore?kind=artwork" className="text-label font-semibold underline decoration-line underline-offset-4 hover:decoration-ink">
            See all
          </Link>
        </div>
        <ul>
          {artworks.map((s) => (
            <SightRow key={s.id} sight={s} thumb />
          ))}
        </ul>
      </section>

      <p className="text-label text-soft">
        Artify knows {counts.landmarks.toLocaleString("en")} landmarks, {counts.unesco.toLocaleString("en")} of them UNESCO World
        Heritage Sites, and {counts.artworks.toLocaleString("en")} artworks in {counts.countries} countries. On the map, buildings
        are dots and artworks are squares in the colour of the wall they hang on.
      </p>
      <p className="text-[0.75rem] text-muted">
        Descriptions from Wikipedia and photos from Wikimedia Commons, under their authors&apos; licenses. Data from Wikidata. Map
        © OpenFreeMap, OpenStreetMap contributors.
      </p>
    </div>
  );

  return <Plan total={counts.landmarks + counts.artworks} intro={intro} discover={discover} />;
}
