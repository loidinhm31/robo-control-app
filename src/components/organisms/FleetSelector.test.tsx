// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FleetStatus } from "../../shared/types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FleetSelector } from "./FleetSelector";

const fleetStatus: FleetStatus = {
  selected_entity: "rover-kiwi",
  fleet_roster: ["rover-kiwi", "rover-b"],
  timestamp: Date.now(),
};

describe("FleetSelector", () => {
  afterEach(cleanup);

  it("keeps rover selection independent from resource metrics", () => {
    render(
      <FleetSelector
        fleetStatus={fleetStatus}
        onSelectRover={() => undefined}
      />,
    );

    expect(screen.getByText("Selected rover:")).toBeTruthy();
    expect(screen.queryByText("FPS:")).toBeNull();
  });

  it("allows re-selecting the displayed rover when global fleet default differs", () => {
    const onSelectRover = vi.fn();
    render(
      <FleetSelector
        fleetStatus={fleetStatus}
        globalSelectedEntity="rover-b"
        onSelectRover={onSelectRover}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /rover-kiwi/ }));
    expect(onSelectRover).toHaveBeenCalledWith("rover-kiwi");
    expect(screen.getByText("(Fleet default: rover-b)")).toBeTruthy();
  });
});
