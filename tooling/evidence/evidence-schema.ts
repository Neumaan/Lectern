import { z } from "zod";

export const position = z.object({ line: z.number().optional() });
export const positions = z.object({ start: position, end: position });
export const branch = z.object({ loc: positions, locations: z.array(positions), type: z.string().optional() });
export const coverageReport = z.record(
  z.string(),
  z.object({
    branchMap: z.record(z.string(), branch),
    b: z.record(z.string(), z.array(z.number().nonnegative())),
  }),
);
export const mutationStatus = z.enum([
  "Killed",
  "Timeout",
  "Survived",
  "NoCoverage",
  "CompileError",
  "RuntimeError",
  "Ignored",
]);
export const mutationReport = z.object({
  files: z.record(z.string(), z.object({ mutants: z.array(z.object({ status: mutationStatus })) })),
  testFiles: z.record(z.string(), z.object({ tests: z.array(z.unknown()) })).optional(),
});
export const manifest = z.object({
  engines: z.object({ node: z.string(), pnpm: z.string() }),
  devDependencies: z.record(z.string(), z.string()),
});

export type Branch = z.infer<typeof branch>;
export type Positions = z.infer<typeof positions>;
export type BranchReport = z.infer<typeof coverageReport>[string];
export type MutationReport = z.infer<typeof mutationReport>;
