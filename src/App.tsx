import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, LogOut, RefreshCw, X } from 'lucide-react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { GradebookView } from './components/GradebookView';
import { QrScannerWorkspace } from './components/QrScannerWorkspace';
import { SheetsSetupPanel } from './components/SheetsSetupPanel';
import { StudentCardsView } from './components/StudentCardsView';
import { getAccessToken, googleSignIn, initAuth, logout } from './services/auth';
import {
  appendAttendanceRows,
  appendStudentsAndGrades,
  createAttendanceSpreadsheet,
  deleteSheetRow,
  extractSpreadsheetId,
  getSpreadsheetMetadata,
  initializeStandardTabsOnExistingSheet,
  listAppSpreadsheets,
  loadSpreadsheetData,
  STARTER_INFORMATICS_STUDENTS,
  updateGradeRows,
  WorkspaceApiError,
} from './services/googleSheets';
import {
  ActiveTab,
  AttendanceLog,
  ConfirmDialogState,
  ConnectedSpreadsheet,
  GradeRecord,
  GradeWeights,
  PendingScanItem,
  SheetTabNames,
  SpreadsheetSummary,
  Student,
} from './types';

const LAST_SHEET_STORAGE_KEY = 'siascan_last_spreadsheet_id';

const DEFAULT_WEIGHTS: GradeWeights = {
  kehadiran: 15,
  keaktifan: 15,
  tugas: 30,
  uts: 20,
  uas: 20,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('scanner');
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [connectedSheet, setConnectedSheet] = useState<ConnectedSpreadsheet | null>(null);
  const [availableSheets, setAvailableSheets] = useState<SpreadsheetSummary[]>([]);
  const [isLoadingSheets, setIsLoadingSheets] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const [students, setStudents] = useState<Student[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLog[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [weights, setWeights] = useState<GradeWeights>(DEFAULT_WEIGHTS);
  const [pendingQueue, setPendingQueue] = useState<PendingScanItem[]>([]);

  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [sheetsError, setSheetsError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof WorkspaceApiError && err.status === 401) {
        setNeedsAuth(true);
        const msg = 'Sesi Google Anda telah berakhir. Silakan klik Sign in with Google kembali.';
        setSheetsError(msg);
        showToast('error', msg);
        return;
      }
      if (err instanceof WorkspaceApiError && err.status === 403) {
        const msg = `Izin Google Sheets/Drive belum diberikan atau API belum aktif (${err.message}). Pastikan seluruh kotak centang izin Google Sheets & Drive dicentang saat masuk.`;
        setSheetsError(msg);
        showToast('error', msg);
        return;
      }
      const msg = err instanceof Error ? err.message : fallbackMessage;
      setSheetsError(msg);
      showToast('error', msg);
    },
    [showToast]
  );

  const loadAllSheetData = useCallback(
    async (token: string, sheet: ConnectedSpreadsheet) => {
      const data = await loadSpreadsheetData(token, sheet.id, sheet.tabs);
      setStudents(data.students);
      setAttendanceLogs(data.attendanceLogs);
      setGrades(data.grades);
    },
    []
  );

  const refreshSpreadsheetsList = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? (await getAccessToken());
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setIsLoadingSheets(true);
      try {
        const files = await listAppSpreadsheets(token);
        setAvailableSheets(files);
      } catch (err) {
        handleApiError(err, 'Gagal memuat daftar Google Sheets.');
      } finally {
        setIsLoadingSheets(false);
      }
    },
    [handleApiError]
  );

  const connectSheetById = useCallback(
    async (rawUrlOrId: string, tokenOverride?: string) => {
      setSheetsError(null);
      const token = tokenOverride ?? (await getAccessToken());
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      const spreadsheetId = extractSpreadsheetId(rawUrlOrId);
      if (!spreadsheetId) {
        showToast('error', 'ID atau tautan Google Sheets tidak valid.');
        return;
      }
      setIsSyncing(true);
      try {
        const meta = await getSpreadsheetMetadata(token, spreadsheetId);
        setConnectedSheet(meta);
        window.localStorage.setItem(LAST_SHEET_STORAGE_KEY, meta.id);
        await loadAllSheetData(token, meta);
        showToast('success', `Terhubung ke Google Sheets "${meta.title}".`);
      } catch (err) {
        if (err instanceof WorkspaceApiError && err.status === 404) {
          window.localStorage.removeItem(LAST_SHEET_STORAGE_KEY);
        }
        handleApiError(err, 'Gagal menghubungkan spreadsheet. Pastikan tautan dan izin akses valid.');
      } finally {
        setIsSyncing(false);
      }
    },
    [handleApiError, loadAllSheetData, showToast]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setNeedsAuth(false);
        void refreshSpreadsheetsList(token);
        const lastId = window.localStorage.getItem(LAST_SHEET_STORAGE_KEY);
        if (lastId) {
          void connectSheetById(lastId, token);
        }
      },
      () => {
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, [connectSheetById, refreshSpreadsheetsList]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setSheetsError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setNeedsAuth(false);
      await refreshSpreadsheetsList(result.accessToken);
      const lastId = window.localStorage.getItem(LAST_SHEET_STORAGE_KEY);
      if (lastId) {
        await connectSheetById(lastId, result.accessToken);
      } else {
        setActiveTab('sheets');
      }
    } catch (err) {
      handleApiError(err, 'Gagal masuk dengan Google.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
    setConnectedSheet(null);
    setAvailableSheets([]);
    setStudents([]);
    setAttendanceLogs([]);
    setGrades([]);
    setSheetsError(null);
  };

  const handleCreateNewSheet = async (title: string, includeStarterStudents: boolean) => {
    setSheetsError(null);
    const token = await getAccessToken();
    if (!token) {
      const msg = 'Token akses Google tidak tersedia. Silakan masuk ulang dengan Google.';
      setSheetsError(msg);
      showToast('error', msg);
      setNeedsAuth(true);
      return;
    }
    setIsSyncing(true);
    try {
      const created = await createAttendanceSpreadsheet(token, title, {
        initialStudents: includeStarterStudents ? STARTER_INFORMATICS_STUDENTS : [],
        totalSessions: 14,
        weights,
      });
      setConnectedSheet(created);
      window.localStorage.setItem(LAST_SHEET_STORAGE_KEY, created.id);
      await loadAllSheetData(token, created);
      await refreshSpreadsheetsList(token);
      showToast('success', `Spreadsheet "${created.title}" berhasil dibuat dan terhubung.`);
    } catch (err) {
      handleApiError(err, 'Gagal membuat Google Sheets baru.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUpdateTabMapping = async (nextTabs: SheetTabNames) => {
    if (!connectedSheet) return;
    const updatedSheet: ConnectedSpreadsheet = { ...connectedSheet, tabs: nextTabs };
    setConnectedSheet(updatedSheet);
    const token = await getAccessToken();
    if (!token) return;
    setIsSyncing(true);
    try {
      await loadAllSheetData(token, updatedSheet);
    } catch (err) {
      handleApiError(err, 'Gagal memuat ulang tab spreadsheet.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleInitializeMissingTabs = () => {
    if (!connectedSheet) return;
    setConfirmDialog({
      isOpen: true,
      title: 'Tambahkan Tab Standar ke Google Sheets?',
      description: `Aplikasi akan menambahkan tab Daftar_Siswa, Log_Presensi, dan Rekap_Penilaian (yang belum ada) ke spreadsheet "${connectedSheet.title}". Data pada tab lain tidak akan dihapus.`,
      confirmLabel: 'Buat Tab Standar',
      variant: 'primary',
      onConfirm: async () => {
        const token = await getAccessToken();
        if (!token) {
          setNeedsAuth(true);
          setConfirmDialog(null);
          return;
        }
        setIsSyncing(true);
        try {
          const updated = await initializeStandardTabsOnExistingSheet(token, connectedSheet);
          setConnectedSheet(updated);
          await loadAllSheetData(token, updated);
          showToast('success', 'Tab standar berhasil disiapkan di Google Sheets.');
          setConfirmDialog(null);
        } catch (err) {
          handleApiError(err, 'Gagal menyiapkan tab standar.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleRequestSaveQueue = (itemsToSave: PendingScanItem[]) => {
    if (!connectedSheet || itemsToSave.length === 0) return;
    setConfirmDialog({
      isOpen: true,
      title: `Simpan ${itemsToSave.length} Data Presensi ke Google Sheets?`,
      description: `Baris presensi berikut akan ditambahkan ke tab "${connectedSheet.tabs.attendanceTab}" pada spreadsheet "${connectedSheet.title}". Rumus rekap kehadiran di tab "${connectedSheet.tabs.gradesTab}" akan diperbarui otomatis.`,
      affectedItems: itemsToSave.map(
        (item) => `${item.nis} · ${item.nama} (${item.kelas}) — ${item.status} (${item.waktu})`
      ),
      confirmLabel: 'Konfirmasi & Simpan',
      variant: 'primary',
      onConfirm: async () => {
        const token = await getAccessToken();
        if (!token) {
          setNeedsAuth(true);
          setConfirmDialog(null);
          return;
        }
        setIsSyncing(true);
        try {
          const rowsToInsert = itemsToSave.map((item, idx) => ({
            id: `LOG-${Date.now()}-${idx + 1}`,
            tanggal: item.tanggal,
            waktu: item.waktu,
            nis: item.nis,
            nama: item.nama,
            kelas: item.kelas,
            sesi: item.sesi,
            status: item.status,
            keterangan: item.keterangan,
          }));
          await appendAttendanceRows(
            token,
            connectedSheet.id,
            connectedSheet.tabs.attendanceTab,
            rowsToInsert
          );
          const savedIds = new Set(itemsToSave.map((i) => i.tempId));
          setPendingQueue((prev) => prev.filter((item) => !savedIds.has(item.tempId)));
          await loadAllSheetData(token, connectedSheet);
          showToast('success', `${itemsToSave.length} presensi siswa berhasil dicatat ke Google Sheets.`);
          setConfirmDialog(null);
        } catch (err) {
          handleApiError(err, 'Gagal menyimpan presensi ke Google Sheets.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleRequestDeleteLog = (log: AttendanceLog) => {
    if (!connectedSheet || typeof log.rowIndex !== 'number') return;
    const sheetMeta = connectedSheet.sheets.find(
      (s) => s.title === connectedSheet.tabs.attendanceTab
    );
    if (!sheetMeta) return;

    setConfirmDialog({
      isOpen: true,
      title: 'Hapus Catatan Presensi dari Google Sheets?',
      description: `Baris #${log.rowIndex} pada tab "${connectedSheet.tabs.attendanceTab}" di spreadsheet "${connectedSheet.title}" akan dihapus secara permanen.`,
      affectedItems: [`${log.tanggal} ${log.waktu} · ${log.nis} · ${log.nama} (${log.status})`],
      confirmLabel: 'Hapus Baris',
      variant: 'danger',
      onConfirm: async () => {
        const token = await getAccessToken();
        if (!token) {
          setNeedsAuth(true);
          setConfirmDialog(null);
          return;
        }
        setIsSyncing(true);
        try {
          await deleteSheetRow(token, connectedSheet.id, sheetMeta.sheetId, log.rowIndex!);
          await loadAllSheetData(token, connectedSheet);
          showToast('success', `Catatan presensi ${log.nama} telah dihapus.`);
          setConfirmDialog(null);
        } catch (err) {
          handleApiError(err, 'Gagal menghapus baris presensi.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleRequestSaveGrades = (modifiedRows: GradeRecord[], nextWeights: GradeWeights) => {
    if (!connectedSheet || modifiedRows.length === 0) return;
    setConfirmDialog({
      isOpen: true,
      title: `Perbarui Nilai ${modifiedRows.length} Siswa di Google Sheets?`,
      description: `Perubahan nilai dan bobot (${nextWeights.kehadiran}% Hadir, ${nextWeights.keaktifan}% Keaktifan, ${nextWeights.tugas}% Tugas, ${nextWeights.uts}% UTS, ${nextWeights.uas}% UAS) akan menimpa baris terkait di tab "${connectedSheet.tabs.gradesTab}" pada spreadsheet "${connectedSheet.title}".`,
      affectedItems: modifiedRows.map(
        (r) =>
          `${r.nis} · ${r.nama} — Aktif: ${r.keaktifan}, Tugas: ${r.tugas}, UTS: ${r.uts}, UAS: ${r.uas}`
      ),
      confirmLabel: 'Perbarui Nilai',
      variant: 'primary',
      onConfirm: async () => {
        const token = await getAccessToken();
        if (!token) {
          setNeedsAuth(true);
          setConfirmDialog(null);
          return;
        }
        setIsSyncing(true);
        try {
          await updateGradeRows(
            token,
            connectedSheet.id,
            connectedSheet.tabs,
            modifiedRows,
            nextWeights
          );
          await loadAllSheetData(token, connectedSheet);
          showToast('success', `Nilai untuk ${modifiedRows.length} siswa berhasil diperbarui di Google Sheets.`);
          setConfirmDialog(null);
        } catch (err) {
          handleApiError(err, 'Gagal memperbarui nilai ke Google Sheets.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleRequestAddStudents = (newStudents: Student[]) => {
    if (!connectedSheet || newStudents.length === 0) return;
    const existingNis = new Set(students.map((s) => s.nis.toLowerCase()));
    const uniqueStudents = newStudents.filter((s) => !existingNis.has(s.nis.toLowerCase()));

    if (uniqueStudents.length === 0) {
      showToast('error', 'Semua NIS yang dimasukkan sudah terdaftar di Daftar_Siswa.');
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: `Tambahkan ${uniqueStudents.length} Siswa ke Google Sheets?`,
      description: `Siswa baru akan ditambahkan ke tab "${connectedSheet.tabs.studentsTab}" dan baris penilaian otomatis akan dibuat di tab "${connectedSheet.tabs.gradesTab}".`,
      affectedItems: uniqueStudents.map((s) => `${s.nis} · ${s.nama} (${s.kelas})`),
      confirmLabel: 'Tambahkan Siswa',
      variant: 'primary',
      onConfirm: async () => {
        const token = await getAccessToken();
        if (!token) {
          setNeedsAuth(true);
          setConfirmDialog(null);
          return;
        }
        setIsSyncing(true);
        try {
          await appendStudentsAndGrades(
            token,
            connectedSheet.id,
            connectedSheet.tabs,
            uniqueStudents,
            grades.length,
            14,
            weights
          );
          await loadAllSheetData(token, connectedSheet);
          showToast('success', `${uniqueStudents.length} siswa berhasil ditambahkan ke Google Sheets.`);
          setConfirmDialog(null);
        } catch (err) {
          handleApiError(err, 'Gagal menambahkan siswa ke Google Sheets.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleRequestDeleteStudent = (student: Student) => {
    if (!connectedSheet || typeof student.rowIndex !== 'number') return;
    const studentSheetMeta = connectedSheet.sheets.find(
      (s) => s.title === connectedSheet.tabs.studentsTab
    );
    if (!studentSheetMeta) return;

    setConfirmDialog({
      isOpen: true,
      title: `Hapus Data Siswa "${student.nama}"?`,
      description: `Baris #${student.rowIndex} di tab "${connectedSheet.tabs.studentsTab}" pada spreadsheet "${connectedSheet.title}" akan dihapus secara permanen. Riwayat di Log_Presensi tetap dipertahankan.`,
      affectedItems: [`NIS ${student.nis} · ${student.nama} (${student.kelas})`],
      confirmLabel: 'Hapus Siswa',
      variant: 'danger',
      onConfirm: async () => {
        const token = await getAccessToken();
        if (!token) {
          setNeedsAuth(true);
          setConfirmDialog(null);
          return;
        }
        setIsSyncing(true);
        try {
          await deleteSheetRow(token, connectedSheet.id, studentSheetMeta.sheetId, student.rowIndex!);
          await loadAllSheetData(token, connectedSheet);
          showToast('success', `Data siswa ${student.nama} telah dihapus.`);
          setConfirmDialog(null);
        } catch (err) {
          handleApiError(err, 'Gagal menghapus data siswa.');
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  const handleManualRefreshData = async () => {
    if (!connectedSheet) return;
    const token = await getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setIsSyncing(true);
    try {
      await loadAllSheetData(token, connectedSheet);
      showToast('success', 'Data berhasil disegarkan dari Google Sheets.');
    } catch (err) {
      handleApiError(err, 'Gagal menyegarkan data Google Sheets.');
    } finally {
      setIsSyncing(false);
    }
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'scanner', label: 'Pindai QR' },
    { id: 'gradebook', label: 'Buku Nilai' },
    { id: 'cards', label: 'Kartu Siswa' },
    { id: 'sheets', label: 'Google Sheets' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('scanner')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700"
          >
            SiaScan Informatika
          </button>

          {/* Zone 2: 4 single-line text nav links */}
          <nav className="flex items-center gap-6 overflow-x-auto" aria-label="Navigasi Utama">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`border-b-2 py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 ${
                    isActive
                      ? 'border-blue-700 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            {needsAuth ? (
              <GoogleSignInButton
                onClick={() => void handleLogin()}
                disabled={isLoggingIn}
                label={isLoggingIn ? 'Masuk...' : 'Sign in with Google'}
              />
            ) : (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Keluar ({user?.displayName?.split(' ')[0] || 'Akun'})</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* Contextual Workspace Header (Below Top Bar) */}
        <div className="no-print mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {activeTab === 'scanner' && 'Presensi Webcam QR Code'}
              {activeTab === 'gradebook' && 'Buku Nilai & Rekap Kehadiran'}
              {activeTab === 'cards' && 'Kartu QR Siswa Siap Cetak'}
              {activeTab === 'sheets' && 'Integrasi Database Google Sheets'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {connectedSheet
                ? `Spreadsheet aktif: ${connectedSheet.title} · ${students.length} siswa terdaftar`
                : 'Hubungkan Google Sheets untuk sinkronisasi otomatis presensi dan penilaian.'}
            </p>
          </div>

          {!needsAuth && connectedSheet && (
            <button
              type="button"
              onClick={() => void handleManualRefreshData()}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 self-start whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 sm:self-auto"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Segarkan Data Sheets</span>
            </button>
          )}
        </div>

        {/* Toast Notification (Always visible in viewport) */}
        {toast && (
          <div
            role="status"
            className={`no-print fixed right-6 bottom-6 z-50 flex max-w-md items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {toast.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Tutup notifikasi"
              className="rounded p-1 opacity-70 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Active View */}
        {activeTab === 'scanner' && (
          <QrScannerWorkspace
            isAuthenticated={!needsAuth}
            connectedSheet={connectedSheet}
            students={students}
            attendanceLogs={attendanceLogs}
            pendingQueue={pendingQueue}
            onChangePendingQueue={setPendingQueue}
            isSyncing={isSyncing}
            onRequestSaveQueue={handleRequestSaveQueue}
            onRequestDeleteLog={handleRequestDeleteLog}
            onGoToSheetsSetup={() => setActiveTab('sheets')}
          />
        )}

        {activeTab === 'gradebook' && (
          <GradebookView
            isAuthenticated={!needsAuth}
            connectedSheet={connectedSheet}
            grades={grades}
            weights={weights}
            isSyncing={isSyncing}
            onUpdateWeights={setWeights}
            onRequestSaveGrades={handleRequestSaveGrades}
            onGoToSheetsSetup={() => setActiveTab('sheets')}
          />
        )}

        {activeTab === 'cards' && (
          <StudentCardsView
            isAuthenticated={!needsAuth}
            connectedSheet={connectedSheet}
            students={students}
            isSyncing={isSyncing}
            onRequestAddStudents={handleRequestAddStudents}
            onRequestDeleteStudent={handleRequestDeleteStudent}
            onGoToSheetsSetup={() => setActiveTab('sheets')}
          />
        )}

        {activeTab === 'sheets' && (
          <SheetsSetupPanel
            isAuthenticated={!needsAuth}
            userEmail={user?.email ?? null}
            userName={user?.displayName ?? null}
            isLoggingIn={isLoggingIn}
            onLogin={() => void handleLogin()}
            connectedSheet={connectedSheet}
            availableSheets={availableSheets}
            isLoadingSheets={isLoadingSheets}
            isSyncing={isSyncing}
            actionError={sheetsError}
            onRefreshList={() => void refreshSpreadsheetsList()}
            onCreateNewSheet={(title, includeStarter) =>
              void handleCreateNewSheet(title, includeStarter)
            }
            onConnectExistingSheet={(urlOrId) => void connectSheetById(urlOrId)}
            onUpdateTabMapping={(tabs) => void handleUpdateTabMapping(tabs)}
            onInitializeMissingTabs={handleInitializeMissingTabs}
          />
        )}
      </main>

      {/* Confirmation Dialog for all Workspace mutations/deletions */}
      <ConfirmDialog
        dialog={confirmDialog}
        isSubmitting={isSyncing}
        onClose={() => {
          if (!isSyncing) setConfirmDialog(null);
        }}
      />
    </div>
  );
}
