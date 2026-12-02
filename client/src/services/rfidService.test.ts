import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  ApiError,
  apiFetch,
} from "../api/http";
import {
  assignRfid,
  describeAssignError,
  getRfidCards,
  getSetStatus,
  setCardActive,
  startSet,
  unassignRfid,
} from "./rfidService";

vi.mock("../api/http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/http")>();
  return { ...actual, apiFetch: vi.fn() };
});

const request = vi.mocked(apiFetch);

beforeEach(() => {
  request.mockReset();
});

describe("RFID-Service", () => {
  it("startet eine Registrierung ohne Request-Body", async () => {
    request.mockResolvedValue({
      requestId: "r1",
      status: "PENDING",
    });
    expect(await startSet()).toEqual({
      requestId: "r1",
      status: "PENDING",
    });
    expect(request).toHaveBeenCalledWith("/rfid/set", {
      method: "POST",
    });
  });

  it("fragt den Status mit dem requestId ab", async () => {
    request.mockResolvedValue({
      requestId: "r1",
      status: "SAVED",
    });
    await getSetStatus("r1");
    expect(request).toHaveBeenCalledWith(
      "/rfid/set/status/r1",
    );
  });

  it("lädt alle Karten von /rfid/getall", async () => {
    request.mockResolvedValue([]);
    await getRfidCards();
    expect(request).toHaveBeenCalledWith("/rfid/getall");
  });

  it("weist Karte und Schüler über rfid_Id zu", async () => {
    request.mockResolvedValue(undefined);
    await assignRfid("s1", "c1");
    expect(request).toHaveBeenCalledWith(
      "/rfid/assign-rfid",
      {
        method: "POST",
        body: JSON.stringify({
          studentId: "s1",
          rfid_Id: "c1",
        }),
      },
    );
  });

  it("hebt die Zuweisung über den studentId auf", async () => {
    request.mockResolvedValue(undefined);
    await unassignRfid("s1");
    expect(request).toHaveBeenCalledWith("/rfid/assign/s1", {
      method: "DELETE",
    });
  });

  it("schaltet Karten über den active-Query-Parameter um", async () => {
    request.mockResolvedValue({
      id: "c1",
      chipId: "04a1",
      active: false,
      studentId: null,
    });
    await setCardActive("c1", false);
    expect(request).toHaveBeenCalledWith(
      "/rfid/c1/active?active=false",
      { method: "PATCH" },
    );
  });
});

describe("describeAssignError", () => {
  it("erklärt 409 als inaktive Karte oder bestehende Zuordnung", () => {
    expect(
      describeAssignError(new ApiError(409, "x")),
    ).toContain("inaktiv");
    expect(
      describeAssignError(new ApiError(409, "x")),
    ).toContain("bereits");
  });

  it("erklärt 404 als nicht gefunden", () => {
    expect(
      describeAssignError(new ApiError(404, "x")),
    ).toContain("nicht gefunden");
  });

  it("gibt sonst eine generische Fehlermeldung", () => {
    expect(
      describeAssignError(new Error("boom")),
    ).toContain("fehlgeschlagen");
  });
});
