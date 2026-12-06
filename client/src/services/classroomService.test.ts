import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { apiFetch } from "../api/http";
import {
  getAvailableClassrooms,
  getClassrooms,
  getTimetable,
  normalizeClassroom,
} from "./classroomService";

vi.mock("../api/http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/http")>();
  return { ...actual, apiFetch: vi.fn() };
});

const request = vi.mocked(apiFetch);

beforeEach(() => {
  request.mockReset();
});

describe("classroomService", () => {
  it("lädt die sichtbaren Klassen als Objekte von /classroom/allClassrooms", async () => {
    const classrooms = [
      { id: 1, classroomName: "10A", room: null },
    ];
    request.mockResolvedValue(classrooms);

    await expect(getAvailableClassrooms()).resolves.toEqual(
      classrooms,
    );
    expect(request).toHaveBeenCalledWith(
      "/classroom/allClassrooms",
    );
  });

  it("lädt den Stundenplan über die Klassen-ID", async () => {
    request.mockResolvedValue([]);
    await getTimetable(1);
    expect(request).toHaveBeenCalledWith(
      "/classroom/1/timetable",
    );
  });

  it("getClassrooms liest Classroom-Objekte und alte String-Antworten", async () => {
    request.mockResolvedValue([
      { id: 1, classroomName: "10A", room: { id: 3 } },
      "10B",
    ]);

    expect(await getClassrooms()).toEqual([
      { id: 1, classroomName: "10A" },
      { id: null, classroomName: "10B" },
    ]);
    expect(request).toHaveBeenCalledWith(
      "/classroom/allClassrooms",
    );
  });

  it("ignoriert ungültige Einträge", () => {
    expect(normalizeClassroom("")).toBeNull();
    expect(normalizeClassroom({ id: 5 })).toBeNull();
  });

  it("liest den Raum, wenn das Backend ihn mitliefert", () => {
    expect(
      normalizeClassroom({
        id: 1,
        classroomName: "10A",
        room: { roomName: "Klassenraum 101", roomNumber: "R101" },
      }),
    ).toEqual({
      id: 1,
      classroomName: "10A",
      roomLabel: "Klassenraum 101 (R101)",
    });

    expect(
      normalizeClassroom({
        id: 2,
        classroomName: "10B",
        room: { roomName: "Labor", roomNumber: null },
      })?.roomLabel,
    ).toBe("Labor");
  });
});
