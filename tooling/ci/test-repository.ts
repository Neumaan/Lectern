import { spawnSync } from "node:child_process";

// The variables that point git at a repository: what `git rev-parse --local-env-vars` prints, plus
// the ones that steer repository discovery and ref namespaces.
export const repositoryEnvVars = [
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_CONFIG",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
  "GIT_OBJECT_DIRECTORY",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_IMPLICIT_WORK_TREE",
  "GIT_GRAFT_FILE",
  "GIT_INDEX_FILE",
  "GIT_NO_REPLACE_OBJECTS",
  "GIT_REPLACE_REF_BASE",
  "GIT_PREFIX",
  "GIT_SHALLOW_FILE",
  "GIT_COMMON_DIR",
  "GIT_CEILING_DIRECTORIES",
  "GIT_DISCOVERY_ACROSS_FILESYSTEM",
  "GIT_NAMESPACE",
];

// Creates an empty repository in `directory` for a test. Git exports some of the variables above to
// hooks, and in a linked worktree GIT_DIR is absolute, so a test run from a hook would send its git
// commands to the real repository. They are removed from this process for good, so the test's git
// commands, the code under test and every child process find their repository from their cwd.
export function initTestRepository(directory: string) {
  for (const name of repositoryEnvVars) Reflect.deleteProperty(process.env, name);
  // A commit can start git's maintenance in the background, which changes files while a test reads them.
  for (const args of [
    ["init", "--quiet"],
    ["config", "maintenance.auto", "false"],
  ]) {
    const result = spawnSync("git", args, { cwd: directory, encoding: "utf8", timeout: 10_000 });
    if (result.status !== 0) throw result.error ?? new Error(`git ${args[0]} failed: ${result.stderr.trim()}`);
  }
}
