import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";

import { ApiError } from "../api/http";

vi.mock("../services/rfidService", () => ({
  startSet: vi.fn(),
  getSetStatus: vi.fn(),
  getRfidCards: vi.fn(),
}));

vi.mock("../services/studentService", () => ({
  getAllStudents: vi.fn(),
}));

import {
  getRfidCards,
  getSetStatus,
  startSet,
} from "../services/rfidService";
import { getAllStudents } from "../services/studentService";
import RfidPage from "./RfidPage";

const startMock = vi.mocked(startSet);
const statusMock = vi.mocked(getSetStatus);
const cardsMock = vi.mocked(getRfidCards);
const studentsMock = vi.mocked(getAllStudents);

const sampleCards = [
  {
    id: "c1",
    chipId: "04a1b2c3",
    active: true,
    studentId: "s1",
  },
];

const sampleStudents = [
  {
    id: "s1",
    displayName: "Max Mustermann",
    username: "max",
    classroom: {
      id: 1,
      classroomName: "10a",
    },
    rfidChip: {
      id: "c1",
      chipId: "04a1b2c3",
    },
  },
];

beforeEach(() => {
  startMock.mockReset();
  statusMock.mockReset();
  cardsMock.mockReset();
  studentsMock.mockReset();
  cardsMock.mockResolvedValue(sampleCards);
  studentsMock.mockResolvedValue(sampleStudents);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function renderLoadedPage() {
  const view = render(<RfidPage />);
  await screen.findByText("04a1b2c3", undefined, {
    timeout: 3000,
  });
  return view;
}

describe("RfidPage", () => {
  it("listet registrierte Karten mit Schülername", async () => {
    await renderLoadedPage();

    expect(
      screen.getByText("Max Mustermann (10a)"),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Karte registrieren",
      }),
    ).toBeTruthy();
  });

  it("führt die Registrierung bis SAVED durch und lädt die Liste neu", async () => {
    startMock.mockResolvedValue({
      requestId: "r1",
      status: "PENDING",
    });
    statusMock
      .mockResolvedValueOnce({
        requestId: "r1",
        status: "PENDING",
      })
      .mockResolvedValue({
        requestId: "r1",
        status: "SAVED",
      });
    const cardsBefore = cardsMock.mock.calls.length;

    const view = await renderLoadedPage();
    vi.useFakeTimers();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Karte registrieren",
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(
      screen.getByText("Bitte Karte an den Leser halten"),
    ).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    expect(
      screen.getByText("Karte wurde erfolgreich gespeichert."),
    ).toBeTruthy();
    expect(cardsMock.mock.calls.length).toBeGreaterThan(
      cardsBefore,
    );

    act(() => {
      view.unmount();
    });
  });

  it("stoppt bei TIMEOUT und bietet erneut an", async () => {
    startMock.mockResolvedValue({
      requestId: "r1",
      status: "PENDING",
    });
    statusMock.mockResolvedValue({
      requestId: "r1",
      status: "TIMEOUT",
    });

    const view = await renderLoadedPage();
    vi.useFakeTimers();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Karte registrieren",
      }),
    );

    // Flush startSet so the polling interval starts at t=0.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    expect(screen.getByText(/Zeitüberschreitung/)).toBeTruthy();

    const callsAfterTimeout = statusMock.mock.calls.length;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    expect(statusMock.mock.calls.length).toBe(
      callsAfterTimeout,
    );
    expect(
      screen.getByRole("button", { name: "Schließen" }),
    ).toBeTruthy();

    act(() => {
      view.unmount();
    });
  });

  it("behandelt 404 als abgelaufen", async () => {
    startMock.mockResolvedValue({
      requestId: "r1",
      status: "PENDING",
    });
    statusMock.mockRejectedValue(new ApiError(404, "x"));

    const view = await renderLoadedPage();
    vi.useFakeTimers();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Karte registrieren",
      }),
    );

    // Flush startSet so the polling interval starts at t=0.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    expect(screen.getByText(/Zeitüberschreitung/)).toBeTruthy();

    const callsAfter404 = statusMock.mock.calls.length;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    expect(statusMock.mock.calls.length).toBe(callsAfter404);

    act(() => {
      view.unmount();
    });
  });

  it("bleibt bei 503 im Leerzustand", async () => {
    startMock.mockRejectedValue(new ApiError(503, "x"));

    const view = await renderLoadedPage();
    vi.useFakeTimers();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Karte registrieren",
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(
      screen.getByText(
        /Der RFID-Leser konnte nicht erreicht werden/,
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText("Bitte Karte an den Leser halten"),
    ).toBeNull();
    expect(statusMock).not.toHaveBeenCalled();

    act(() => {
      view.unmount();
    });
  });

  it("räumt auf beim Verlassen", async () => {
    startMock.mockResolvedValue({
      requestId: "r1",
      status: "PENDING",
    });
    statusMock.mockResolvedValue({
      requestId: "r1",
      status: "PENDING",
    });

    const view = await renderLoadedPage();
    vi.useFakeTimers();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Karte registrieren",
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(
      screen.getByText("Bitte Karte an den Leser halten"),
    ).toBeTruthy();

    act(() => {
      view.unmount();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
  });
});
