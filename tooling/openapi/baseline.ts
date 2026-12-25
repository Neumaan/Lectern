import { z } from "zod";

const record = z.record(z.string(), z.unknown());
const documentSchema = z
  .object({
    paths: z.record(z.string(), record).default({}),
    components: z.record(z.string(), record).default({}),
  })
  .catchall(z.unknown());

type Units = Map<string, string>;

function units(entries: Array<[string, unknown]>): Units {
  return new Map(entries.map(([name, value]) => [name, JSON.stringify(value)]));
}

function sections(input: unknown): Units[] {
  const { paths, components, ...top } = documentSchema.parse(input);
  return [
    units(Object.entries(top)),
    units(
      Object.entries(paths).flatMap(([path, item]) =>
        Object.entries(item).map(([method, operation]): [string, unknown] => [
          `${method.toUpperCase()} ${path}`,
          operation,
        ]),
      ),
    ),
    units(
      Object.entries(components).flatMap(([kind, named]) =>
        Object.entries(named).map(([name, value]): [string, unknown] => [`components.${kind}.${name}`, value]),
      ),
    ),
  ];
}

function differences(reviewed: Units, generated: Units) {
  const removed = [...reviewed.keys()].filter((name) => !generated.has(name));
  const changed = [...reviewed].filter(([name, value]) => generated.has(name) && generated.get(name) !== value);
  const added = [...generated.keys()].filter((name) => !reviewed.has(name));
  return [
    ...removed.map((name) => `- removed ${name}`),
    ...changed.map(([name]) => `- changed ${name}`),
    ...added.map((name) => `- added ${name}`),
  ];
}

export function compareOpenApiBaseline(baseline: unknown, generated: unknown) {
  const reviewed = sections(baseline);
  const current = sections(generated);
  const lines = reviewed.flatMap((section, index) => differences(section, current[index] ?? new Map()));
  if (lines.length === 0) return { matched: true, report: "Generated OpenAPI matches the reviewed baseline." };
  const heading =
    "Generated OpenAPI differs from the reviewed baseline. Review the changes and update the baseline.";
  return { matched: false, report: [heading, ...lines].join("\n") };
}
