export type DatabaseClient = {
  query<T extends Record<string, unknown>>(
    sql: string,
    values?: readonly unknown[],
  ): Promise<{ rows: readonly T[] }>;
  release(destroy?: boolean | Error): void;
};

export type DatabasePool = {
  connect(): Promise<DatabaseClient>;
  query<T extends Record<string, unknown>>(sql: string): Promise<{ rows: readonly T[] }>;
  end(): Promise<void>;
};
