// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { DraggablePanel } from "./DraggablePanel";

afterEach(cleanup);

function TestPanel(): React.ReactElement {
  const [isVisible, setIsVisible] = useState(true);

  return (
    <DraggablePanel
      title="Test panel"
      isVisible={isVisible}
      onToggleVisible={() => setIsVisible((value) => !value)}
      collapsedContent={<span>Compact panel</span>}
    >
      <p>Panel content</p>
    </DraggablePanel>
  );
}

describe("DraggablePanel", () => {
  it("uses named native buttons to minimize and restore its content", () => {
    render(<TestPanel />);

    fireEvent.click(screen.getByRole("button", { name: "Minimize Test panel" }));

    const restoreButton = screen.getByRole("button", { name: "Restore Test panel" });
    expect(restoreButton.tagName).toBe("BUTTON");
    expect(screen.queryByText("Panel content")).toBeNull();

    fireEvent.click(restoreButton);
    expect(screen.getByText("Panel content")).toBeTruthy();
  });

  it("keeps a centered panel centered when dragging from its handle", () => {
    render(<TestPanel />);

    const title = screen.getByRole("heading", { name: "Test panel" });
    const panel = title.closest(".fixed") as HTMLElement;
    fireEvent.mouseDown(title, { clientX: 100, clientY: 100 });
    fireEvent.mouseMove(document, { clientX: 124, clientY: 100 });
    fireEvent.mouseUp(document);

    expect(panel.className).toContain("left-1/2");
    expect(Number.parseInt(panel.style.marginLeft, 10)).toBeGreaterThan(0);
  });

  it("keeps a draggable minimized launcher closed until it receives keyboard restore", () => {
    render(<TestPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Minimize Test panel" }));

    const restoreButton = screen.getByRole("button", { name: "Restore Test panel" });
    fireEvent.mouseDown(restoreButton, { clientX: 100, clientY: 100 });
    fireEvent.mouseMove(document, { clientX: 130, clientY: 100 });
    fireEvent.mouseUp(document);
    fireEvent.click(restoreButton, { detail: 1 });

    expect(screen.getByRole("button", { name: "Restore Test panel" })).toBeTruthy();

    fireEvent.click(restoreButton, { detail: 0 });
    expect(screen.getByText("Panel content")).toBeTruthy();
  });

  it("allows pointer restore after an earlier expanded-panel drag", () => {
    render(<TestPanel />);

    const title = screen.getByRole("heading", { name: "Test panel" });
    fireEvent.mouseDown(title, { clientX: 100, clientY: 100 });
    fireEvent.mouseMove(document, { clientX: 124, clientY: 100 });
    fireEvent.mouseUp(document);
    fireEvent.click(screen.getByRole("button", { name: "Minimize Test panel" }));

    const restoreButton = screen.getByRole("button", { name: "Restore Test panel" });
    fireEvent.mouseDown(restoreButton, { clientX: 100, clientY: 100 });
    fireEvent.mouseUp(document);
    fireEvent.click(restoreButton, { detail: 1 });

    expect(screen.getByText("Panel content")).toBeTruthy();
  });
});
