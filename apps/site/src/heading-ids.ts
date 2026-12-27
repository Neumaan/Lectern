/** Anything that is not a letter, a combining mark, a digit, a connector, a space or a hyphen. */
const notInSlug = /[^\p{L}\p{M}\p{N}\p{Pc} -]/gu;

/**
 * The fragment ids of a page's headings, in order. A heading is lowercased, loses its punctuation and has
 * each space turned into a hyphen, as Starlight does for Markdown headings. A repeat gains `-1`, `-2` and so
 * on until it is unique.
 */
export function headingIds(headings: readonly string[]): string[] {
  const occurrences = new Map<string, number>();
  return headings.map((heading) => {
    const slug = heading.toLowerCase().replace(notInSlug, "").replaceAll(" ", "-");
    let id = slug;
    while (occurrences.has(id)) {
      const count = (occurrences.get(slug) ?? 0) + 1;
      occurrences.set(slug, count);
      id = `${slug}-${count}`;
    }
    occurrences.set(id, 0);
    return id;
  });
}
