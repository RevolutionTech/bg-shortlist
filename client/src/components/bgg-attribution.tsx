/**
 * BoardGameGeek requires public apps that use its data to show the "Powered by BGG" logo with a
 * link back to the site. The logo file is in `public/`.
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
        <img src="/powered-by-bgg.svg" alt="Powered by BGG" className="h-8 w-auto" />
      </a>
    </footer>
  );
}
