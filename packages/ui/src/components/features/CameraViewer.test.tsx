// @vitest-environment happy-dom

import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Socket } from "socket.io-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  commandAckFixture,
  recordingStatusFixture,
} from "@robo-fleet/shared/types/recording-fixtures";
import type { RecordingStatusSnapshot } from "@robo-fleet/shared/types";
import { CameraViewer as CameraViewerBase } from "./CameraViewer";

const CameraViewer: React.FC<React.ComponentProps<typeof CameraViewerBase>> = (props) => (
  <CameraViewerBase {...props} isAuthenticated={props.isAuthenticated ?? true} />
);

type Listener = (payload: unknown) => void;

function socketFixture() {
  const listeners = new Map<string, Set<Listener>>();
  const emit = vi.fn();
  const socket = {
    emit,
    on: vi.fn((event: string, listener: Listener) => {
      const eventListeners = listeners.get(event) ?? new Set<Listener>();
      eventListeners.add(listener);
      listeners.set(event, eventListeners);
      return socket;
    }),
    off: vi.fn((event: string, listener: Listener) => {
      listeners.get(event)?.delete(listener);
      return socket;
    }),
  } as unknown as Socket;
  return {
    socket,
    emit,
    receive(event: string, payload: unknown) {
      for (const listener of listeners.get(event) ?? []) listener(payload);
    },
  };
}

function status(
  camera: boolean,
  privacyHardOff = false,
  revision = recordingStatusFixture.desired_revision,
  actualCamera = camera,
): RecordingStatusSnapshot {
  return {
    ...recordingStatusFixture,
    entity_id: "rover-a",
    desired: {
      ...recordingStatusFixture.desired,
      privacy_hard_off: privacyHardOff,
      resources: {
        ...recordingStatusFixture.desired.resources,
        camera,
        jpeg_publish: camera,
      },
    },
    actual: recordingStatusFixture.actual ? {
      ...recordingStatusFixture.actual,
      applied_revision: revision,
      resources: {
        ...recordingStatusFixture.actual.resources,
        camera: actualCamera,
        jpeg_publish: actualCamera,
      },
    } : null,
    camera_actual: recordingStatusFixture.camera_actual ? {
      ...recordingStatusFixture.camera_actual,
      applied_revision: revision,
      resources: {
        ...recordingStatusFixture.camera_actual.resources,
        camera: actualCamera,
        jpeg_publish: actualCamera,
      },
    } : null,
    desired_revision: revision,
  };
}

function audioStatus(
  microphone: boolean,
  privacyHardOff = false,
  revision = recordingStatusFixture.desired_revision,
  actualMicrophone = microphone,
): RecordingStatusSnapshot {
  const base = status(false, privacyHardOff, revision);
  return {
    ...base,
    desired: {
      ...base.desired,
      resources: {
        ...base.desired.resources,
        microphone,
      },
    },
    actual: base.actual ? {
      ...base.actual,
      resources: {
        ...base.actual.resources,
        camera: false,
        jpeg_publish: false,
        microphone: actualMicrophone,
      },
    } : null,
    audio_actual: base.audio_actual ? {
      ...base.audio_actual,
      applied_revision: revision,
      resources: {
        ...base.audio_actual.resources,
        microphone: actualMicrophone,
      },
    } : null,
  };
}

afterEach(cleanup);

describe("CameraViewer scheduler-owned camera power", () => {
  it("starts a browser view demand when Camera Feed opens", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer
        isConnected
        isAuthenticated
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );

    expect(fixture.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });
  });

  it("starts the server-selected rover before the client roster snapshot arrives", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer
        isConnected
        isAuthenticated
        socket={fixture.socket}
        selectedEntityId={null}
      />,
    );

    expect(fixture.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });
  });

  it("starts a view request while the valid socket session is being restored", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer
        isConnected
        isAuthenticated={false}
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );

    expect(fixture.emit).toHaveBeenCalledWith("stream_control", {
      command: "start",
      video_enabled: true,
      target_fps: 15,
    });
  });

  it("restarts the browser view demand after a socket reconnect", () => {
    const fixture = socketFixture();
    const { rerender } = render(
      <CameraViewer
        isConnected
        isAuthenticated
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );

    rerender(
      <CameraViewer
        isConnected={false}
        isAuthenticated
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );
    rerender(
      <CameraViewer
        isConnected
        isAuthenticated
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );

    expect(fixture.emit.mock.calls.filter(([event, payload]) =>
      event === "stream_control" &&
      (payload as { command?: string }).command === "start",
    )).toHaveLength(2);
  });

  it("restarts the browser view demand when the selected rover changes", () => {
    const fixture = socketFixture();
    const { rerender } = render(
      <CameraViewer
        isConnected
        isAuthenticated
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );

    rerender(
      <CameraViewer
        isConnected
        isAuthenticated
        socket={fixture.socket}
        selectedEntityId="rover-b"
      />,
    );

    expect(fixture.emit.mock.calls.filter(([event, payload]) =>
      event === "stream_control" &&
      (payload as { command?: string }).command === "start",
    )).toHaveLength(2);
  });

  it("emits a reason-free temporary camera override instead of legacy camera_control", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer
        isConnected
        isAuthenticated
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );
    act(() => fixture.receive("recording_status", status(false)));

    fireEvent.click(screen.getByTestId("camera-power-toggle"));

    expect(fixture.emit).toHaveBeenCalledWith("recording_command", {
      command: {
        kind: "set_camera_override",
        entity_id: "rover-a",
        enabled: true,
        requested_by: "authenticated-user",
      },
    });
    expect(fixture.emit).not.toHaveBeenCalledWith(
      "camera_control",
      expect.anything(),
    );
    expect(screen.getByTestId("camera-power-toggle").getAttribute("aria-busy")).toBe(
      "true",
    );
  });

  it("waits for authoritative status and clears pending after acceptance", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer
        isConnected
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );
    act(() => fixture.receive("recording_status", status(false)));
    fireEvent.click(screen.getByTestId("camera-power-toggle"));
    act(() => fixture.receive("recording_status", status(true)));

    const button = screen.getByTestId("camera-power-toggle");
    expect(button.getAttribute("aria-busy")).toBe("false");
    expect(button.getAttribute("aria-label")).toBe("Temporarily turn camera off");
  });

  it("does not allow a recording override before authentication", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer
        isConnected
        isAuthenticated={false}
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );

    const button = screen.getByTestId("camera-power-toggle");
    fireEvent.click(button);

    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("title")).toBe("Sign in to control recording");
    expect(fixture.emit).not.toHaveBeenCalledWith("recording_command", expect.anything());
  });

  it("does not report camera success until rover actual state converges", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer isConnected socket={fixture.socket} selectedEntityId="rover-a" />,
    );
    act(() => fixture.receive("recording_status", status(false, false, 3)));
    fireEvent.click(screen.getByTestId("camera-power-toggle"));

    act(() => fixture.receive("recording_status", status(true, false, 4, false)));
    expect(screen.getByTestId("camera-power-toggle").getAttribute("aria-busy")).toBe("true");

    act(() => fixture.receive("recording_status", status(true, false, 4, true)));
    expect(screen.getByTestId("camera-power-toggle").getAttribute("aria-busy")).toBe("false");
  });

  it("converges from privacy hard-OFF when the accepted command releases it", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer
        isConnected
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );
    act(() => fixture.receive("recording_status", status(false, true)));
    fireEvent.click(screen.getByTestId("camera-power-toggle"));
    act(() => fixture.receive("recording_command_status", {
      ...commandAckFixture,
      status: status(true, false),
    }));

    const button = screen.getByTestId("camera-power-toggle");
    expect(button.getAttribute("aria-busy")).toBe("false");
    expect(button.getAttribute("aria-label")).toBe("Temporarily turn camera off");
  });

  it("releases the control and shows the scheduler rejection", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer
        isConnected
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );
    act(() => fixture.receive("recording_status", status(false)));
    fireEvent.click(screen.getByTestId("camera-power-toggle"));
    act(() => fixture.receive("recording_command_status", {
      result: "rejected",
      entity_id: "rover-a",
      reason: "override denied",
    }));

    const button = screen.getByTestId("camera-power-toggle");
    expect(button.getAttribute("aria-busy")).toBe("false");
    expect(button.getAttribute("title")).toBe("override denied");

    act(() => fixture.receive("recording_status", status(false)));
    expect(button.getAttribute("title")).toBe("override denied");
  });

  it("ignores stale status while waiting for the override target", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer
        isConnected
        socket={fixture.socket}
        selectedEntityId="rover-a"
      />,
    );
    act(() => fixture.receive("recording_status", status(false, false, 5)));
    fireEvent.click(screen.getByTestId("camera-power-toggle"));
    act(() => fixture.receive("recording_status", status(true, false, 4)));

    const button = screen.getByTestId("camera-power-toggle");
    expect(button.getAttribute("aria-busy")).toBe("true");

    act(() => fixture.receive("recording_status", status(true, false, 6)));
    expect(button.getAttribute("aria-busy")).toBe("false");
  });

  it("releases the control when the scheduler does not confirm", () => {
    vi.useFakeTimers();
    try {
      const fixture = socketFixture();
      render(
        <CameraViewer
          isConnected
          socket={fixture.socket}
          selectedEntityId="rover-a"
        />,
      );
      act(() => fixture.receive("recording_status", status(false)));
      fireEvent.click(screen.getByTestId("camera-power-toggle"));
      act(() => vi.advanceTimersByTime(15_000));

      const button = screen.getByTestId("camera-power-toggle");
      expect(button.getAttribute("aria-busy")).toBe("false");
      expect(button.getAttribute("title")).toContain("did not confirm");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("CameraViewer legacy camera power", () => {
  it("stops the active stream before stopping the camera", () => {
    const fixture = socketFixture();
    render(<CameraViewer isConnected socket={fixture.socket} />);

    fireEvent.click(screen.getByTestId("camera-stream-toggle"));
    fireEvent.click(screen.getByTestId("camera-power-toggle"));

    expect(fixture.emit.mock.calls.slice(-2)).toEqual([
      ["stream_control", { command: "stop", video_enabled: false, target_fps: 15 }],
      ["camera_control", { command: "stop" }],
    ]);
  });
});

describe("CameraViewer scheduler-owned audio power", () => {
  it("keeps camera and audio actual ON regardless of report order", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer isConnected socket={fixture.socket} selectedEntityId="rover-a" />,
    );
    const cameraAndAudioOn = audioStatus(true, false, 4, true);
    act(() => fixture.receive("recording_status", {
      ...cameraAndAudioOn,
      desired: {
        ...cameraAndAudioOn.desired,
        resources: {
          ...cameraAndAudioOn.desired.resources,
          camera: true,
          jpeg_publish: true,
        },
      },
      camera_actual: status(true, false, 4, true).camera_actual,
      actual: cameraAndAudioOn.audio_actual,
    }));

    expect(screen.getByTestId("camera-power-toggle").getAttribute("title"))
      .toContain("hardware: on");
    expect(screen.getByTestId("audio-power-toggle").getAttribute("title"))
      .toContain("hardware: on");

    act(() => fixture.receive("recording_status", {
      ...cameraAndAudioOn,
      desired: {
        ...cameraAndAudioOn.desired,
        resources: {
          ...cameraAndAudioOn.desired.resources,
          camera: true,
          jpeg_publish: true,
        },
      },
      camera_actual: status(true, false, 4, true).camera_actual,
      actual: status(true, false, 4, true).camera_actual,
    }));

    expect(screen.getByTestId("camera-power-toggle").getAttribute("title"))
      .toContain("hardware: on");
    expect(screen.getByTestId("audio-power-toggle").getAttribute("title"))
      .toContain("hardware: on");
  });

  it("emits a reason-free audio override instead of legacy audio_control", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer isConnected socket={fixture.socket} selectedEntityId="rover-a" />,
    );
    act(() => fixture.receive("recording_status", audioStatus(false)));

    fireEvent.click(screen.getByTestId("audio-power-toggle"));

    expect(fixture.emit).toHaveBeenCalledWith("recording_command", {
      command: {
        kind: "set_audio_override",
        entity_id: "rover-a",
        enabled: true,
        requested_by: "authenticated-user",
      },
    });
    expect(fixture.emit).not.toHaveBeenCalledWith("audio_control", expect.anything());
    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-busy")).toBe("true");
  });

  it("clears pending after authoritative audio acceptance", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer isConnected socket={fixture.socket} selectedEntityId="rover-a" />,
    );
    act(() => fixture.receive("recording_status", audioStatus(false)));
    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    act(() => fixture.receive("recording_status", audioStatus(true, false, 4)));

    const button = screen.getByTestId("audio-power-toggle");
    expect(button.getAttribute("aria-busy")).toBe("false");
    expect(button.getAttribute("aria-label")).toBe("Temporarily turn audio off");
  });

  it("does not report audio success until rover actual state converges", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer isConnected socket={fixture.socket} selectedEntityId="rover-a" />,
    );
    act(() => fixture.receive("recording_status", audioStatus(false, false, 3)));
    fireEvent.click(screen.getByTestId("audio-power-toggle"));

    act(() => fixture.receive("recording_status", audioStatus(true, false, 4, false)));
    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-busy")).toBe("true");

    act(() => fixture.receive("recording_status", audioStatus(true, false, 4, true)));
    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-busy")).toBe("false");
  });

  it("converges from privacy hard-OFF when audio ON releases it", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer isConnected socket={fixture.socket} selectedEntityId="rover-a" />,
    );
    act(() => fixture.receive("recording_status", audioStatus(false, true)));
    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    act(() => fixture.receive("recording_command_status", {
      ...commandAckFixture,
      status: audioStatus(true, false, 4),
    }));

    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-busy")).toBe("false");
  });

  it("releases audio control and exposes scheduler rejection", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer isConnected socket={fixture.socket} selectedEntityId="rover-a" />,
    );
    act(() => fixture.receive("recording_status", audioStatus(false)));
    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    act(() => fixture.receive("recording_command_status", {
      result: "rejected",
      entity_id: "rover-a",
      reason: "audio override denied",
    }));

    const button = screen.getByTestId("audio-power-toggle");
    expect(button.getAttribute("aria-busy")).toBe("false");
    expect(button.getAttribute("title")).toBe("audio override denied");
  });

  it("ignores stale status while waiting for the audio target", () => {
    const fixture = socketFixture();
    render(
      <CameraViewer isConnected socket={fixture.socket} selectedEntityId="rover-a" />,
    );
    act(() => fixture.receive("recording_status", audioStatus(false, false, 5)));
    fireEvent.click(screen.getByTestId("audio-power-toggle"));
    act(() => fixture.receive("recording_status", audioStatus(true, false, 4)));
    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-busy")).toBe("true");

    act(() => fixture.receive("recording_status", audioStatus(true, false, 6)));
    expect(screen.getByTestId("audio-power-toggle").getAttribute("aria-busy")).toBe("false");
  });

  it("releases audio control when scheduler confirmation times out", () => {
    vi.useFakeTimers();
    try {
      const fixture = socketFixture();
      render(
        <CameraViewer isConnected socket={fixture.socket} selectedEntityId="rover-a" />,
      );
      act(() => fixture.receive("recording_status", audioStatus(false)));
      fireEvent.click(screen.getByTestId("audio-power-toggle"));
      act(() => vi.advanceTimersByTime(15_000));

      const button = screen.getByTestId("audio-power-toggle");
      expect(button.getAttribute("aria-busy")).toBe("false");
      expect(button.getAttribute("title")).toContain("did not confirm");
    } finally {
      vi.useRealTimers();
    }
  });
});
