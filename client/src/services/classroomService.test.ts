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
  getTimetable,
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
});
