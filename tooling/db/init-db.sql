-- Development credentials only. Used by tooling/db/compose.yaml on a fresh local volume.
CREATE ROLE slides_migrator LOGIN PASSWORD 'local-migrator-password' NOINHERIT;
CREATE ROLE slides_app LOGIN PASSWORD 'local-app-password' NOINHERIT;

REVOKE ALL ON DATABASE slides_local FROM PUBLIC;
GRANT CONNECT ON DATABASE slides_local TO slides_migrator;
GRANT CONNECT ON DATABASE slides_local TO slides_app;
GRANT CREATE ON DATABASE slides_local TO slides_migrator;

CREATE SCHEMA app AUTHORIZATION slides_migrator;
REVOKE ALL ON SCHEMA app FROM PUBLIC;
GRANT USAGE ON SCHEMA app TO slides_app;

ALTER DEFAULT PRIVILEGES FOR ROLE slides_migrator IN SCHEMA app
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO slides_app;
ALTER DEFAULT PRIVILEGES FOR ROLE slides_migrator IN SCHEMA app
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE slides_migrator IN SCHEMA app
  GRANT EXECUTE ON FUNCTIONS TO slides_app;
