// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "../../index.ts";

afterEach(cleanup);

test("renders composable Card parts with compact size attribute", () => {
  render(
    <Card size="sm">
      <CardHeader>
        <CardTitle>Deck</CardTitle>
        <CardDescription>Q4</CardDescription>
        <CardAction>Edit</CardAction>
      </CardHeader>
      <CardContent>Body</CardContent>
      <CardFooter>Footer</CardFooter>
    </Card>,
  );
  expect(document.querySelector('[data-slot="card"]')?.getAttribute("data-size")).toBe("sm");
  expect(screen.getByText("Deck").getAttribute("data-slot")).toBe("card-title");
  expect(screen.getByText("Q4").getAttribute("data-slot")).toBe("card-description");
  expect(screen.getByText("Edit").getAttribute("data-slot")).toBe("card-action");
  expect(screen.getByText("Body").getAttribute("data-slot")).toBe("card-content");
  expect(screen.getByText("Footer").getAttribute("data-slot")).toBe("card-footer");
});

test("defaults Card size attribute to default", () => {
  render(<Card>Summary</Card>);
  const card = document.querySelector('[data-slot="card"]');
  expect(card?.getAttribute("data-size")).toBe("default");
  expect(card?.className).toContain("p-4");
});
