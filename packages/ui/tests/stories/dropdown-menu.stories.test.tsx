// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("keeps the slide picker open and reports the chosen slide", async () => {
  const user = userEvent.setup();
  const chosen: string[] = [];
  renderWithUiKit(
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline">Go to slide</Button>} />
      <DropdownMenuContent>
        <DropdownMenuRadioGroup defaultValue="1" onValueChange={(slide) => chosen.push(slide)}>
          <DropdownMenuRadioItem value="1">Slide 1</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="2">Slide 2</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  await user.click(screen.getByRole("button", { name: "Go to slide" }));
  // jsdom cannot show a popover, so it reports the open menu as hidden.
  const second = await screen.findByRole("menuitemradio", { name: "Slide 2", hidden: true });
  await user.click(second);
  expect(chosen).toEqual(["2"]);
  expect(second.getAttribute("aria-checked")).toBe("true");
  expect(second.isConnected).toBe(true);
});
