// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup, render } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Button } from "../index.ts";

afterEach(cleanup);

test("supports keyboard activation and semantic button attributes through root export", async () => {
  let clicks = 0;
  const user = userEvent.setup();
  render(<Button onClick={() => (clicks += 1)}>Save deck</Button>);
  const button = screen.getByRole("button", { name: "Save deck" });
  expect(button.getAttribute("data-slot")).toBe("button");
  button.focus();
  await user.keyboard("{Enter}");
  expect(clicks).toBe(1);
});
