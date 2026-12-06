import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.hoisted(() => vi.fn());

vi.mock("../api/http", async () => {
  const actual =
    await vi.importActual<typeof import("../api/http")>("../api/http");

  return { ...actual, apiFetch };
});

import { ApiError } from "../api/http";
import { getAvailableClassrooms, getClassrooms } from "./classroomService";

// Administratoren und Lehrkräfte nutzen denselben Endpunkt.
// Das Backend entscheidet anhand des JWT, welche Klassen sichtbar sind.
describe("Klassen je nach Rolle laden", () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it("nutzt für alle Rollen /classroom/allClassrooms", async () => {
    apiFetch.mockResolvedValue([
      { id: 1, classroomName: "12BE13", room: null },
    ]);

    await getAvailableClassrooms();
    await getClassrooms();

    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(apiFetch).toHaveBeenNthCalledWith(1, "/classroom/allClassrooms");
    expect(apiFetch).toHaveBeenNthCalledWith(2, "/classroom/allClassrooms");
  });

  it("fragt nicht mehr /classroom/my ab (404 ohne Klassenlehrkraft-Klasse)", async () => {
    apiFetch.mockResolvedValue([]);

    await getClassrooms();

    expect(apiFetch).not.toHaveBeenCalledWith("/classroom/my");
  });

  it("gibt Fehler des Backends weiter", async () => {
    apiFetch.mockRejectedValue(new ApiError(500, "Fehler"));

    await expect(getAvailableClassrooms()).rejects.toBeInstanceOf(ApiError);
    await expect(getClassrooms()).rejects.toBeInstanceOf(ApiError);
  });
});
