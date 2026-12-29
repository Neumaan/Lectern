import { localDatabaseUrl } from "@acme/local-stack";
import { expect, onTestFinished, test, vi } from "vitest";
import {
  disposableSettings,
  globalSetup,
  globalTeardown,
  startDisposablePostgres,
  type Docker,
} from "./disposable-postgres.ts";

function recordingDocker(failing?: string) {
  const calls: (readonly string[])[] = [];
  const docker: Docker = (args) => {
    calls.push(args);
    if (args[0] === failing) throw new Error(`docker ${failing} failed`);
    return args[0] === "port" ? "127.0.0.1:49321" : "container-1";
  };
  return { calls, docker };
}

test("starts a container without a named volume on a free port and points both roles at it", () => {
  const { calls, docker } = recordingDocker();
  const { env, stop } = startDisposablePostgres(docker);
  expect(env).toEqual({
    APP_PROFILE: "local",
    APP_DATABASE_URL: localDatabaseUrl("app", 49321),
    MIGRATION_DATABASE_URL: localDatabaseUrl("migrator", 49321),
  });
  const [run] = calls;
  expect(run).toEqual(expect.arrayContaining(["--rm", "127.0.0.1::5432/tcp", "postgres:18"]));
  expect(run?.filter((_, index) => run[index - 1] === "--volume")).toEqual([
    expect.stringMatching(/init-db\.sql:\/docker-entrypoint-initdb\.d\/10-init\.sql:ro$/u),
  ]);
  stop();
  expect(calls.map(([command]) => command)).toEqual(["run", "exec", "port", "stop"]);
  expect(calls.at(-1)).toEqual(["stop", "container-1"]);
});

test("stops the container when Postgres never becomes ready", () => {
  const { calls, docker } = recordingDocker("exec");
  expect(() => startDisposablePostgres(docker)).toThrow("docker exec failed");
  expect(calls.map(([command]) => command)).toEqual(["run", "exec", "stop"]);
});

test("replaces a development database address in the environment and stops its container once", () => {
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  vi.stubEnv("APP_PROFILE", "production");
  vi.stubEnv("APP_DATABASE_URL", localDatabaseUrl("app"));
  vi.stubEnv("MIGRATION_DATABASE_URL", localDatabaseUrl("migrator"));
  const { calls, docker } = recordingDocker();
  globalSetup(docker);
  const { appUrl, migrationUrl } = disposableSettings(process.env);
  expect([appUrl, migrationUrl]).toEqual([localDatabaseUrl("app", 49321), localDatabaseUrl("migrator", 49321)]);
  globalTeardown();
  globalTeardown();
  expect(calls.filter(([command]) => command === "stop")).toEqual([["stop", "container-1"]]);
});

test("refuses the development database, whether it is the default or named", () => {
  const refusal = "This suite erases its database and port 5432 is the development one.";
  const disposable = {
    APP_DATABASE_URL: localDatabaseUrl("app", 49321),
    MIGRATION_DATABASE_URL: localDatabaseUrl("migrator", 49321),
  };
  expect(() => disposableSettings({})).toThrow(refusal);
  expect(() =>
    disposableSettings({ ...disposable, MIGRATION_DATABASE_URL: localDatabaseUrl("migrator") }),
  ).toThrow(refusal);
  expect(() =>
    disposableSettings({
      ...disposable,
      APP_DATABASE_URL: localDatabaseUrl("app").replace(":5432", ""),
    }),
  ).toThrow(refusal);
  expect(disposableSettings(disposable).migrationUrl).toBe(disposable.MIGRATION_DATABASE_URL);
});
