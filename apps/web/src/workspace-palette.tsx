import { applyAuthorshipTheme, publicThemeSchema } from "@acme/config";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { boundedRead, useFallbackReport } from "./bounded-read.ts";
import { workspaceClient } from "./workspace-client.ts";

/** Applies the published theme to the page. The compiled palette shows until it arrives, and when it cannot. */
export function WorkspacePalette() {
  const { client, orpc, queryClient } = workspaceClient;
  const palette = useQuery(
    boundedRead(
      orpc.workspace.theme.queryKey(),
      (signal) => client.workspace.theme(undefined, { signal }),
      "theme",
    ),
    queryClient,
  );
  useFallbackReport("theme", palette.error);
  useEffect(() => {
    const settings = publicThemeSchema.safeParse(palette.data, { jitless: true });
    if (settings.success && settings.data.theme) {
      applyAuthorshipTheme(settings.data.theme, document.documentElement.style);
      const current = document.documentElement.dataset["theme"];
      if (current === "light" || current === "dark") {
        document.documentElement.style.removeProperty("color-scheme");
      }
    }
  }, [palette.data]);
  return null;
}
