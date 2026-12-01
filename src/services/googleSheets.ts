import {
  AttendanceLog,
  AttendanceStatus,
  ConnectedSpreadsheet,
  GradeRecord,
  GradeWeights,
  SheetMetadata,
  SheetTabNames,
  SpreadsheetSummary,
  Student,
} from '../types';

export const DEFAULT_TABS: SheetTabNames = {
  studentsTab: 'Daftar_Siswa',
  attendanceTab: 'Log_Presensi',
  gradesTab: 'Rekap_Penilaian',
};

export const STARTER_INFORMATICS_STUDENTS: Student[] = [
  { nis: '2026101', nama: 'Adinda Putri Maharani', kelas: 'X-Informatika-1', emailOrtu: 'ortu.adinda@example.com' },
  { nis: '2026102', nama: 'Bagas Prakoso Wijaya', kelas: 'X-Informatika-1', emailOrtu: 'ortu.bagas@example.com' },
  { nis: '2026103', nama: 'Citra Kirana Dewi', kelas: 'X-Informatika-1', emailOrtu: 'ortu.citra@example.com' },
  { nis: '2026104', nama: 'Dimas Aditya Pratama', kelas: 'X-Informatika-1', emailOrtu: 'ortu.dimas@example.com' },
  { nis: '2026105', nama: 'Elena Kusuma Wardhani', kelas: 'X-Informatika-2', emailOrtu: 'ortu.elena@example.com' },
  { nis: '2026106', nama: 'Farhan Rizky Ramadhan', kelas: 'X-Informatika-2', emailOrtu: 'ortu.farhan@example.com' },
  { nis: '2026107', nama: 'Gita Savitri Ningsih', kelas: 'X-Informatika-2', emailOrtu: 'ortu.gita@example.com' },
  { nis: '2026108', nama: 'Hendra Gunawan Putra', kelas: 'X-Informatika-2', emailOrtu: 'ortu.hendra@example.com' },
];

export class WorkspaceApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function fetchGoogleJson<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Permintaan Google API gagal (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) {
        message = errBody.error.message;
      }
    } catch {
      // ignore parse error
    }
    throw new WorkspaceApiError(message, res.status);
  }

  return (await res.json()) as T;
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) {
    return match[1];
  }
  return trimmed;
}

export async function listAppSpreadsheets(token: string): Promise<SpreadsheetSummary[]> {
  const q = encodeURIComponent("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
  const fields = encodeURIComponent('files(id,name,modifiedTime,webViewLink)');
  const data = await fetchGoogleJson<{ files?: SpreadsheetSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=20`,
    token
  );
  return data.files ?? [];
}

export async function getSpreadsheetMetadata(
  token: string,
  spreadsheetId: string
): Promise<ConnectedSpreadsheet> {
  const fields = encodeURIComponent('spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(sheetId,title)');
  const data = await fetchGoogleJson<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=${fields}`, token);

  const sheets: SheetMetadata[] = (data.sheets ?? [])
    .map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? '',
    }))
    .filter((s) => s.title.length > 0);

  const titles = sheets.map((s) => s.title);
  const firstTitle = titles[0] ?? 'Sheet1';

  const studentsTab =
    titles.find((t) => t === DEFAULT_TABS.studentsTab) ??
    titles.find((t) => /siswa|student|roster/i.test(t)) ??
    firstTitle;
  const attendanceTab =
    titles.find((t) => t === DEFAULT_TABS.attendanceTab) ??
    titles.find((t) => /presensi|absen|attendance|log/i.test(t)) ??
    firstTitle;
  const gradesTab =
    titles.find((t) => t === DEFAULT_TABS.gradesTab) ??
    titles.find((t) => /nilai|grade|rekap|penilaian/i.test(t)) ??
    firstTitle;

  return {
    id: data.spreadsheetId,
    title: data.properties?.title ?? 'Google Spreadsheet',
    url: data.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets,
    tabs: {
      studentsTab,
      attendanceTab,
      gradesTab,
    },
  };
}

function buildGradeFormulaRow(
  rowNumber: number,
  student: Student,
  attendanceTab: string,
  totalSessions: number,
  weights: GradeWeights,
  scores: { keaktifan: number; tugas: number; uts: number; uas: number }
): (string | number)[] {
  const attTabEsc = `'${attendanceTab.replace(/'/g, "''")}'`;
  const wHadir = (weights.kehadiran / 100).toFixed(2);
  const wAktif = (weights.keaktifan / 100).toFixed(2);
  const wTugas = (weights.tugas / 100).toFixed(2);
  const wUts = (weights.uts / 100).toFixed(2);
  const wUas = (weights.uas / 100).toFixed(2);

  const formulaHadir = `=COUNTIFS(${attTabEsc}!$D$2:$D, A${rowNumber}, ${attTabEsc}!$H$2:$H, "Hadir")+0.5*COUNTIFS(${attTabEsc}!$D$2:$D, A${rowNumber}, ${attTabEsc}!$H$2:$H, "Terlambat")`;
  const formulaPersen = `=IFERROR(ROUND(D${rowNumber}/E${rowNumber}*100, 1), 0)`;
  const formulaAkhir = `=ROUND((F${rowNumber}*${wHadir})+(G${rowNumber}*${wAktif})+(H${rowNumber}*${wTugas})+(I${rowNumber}*${wUts})+(J${rowNumber}*${wUas}), 1)`;
  const formulaPredikat = `=IF(K${rowNumber}>=88,"A",IF(K${rowNumber}>=75,"B",IF(K${rowNumber}>=62,"C","D")))`;

  return [
    student.nis,
    student.nama,
    student.kelas,
    formulaHadir,
    totalSessions,
    formulaPersen,
    scores.keaktifan,
    scores.tugas,
    scores.uts,
    scores.uas,
    formulaAkhir,
    formulaPredikat,
  ];
}

export async function createAttendanceSpreadsheet(
  token: string,
  title: string,
  options?: { initialStudents?: Student[]; totalSessions?: number; weights?: GradeWeights }
): Promise<ConnectedSpreadsheet> {
  const weights: GradeWeights = options?.weights ?? {
    kehadiran: 15,
    keaktifan: 15,
    tugas: 30,
    uts: 20,
    uas: 20,
  };
  const totalSessions = options?.totalSessions ?? 14;
  const students = options?.initialStudents ?? [];

  const created = await fetchGoogleJson<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: title.trim() || 'Database Presensi & Penilaian Informatika',
      },
      sheets: [
        { properties: { title: DEFAULT_TABS.attendanceTab, gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: DEFAULT_TABS.gradesTab, gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: DEFAULT_TABS.studentsTab, gridProperties: { frozenRowCount: 1 } } },
      ],
    }),
  });

  const spreadsheetId = created.spreadsheetId;

  const studentRows: (string | number)[][] = [
    ['NIS', 'Nama_Lengkap', 'Kelas', 'Email_Orang_Tua'],
    ...students.map((s) => [s.nis, s.nama, s.kelas, s.emailOrtu ?? '']),
  ];

  const attendanceRows: (string | number)[][] = [
    ['ID_Log', 'Tanggal', 'Waktu', 'NIS', 'Nama_Siswa', 'Kelas', 'Sesi_Mapel', 'Status', 'Keterangan'],
  ];

  const gradeRows: (string | number)[][] = [
    [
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
    ],
    ...students.map((s, idx) =>
      buildGradeFormulaRow(idx + 2, s, DEFAULT_TABS.attendanceTab, totalSessions, weights, {
        keaktifan: 85,
        tugas: 82,
        uts: 80,
        uas: 84,
      })
    ),
  ];

  await fetchGoogleJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: `'${DEFAULT_TABS.studentsTab}'!A1`, values: studentRows },
          { range: `'${DEFAULT_TABS.attendanceTab}'!A1`, values: attendanceRows },
          { range: `'${DEFAULT_TABS.gradesTab}'!A1`, values: gradeRows },
        ],
      }),
    }
  );

  return getSpreadsheetMetadata(token, spreadsheetId);
}

export async function initializeStandardTabsOnExistingSheet(
  token: string,
  spreadsheet: ConnectedSpreadsheet
): Promise<ConnectedSpreadsheet> {
  const existingTitles = new Set(spreadsheet.sheets.map((s) => s.title));
  const missingTabs = [
    DEFAULT_TABS.attendanceTab,
    DEFAULT_TABS.gradesTab,
    DEFAULT_TABS.studentsTab,
  ].filter((tab) => !existingTitles.has(tab));

  if (missingTabs.length > 0) {
    await fetchGoogleJson(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheet.id}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: {
              properties: {
                title,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );
  }

  const headerUpdates: Array<{ range: string; values: string[][] }> = [];
  if (missingTabs.includes(DEFAULT_TABS.studentsTab)) {
    headerUpdates.push({
      range: `'${DEFAULT_TABS.studentsTab}'!A1:D1`,
      values: [['NIS', 'Nama_Lengkap', 'Kelas', 'Email_Orang_Tua']],
    });
  }
  if (missingTabs.includes(DEFAULT_TABS.attendanceTab)) {
    headerUpdates.push({
      range: `'${DEFAULT_TABS.attendanceTab}'!A1:I1`,
      values: [['ID_Log', 'Tanggal', 'Waktu', 'NIS', 'Nama_Siswa', 'Kelas', 'Sesi_Mapel', 'Status', 'Keterangan']],
    });
  }
  if (missingTabs.includes(DEFAULT_TABS.gradesTab)) {
    headerUpdates.push({
      range: `'${DEFAULT_TABS.gradesTab}'!A1:L1`,
      values: [[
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
      ]],
    });
  }

  if (headerUpdates.length > 0) {
    await fetchGoogleJson(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheet.id}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: headerUpdates,
        }),
      }
    );
  }

  return getSpreadsheetMetadata(token, spreadsheet.id);
}

function toSafeNum(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const cleaned = value.replace(',', '.').replace(/[^0-9.-]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export async function loadSpreadsheetData(
  token: string,
  spreadsheetId: string,
  tabs: SheetTabNames
): Promise<{
  students: Student[];
  attendanceLogs: AttendanceLog[];
  grades: GradeRecord[];
}> {
  const ranges = [
    `'${tabs.studentsTab.replace(/'/g, "''")}'!A2:D1000`,
    `'${tabs.attendanceTab.replace(/'/g, "''")}'!A2:I3000`,
    `'${tabs.gradesTab.replace(/'/g, "''")}'!A2:L1000`,
  ];

  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const data = await fetchGoogleJson<{
    valueRanges?: Array<{ values?: string[][] }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${query}`, token);

  const studentRows = data.valueRanges?.[0]?.values ?? [];
  const attendanceRows = data.valueRanges?.[1]?.values ?? [];
  const gradeRows = data.valueRanges?.[2]?.values ?? [];

  const students: Student[] = studentRows
    .map((row, idx) => ({
      nis: String(row[0] ?? '').trim(),
      nama: String(row[1] ?? '').trim(),
      kelas: String(row[2] ?? '').trim(),
      emailOrtu: String(row[3] ?? '').trim(),
      rowIndex: idx + 2,
    }))
    .filter((s) => s.nis.length > 0 && s.nama.length > 0);

  const validStatuses = new Set<AttendanceStatus>(['Hadir', 'Terlambat', 'Izin', 'Sakit']);
  const attendanceLogs: AttendanceLog[] = attendanceRows
    .map((row, idx) => {
      const rawStatus = String(row[7] ?? 'Hadir').trim() as AttendanceStatus;
      return {
        id: String(row[0] ?? `LOG-${idx + 1}`).trim(),
        tanggal: String(row[1] ?? '').trim(),
        waktu: String(row[2] ?? '').trim(),
        nis: String(row[3] ?? '').trim(),
        nama: String(row[4] ?? '').trim(),
        kelas: String(row[5] ?? '').trim(),
        sesi: String(row[6] ?? '').trim(),
        status: validStatuses.has(rawStatus) ? rawStatus : 'Hadir',
        keterangan: String(row[8] ?? '').trim(),
        rowIndex: idx + 2,
      };
    })
    .filter((l) => l.nis.length > 0);

  const grades: GradeRecord[] = gradeRows
    .map((row, idx) => ({
      nis: String(row[0] ?? '').trim(),
      nama: String(row[1] ?? '').trim(),
      kelas: String(row[2] ?? '').trim(),
      totalHadir: toSafeNum(row[3]),
      totalSesi: toSafeNum(row[4]) || 14,
      persentaseHadir: toSafeNum(row[5]),
      keaktifan: toSafeNum(row[6]),
      tugas: toSafeNum(row[7]),
      uts: toSafeNum(row[8]),
      uas: toSafeNum(row[9]),
      nilaiAkhir: toSafeNum(row[10]),
      predikat: String(row[11] ?? 'C').trim() || 'C',
      rowIndex: idx + 2,
    }))
    .filter((g) => g.nis.length > 0);

  return { students, attendanceLogs, grades };
}

export async function appendAttendanceRows(
  token: string,
  spreadsheetId: string,
  attendanceTab: string,
  logs: Omit<AttendanceLog, 'rowIndex'>[]
): Promise<void> {
  if (logs.length === 0) return;
  const tabRange = `'${attendanceTab.replace(/'/g, "''")}'!A1`;
  const values = logs.map((l) => [
    l.id,
    l.tanggal,
    l.waktu,
    l.nis,
    l.nama,
    l.kelas,
    l.sesi,
    l.status,
    l.keterangan,
  ]);

  await fetchGoogleJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      tabRange
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values }),
    }
  );
}

export async function appendStudentsAndGrades(
  token: string,
  spreadsheetId: string,
  tabs: SheetTabNames,
  newStudents: Student[],
  existingGradeRowCount: number,
  totalSessions: number,
  weights: GradeWeights
): Promise<void> {
  if (newStudents.length === 0) return;

  const studentRange = `'${tabs.studentsTab.replace(/'/g, "''")}'!A1`;
  await fetchGoogleJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      studentRange
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        values: newStudents.map((s) => [s.nis, s.nama, s.kelas, s.emailOrtu ?? '']),
      }),
    }
  );

  // Append matching formula rows into Rekap_Penilaian if gradesTab is separate
  if (tabs.gradesTab !== tabs.studentsTab) {
    const startRow = existingGradeRowCount + 2;
    const gradeRange = `'${tabs.gradesTab.replace(/'/g, "''")}'!A1`;
    const gradeValues = newStudents.map((s, idx) =>
      buildGradeFormulaRow(startRow + idx, s, tabs.attendanceTab, totalSessions, weights, {
        keaktifan: 80,
        tugas: 80,
        uts: 80,
        uas: 80,
      })
    );

    await fetchGoogleJson(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
        gradeRange
      )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ values: gradeValues }),
      }
    );
  }
}

export async function updateGradeRows(
  token: string,
  spreadsheetId: string,
  tabs: SheetTabNames,
  updatedGrades: GradeRecord[],
  weights: GradeWeights
): Promise<void> {
  if (updatedGrades.length === 0) return;

  const data = updatedGrades
    .filter((g) => typeof g.rowIndex === 'number' && g.rowIndex >= 2)
    .map((g) => {
      const rowNum = g.rowIndex!;
      const rowValues = buildGradeFormulaRow(
        rowNum,
        { nis: g.nis, nama: g.nama, kelas: g.kelas },
        tabs.attendanceTab,
        g.totalSesi || 14,
        weights,
        {
          keaktifan: g.keaktifan,
          tugas: g.tugas,
          uts: g.uts,
          uas: g.uas,
        }
      );
      return {
        range: `'${tabs.gradesTab.replace(/'/g, "''")}'!A${rowNum}:L${rowNum}`,
        values: [rowValues],
      };
    });

  if (data.length === 0) return;

  await fetchGoogleJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    }
  );
}

export async function deleteSheetRow(
  token: string,
  spreadsheetId: string,
  sheetId: number,
  oneBasedRowIndex: number
): Promise<void> {
  if (oneBasedRowIndex < 2) return;
  const zeroBasedStart = oneBasedRowIndex - 1;
  await fetchGoogleJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: zeroBasedStart,
                endIndex: zeroBasedStart + 1,
              },
            },
          },
        ],
      }),
    }
  );
}
