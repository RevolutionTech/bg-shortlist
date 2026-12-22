/**
 * BoardGameGeek requires public apps that use its data to show the "Powered by BGG" logo with a
 * link back to the site. The logo files are in `public/`: the default one, and the official one for dark backgrounds.
 */
export function BggAttribution() {
  return (
    <footer className="flex justify-center px-3 py-4">
      <a
        href="https://boardgamegeek.com"
        target="_blank"
        rel="noreferrer"
        className="inline-flex rounded-md"
      >
        <picture>
          <source srcSet="/powered-by-bgg-reversed.svg" media="(prefers-color-scheme: dark)" />
          <img src="/powered-by-bgg.svg" alt="Powered by BGG" className="h-8 w-auto" />
        </picture>
      </a>
    </footer>
  );
}
