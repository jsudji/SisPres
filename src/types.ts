export type AttendanceStatus = 'Hadir' | 'Terlambat' | 'Izin' | 'Sakit';

export type ActiveTab = 'scanner' | 'gradebook' | 'cards' | 'sheets';

export interface Student {
  nis: string;
  nama: string;
  kelas: string;
  emailOrtu?: string;
  rowIndex?: number;
}

export interface AttendanceLog {
  id: string;
  tanggal: string;
  waktu: string;
  nis: string;
  nama: string;
  kelas: string;
  sesi: string;
  status: AttendanceStatus;
  keterangan: string;
  rowIndex?: number;
}

export interface GradeRecord {
  nis: string;
  nama: string;
  kelas: string;
  totalHadir: number;
  totalSesi: number;
  persentaseHadir: number;
  keaktifan: number;
  tugas: number;
  uts: number;
  uas: number;
  nilaiAkhir: number;
  predikat: string;
  rowIndex?: number;
}

export interface GradeWeights {
  kehadiran: number;
  keaktifan: number;
  tugas: number;
  uts: number;
  uas: number;
}

export interface SheetTabNames {
  studentsTab: string;
  attendanceTab: string;
  gradesTab: string;
}

export interface SheetMetadata {
  sheetId: number;
  title: string;
}

export interface ConnectedSpreadsheet {
  id: string;
  title: string;
  url: string;
  sheets: SheetMetadata[];
  tabs: SheetTabNames;
}

export interface SpreadsheetSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface PendingScanItem {
  tempId: string;
  nis: string;
  nama: string;
  kelas: string;
  tanggal: string;
  waktu: string;
  sesi: string;
  status: AttendanceStatus;
  keterangan: string;
  isRegistered: boolean;
  alreadyLoggedInSession: boolean;
}

export interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  description: string;
  affectedItems?: string[];
  confirmLabel: string;
  variant?: 'primary' | 'danger';
  onConfirm: () => Promise<void> | void;
}
