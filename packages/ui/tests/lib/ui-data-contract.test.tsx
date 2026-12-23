// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AspectRatio, Avatar, Badge, Card, CodeBlock, Item, Kbd, Marker, Table, Typography } from "../../index.ts";
import { installLoadedImageStub } from "../../../../tests/fakes/jsdom-image.ts";

afterEach(cleanup);

test("renders AspectRatio with its class and numeric aspect ratio style", () => {
  render(
    <AspectRatio className="extra-ratio" ratio={16 / 9}>
      <span>Frame</span>
    </AspectRatio>,
  );
  const frame = screen.getByText("Frame").parentElement;
  expect(frame?.className).toContain("relative w-full overflow-hidden");
  expect(frame?.className).toContain("extra-ratio");
  expect(frame?.style.aspectRatio).toBe("1.77778 / 1");
});

test("renders Avatar fallback without src and an image when source loads", async () => {
  const restoreImage = installLoadedImageStub(64);
  try {
    render(
      <div>
        <Avatar fallback="AB" alt="Fallback only" />
        <Avatar alt="Portrait" fallback="CD" src="https://example.test/portrait.png" />
      </div>,
    );
    const avatars = document.querySelectorAll('[data-slot="avatar"]');
    expect(avatars[0]?.className).toBe(
      "inline-flex size-9 items-center justify-center overflow-hidden rounded-full bg-muted text-sm font-medium text-foreground",
    );
    expect(avatars[0]?.textContent).toBe("AB");
    expect(avatars[0]?.querySelector("img")).toBeNull();
    await waitFor(() => {
      expect(document.querySelector("img")).not.toBeNull();
    });
    const image = document.querySelector("img");
    expect(image?.getAttribute("alt")).toBe("Portrait");
    expect(image?.getAttribute("src")).toBe("https://example.test/portrait.png");
    expect(image?.className).toBe("size-full rounded-full object-cover");
  } finally {
    restoreImage();
  }
});

test("renders Badge, Card, Item and Kbd with exact class strings", () => {
  render(
    <div>
      <Badge className="custom-badge">New</Badge>
      <Card>Card body</Card>
      <Item>Item body</Item>
      <Kbd>Ctrl</Kbd>
    </div>,
  );
  expect(screen.getByText("New").className).toContain(
    "inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground",
  );
  expect(screen.getByText("New").className).toContain("custom-badge");
  expect(screen.getByText("Card body").className).toBe(
    "rounded-lg border border-border bg-surface-elevated p-4 text-surface-elevated-foreground shadow-sm",
  );
  expect(screen.getByText("Item body").className).toBe(
    "flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm",
  );
  expect(screen.getByText("Ctrl").className).toBe(
    "inline-flex items-center rounded-sm border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground",
  );
});

test("renders Marker styles for ai and guest authors", () => {
  render(
    <div>
      <Marker author="ai">AI note</Marker>
      <Marker author="guest">Guest note</Marker>
    </div>,
  );
  const ai = screen.getByText("AI note");
  expect(ai.tagName).toBe("MARK");
  expect(ai.getAttribute("data-author")).toBe("ai");
  expect(ai.className).toBe(
    "rounded-sm px-1.5 py-0.5 border-s-2 border-author-ai-edge bg-author-ai-soft text-foreground",
  );
  const guest = screen.getByText("Guest note");
  expect(guest.getAttribute("data-author")).toBe("guest");
  expect(guest.className).toBe(
    "rounded-sm px-1.5 py-0.5 border-s-2 border-author-guest bg-author-guest-soft text-foreground",
  );
});

test("renders CodeBlock with optional language metadata", () => {
  render(
    <div>
      <CodeBlock code="const a = 1;" />
      <CodeBlock code="const b = 2;" language="ts" />
    </div>,
  );
  const blocks = document.querySelectorAll('[data-slot="code-block"]');
  expect(blocks).toHaveLength(2);
  expect(blocks[0]?.className).toBe(
    "overflow-x-auto rounded-md border border-border bg-surface-sunken p-3 font-mono text-xs text-foreground",
  );
  expect(blocks[0]?.getAttribute("data-language")).toBeNull();
  expect(blocks[0]?.textContent).toBe("const a = 1;");
  expect(blocks[1]?.getAttribute("data-language")).toBe("ts");
  expect(blocks[1]?.querySelector("code")?.textContent).toBe("const b = 2;");
});

test("renders Typography variants with their exact classes and body default", () => {
  render(
    <div>
      <Typography variant="h1">Heading 1</Typography>
      <Typography variant="h2">Heading 2</Typography>
      <Typography variant="h3">Heading 3</Typography>
      <Typography>Body default</Typography>
      <Typography variant="caption">Caption</Typography>
    </div>,
  );
  expect(screen.getByText("Heading 1").className).toBe("text-3xl font-semibold tracking-tight text-foreground");
  expect(screen.getByText("Heading 2").className).toBe("text-2xl font-semibold tracking-tight text-foreground");
  expect(screen.getByText("Heading 3").className).toBe("text-lg font-semibold text-foreground");
  expect(screen.getByText("Body default").className).toBe("text-base leading-relaxed text-foreground");
  expect(screen.getByText("Caption").className).toBe("text-xs text-muted-foreground");
});

test("renders Table inside its scroll wrapper with data-slot and row content", () => {
  render(
    <Table>
      <caption>Tables</caption>
      <tbody>
        <tr>
          <td>Cell</td>
        </tr>
      </tbody>
    </Table>,
  );
  const table = screen.getByRole("table");
  expect(table.className).toBe("w-full border-collapse text-start text-sm");
  expect(table.getAttribute("data-slot")).toBe("table");
  expect(table.parentElement?.className).toBe("w-full overflow-x-auto rounded-md border border-border");
  expect(screen.getByText("Cell").textContent).toBe("Cell");
});
