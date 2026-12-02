import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Download,
  FilePlus2,
  Loader2,
  Printer,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { ConnectedSpreadsheet, Student } from '../types';
import { encodeStudentQrPayload } from '../utils/qrPayload';

interface StudentCardsViewProps {
  isAuthenticated: boolean;
  connectedSheet: ConnectedSpreadsheet | null;
  students: Student[];
  isSyncing: boolean;
  onRequestAddStudents: (newStudents: Student[]) => void;
  onRequestDeleteStudent: (student: Student) => void;
  onGoToSheetsSetup: () => void;
}

export const StudentCardsView: React.FC<StudentCardsViewProps> = ({
  isAuthenticated,
  connectedSheet,
  students,
  isSyncing,
  onRequestAddStudents,
  onRequestDeleteStudent,
  onGoToSheetsSetup,
}) => {
  const [nis, setNis] = useState('');
  const [nama, setNama] = useState('');
  const [kelas, setKelas] = useState('X-Informatika-1');
  const [emailOrtu, setEmailOrtu] = useState('');
  const [bulkCsv, setBulkCsv] = useState('');
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [classFilter, setClassFilter] = useState('ALL');
  const [cardOrientation, setCardOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const generateAll = async () => {
      const nextMap: Record<string, string> = {};
      for (const s of students) {
        try {
          const payload = encodeStudentQrPayload(s);
          const url = await QRCode.toDataURL(payload, {
            width: 240,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: {
              dark: '#0f172a',
              light: '#ffffff',
            },
          });
          nextMap[s.nis] = url;
        } catch {
          // skip error
        }
      }
      if (active) setQrDataUrls(nextMap);
    };
    void generateAll();
    return () => {
      active = false;
    };
  }, [students]);

  const classOptions = useMemo(() => {
    return Array.from(new Set(students.map((s) => s.kelas).filter(Boolean))).sort();
  }, [students]);

  const filteredStudents = useMemo(() => {
    if (classFilter === 'ALL') return students;
    return students.filter((s) => s.kelas === classFilter);
  }, [students, classFilter]);

  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nis.trim() || !nama.trim() || !kelas.trim()) return;
    onRequestAddStudents([
      {
        nis: nis.trim(),
        nama: nama.trim(),
        kelas: kelas.trim(),
        emailOrtu: emailOrtu.trim(),
      },
    ]);
    setNis('');
    setNama('');
    setEmailOrtu('');
  };

  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = bulkCsv
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: Student[] = [];
    for (const line of lines) {
      const parts = line.split(/[;,|]/).map((p) => p.trim());
      if (parts.length >= 2 && parts[0] && parts[1]) {
        parsed.push({
          nis: parts[0],
          nama: parts[1],
          kelas: parts[2] || 'X-Informatika-1',
          emailOrtu: parts[3] || '',
        });
      }
    }
    if (parsed.length > 0) {
      onRequestAddStudents(parsed);
      setBulkCsv('');
      setShowBulkImport(false);
    }
  };

  const handleDownloadQrPng = (student: Student) => {
    const dataUrl = qrDataUrls[student.nis];
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `QR-${student.nis}-${student.nama.replace(/\s+/g, '_')}.png`;
    a.click();
  };

  return (
    <div className="space-y-6">
      {/* Add Student / Import Controls (Hidden when printing) */}
      <section className="no-print rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Kartu QR Siswa &amp; Roster Kelas
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Cetak kartu fisik ber-QR Code untuk siswa. Siswa tidak perlu memasang aplikasi apa pun.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowBulkImport((prev) => !prev)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>Impor Banyak (CSV)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={filteredStudents.length === 0}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>Cetak Kartu ({filteredStudents.length})</span>
            </button>
          </div>
        </div>

        {(!isAuthenticated || !connectedSheet) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <span>
              Hubungkan Google Sheets agar penambahan atau penghapusan siswa otomatis tersinkron ke
              tab Daftar_Siswa dan Rekap_Penilaian.
            </span>
            <button
              type="button"
              onClick={onGoToSheetsSetup}
              className="whitespace-nowrap rounded-md bg-amber-800 px-3 py-1.5 font-medium text-white hover:bg-amber-900"
            >
              Atur Google Sheets
            </button>
          </div>
        )}

        {/* Single Add Form */}
        <form onSubmit={handleSingleSubmit} className="mt-5 grid gap-3 sm:grid-cols-12">
          <label className="sm:col-span-2">
            <span className="block text-xs font-medium text-slate-700">NIS</span>
            <input
              type="text"
              required
              value={nis}
              onChange={(e) => setNis(e.target.value)}
              placeholder="2026109"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
          <label className="sm:col-span-4">
            <span className="block text-xs font-medium text-slate-700">Nama Lengkap</span>
            <input
              type="text"
              required
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Nama siswa..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
          <label className="sm:col-span-3">
            <span className="block text-xs font-medium text-slate-700">Kelas</span>
            <input
              type="text"
              required
              value={kelas}
              onChange={(e) => setKelas(e.target.value)}
              placeholder="X-Informatika-1"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
          <div className="flex items-end sm:col-span-3">
            <button
              type="submit"
              disabled={isSyncing || !isAuthenticated || !connectedSheet}
              className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
            >
              {isSyncing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              <span>Tambah Siswa</span>
            </button>
          </div>
        </form>

        {/* Bulk CSV Import */}
        {showBulkImport && (
          <form
            onSubmit={handleBulkSubmit}
            className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4"
          >
            <label className="block">
              <span className="block text-xs font-semibold text-slate-800">
                Tempel Daftar Siswa (Format per baris: NIS, Nama Lengkap, Kelas)
              </span>
              <textarea
                rows={4}
                value={bulkCsv}
                onChange={(e) => setBulkCsv(e.target.value)}
                placeholder={'2026110, Nadia Putri Lestari, X-Informatika-1\n2026111, Raka Mahendra, X-Informatika-1'}
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkImport(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSyncing || !isAuthenticated || !connectedSheet || !bulkCsv.trim()}
                className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                Impor ke Google Sheets
              </button>
            </div>
          </form>
        )}

        {/* Filter & Ukuran Kartu Bar */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Menampilkan {filteredStudents.length} dari {students.length} kartu siswa · Ukuran cetak{' '}
            {cardOrientation === 'landscape' ? '9 × 5 cm (Horizontal)' : '5 × 9 cm (Vertikal)'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setCardOrientation('landscape')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  cardOrientation === 'landscape'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                9 × 5 cm
              </button>
              <button
                type="button"
                onClick={() => setCardOrientation('portrait')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  cardOrientation === 'portrait'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                5 × 9 cm
              </button>
            </div>

            <select
              aria-label="Filter Kelas Kartu"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="ALL">Semua Kelas</option>
              {classOptions.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Printable Grid of Student QR ID Cards */}
      {filteredStudents.length === 0 ? (
        <div className="no-print rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Belum ada data siswa untuk dibuatkan kartu QR.
        </div>
      ) : (
        <div
          data-orientation={cardOrientation}
          className="print-only-cards flex flex-wrap justify-center gap-5"
        >
          {filteredStudents.map((student) => (
            <article
              key={student.nis}
              data-orientation={cardOrientation}
              className={`student-id-card flex overflow-hidden rounded-lg border border-slate-300 bg-white ${
                cardOrientation === 'landscape'
                  ? 'h-[5cm] w-[9cm] flex-row items-center justify-between gap-3 px-4 py-3'
                  : 'h-[9cm] w-[5cm] flex-col items-center justify-between px-3 py-4 text-center'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-[10px] font-semibold tracking-wide text-blue-700">
                  Kartu Presensi Informatika
                </p>
                <h3 className="line-clamp-2 font-display text-sm leading-tight font-bold text-slate-900">
                  {student.nama}
                </h3>
                <p className="font-mono text-[11px] tabular-nums text-slate-700">
                  NIS: {student.nis}
                </p>
                <p className="text-[11px] text-slate-500">Kelas {student.kelas}</p>

                <div
                  className={`no-print flex items-center gap-1.5 pt-1.5 ${
                    cardOrientation === 'portrait' ? 'justify-center' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleDownloadQrPng(student)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" />
                    <span>PNG</span>
                  </button>
                  {typeof student.rowIndex === 'number' && isAuthenticated && connectedSheet && (
                    <button
                      type="button"
                      onClick={() => onRequestDeleteStudent(student)}
                      disabled={isSyncing}
                      aria-label={`Hapus ${student.nama}`}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Hapus</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="shrink-0 rounded border border-slate-200 bg-white p-1">
                {qrDataUrls[student.nis] ? (
                  <img
                    src={qrDataUrls[student.nis]}
                    alt={`QR Code ${student.nama}`}
                    className={
                      cardOrientation === 'landscape'
                        ? 'h-[3.2cm] w-[3.2cm] object-contain'
                        : 'h-[3.5cm] w-[3.5cm] object-contain'
                    }
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-[3.2cm] w-[3.2cm] items-center justify-center bg-slate-50 text-xs text-slate-400">
                    QR
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
