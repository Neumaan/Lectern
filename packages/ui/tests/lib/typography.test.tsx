// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Kbd, KbdGroup, Typography } from "../../index.ts";

afterEach(cleanup);

test("renders semantic HTML tags and data-variant attributes in Typography", () => {
  render(
    <div>
      <Typography variant="h1">H1</Typography>
      <Typography variant="h2">H2</Typography>
      <Typography variant="h3">H3</Typography>
      <Typography variant="h4">H4</Typography>
      <Typography variant="p">Paragraph</Typography>
      <Typography variant="blockquote">Quote</Typography>
      <Typography variant="code">inline()</Typography>
      <Typography variant="small">Fine</Typography>
      <Typography variant="lead">Lead</Typography>
      <Typography variant="large">Large</Typography>
      <Typography variant="muted">Muted</Typography>
      <Typography variant="caption">Caption</Typography>
    </div>,
  );
  const expected: readonly [string, string][] = [
    ["H1", "H1"],
    ["H2", "H2"],
    ["H3", "H3"],
    ["H4", "H4"],
    ["Paragraph", "P"],
    ["Quote", "BLOCKQUOTE"],
    ["inline()", "CODE"],
    ["Fine", "SMALL"],
    ["Lead", "P"],
    ["Large", "DIV"],
    ["Muted", "P"],
    ["Caption", "SPAN"],
  ];
  for (const [text, tag] of expected) {
    expect(screen.getByText(text).tagName).toBe(tag);
  }
});

test("renders keyboard shortcut keys inside KbdGroup", () => {
  render(
    <KbdGroup>
      <Kbd>Ctrl</Kbd>
      <Kbd>K</Kbd>
    </KbdGroup>,
  );
  expect(document.querySelector('[data-slot="kbd-group"]')?.tagName).toBe("KBD");
  expect(screen.getByText("Ctrl").tagName).toBe("KBD");
  expect(screen.getByText("K").tagName).toBe("KBD");
});
