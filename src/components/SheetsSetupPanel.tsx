import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  Link2,
  Loader2,
  RefreshCw,
  TableProperties,
} from 'lucide-react';
import { ConnectedSpreadsheet, SheetTabNames, SpreadsheetSummary } from '../types';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SheetsSetupPanelProps {
  isAuthenticated: boolean;
  userEmail: string | null;
  userName: string | null;
  isLoggingIn: boolean;
  onLogin: () => void;
  connectedSheet: ConnectedSpreadsheet | null;
  availableSheets: SpreadsheetSummary[];
  isLoadingSheets: boolean;
  isSyncing: boolean;
  actionError: string | null;
  onRefreshList: () => void;
  onCreateNewSheet: (title: string, includeStarterStudents: boolean) => void;
  onConnectExistingSheet: (urlOrId: string) => void;
  onUpdateTabMapping: (tabs: SheetTabNames) => void;
  onInitializeMissingTabs: () => void;
}

export const SheetsSetupPanel: React.FC<SheetsSetupPanelProps> = ({
  isAuthenticated,
  userEmail,
  userName,
  isLoggingIn,
  onLogin,
  connectedSheet,
  availableSheets,
  isLoadingSheets,
  isSyncing,
  actionError,
  onRefreshList,
  onCreateNewSheet,
  onConnectExistingSheet,
  onUpdateTabMapping,
  onInitializeMissingTabs,
}) => {
  const [newTitle, setNewTitle] = useState('Presensi & Penilaian Informatika 2026');
  const [includeStarterStudents, setIncludeStarterStudents] = useState(true);
  const [existingUrlInput, setExistingUrlInput] = useState('');

  if (!isAuthenticated) {
    return (
      <section className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-semibold text-slate-900">
              Hubungkan Akun Google Guru
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-slate-600">
              Masuk dengan akun Google Anda untuk membuat atau menghubungkan Google Sheets
              sebagai database presensi QR Code dan rekap penilaian siswa secara langsung.
            </p>
          </div>
          <div className="shrink-0">
            <GoogleSignInButton
              onClick={onLogin}
              disabled={isLoggingIn}
              label={isLoggingIn ? 'Menghubungkan...' : 'Sign in with Google'}
            />
          </div>
        </div>

        {actionError && (
          <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}

        <div className="mt-8 grid gap-6 border-t border-slate-100 pt-6 sm:grid-cols-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">1. Tanpa Aplikasi di HP Siswa</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Siswa cukup membawa kartu fisik ber-QR Code yang dipindai melalui webcam laptop guru.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">2. Rumus Penilaian Otomatis</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Persentase kehadiran dari tab Log_Presensi otomatis masuk ke rumus nilai akhir di Rekap_Penilaian.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">3. Kendali Penuh di Drive Anda</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Data tersimpan langsung di Google Sheets milik guru tanpa pihak ketiga.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const hasAllStandardTabs =
    connectedSheet &&
    connectedSheet.sheets.some((s) => s.title === 'Log_Presensi') &&
    connectedSheet.sheets.some((s) => s.title === 'Rekap_Penilaian') &&
    connectedSheet.sheets.some((s) => s.title === 'Daftar_Siswa');

  return (
    <div className="space-y-8">
      {actionError && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-950 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <div>
              <p className="font-semibold">Gagal Memproses Google Sheets</p>
              <p className="mt-0.5 text-xs leading-relaxed text-red-800">{actionError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogin}
            disabled={isLoggingIn}
            className="whitespace-nowrap rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-medium text-red-800 transition-colors hover:bg-red-100"
          >
            {isLoggingIn ? 'Memproses...' : 'Beri Izin Google Ulang'}
          </button>
        </div>
      )}

      {/* Status Akun & Spreadsheet Aktif */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Koneksi Google Sheets
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Akun aktif: <span className="font-medium text-slate-900">{userName || userEmail}</span>
              {userEmail && userName ? (
                <>
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  <span className="font-mono text-xs text-slate-500">{userEmail}</span>
                </>
              ) : null}
            </p>
          </div>

          {connectedSheet && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Terhubung: {connectedSheet.title}</span>
              </span>
              <a
                href={connectedSheet.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <span>Buka di Google Sheets</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>

        {connectedSheet && (
          <div className="mt-5 grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <TableProperties className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <span>Pemetaan Tab Spreadsheet</span>
              </div>
              <div className="mt-3 grid gap-4 sm:grid-cols-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-700">Tab Daftar Siswa</span>
                  <select
                    value={connectedSheet.tabs.studentsTab}
                    onChange={(e) =>
                      onUpdateTabMapping({ ...connectedSheet.tabs, studentsTab: e.target.value })
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {connectedSheet.sheets.map((s) => (
                      <option key={s.sheetId} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700">Tab Log Presensi</span>
                  <select
                    value={connectedSheet.tabs.attendanceTab}
                    onChange={(e) =>
                      onUpdateTabMapping({ ...connectedSheet.tabs, attendanceTab: e.target.value })
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {connectedSheet.sheets.map((s) => (
                      <option key={s.sheetId} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700">Tab Rekap Penilaian</span>
                  <select
                    value={connectedSheet.tabs.gradesTab}
                    onChange={(e) =>
                      onUpdateTabMapping({ ...connectedSheet.tabs, gradesTab: e.target.value })
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {connectedSheet.sheets.map((s) => (
                      <option key={s.sheetId} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="flex flex-col justify-end lg:col-span-4">
              {!hasAllStandardTabs ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5">
                  <p className="text-xs leading-relaxed text-amber-900">
                    Spreadsheet ini belum memiliki lengkap 3 tab standar (Daftar_Siswa, Log_Presensi,
                    Rekap_Penilaian).
                  </p>
                  <button
                    type="button"
                    onClick={onInitializeMissingTabs}
                    disabled={isSyncing}
                    className="mt-2.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-amber-800 disabled:opacity-50"
                  >
                    {isSyncing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Buat Tab Standar Otomatis</span>
                  </button>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                  Struktur 3 tab terverifikasi. Setiap pindai QR masuk ke{' '}
                  <span className="font-mono font-medium text-slate-800">Log_Presensi</span> dan
                  langsung dihitung di{' '}
                  <span className="font-mono font-medium text-slate-800">Rekap_Penilaian</span>.
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Dua Opsi: Buat Spreadsheet Baru vs Hubungkan yang Ada */}
      <div className="grid gap-8 lg:grid-cols-2">
        {/* Buat Baru */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2.5">
            <FolderPlus className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              Buat Database Google Sheets Baru
            </h3>
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            Otomatis membuat file Google Sheets lengkap dengan tab Daftar Siswa, Log Presensi, dan
            rumus Rekap Penilaian Informatika.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onCreateNewSheet(newTitle, includeStarterStudents);
            }}
            className="mt-5 space-y-4"
          >
            <label className="block">
              <span className="block text-xs font-medium text-slate-700">Nama File Spreadsheet</span>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Contoh: Presensi & Nilai Informatika Kelas X"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="flex items-start gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={includeStarterStudents}
                onChange={(e) => setIncludeStarterStudents(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>
                Sertakan 8 data awal siswa Informatika untuk uji coba cetak kartu &amp; pindai QR
                (dapat dihapus atau diganti kapan saja).
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={isSyncing || !newTitle.trim()}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
              >
                {isSyncing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{isSyncing ? 'Membuat Spreadsheet...' : 'Buat Spreadsheet Baru'}</span>
              </button>

              {connectedSheet && (
                <a
                  href={connectedSheet.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  <span>Buka &ldquo;{connectedSheet.title}&rdquo;</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </form>
        </section>

        {/* Hubungkan yang Sudah Ada */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Link2 className="h-5 w-5 text-blue-700" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                Hubungkan Spreadsheet yang Sudah Ada
              </h3>
            </div>
            <button
              type="button"
              onClick={onRefreshList}
              disabled={isLoadingSheets}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingSheets ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (existingUrlInput.trim()) {
                onConnectExistingSheet(existingUrlInput);
              }
            }}
            className="mt-4 flex gap-2"
          >
            <input
              type="text"
              value={existingUrlInput}
              onChange={(e) => setExistingUrlInput(e.target.value)}
              placeholder="Tempel tautan Google Sheets atau ID Spreadsheet..."
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isSyncing || !existingUrlInput.trim()}
              className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              Hubungkan
            </button>
          </form>

          <div className="mt-5">
            <p className="text-xs font-medium text-slate-500">
              Spreadsheet Tersedia di Akun Anda
            </p>
            {isLoadingSheets ? (
              <div className="mt-3 space-y-2">
                <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
                <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
              </div>
            ) : availableSheets.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                Belum ada spreadsheet yang dibuat melalui aplikasi ini. Buat spreadsheet baru di
                panel sebelah kiri atau tempel URL Google Sheets Anda di atas.
              </p>
            ) : (
              <ul className="mt-2.5 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {availableSheets.map((file) => {
                  const isActive = connectedSheet?.id === file.id;
                  return (
                    <li
                      key={file.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileSpreadsheet
                          className="h-4 w-4 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-slate-800">{file.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onConnectExistingSheet(file.id)}
                        disabled={isSyncing || isActive}
                        className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {isActive ? 'Aktif' : 'Pilih'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
