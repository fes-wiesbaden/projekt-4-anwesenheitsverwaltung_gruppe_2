import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Alert,
  Button,
  Chip,
  CircularProgress,
  TextField,
} from "@mui/material";

import {
  DataGrid,
  type GridColDef,
} from "@mui/x-data-grid";

import RefreshOutlinedIcon from "@mui/icons-material/RefreshOutlined";
import NfcOutlinedIcon from "@mui/icons-material/NfcOutlined";

import { ApiError } from "../api/http";
import {
  describeAssignError,
  getRfidCards,
  getSetStatus,
  setCardActive,
  startSet,
  unassignRfid,
  type ApiRfidCard,
} from "../services/rfidService";
import { getAllStudents } from "../services/studentService";
import type { ApiStudent } from "../types/api";

import AssignRfidDialog from "./rfid/AssignRfidDialog";

type EnrollmentPhase =
  | { kind: "idle" }
  | {
      kind: "pending";
      requestId: string;
      deadline: number;
    }
  | {
      kind: "done";
      outcome:
        | "SAVED"
        | "DUPLICATE"
        | "TIMEOUT"
        | "FAILED"
        | "INVALID";
    };

const POLL_INTERVAL_MS = 1500;
// The server times out enrollments after 60 s
// (SetRfidService). The client keeps polling a bit
// longer so a late SAVED is not reported as TIMEOUT.
const ENROLLMENT_TIMEOUT_MS = 62_000;

function RfidPage() {
  const [cards, setCards] = useState<ApiRfidCard[]>([]);
  const [students, setStudents] = useState<ApiStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch] = useState("");

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignCard, setAssignCard] =
    useState<ApiRfidCard | null>(null);
  const [busyId, setBusyId] = useState<string | null>(
    null,
  );

  const [phase, setPhase] = useState<EnrollmentPhase>({
    kind: "idle",
  });
  const [enrollError, setEnrollError] = useState<
    string | null
  >(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([getRfidCards(), getAllStudents()])
      .then(([cardData, studentData]) => {
        if (cancelled) return;

        setCards(cardData);
        setStudents(studentData);
      })
      .catch((err) => {
        if (cancelled) return;

        if (err instanceof ApiError && err.status === 401) {
          sessionStorage.removeItem("token");
          window.location.reload();
          return;
        }

        setCards([]);
        setError("RFID-Karten konnten nicht geladen werden.");
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const refresh = () => {
    setCards([]);
    setLoading(true);
    setError(null);
    setReloadKey((value) => value + 1);
  };

  const startEnrollment = () => {
    setEnrollError(null);

    startSet()
      .then((response) => {
        setPhase({
          kind: "pending",
          requestId: response.requestId,
          deadline:
            Date.now() + ENROLLMENT_TIMEOUT_MS,
        });
      })
      .catch((err) => {
        if (
          err instanceof ApiError &&
          err.status === 503
        ) {
          setEnrollError(
            "Der RFID-Leser konnte nicht erreicht werden. Bitte ESP32/MQTT prüfen.",
          );
          return;
        }

        setEnrollError(
          "Registrierung konnte nicht gestartet werden.",
        );
      });
  };

  const [, setTick] = useState(0);

  useEffect(() => {
    if (phase.kind !== "pending") return;

    let cancelled = false;

    const poll = () => {
      if (cancelled) return;

      // Re-render so the countdown updates every tick.
      setTick((value) => value + 1);

      if (Date.now() >= phase.deadline) {
        setPhase({ kind: "done", outcome: "TIMEOUT" });
        return;
      }

      getSetStatus(phase.requestId)
        .then((response) => {
          if (cancelled) return;
          if (response.status === "PENDING") return;

          setPhase({
            kind: "done",
            outcome:
              response.status === "SAVED" ||
              response.status === "DUPLICATE" ||
              response.status === "INVALID" ||
              response.status === "TIMEOUT"
                ? response.status
                : "FAILED",
          });
        })
        .catch((err) => {
          if (cancelled) return;

          if (
            err instanceof ApiError &&
            err.status === 404
          ) {
            setPhase({
              kind: "done",
              outcome: "TIMEOUT",
            });
          }
        });
    };

    const interval = setInterval(
      poll,
      POLL_INTERVAL_MS,
    );

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [phase]);

  useEffect(() => {
    // Refresh on every terminal outcome: a card saved
    // at the last second must not silently disappear
    // from the table after a TIMEOUT/FAILED message.
    if (phase.kind === "done") {
      refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const studentById = useMemo(() => {
    const map = new Map<string, ApiStudent>();

    for (const student of students) {
      map.set(student.id, student);
    }

    return map;
  }, [students]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();

    return cards
      .map((card) => {
        const student =
          card.studentId != null
            ? studentById.get(card.studentId)
            : undefined;

        return {
          id: card.id,
          chip: card.chipId,
          active: card.active,
          studentId: card.studentId,
          studentName:
            student?.displayName ?? "Nicht zugewiesen",
          studentClass:
            student?.classroom?.classroomName ?? "",
          card,
        };
      })
      .filter((row) =>
        `${row.chip} ${row.studentName} ${row.studentClass}`
          .toLowerCase()
          .includes(term),
      );
  }, [cards, studentById, search]);

  const runAction = async (
    card: ApiRfidCard,
    action: () => Promise<unknown>,
    successMessage: string,
  ) => {
    setBusyId(card.id);
    setNotice(null);
    setError(null);

    try {
      await action();
      setNotice(successMessage);
      refresh();
    } catch (err) {
      setError(describeAssignError(err));
    } finally {
      setBusyId(null);
    }
  };

  const pendingSeconds =
    phase.kind === "pending"
      ? Math.max(
          0,
          Math.ceil(
            (phase.deadline - Date.now()) / 1000,
          ),
        )
      : 0;

  const columns: GridColDef[] = [
    {
      field: "nr",
      headerName: "#",
      width: 60,
      sortable: false,
    },
    {
      field: "chip",
      headerName: "Chip-ID",
      flex: 1,
      minWidth: 180,
      renderCell: ({ row }) => (
        <span className="rfid-chip-id">
          {row.chip}
        </span>
      ),
    },
    {
      field: "active",
      headerName: "Status",
      width: 130,
      renderCell: ({ row }) => (
        <Chip
          size="small"
          variant="outlined"
          label={
            row.active ? "Aktiv" : "Inaktiv"
          }
          color={row.active ? "success" : "error"}
        />
      ),
    },
    {
      field: "studentName",
      headerName: "Zugewiesener Schüler",
      flex: 1,
      minWidth: 200,
      renderCell: ({ row }) =>
        row.studentId == null ? (
          <span style={{ color: "#667085" }}>
            Nicht zugewiesen
          </span>
        ) : (
          `${row.studentName}${
            row.studentClass ? ` (${row.studentClass})` : ""
          }`
        ),
    },
    {
      field: "actions",
      headerName: "Aktionen",
      width: 340,
      sortable: false,
      renderCell: ({ row }) => (
        <div
          style={{
            display: "flex",
            gap: 8,
          }}
        >
          <Button
            size="small"
            variant="outlined"
            disabled={busyId !== null}
            onClick={() => {
              setAssignCard(row.card);
              setAssignOpen(true);
            }}
          >
            Zuweisen
          </Button>

          {row.studentId != null && (
            <Button
              size="small"
              variant="outlined"
              disabled={busyId !== null}
              onClick={() =>
                void runAction(
                  row.card,
                  () =>
                    unassignRfid(row.studentId),
                  "Zuweisung aufgehoben.",
                )
              }
            >
              Aufheben
            </Button>
          )}

          <Button
            size="small"
            variant="outlined"
            disabled={busyId !== null}
            onClick={() =>
              void runAction(
                row.card,
                () =>
                  setCardActive(
                    row.id,
                    !row.active,
                  ),
                row.active
                  ? "Karte inaktiviert."
                  : "Karte aktiviert.",
              )
            }
          >
            {row.active
              ? "Deaktivieren"
              : "Aktivieren"}
          </Button>
        </div>
      ),
    },
  ];

  const insertRowsWithNumber = (
    list: typeof rows,
  ) => list.map((row, index) => ({ ...row, nr: index + 1 }));

  return (
    <section className="attendance-page page-scroll">
      <div className="page-heading">
        <div>
          <h1>RFID-Karten</h1>
          <p>
            Karten über den RFID-Leser registrieren und
            Schülern zuweisen.
          </p>
        </div>
      </div>

      <div className="rfid-enroll-card">
        <div className="rfid-enroll-header">
          <NfcOutlinedIcon color="primary" />
          <div>
            <h2>Karte registrieren</h2>
            <p>
              Starten Sie die Registrierung und halten Sie
              die Karte an den RFID-Leser (ESP32).
            </p>
          </div>
        </div>

        {enrollError && (
          <Alert
            severity="error"
            sx={{ mb: 2 }}
            onClose={() => setEnrollError(null)}
          >
            {enrollError}
          </Alert>
        )}

        {phase.kind === "idle" && (
          <Button
            variant="contained"
            onClick={startEnrollment}
            disabled={loading}
          >
            Karte registrieren
          </Button>
        )}

        {phase.kind === "pending" && (
          <div className="rfid-enroll-pending">
            <CircularProgress size={20} />
            <span>Bitte Karte an den Leser halten</span>
            <span>
              verbleibende Zeit: {pendingSeconds} s
            </span>
          </div>
        )}

        {phase.kind === "done" && (
          <>
            {phase.outcome === "SAVED" && (
              <Alert severity="success" sx={{ mb: 2 }}>
                Karte wurde erfolgreich gespeichert.
              </Alert>
            )}
            {phase.outcome === "DUPLICATE" && (
              <Alert severity="warning" sx={{ mb: 2 }}>
                Diese Karte ist bereits registriert.
              </Alert>
            )}
            {phase.outcome === "TIMEOUT" && (
              <Alert severity="error" sx={{ mb: 2 }}>
                Zeitüberschreitung: Der Leser hat keine
                Karte erhalten.
              </Alert>
            )}
            {(phase.outcome === "FAILED" ||
              phase.outcome === "INVALID") && (
              <Alert severity="error" sx={{ mb: 2 }}>
                Registrierung fehlgeschlagen.
              </Alert>
            )}

            <Button
              variant="outlined"
              onClick={() => {
                setPhase({ kind: "idle" });
                setEnrollError(null);
              }}
            >
              Schließen
            </Button>
          </>
        )}
      </div>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {notice && (
        <Alert
          severity="success"
          sx={{ mb: 2 }}
          onClose={() => setNotice(null)}
        >
          {notice}
        </Alert>
      )}

      <div className="table-card">
        <div className="attendance-table-header">
          <div>
            <h2>Registrierte Karten</h2>
            <p>
              {rows.length} von {cards.length} Karten
              angezeigt
            </p>
          </div>

          <div className="table-controls">
            <TextField
              size="small"
              placeholder="Karten suchen…"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />

            <Button
              variant="outlined"
              startIcon={<RefreshOutlinedIcon />}
              onClick={refresh}
              disabled={loading}
            >
              Aktualisieren
            </Button>
          </div>
        </div>

        <div style={{ height: 440, width: "100%" }}>
          <DataGrid
            rows={insertRowsWithNumber(rows)}
            columns={columns}
            loading={loading}
            disableRowSelectionOnClick
            pageSizeOptions={[10, 25]}
            initialState={{
              pagination: {
                paginationModel: {
                  page: 0,
                  pageSize: 10,
                },
              },
            }}
            localeText={{
              noRowsLabel: "Keine Karten registriert",
              paginationRowsPerPage: "Zeilen pro Seite:",
            }}
            sx={{ border: 0 }}
          />
        </div>
      </div>

      <AssignRfidDialog
        open={assignOpen}
        card={assignCard}
        students={students}
        onClose={() => {
          setAssignOpen(false);
          setAssignCard(null);
        }}
        onAssigned={(message) => {
          setAssignOpen(false);
          setAssignCard(null);
          setNotice(message);
          refresh();
        }}
      />
    </section>
  );
}

export default RfidPage;
