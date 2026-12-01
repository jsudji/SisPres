import { Student } from '../types';

export interface ParsedQrStudent {
  nis: string;
  nama?: string;
  kelas?: string;
  raw: string;
}

export function encodeStudentQrPayload(student: Pick<Student, 'nis' | 'nama' | 'kelas'>): string {
  return JSON.stringify({
    nis: student.nis.trim(),
    nama: student.nama.trim(),
    kelas: student.kelas.trim(),
  });
}

export function parseQrPayload(rawText: string): ParsedQrStudent | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 1. Try JSON payload: {"nis":"2026001","nama":"...","kelas":"..."}
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const nisVal = parsed.nis ?? parsed.id ?? parsed.NIS ?? parsed.ID;
      if (typeof nisVal === 'string' || typeof nisVal === 'number') {
        const nis = String(nisVal).trim();
        if (!nis) return null;
        return {
          nis,
          nama: typeof parsed.nama === 'string' ? parsed.nama.trim() : typeof parsed.name === 'string' ? parsed.name.trim() : undefined,
          kelas: typeof parsed.kelas === 'string' ? parsed.kelas.trim() : typeof parsed.class === 'string' ? parsed.class.trim() : undefined,
          raw: trimmed,
        };
      }
    } catch {
      // Fall through to delimited or plain text parsing
    }
  }

  // 2. Try delimited format: NIS|Nama|Kelas or NIS;Nama;Kelas
  const delimiter = trimmed.includes('|') ? '|' : trimmed.includes(';') ? ';' : null;
  if (delimiter) {
    const parts = trimmed.split(delimiter).map((p) => p.trim());
    if (parts[0]) {
      return {
        nis: parts[0],
        nama: parts[1] || undefined,
        kelas: parts[2] || undefined,
        raw: trimmed,
      };
    }
  }

  // 3. Plain NIS/ID string (single line without spaces or short ID)
  const firstLine = trimmed.split(/\r?\n/)[0].trim();
  if (firstLine) {
    return {
      nis: firstLine,
      raw: trimmed,
    };
  }

  return null;
}

let audioCtx: AudioContext | null = null;

export function playScanFeedback(type: 'success' | 'duplicate' | 'error'): void {
  try {
    const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    if (!audioCtx) {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (type === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1174.66, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (type === 'duplicate') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(440, now + 0.1);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  } catch {
    // Ignore audio errors if blocked by browser policy
  }
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeString(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}
