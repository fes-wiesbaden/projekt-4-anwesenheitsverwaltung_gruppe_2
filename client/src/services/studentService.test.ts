import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { apiFetch } from "../api/http";
import { getAllStudents } from "./studentService";

vi.mock("../api/http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/http")>();
  return { ...actual, apiFetch: vi.fn() };
});

const request = vi.mocked(apiFetch);

beforeEach(() => {
  request.mockReset();
});

describe("Schüler-Service", () => {
  it("lädt alle Schüler über /student/students", async () => {
    request.mockResolvedValue([]);
    await getAllStudents();
    expect(request).toHaveBeenCalledWith("/student/students");
  });
});
