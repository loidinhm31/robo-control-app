// @vitest-environment happy-dom

import { render, screen } from "@testing-library/react";
import type { FleetStatus } from "../../shared/types";
import { describe, expect, it } from "vitest";
import { FleetSelector } from "./FleetSelector";

const fleetStatus: FleetStatus = {
  selected_entity: "rover-kiwi",
  fleet_roster: ["rover-kiwi"],
  timestamp: Date.now(),
};

describe("FleetSelector", () => {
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
});
