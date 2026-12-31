// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { CodeBlock } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders CodeBlock filename, language, line numbers and copies with status feedback", async () => {
  const user = userEvent.setup();
  const writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  renderWithUiKit(<CodeBlock code={"line 1\nline 2"} filename="demo.ts" language="ts" showLineNumbers />);
  expect(screen.getByText("demo.ts").textContent).toBe("demo.ts");
  expect(screen.getByText("ts").textContent).toBe("ts");
  expect(screen.getByText("1").textContent).toBe("1");
  expect(screen.getByText("2").textContent).toBe("2");
  await user.click(screen.getByRole("button", { name: "Copy code" }));
  expect(writeText).toHaveBeenCalledWith("line 1\nline 2");
  expect(screen.getByRole("status").textContent).toBe("Copied");
});

test("renders plain CodeBlock without frame or copy button by default", () => {
  renderWithUiKit(<CodeBlock code="const x = 1;" language="js" />);
  expect(document.querySelector('[data-slot="code-block-frame"]')).toBeNull();
  expect(screen.queryByRole("button", { name: "Copy code" })).toBeNull();
  const pre = document.querySelector('[data-slot="code-block"]');
  expect(pre?.getAttribute("data-language")).toBe("js");
  expect(pre?.textContent).toBe("const x = 1;");
});

test("lets a keyboard user focus the scroll area of plain and framed CodeBlock", () => {
  renderWithUiKit(
    <div>
      <CodeBlock code="const wide = 'simple';" language="ts" />
      <CodeBlock code="const wide = 'framed';" filename="wide.ts" language="ts" />
    </div>,
  );
  const blocks = document.querySelectorAll('[data-slot="code-block"]');
  expect(blocks).toHaveLength(2);
  for (const block of blocks) {
    if (!(block instanceof HTMLElement)) throw new Error("Expected HTMLElement code block");
    block.focus();
    expect(document.activeElement).toBe(block);
  }
});
