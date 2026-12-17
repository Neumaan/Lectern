import { createLazyRoute } from "@tanstack/react-router";
import { WorkspaceScreen } from "./workspace-screen.tsx";

export const workspacePage = createLazyRoute("/app")({ component: WorkspacePage });

function WorkspacePage() {
  return (
    <WorkspaceScreen heading="Workspace">
      <p>Visit the Help center for Slides documentation.</p>
    </WorkspaceScreen>
  );
}
