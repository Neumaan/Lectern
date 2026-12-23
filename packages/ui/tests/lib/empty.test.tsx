// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { FileText } from "lucide-react";
import { afterEach, expect, test } from "vitest";
import { EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../../index.ts";

afterEach(cleanup);

test("renders Empty composable parts with icon media variant", () => {
  render(
    <section>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileText aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>No decks</EmptyTitle>
        <EmptyDescription>Create one now.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>CTA</EmptyContent>
    </section>,
  );
  expect(document.querySelector('[data-slot="empty-header"]')?.textContent).toContain("No decks");
  expect(document.querySelector('[data-slot="empty-media"]')?.getAttribute("data-variant")).toBe("icon");
  expect(screen.getByRole("heading", { level: 3, name: "No decks" }).getAttribute("data-slot")).toBe(
    "empty-title",
  );
  expect(document.querySelector('[data-slot="empty-description"]')?.textContent).toBe("Create one now.");
  expect(document.querySelector('[data-slot="empty-content"]')?.textContent).toBe("CTA");
});

test("uses default EmptyMedia variant and forwards custom classes", () => {
  render(<EmptyMedia className="p-2">Draft icon</EmptyMedia>);
  const media = document.querySelector('[data-slot="empty-media"]');
  expect(media?.getAttribute("data-variant")).toBe("default");
  expect(media?.className).toContain("text-muted-foreground");
  expect(media?.className).toContain("p-2");
});
