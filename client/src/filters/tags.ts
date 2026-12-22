/** BGG tags cannot contain spaces, so people write hyphens. Only the display changes. */
export function tagLabel(tag: string): string {
  return tag.replaceAll("-", " ");
}
