import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  Save,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { ConnectedSpreadsheet, GradeRecord, GradeWeights } from '../types';

interface GradebookViewProps {
  isAuthenticated: boolean;
  connectedSheet: ConnectedSpreadsheet | null;
  grades: GradeRecord[];
  weights: GradeWeights;
  isSyncing: boolean;
  onUpdateWeights: (weights: GradeWeights) => void;
  onRequestSaveGrades: (modifiedRows: GradeRecord[], weights: GradeWeights) => void;
  onGoToSheetsSetup: () => void;
}

function computeFinalAndPredicate(
  row: GradeRecord,
  weights: GradeWeights
): { persentaseHadir: number; nilaiAkhir: number; predikat: string } {
  const totalSesi = Math.max(1, row.totalSesi || 14);
  const persentaseHadir = Math.min(100, Math.round((row.totalHadir / totalSesi) * 1000) / 10);
  const nilaiAkhir =
    Math.round(
      (persentaseHadir * (weights.kehadiran / 100) +
        row.keaktifan * (weights.keaktifan / 100) +
        row.tugas * (weights.tugas / 100) +
        row.uts * (weights.uts / 100) +
        row.uas * (weights.uas / 100)) *
        10
    ) / 10;

  let predikat = 'D';
  if (nilaiAkhir >= 88) predikat = 'A';
  else if (nilaiAkhir >= 75) predikat = 'B';
  else if (nilaiAkhir >= 62) predikat = 'C';

  return { persentaseHadir, nilaiAkhir, predikat };
}

export const GradebookView: React.FC<GradebookViewProps> = ({
  isAuthenticated,
  connectedSheet,
  grades,
  weights,
  isSyncing,
  onUpdateWeights,
  onRequestSaveGrades,
  onGoToSheetsSetup,
}) => {
  const [draftRows, setDraftRows] = useState<GradeRecord[]>(grades);
  const [dirtyNisSet, setDirtyNisSet] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [showWeightsPanel, setShowWeightsPanel] = useState(false);

  useEffect(() => {
    setDraftRows(grades);
    setDirtyNisSet(new Set());
  }, [grades]);

  const classOptions = useMemo(() => {
    const classes = Array.from(new Set(draftRows.map((g) => g.kelas).filter(Boolean)));
    return classes.sort();
  }, [draftRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return draftRows.filter((row) => {
      if (classFilter !== 'ALL' && row.kelas !== classFilter) return false;
      if (!q) return true;
      return (
        row.nis.toLowerCase().includes(q) ||
        row.nama.toLowerCase().includes(q) ||
        row.kelas.toLowerCase().includes(q)
      );
    });
  }, [draftRows, classFilter, searchQuery]);

  const totalWeight =
    weights.kehadiran + weights.keaktifan + weights.tugas + weights.uts + weights.uas;

  const handleScoreChange = (
    nis: string,
    field: 'totalSesi' | 'keaktifan' | 'tugas' | 'uts' | 'uas',
    rawValue: string
  ) => {
    const parsed = Math.max(0, Math.min(field === 'totalSesi' ? 100 : 100, Number(rawValue) || 0));
    setDraftRows((prev) =>
      prev.map((row) => {
        if (row.nis !== nis) return row;
        const updated = { ...row, [field]: parsed };
        const computed = computeFinalAndPredicate(updated, weights);
        return {
          ...updated,
          persentaseHadir: computed.persentaseHadir,
          nilaiAkhir: computed.nilaiAkhir,
          predikat: computed.predikat,
        };
      })
    );
    setDirtyNisSet((prev) => {
      const next = new Set(prev);
      next.add(nis);
      return next;
    });
  };

  const handleExportCsv = () => {
    const header = [
      'NIS',
      'Nama_Lengkap',
      'Kelas',
      'Total_Hadir',
      'Total_Sesi',
      'Persentase_Hadir',
      'Nilai_Keaktifan',
      'Nilai_Tugas',
      'Nilai_UTS',
      'Nilai_UAS',
      'Nilai_Akhir',
      'Predikat',
    ];
    const lines = [
      header.join(','),
      ...filteredRows.map((r) => {
        const c = computeFinalAndPredicate(r, weights);
        return [
          r.nis,
          `"${r.nama.replace(/"/g, '""')}"`,
          `"${r.kelas.replace(/"/g, '""')}"`,
          r.totalHadir,
          r.totalSesi,
          c.persentaseHadir,
          r.keaktifan,
          r.tugas,
          r.uts,
          r.uas,
          c.nilaiAkhir,
          c.predikat,
        ].join(',');
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-nilai-informatika-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const modifiedRows = useMemo(
    () => draftRows.filter((row) => dirtyNisSet.has(row.nis)),
    [draftRows, dirtyNisSet]
  );

  const summaryStats = useMemo(() => {
    if (filteredRows.length === 0) {
      return { avgAttendance: 0, avgScore: 0, gradeACount: 0 };
    }
    let attSum = 0;
    let scoreSum = 0;
    let aCount = 0;
    for (const r of filteredRows) {
      const c = computeFinalAndPredicate(r, weights);
      attSum += c.persentaseHadir;
      scoreSum += c.nilaiAkhir;
      if (c.predikat === 'A') aCount += 1;
    }
    return {
      avgAttendance: Math.round((attSum / filteredRows.length) * 10) / 10,
      avgScore: Math.round((scoreSum / filteredRows.length) * 10) / 10,
      gradeACount: aCount,
    };
  }, [filteredRows, weights]);

  if (!isAuthenticated || !connectedSheet) {
    return (
      <section className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-8 text-center">
        <h2 className="font-display text-xl font-semibold text-slate-900">
          Buku Nilai Terintegrasi Google Sheets
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Hubungkan akun Google dan file Google Sheets terlebih dahulu untuk membaca serta
          memperbarui nilai siswa secara langsung.
        </p>
        <button
          type="button"
          onClick={onGoToSheetsSetup}
          className="mt-5 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800"
        >
          Hubungkan Google Sheets
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <section className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Siswa</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {filteredRows.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Rata-rata Kehadiran</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
            {summaryStats.avgAttendance}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Rata-rata Nilai Akhir</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {summaryStats.avgScore}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Predikat A (&ge; 88)</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-blue-700">
            {summaryStats.gradeACount}
          </p>
        </div>
      </section>

      {/* Toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-64">
              <Search
                className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari NIS atau nama siswa..."
                className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter Kelas"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="ALL">Semua Kelas</option>
              {classOptions.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowWeightsPanel((prev) => !prev)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Bobot Nilai ({totalWeight}%)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Unduh CSV</span>
            </button>

            <button
              type="button"
              disabled={modifiedRows.length === 0 || isSyncing || totalWeight !== 100}
              onClick={() => onRequestSaveGrades(modifiedRows, weights)}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
            >
              {isSyncing ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {modifiedRows.length > 0
                  ? `Simpan ${modifiedRows.length} Perubahan ke Google Sheets`
                  : 'Semua Nilai Tersinkron'}
              </span>
            </button>
          </div>
        </div>

        {/* Bobot Penilaian Panel */}
        {showWeightsPanel && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800">
                Pengaturan Bobot Rumus Nilai Akhir (Total harus 100%)
              </p>
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  totalWeight === 100 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                Total: {totalWeight}%
              </span>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-5">
              {(
                [
                  ['kehadiran', 'Kehadiran (%)'],
                  ['keaktifan', 'Keaktifan (%)'],
                  ['tugas', 'Tugas (%)'],
                  ['uts', 'UTS (%)'],
                  ['uas', 'UAS (%)'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block">
                  <span className="block text-xs text-slate-600">{label}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={weights[key]}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      onUpdateWeights({ ...weights, [key]: val });
                      // Mark all rows dirty if teacher wants to push new formula weights
                      setDirtyNisSet(new Set(draftRows.map((r) => r.nis)));
                    }}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-slate-900"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Data Grid */}
        <div className="mt-5 overflow-x-auto">
          {filteredRows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
              Belum ada data siswa di tab{' '}
              <span className="font-mono font-medium text-slate-700">
                {connectedSheet.tabs.gradesTab}
              </span>
              . Tambahkan siswa melalui menu Kartu Siswa.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-3">NIS</th>
                  <th className="py-2.5 pr-3">Nama Siswa</th>
                  <th className="py-2.5 pr-3">Kelas</th>
                  <th className="py-2.5 pr-3 text-right">Hadir</th>
                  <th className="py-2.5 pr-3 text-right">Total Sesi</th>
                  <th className="py-2.5 pr-3 text-right">% Hadir</th>
                  <th className="py-2.5 pr-3 text-right">Keaktifan</th>
                  <th className="py-2.5 pr-3 text-right">Tugas</th>
                  <th className="py-2.5 pr-3 text-right">UTS</th>
                  <th className="py-2.5 pr-3 text-right">UAS</th>
                  <th className="py-2.5 pr-3 text-right">Nilai Akhir</th>
                  <th className="py-2.5 text-right">Predikat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => {
                  const computed = computeFinalAndPredicate(row, weights);
                  const isDirty = dirtyNisSet.has(row.nis);
                  return (
                    <tr
                      key={row.nis}
                      className={`transition-colors hover:bg-slate-50 ${
                        isDirty ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-2 pr-3 font-mono text-xs tabular-nums text-slate-600">
                        {row.nis}
                      </td>
                      <td className="py-2 pr-3 font-medium text-slate-900">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate max-w-48">{row.nama}</span>
                          {!isDirty && (
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 text-emerald-600 opacity-70"
                              aria-label="Tersinkron"
                            />
                          )}
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-xs text-slate-600">{row.kelas}</td>
                      <td className="py-2 pr-3 text-right font-mono text-xs tabular-nums text-slate-900">
                        {row.totalHadir}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        <input
                          type="number"
                          min={1}
                          max={100}
                          aria-label={`Total sesi ${row.nama}`}
                          value={row.totalSesi}
                          onChange={(e) => handleScoreChange(row.nis, 'totalSesi', e.target.value)}
                          className="w-14 rounded border border-slate-200 bg-white px-1.5 py-1 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </td>
                      <td className="py-2 pr-3 text-right font-mono text-xs font-medium tabular-nums text-emerald-700">
                        {computed.persentaseHadir}%
                      </td>
                      {(['keaktifan', 'tugas', 'uts', 'uas'] as const).map((field) => (
                        <td key={field} className="py-2 pr-3 text-right">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            aria-label={`${field} ${row.nama}`}
                            value={row[field]}
                            onChange={(e) => handleScoreChange(row.nis, field, e.target.value)}
                            className="w-16 rounded border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                      ))}
                      <td className="py-2 pr-3 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {computed.nilaiAkhir}
                      </td>
                      <td className="py-2 text-right font-mono text-xs font-bold tabular-nums">
                        <span
                          className={
                            computed.predikat === 'A'
                              ? 'text-emerald-700'
                              : computed.predikat === 'B'
                                ? 'text-blue-700'
                                : computed.predikat === 'C'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                          }
                        >
                          {computed.predikat}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
