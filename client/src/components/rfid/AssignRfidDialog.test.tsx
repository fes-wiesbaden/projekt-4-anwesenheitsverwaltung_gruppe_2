import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import { ApiError } from "../../api/http";

vi.mock("../../services/rfidService", () => ({
  assignRfid: vi.fn(),
  describeAssignError: (err: unknown) =>
    err instanceof ApiError && err.status === 409
      ? "Zuweisung fehlgeschlagen: Karte oder Schüler hat bereits eine andere Zuordnung."
      : "Zuweisung fehlgeschlagen.",
}));

import { assignRfid } from "../../services/rfidService";
import AssignRfidDialog from "./AssignRfidDialog";

const assignMock = vi.mocked(assignRfid);

const card = {
  id: "c1",
  chipId: "04a1b2c3",
  active: true,
  studentId: null,
};

const freeStudent = {
  id: "s1",
  displayName: "Max",
  username: "max",
  classroom: null,
  rfidChip: null,
};

const busyStudent = {
  id: "s2",
  displayName: "Lisa",
  username: "lisa",
  classroom: null,
  rfidChip: {
    id: "other",
    chipId: "ff00",
  },
};

beforeEach(() => {
  assignMock.mockReset();
  assignMock.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

function openSelect() {
  const combobox = screen.getByRole("combobox");
  fireEvent.mouseDown(combobox);
}

describe("AssignRfidDialog", () => {
  it("sendet die Zuweisung mit den korrekten UUIDs", async () => {
    const onAssigned = vi.fn();

    render(
      <AssignRfidDialog
        open
        card={card}
        students={[freeStudent, busyStudent]}
        onClose={() => {}}
        onAssigned={onAssigned}
      />,
    );

    expect(screen.getByText("04a1b2c3")).toBeTruthy();

    openSelect();

    expect(
      screen.getByText(/Lisa/).closest(".Mui-disabled"),
    ).toBeTruthy();
    expect(
      screen.getByText(/Max/).closest(".Mui-disabled"),
    ).toBeNull();

    fireEvent.click(screen.getByText(/Max/));

    fireEvent.click(
      screen.getByRole("button", { name: "Zuweisen" }),
    );

    expect(assignMock).toHaveBeenCalledWith("s1", "c1");

    await waitFor(() => {
      expect(onAssigned).toHaveBeenCalled();
    });
  });

  it("zeigt 409-Fehler", async () => {
    assignMock.mockRejectedValue(new ApiError(409, "x"));
    const onAssigned = vi.fn();

    render(
      <AssignRfidDialog
        open
        card={card}
        students={[freeStudent]}
        onClose={() => {}}
        onAssigned={onAssigned}
      />,
    );

    openSelect();
    fireEvent.click(screen.getByText(/Max/));

    fireEvent.click(
      screen.getByRole("button", { name: "Zuweisen" }),
    );

    await waitFor(() => {
      expect(
        screen.getByText((_, el) =>
          el?.children.length === 0 &&
          Boolean(el.textContent?.includes("bereits")),
        ),
      ).toBeTruthy();
    });

    expect(onAssigned).not.toHaveBeenCalled();
  });
});
