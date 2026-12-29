import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseDatabaseEnv, type DatabaseSettings } from "@acme/db";
import { localDatabase, localDatabaseUrl, localStack } from "@acme/local-stack";

/** Runs Docker with these arguments and returns what it printed. */
export type Docker = (args: readonly string[]) => string;

const { image, name, port: developmentPort, roles } = localDatabase;
const containerPort = "5432/tcp";
/** Long enough to download the image on a first run. */
const dockerTimeoutMs = 300_000;
const readyTimeoutSeconds = 60;
const initSql = fileURLToPath(new URL("./init-db.sql", import.meta.url));

function runDocker(args: readonly string[]): string {
  const run = spawnSync("docker", args, { encoding: "utf8", timeout: dockerTimeoutMs });
  if (run.error || run.status !== 0) {
    throw new Error(`docker ${args[0]} failed. Is Docker running? ${run.error?.message ?? run.stderr.trim()}`);
  }
  return run.stdout.trim();
}

/** Starts an empty Postgres 18 with the local roles on a free port. Docker deletes it when it stops. */
export function startDisposablePostgres(docker: Docker = runDocker) {
  const { user, password } = roles.admin;
  const id = docker([
    "run",
    "--detach",
    "--rm",
    ...["--env", `POSTGRES_DB=${name}`],
    ...["--env", `POSTGRES_USER=${user}`],
    ...["--env", `POSTGRES_PASSWORD=${password}`],
    ...["--publish", `${localStack.host}::${containerPort}`],
    ...["--volume", `${initSql}:/docker-entrypoint-initdb.d/10-init.sql:ro`],
    image,
  ]);
  const stop = () => {
    docker(["stop", id]);
  };
  try {
    // The entrypoint runs init-db.sql on a socket-only server, so an answer over TCP means that the roles exist.
    const ready = `until pg_isready --quiet --host=127.0.0.1 --username=${user} --dbname=${name}; do sleep 0.5; done`;
    docker(["exec", id, "timeout", String(readyTimeoutSeconds), "sh", "-c", ready]);
    const port = Number(new URL(`tcp://${docker(["port", id, containerPort])}`).port);
    return {
      env: {
        APP_PROFILE: "local",
        APP_DATABASE_URL: localDatabaseUrl("app", port),
        MIGRATION_DATABASE_URL: localDatabaseUrl("migrator", port),
      },
      stop,
    };
  } catch (error) {
    stop();
    throw error;
  }
}

/** The evidence suite resets the database it connects to, so it refuses the one that `pnpm db:up` keeps your data in. */
export function disposableSettings(env: Record<string, string | undefined>): DatabaseSettings {
  const settings = parseDatabaseEnv(env, "local");
  const ports = [settings.appUrl, settings.migrationUrl].map((url) =>
    Number(new URL(url).port || developmentPort),
  );
  if (ports.includes(developmentPort)) {
    throw new Error(
      `This suite erases its database and port ${developmentPort} is the development one. Run pnpm db:verify:pg, which starts its own.`,
    );
  }
  return settings;
}

let running: ReturnType<typeof startDisposablePostgres> | undefined;

/** `node --test --test-global-setup` calls this once before the evidence files, which inherit the environment. */
export function globalSetup(docker: Docker = runDocker): void {
  running = startDisposablePostgres(docker);
  Object.assign(process.env, running.env);
}

export function globalTeardown(): void {
  running?.stop();
  running = undefined;
}
