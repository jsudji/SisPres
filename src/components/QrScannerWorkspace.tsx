import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  ImageUp,
  Keyboard,
  Loader2,
  Send,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AttendanceLog,
  AttendanceStatus,
  ConnectedSpreadsheet,
  PendingScanItem,
  Student,
} from '../types';
import {
  getCurrentTimeString,
  getTodayIsoDate,
  parseQrPayload,
  playScanFeedback,
} from '../utils/qrPayload';

interface QrScannerWorkspaceProps {
  isAuthenticated: boolean;
  connectedSheet: ConnectedSpreadsheet | null;
  students: Student[];
  attendanceLogs: AttendanceLog[];
  pendingQueue: PendingScanItem[];
  onChangePendingQueue: React.Dispatch<React.SetStateAction<PendingScanItem[]>>;
  isSyncing: boolean;
  onRequestSaveQueue: (items: PendingScanItem[]) => void;
  onRequestDeleteLog: (log: AttendanceLog) => void;
  onGoToSheetsSetup: () => void;
}

const SESSION_OPTIONS = [
  'Pertemuan 01 - Berpikir Komputasional',
  'Pertemuan 02 - Algoritma & Pemrograman',
  'Pertemuan 03 - Struktur Data Dasar',
  'Pertemuan 04 - Sistem Komputer',
  'Pertemuan 05 - Jaringan Komputer & Internet',
  'Pertemuan 06 - Analisis Data & Spreadsheet',
  'Praktikum Lab Informatika',
];

export const QrScannerWorkspace: React.FC<QrScannerWorkspaceProps> = ({
  isAuthenticated,
  connectedSheet,
  students,
  attendanceLogs,
  pendingQueue,
  onChangePendingQueue,
  isSyncing,
  onRequestSaveQueue,
  onRequestDeleteLog,
  onGoToSheetsSetup,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [sessionName, setSessionName] = useState(SESSION_OPTIONS[0]);
  const [customSession, setCustomSession] = useState('');
  const [scanDate, setScanDate] = useState(getTodayIsoDate);
  const [scanStatus, setScanStatus] = useState<AttendanceStatus>('Hadir');
  const [manualInput, setManualInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [lastScannedBanner, setLastScannedBanner] = useState<{
    type: 'success' | 'duplicate' | 'warning';
    title: string;
    detail: string;
  } | null>(null);

  const activeSession = customSession.trim() || sessionName;

  const studentByNis = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of students) {
      map.set(s.nis.toLowerCase(), s);
    }
    return map;
  }, [students]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    const overlay = overlayRef.current;
    if (overlay) {
      const ctx = overlay.getContext('2d');
      ctx?.clearRect(0, 0, overlay.width, overlay.height);
    }
    setIsCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleDecodedRawQr = useCallback(
    (rawText: string) => {
      const parsed = parseQrPayload(rawText);
      if (!parsed) {
        if (soundEnabled) playScanFeedback('error');
        setLastScannedBanner({
          type: 'warning',
          title: 'QR Code Tidak Terbaca',
          detail: 'Format QR tidak mengandung NIS atau identitas siswa yang valid.',
        });
        return;
      }

      const matchedStudent = studentByNis.get(parsed.nis.toLowerCase());
      const resolvedNis = matchedStudent?.nis ?? parsed.nis;
      const resolvedNama = matchedStudent?.nama ?? parsed.nama ?? `Siswa (${parsed.nis})`;
      const resolvedKelas = matchedStudent?.kelas ?? parsed.kelas ?? '-';

      const alreadyInSheet = attendanceLogs.some(
        (log) =>
          log.nis.toLowerCase() === resolvedNis.toLowerCase() &&
          log.tanggal === scanDate &&
          log.sesi === activeSession
      );

      const alreadyInQueue = pendingQueue.some(
        (item) =>
          item.nis.toLowerCase() === resolvedNis.toLowerCase() &&
          item.tanggal === scanDate &&
          item.sesi === activeSession
      );

      if (alreadyInSheet || alreadyInQueue) {
        if (soundEnabled) playScanFeedback('duplicate');
        setLastScannedBanner({
          type: 'duplicate',
          title: `${resolvedNama} (${resolvedNis})`,
          detail: alreadyInQueue
            ? 'Sudah masuk dalam antrean siap simpan untuk sesi ini.'
            : 'Sudah tercatat pada sesi dan tanggal ini di Google Sheets.',
        });
        return;
      }

      if (soundEnabled) playScanFeedback('success');

      const newItem: PendingScanItem = {
        tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        nis: resolvedNis,
        nama: resolvedNama,
        kelas: resolvedKelas,
        tanggal: scanDate,
        waktu: getCurrentTimeString(),
        sesi: activeSession,
        status: scanStatus,
        keterangan: matchedStudent ? 'Scan QR Kartu Siswa' : 'Scan QR (Belum di Daftar Siswa)',
        isRegistered: Boolean(matchedStudent),
        alreadyLoggedInSession: false,
      };

      onChangePendingQueue((prev) => [newItem, ...prev]);
      setLastScannedBanner({
        type: 'success',
        title: `${resolvedNama} · ${resolvedKelas}`,
        detail: `NIS ${resolvedNis} ditandai ${scanStatus} pada ${newItem.waktu}.`,
      });
    },
    [
      activeSession,
      attendanceLogs,
      onChangePendingQueue,
      pendingQueue,
      scanDate,
      scanStatus,
      soundEnabled,
      studentByNis,
    ]
  );

  const scanFrameLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const overlay = overlayRef.current;
    if (!video || !canvas || !overlay) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const oCtx = overlay.getContext('2d');
      if (ctx && oCtx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });

        oCtx.clearRect(0, 0, overlay.width, overlay.height);

        if (code) {
          const loc = code.location;
          oCtx.strokeStyle = '#16a34a';
          oCtx.lineWidth = 4;
          oCtx.beginPath();
          oCtx.moveTo(loc.topLeftCorner.x, loc.topLeftCorner.y);
          oCtx.lineTo(loc.topRightCorner.x, loc.topRightCorner.y);
          oCtx.lineTo(loc.bottomRightCorner.x, loc.bottomRightCorner.y);
          oCtx.lineTo(loc.bottomLeftCorner.x, loc.bottomLeftCorner.y);
          oCtx.closePath();
          oCtx.stroke();

          const now = Date.now();
          if (
            code.data !== lastScannedRef.current.code ||
            now - lastScannedRef.current.time > 2400
          ) {
            lastScannedRef.current = { code: code.data, time: now };
            handleDecodedRawQr(code.data);
          }
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanFrameLoop);
  }, [handleDecodedRawQr]);

  const startCamera = async (deviceIdOverride?: string) => {
    setCameraError(null);
    stopCamera();

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser Anda tidak mendukung akses webcam. Gunakan unggah gambar QR atau input NIS manual.');
      return;
    }

    try {
      const targetId = deviceIdOverride ?? selectedCameraId;
      const constraints: MediaStreamConstraints = {
        video: targetId
          ? { deviceId: { exact: targetId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices.filter((d) => d.kind === 'videoinput');
      setCameras(videoDevices);
      if (!targetId && videoDevices.length > 0) {
        const activeTrack = stream.getVideoTracks()[0];
        const activeDeviceId = activeTrack?.getSettings()?.deviceId;
        if (activeDeviceId) setSelectedCameraId(activeDeviceId);
      }

      setIsCameraActive(true);
      rafRef.current = requestAnimationFrame(scanFrameLoop);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Izin kamera ditolak atau perangkat tidak ditemukan.';
      setCameraError(
        `Tidak dapat mengakses webcam (${message}). Pastikan izin kamera aktif atau gunakan input manual.`
      );
      stopCamera();
    }
  };

  useEffect(() => {
    if (isCameraActive) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(scanFrameLoop);
    }
  }, [isCameraActive, scanFrameLoop]);

  const handleImageFileScan = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const offscreen = document.createElement('canvas');
        offscreen.width = img.width;
        offscreen.height = img.height;
        const ctx = offscreen.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, offscreen.width, offscreen.height);
        const decoded = jsQR(data.data, data.width, data.height);
        if (decoded?.data) {
          handleDecodedRawQr(decoded.data);
        } else {
          if (soundEnabled) playScanFeedback('error');
          setLastScannedBanner({
            type: 'warning',
            title: 'QR Code Tidak Ditemukan pada Gambar',
            detail: 'Pastikan gambar kartu QR jelas dan memiliki pencahayaan cukup.',
          });
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    handleDecodedRawQr(manualInput);
    setManualInput('');
  };

  const sessionLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return attendanceLogs
      .filter((log) => log.tanggal === scanDate && log.sesi === activeSession)
      .filter(
        (log) =>
          !q ||
          log.nis.toLowerCase().includes(q) ||
          log.nama.toLowerCase().includes(q) ||
          log.kelas.toLowerCase().includes(q)
      )
      .slice()
      .reverse();
  }, [attendanceLogs, scanDate, activeSession, searchQuery]);

  const statusCounts = useMemo(() => {
    const counts = { Hadir: 0, Terlambat: 0, Izin: 0, Sakit: 0 };
    for (const log of attendanceLogs) {
      if (log.tanggal === scanDate && log.sesi === activeSession) {
        counts[log.status] += 1;
      }
    }
    return counts;
  }, [attendanceLogs, scanDate, activeSession]);

  return (
    <div className="space-y-6">
      {(!isAuthenticated || !connectedSheet) && (
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-amber-950">
                {!isAuthenticated
                  ? 'Google Sheets belum terhubung'
                  : 'Pilih atau buat file Google Sheets terlebih dahulu'}
              </p>
              <p className="mt-0.5 text-xs text-amber-800">
                Anda dapat mencoba pindai QR sekarang, namun untuk menyimpan presensi ke database
                penilaian, hubungkan Google Sheets Anda.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToSheetsSetup}
            className="whitespace-nowrap rounded-lg bg-amber-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-amber-900"
          >
            Atur Google Sheets
          </button>
        </div>
      )}

      {/* Session & Mode Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="grid gap-4 md:grid-cols-12">
          <label className="md:col-span-5">
            <span className="block text-xs font-medium text-slate-700">Sesi / Pertemuan Mapel</span>
            <select
              value={sessionName}
              onChange={(e) => {
                setSessionName(e.target.value);
                setCustomSession('');
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {SESSION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="md:col-span-3">
            <span className="block text-xs font-medium text-slate-700">Atau Nama Sesi Kustom</span>
            <input
              type="text"
              value={customSession}
              onChange={(e) => setCustomSession(e.target.value)}
              placeholder="Opsional (mis. Ujian Praktik)"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="md:col-span-2">
            <span className="block text-xs font-medium text-slate-700">Tanggal</span>
            <input
              type="date"
              value={scanDate}
              onChange={(e) => setScanDate(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <div className="md:col-span-2">
            <span className="block text-xs font-medium text-slate-700">Status Default Pindai</span>
            <select
              value={scanStatus}
              onChange={(e) => setScanStatus(e.target.value as AttendanceStatus)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="Hadir">Hadir</option>
              <option value="Terlambat">Terlambat</option>
              <option value="Izin">Izin</option>
              <option value="Sakit">Sakit</option>
            </select>
          </div>
        </div>
      </section>

      {/* Two-Zone Scanner + Queue/Log Workspace */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left Zone (7 cols): Webcam Viewport */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Pemindai QR Kartu Siswa
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Arahkan kartu QR siswa ke webcam · {activeSession}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {cameras.length > 1 && (
                <select
                  aria-label="Pilih Kamera"
                  value={selectedCameraId}
                  onChange={(e) => {
                    setSelectedCameraId(e.target.value);
                    if (isCameraActive) {
                      void startCamera(e.target.value);
                    }
                  }}
                  className="max-w-44 truncate rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700"
                >
                  {cameras.map((cam, idx) => (
                    <option key={cam.deviceId} value={cam.deviceId}>
                      {cam.label || `Kamera ${idx + 1}`}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                aria-label={soundEnabled ? 'Matikan suara beep' : 'Aktifkan suara beep'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50"
                title={soundEnabled ? 'Suara Aktif' : 'Suara Nonaktif'}
              >
                {soundEnabled ? (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <ImageUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Unggah Gambar QR</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFileScan}
                className="hidden"
              />

              {!isCameraActive ? (
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Aktifkan Kamera</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100"
                >
                  <CameraOff className="h-4 w-4" aria-hidden="true" />
                  <span>Matikan Kamera</span>
                </button>
              )}
            </div>
          </div>

          {/* Camera Viewport */}
          <div className="relative mt-4 aspect-video w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${isCameraActive ? 'block' : 'hidden'}`}
            />
            <canvas ref={canvasRef} className="hidden" />
            <canvas
              ref={overlayRef}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />

            {isCameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-48 w-48 rounded-lg border-2 border-white/50 shadow-[0_0_0_9999px_rgba(2,6,23,0.28)]" />
              </div>
            )}

            {!isCameraActive && (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-300">
                  <Camera className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-medium text-slate-100">
                  Kamera Webcam Belum Aktif
                </p>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-400">
                  Klik &ldquo;Aktifkan Kamera&rdquo; untuk mulai memindai kartu QR siswa secara
                  otomatis, atau gunakan input NIS di bawah ini.
                </p>
                {cameraError && (
                  <p className="mt-3 max-w-md rounded-lg border border-red-800/60 bg-red-950/60 px-3 py-2 text-xs text-red-200">
                    {cameraError}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Latest Scan Banner */}
          {lastScannedBanner && (
            <div
              className={`mt-4 flex items-start gap-3 rounded-lg border p-3.5 ${
                lastScannedBanner.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : lastScannedBanner.type === 'duplicate'
                    ? 'border-amber-200 bg-amber-50 text-amber-950'
                    : 'border-red-200 bg-red-50 text-red-950'
              }`}
            >
              {lastScannedBanner.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              ) : lastScannedBanner.type === 'duplicate' ? (
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{lastScannedBanner.title}</p>
                <p className="mt-0.5 text-xs opacity-90">{lastScannedBanner.detail}</p>
              </div>
            </div>
          )}

          {/* Manual / USB Barcode Gun Fallback */}
          <form onSubmit={handleManualSubmit} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Keyboard
                className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Input manual NIS atau hasil pindai scanner USB lalu tekan Enter..."
                className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
            >
              Catat ke Antrean
            </button>
          </form>
        </section>

        {/* Right Zone (5 cols): Antrean Siap Simpan + Log Sesi */}
        <div className="space-y-6 lg:col-span-5">
          {/* Antrean Siap Kirim ke Google Sheets */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Antrean Siap Simpan ({pendingQueue.length})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Periksa hasil pindai sebelum dikirim ke tab Log_Presensi.
                </p>
              </div>
              {pendingQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangePendingQueue([])}
                  disabled={isSyncing}
                  className="whitespace-nowrap text-xs font-medium text-slate-500 hover:text-red-600"
                >
                  Bersihkan
                </button>
              )}
            </div>

            {pendingQueue.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                Belum ada kartu yang dipindai pada antrean saat ini.
              </p>
            ) : (
              <>
                <ul className="mt-3 max-h-64 divide-y divide-slate-100 overflow-y-auto">
                  {pendingQueue.map((item) => (
                    <li key={item.tempId} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{item.nama}</p>
                        <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                          {item.nis} · {item.kelas} · {item.waktu}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Ubah status ${item.nama}`}
                          value={item.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value as AttendanceStatus;
                            onChangePendingQueue((prev) =>
                              prev.map((p) =>
                                p.tempId === item.tempId ? { ...p, status: nextStatus } : p
                              )
                            );
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                        >
                          <option value="Hadir">Hadir</option>
                          <option value="Terlambat">Terlambat</option>
                          <option value="Izin">Izin</option>
                          <option value="Sakit">Sakit</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            onChangePendingQueue((prev) =>
                              prev.filter((p) => p.tempId !== item.tempId)
                            )
                          }
                          aria-label={`Hapus ${item.nama} dari antrean`}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    disabled={isSyncing || !isAuthenticated || !connectedSheet}
                    onClick={() => {
                      const itemsToSave = [...pendingQueue];
                      onRequestSaveQueue(itemsToSave);
                    }}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
                  >
                    {isSyncing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span>
                      Simpan {pendingQueue.length} Presensi ke Google Sheets
                    </span>
                  </button>
                  {(!isAuthenticated || !connectedSheet) && (
                    <p className="mt-2 text-center text-xs text-amber-700">
                      Hubungkan Google Sheets terlebih dahulu untuk mengirim antrean.
                    </p>
                  )}
                </div>
              </>
            )}
          </section>

          {/* Ringkasan & Log Presensi Tersimpan */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Tercatat di Google Sheets
              </h3>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {scanDate}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-y border-slate-100 py-2.5 text-xs text-slate-600 font-mono tabular-nums">
              <span>Hadir: <strong className="text-emerald-700">{statusCounts.Hadir}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Terlambat: <strong className="text-amber-700">{statusCounts.Terlambat}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Izin/Sakit: <strong className="text-slate-900">{statusCounts.Izin + statusCounts.Sakit}</strong></span>
            </div>

            <div className="mt-3">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari NIS atau nama siswa..."
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {sessionLogs.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                Belum ada catatan presensi tersimpan untuk sesi dan tanggal ini.
              </p>
            ) : (
              <ul className="mt-3 max-h-72 divide-y divide-slate-100 overflow-y-auto">
                {sessionLogs.map((log) => (
                  <li key={`${log.id}-${log.rowIndex}`} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{log.nama}</p>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                        {log.nis} · {log.waktu} ·{' '}
                        <span
                          className={
                            log.status === 'Hadir'
                              ? 'font-medium text-emerald-700'
                              : log.status === 'Terlambat'
                                ? 'font-medium text-amber-700'
                                : 'font-medium text-slate-700'
                          }
                        >
                          {log.status}
                        </span>
                      </p>
                    </div>
                    {typeof log.rowIndex === 'number' && (
                      <button
                        type="button"
                        onClick={() => onRequestDeleteLog(log)}
                        disabled={isSyncing}
                        aria-label={`Hapus presensi ${log.nama}`}
                        className="rounded p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
