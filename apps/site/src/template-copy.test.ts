import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";

const siteRoot = join(import.meta.dirname, "..");

async function templates(extension: string): Promise<string[]> {
  const files = await Promise.all(
    ["guest", "src"].map(async (dir) =>
      (await readdir(join(siteRoot, dir), { recursive: true }))
        .filter((file) => file.endsWith(extension))
        .map((file) => join(dir, file)),
    ),
  );
  return files.flat();
}

/** Removes `{…}` expressions, which may nest. */
function withoutExpressions(source: string): string {
  let depth = 0;
  let text = "";
  for (const char of source) {
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    else if (depth === 0) text += char;
  }
  return text;
}

/** Text a reader would see that the template writes itself instead of taking from the config contract. */
function literalText(markup: string): string[] {
  const text = withoutExpressions(markup.replace(/<(script|style)\b[\s\S]*?<\/\1>/gu, "")).replace(
    /<[^>]*>/gu,
    " ",
  );
  return text.split(/\s+/u).filter((word) => /\p{L}{2,}/u.test(word));
}

// tsc and ast-grep read neither Astro nor MDX, so this check keeps copy out of the site's templates.
test("Astro templates render no literal copy", async () => {
  for (const file of await templates(".astro")) {
    const source = await readFile(join(siteRoot, file), "utf8");
    const markup = source.replace(/^---[\s\S]*?\n---/u, "");
    expect({ file, words: literalText(markup) }).toEqual({ file, words: [] });
  }
});

test("MDX pages take their title, description and body copy from the config contract", async () => {
  for (const file of await templates(".mdx")) {
    const source = await readFile(join(siteRoot, file), "utf8");
    const frontmatter = /^---\n([\s\S]*?)\n---/u.exec(source)?.[1] ?? "";
    expect({ file, keys: frontmatter.match(/^(title|description):/gmu) }).toEqual({ file, keys: null });
    const body = source.replace(/^---[\s\S]*?\n---/u, "").replace(/^(import|export) .*$/gmu, "");
    expect({ file, words: literalText(body) }).toEqual({ file, words: [] });
  }
});

test("the copy check finds literal text but not expressions, tags or scripts", () => {
  expect(literalText('<h1>{heading}</h1><p data-x="y">Shown here</p><script>const a = "b";</script>')).toEqual([
    "Shown",
    "here",
  ]);
});
