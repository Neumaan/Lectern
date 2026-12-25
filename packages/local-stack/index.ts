export const localStack = {
  host: "127.0.0.1",
  guestHost: "localhost",
  workspaceHost: "workspace.localhost",
  ports: { site: 4321, web: 5173, api: 3000 },
  /** File name of the local public settings copy inside the OS temporary directory. */
  publicSettingsCopyName: "slides-public-settings-copy.json",
} as const;
