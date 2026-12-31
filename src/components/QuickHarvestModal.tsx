import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import type {
  AiPhotoAnalysisResult,
  FarmFinanceEntry,
  FarmPlot,
  HarvestRecord,
  LanguageCode,
  MarketPriceItem,
} from '../types/kompos';
import {
  formatIdr,
  getGradePriceFactor,
  inferFinanceCategory,
  matchMarketPrice,
  parseHarvestOffline,
  type ParsedHarvestSuggestion,
} from '../utils/smartHarvest';

interface QuickHarvestModalProps {
  isOpen: boolean;
  plots: FarmPlot[];
  harvests: HarvestRecord[];
  marketPrices: MarketPriceItem[];
  language: LanguageCode;
  isEffectiveOnline: boolean;
  onClose: () => void;
  onSave: (harvest: HarvestRecord) => void;
  onSaveFinanceEntry: (entry: FarmFinanceEntry) => void;
}

interface PendingBatchItem {
  harvest: HarvestRecord;
  recordToFinance: boolean;
  pricePerKg: number;
}

const DEFAULT_SAMPLE_PHOTO = '/src/assets/images/kompos_harvest_chili_1795952209355.jpg';

const SMART_EXAMPLES = [
  'Panen 35,5 kg cabai rawit merah Blok A grade A mulus bebas bercak, sudah laku tunai ikut harga pasar',
  '2 karung kompos vermikultur matang dari Batu, grade A, Rp 3.000/kg masuk kas',
  'Pakcoy organik Lembang 18 kg kemarin grade B agak campur ukuran',
];

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayIso(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

export const QuickHarvestModal: React.FC<QuickHarvestModalProps> = ({
  isOpen,
  plots,
  harvests,
  marketPrices,
  language,
  isEffectiveOnline,
  onClose,
  onSave,
  onSaveFinanceEntry,
}) => {
  const todayIso = getTodayIso();
  const [plotId, setPlotId] = useState(plots[0]?.id || 'plot-01');
  const [harvestDate, setHarvestDate] = useState(todayIso);
  const [commodity, setCommodity] = useState('Cabai Rawit Merah Organik');
  const [weightKg, setWeightKg] = useState('32');
  const [grade, setGrade] = useState<HarvestRecord['grade']>('Grade A');
  const [pricePerKg, setPricePerKg] = useState('46500');
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState(DEFAULT_SAMPLE_PHOTO);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoMime, setPhotoMime] = useState('image/jpeg');
  const [recordToFinance, setRecordToFinance] = useState(true);

  // Smart Input state (natural language + voice + AI photo grade)
  const [smartText, setSmartText] = useState('');
  const [isParsingSmart, setIsParsingSmart] = useState(false);
  const [smartBanner, setSmartBanner] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
    source?: 'ai' | 'offline';
    confidencePct?: number;
  } | null>(null);
  const [isGradingPhoto, setIsGradingPhoto] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Multi-batch daily queue
  const [batchQueue, setBatchQueue] = useState<PendingBatchItem[]>([]);
  const [showTodayList, setShowTodayList] = useState(false);

  // Reset date default if reopened on a new day
  useEffect(() => {
    if (isOpen) {
      setHarvestDate(getTodayIso());
      if (!plots.some((p) => p.id === plotId) && plots[0]) {
        setPlotId(plots[0].id);
      }
    } else if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }, [isOpen, plots, plotId]);

  const selectedPlot = useMemo(
    () => plots.find((p) => p.id === plotId) || plots[0],
    [plots, plotId]
  );

  const matchedMarket = useMemo(
    () => matchMarketPrice(commodity, marketPrices),
    [commodity, marketPrices]
  );

  const suggestedPricePerKg = useMemo(() => {
    if (!matchedMarket) return null;
    return Math.round((matchedMarket.pricePerKg * getGradePriceFactor(grade)) / 500) * 500;
  }, [matchedMarket, grade]);

  const numericWeight = Math.max(0, Number(weightKg) || 0);
  const numericPrice = Math.max(0, Number(pricePerKg) || 0);
  const estimatedTotal = Math.round(numericWeight * numericPrice);

  // Daily statistics for the chosen harvestDate
  const dailyStats = useMemo(() => {
    const items = harvests.filter((h) => h.date === harvestDate);
    const totalKg = items.reduce((acc, h) => acc + h.weightKg, 0);
    const totalRevenue = items.reduce((acc, h) => acc + h.revenueIdr, 0);
    const gradeACount = items.filter((h) => h.grade === 'Grade A').length;
    const gradeARatio = items.length > 0 ? Math.round((gradeACount / items.length) * 100) : 0;
    return { items, totalKg, totalRevenue, gradeARatio };
  }, [harvests, harvestDate]);

  const queueTotals = useMemo(() => {
    const totalKg = batchQueue.reduce((sum, b) => sum + b.harvest.weightKg, 0);
    const totalRevenue = batchQueue.reduce((sum, b) => sum + b.harvest.revenueIdr, 0);
    return { totalKg, totalRevenue };
  }, [batchQueue]);

  if (!isOpen) return null;

  const applySuggestion = (sug: ParsedHarvestSuggestion) => {
    if (plots.some((p) => p.id === sug.plotId)) {
      setPlotId(sug.plotId);
    }
    setCommodity(sug.commodity);
    setWeightKg(String(sug.weightKg));
    setGrade(sug.grade);
    setPricePerKg(String(sug.pricePerKg));
    setHarvestDate(sug.date);
    setNotes(sug.notes);
    setRecordToFinance(sug.recordToFinance);
    setSmartBanner({
      kind: 'success',
      text: sug.reasoning,
      source: sug.source,
      confidencePct: sug.confidencePct,
    });
  };

  const handleSmartParse = async (overrideText?: string) => {
    const input = (overrideText ?? smartText).trim();
    if (!input) {
      setSmartBanner({
        kind: 'info',
        text: 'Tulis singkat hasil panen atau tekan tombol suara untuk mengisi form otomatis.',
      });
      return;
    }

    if (!isEffectiveOnline) {
      const localResult = parseHarvestOffline(input, plots, marketPrices);
      applySuggestion(localResult);
      return;
    }

    setIsParsingSmart(true);
    setSmartBanner(null);
    try {
      const res = await fetch('/api/ai/parse-harvest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: input, language }),
      });
      const data = (await res.json()) as ParsedHarvestSuggestion & { error?: string };
      if (!res.ok) {
        setSmartBanner({
          kind: 'error',
          text: data.error || 'Gagal mengurai catatan panen cerdas.',
        });
        return;
      }
      applySuggestion(data);
    } catch {
      setSmartBanner({
        kind: 'error',
        text: 'Koneksi ke server AI terputus. Periksa jaringan atau aktifkan mode offline.',
      });
    } finally {
      setIsParsingSmart(false);
    }
  };

  const handleToggleVoice = async () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    if (!isEffectiveOnline) {
      setSmartBanner({
        kind: 'info',
        text: 'Transkripsi suara membutuhkan koneksi internet. Saat offline, ketik catatan singkat di kolom atas.',
      });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setSmartBanner({
        kind: 'error',
        text: 'Perangkat ini tidak mendukung perekaman suara langsung.',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        if (blob.size < 400) return;

        setIsTranscribing(true);
        setSmartBanner(null);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          const res = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: base64, mimeType: mime, language }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok || !data.text) {
            setSmartBanner({
              kind: 'error',
              text: data.error || 'Suara belum berhasil diubah menjadi teks.',
            });
            return;
          }
          setSmartText(data.text);
          await handleSmartParse(data.text);
        } catch {
          setSmartBanner({
            kind: 'error',
            text: 'Gagal mengirim rekaman suara untuk transkripsi.',
          });
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setSmartBanner({
        kind: 'info',
        text: 'Merekam suara... Sebutkan lahan, komoditas, berat (kg), dan kualitas panen, lalu tekan Hentikan.',
      });
    } catch {
      setSmartBanner({
        kind: 'error',
        text: 'Izin mikrofon ditolak atau tidak tersedia pada browser ini.',
      });
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoMime(file.type || 'image/jpeg');
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result);
      setPhotoUrl(dataUrl);
      setPhotoBase64(dataUrl);
      setSmartBanner({
        kind: 'info',
        text: 'Foto panen siap. Tekan "Nilai Mutu AI" untuk otomatis mendeteksi Grade dan catatan kualitas.',
      });
    };
    reader.readAsDataURL(file);
  };

  const handleAutoGradePhoto = async () => {
    if (!isEffectiveOnline) {
      setSmartBanner({
        kind: 'info',
        text: 'Penilaian mutu foto otomatis memerlukan koneksi internet aktif.',
      });
      return;
    }

    setIsGradingPhoto(true);
    setSmartBanner(null);
    try {
      let base64 = photoBase64;
      let mime = photoMime;
      if (!base64) {
        const imgRes = await fetch(photoUrl);
        const blob = await imgRes.blob();
        mime = blob.type || 'image/jpeg';
        base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      }

      const res = await fetch('/api/ai/analyze-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: mime,
          mode: 'harvest',
          language,
          commodityHint: commodity,
        }),
      });
      const data = (await res.json()) as AiPhotoAnalysisResult & { error?: string };
      if (!res.ok) {
        setSmartBanner({
          kind: 'error',
          text: data.error || 'Gagal menilai mutu foto panen.',
        });
        return;
      }

      const gLower = (data.grade || '').toLowerCase();
      const detectedGrade: HarvestRecord['grade'] = gLower.includes('c')
        ? 'Grade C'
        : gLower.includes('b')
          ? 'Grade B'
          : 'Grade A';
      setGrade(detectedGrade);
      if (matchedMarket) {
        const nextPrice =
          Math.round((matchedMarket.pricePerKg * getGradePriceFactor(detectedGrade)) / 500) * 500;
        setPricePerKg(String(nextPrice));
      }
      setNotes(
        `${data.summary} ${data.shelfLifeOrRecovery ? `Daya simpan: ${data.shelfLifeOrRecovery}.` : ''}`.trim()
      );
      setSmartBanner({
        kind: 'success',
        text: `Auto-grade foto selesai: ${detectedGrade} (${data.confidencePct}% yakin). Harga & catatan kualitas diperbarui.`,
        source: 'ai',
        confidencePct: data.confidencePct,
      });
    } catch {
      setSmartBanner({
        kind: 'error',
        text: 'Terjadi gangguan saat memproses analisis foto panen.',
      });
    } finally {
      setIsGradingPhoto(false);
    }
  };

  const handlePlotChange = (nextPlotId: string) => {
    setPlotId(nextPlotId);
    const nextPlot = plots.find((p) => p.id === nextPlotId);
    if (nextPlot) {
      const primary = nextPlot.commodity.split('&')[0].trim();
      setCommodity(primary);
      const mp = matchMarketPrice(primary, marketPrices);
      if (mp) {
        setPricePerKg(
          String(Math.round((mp.pricePerKg * getGradePriceFactor(grade)) / 500) * 500)
        );
      }
    }
  };

  const handleGradeChange = (nextGrade: HarvestRecord['grade']) => {
    setGrade(nextGrade);
    if (matchedMarket) {
      setPricePerKg(
        String(Math.round((matchedMarket.pricePerKg * getGradePriceFactor(nextGrade)) / 500) * 500)
      );
    }
  };

  const buildCurrentItem = (): PendingBatchItem => {
    const plot = selectedPlot;
    const weight = Math.max(0.5, Number(weightKg) || 10);
    const price = Math.max(1000, Number(pricePerKg) || 25000);
    const cleanCommodity = commodity.trim() || 'Hasil Panen Koperasi';
    return {
      harvest: {
        id: `harv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        plotId: plot?.id || plotId,
        plotName: plot?.name || 'Kebun KOMPOS',
        commodity: cleanCommodity,
        weightKg: Number(weight.toFixed(1)),
        grade,
        date: harvestDate || todayIso,
        revenueIdr: Math.round(weight * price),
        photoUrl,
        aiNotes: notes.trim() || 'Catatan panen harian koperasi KOMPOS.',
        farmerName: plot?.owner || 'Anggota Koperasi',
      },
      recordToFinance,
      pricePerKg: price,
    };
  };

  const commitBatchItem = (item: PendingBatchItem) => {
    onSave(item.harvest);
    if (item.recordToFinance) {
      onSaveFinanceEntry({
        id: `fin-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        date: item.harvest.date,
        type: 'Pemasukan',
        category: inferFinanceCategory(item.harvest.commodity),
        description: `Panen harian ${item.harvest.commodity} (${item.harvest.weightKg} kg · ${item.harvest.grade})`,
        amountIdr: item.harvest.revenueIdr,
        plotName: item.harvest.plotName,
      });
    }
  };

  const handleAddToQueue = () => {
    const item = buildCurrentItem();
    setBatchQueue((prev) => [...prev, item]);
    setSmartText('');
    setNotes('');
    setSmartBanner({
      kind: 'info',
      text: `${item.harvest.commodity} (${item.harvest.weightKg} kg) ditambahkan ke antrean batch. Silakan catat lahan berikutnya atau simpan semua.`,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (batchQueue.length > 0) {
      for (const item of batchQueue) {
        commitBatchItem(item);
      }
      setBatchQueue([]);
      onClose();
      return;
    }
    commitBatchItem(buildCurrentItem());
    setSmartText('');
    setNotes('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="harvest-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <h2
                id="harvest-modal-title"
                className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white"
              >
                Input Cerdas Panen Harian
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Catat cepat lewat kalimat alami, suara, atau auto-grade foto — terhubung ke harga pasar &amp; buku kas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Daily Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Panen {harvestDate === todayIso ? 'Hari Ini' : harvestDate}
              </p>
              <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                {dailyStats.totalKg.toFixed(1)} kg
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Nilai Tercatat</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 truncate">
                {formatIdr(dailyStats.totalRevenue)}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Batch Tercatat</p>
              <button
                type="button"
                onClick={() => setShowTodayList((v) => !v)}
                className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
              >
                {dailyStats.items.length} lot
              </button>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Rasio Grade A</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {dailyStats.gradeARatio}%
              </p>
            </div>
          </div>

          {showTodayList && dailyStats.items.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-1.5 text-xs">
              <p className="font-semibold text-slate-700 dark:text-slate-200">
                Riwayat Panen Tanggal {harvestDate}
              </p>
              {dailyStats.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 py-1 border-t border-slate-200/70 dark:border-slate-800/70"
                >
                  <span className="truncate text-slate-700 dark:text-slate-200">
                    {item.commodity} · {item.plotName}
                  </span>
                  <span className="font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {item.weightKg} kg · {item.grade}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Smart AI Natural Language & Voice Bar */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Isi Otomatis Cerdas ({isEffectiveOnline ? 'AI Aktif' : 'Parser Offline'})</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  disabled={isTranscribing}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                    isRecording
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                  }`}
                >
                  {isTranscribing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isRecording ? (
                    <Square className="w-3.5 h-3.5" />
                  ) : (
                    <Mic className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isTranscribing ? 'Memproses...' : isRecording ? 'Hentikan' : 'Suara'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={smartText}
                onChange={(e) => setSmartText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSmartParse();
                  }
                }}
                placeholder="Ketik: Panen 35 kg cabai rawit Blok A grade A mulus laku tunai..."
                className="flex-1 px-3 py-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => void handleSmartParse()}
                disabled={isParsingSmart || isTranscribing}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {isParsingSmart ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isParsingSmart ? 'Mengurai...' : 'Urai Cerdas'}</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SMART_EXAMPLES.map((ex, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setSmartText(ex);
                    void handleSmartParse(ex);
                  }}
                  className="text-left text-[11px] px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/80 bg-white/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 hover:border-emerald-500 cursor-pointer"
                >
                  Contoh {i + 1}: {ex.slice(0, 38)}…
                </button>
              ))}
            </div>

            {smartBanner && (
              <div
                className={`rounded-lg px-3 py-2 text-xs border flex items-start gap-2 ${
                  smartBanner.kind === 'success'
                    ? 'border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-200'
                    : smartBanner.kind === 'error'
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                }`}
              >
                {smartBanner.kind === 'success' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                )}
                <p className="leading-relaxed">
                  {smartBanner.source && (
                    <span className="font-semibold mr-1">
                      [{smartBanner.source === 'ai' ? 'AI' : 'Offline'}
                      {smartBanner.confidencePct ? ` ${smartBanner.confidencePct}%` : ''}]
                    </span>
                  )}
                  {smartBanner.text}
                </p>
              </div>
            )}
          </div>

          {/* Structured Editable Harvest Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Pilih Lahan / Kebun
                <select
                  value={plotId}
                  onChange={(e) => handlePlotChange(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {plots.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.owner})
                    </option>
                  ))}
                </select>
              </label>

              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                <div className="flex items-center justify-between">
                  <span>Tanggal Panen</span>
                  <span className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setHarvestDate(todayIso)}
                      className={`cursor-pointer ${
                        harvestDate === todayIso
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold underline'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Hari Ini
                    </button>
                    <button
                      type="button"
                      onClick={() => setHarvestDate(getYesterdayIso())}
                      className={`cursor-pointer ${
                        harvestDate === getYesterdayIso()
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold underline'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Kemarin
                    </button>
                  </span>
                </div>
                <input
                  type="date"
                  value={harvestDate}
                  onChange={(e) => setHarvestDate(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Nama Komoditas
                <input
                  type="text"
                  list="kompos-commodity-options"
                  value={commodity}
                  onChange={(e) => setCommodity(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </label>
              <datalist id="kompos-commodity-options">
                {marketPrices.map((mp) => (
                  <option key={mp.id} value={mp.commodity} />
                ))}
              </datalist>
            </div>

            {/* Weight + Quick Increments & Grade Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Bobot Panen (kg)
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[5, 10, 25, 50].map((inc) => (
                    <button
                      key={inc}
                      type="button"
                      onClick={() =>
                        setWeightKg(String(Number(((Number(weightKg) || 0) + inc).toFixed(1))))
                      }
                      className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      +{inc} kg
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mutu Panen (Auto-Skala Harga)
                </span>
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  {(['Grade A', 'Grade B', 'Grade C'] as HarvestRecord['grade'][]).map((g) => {
                    const active = grade === g;
                    const factor = Math.round(getGradePriceFactor(g) * 100);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => handleGradeChange(g)}
                        className={`py-2 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div>{g}</div>
                        <div className={`text-[10px] font-mono ${active ? 'text-emerald-100' : 'text-slate-400'}`}>
                          {factor}% harga
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Price & Live Revenue Preview */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-7 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="harvest-price-input" className="font-medium text-slate-700 dark:text-slate-300">
                    Harga Jual / kg (Rp)
                  </label>
                  {matchedMarket && suggestedPricePerKg && (
                    <button
                      type="button"
                      onClick={() => setPricePerKg(String(suggestedPricePerKg))}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      <TrendingUp className="w-3 h-3" />
                      <span>
                        Ikut Pasar ({formatIdr(suggestedPricePerKg)}/kg)
                      </span>
                    </button>
                  )}
                </div>
                <input
                  id="harvest-price-input"
                  type="number"
                  min="500"
                  step="500"
                  value={pricePerKg}
                  onChange={(e) => setPricePerKg(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>

              <div className="sm:col-span-5 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30">
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                  Estimasi Nilai Batch Ini
                </p>
                <p className="text-lg font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                  {formatIdr(estimatedTotal)}
                </p>
              </div>
            </div>

            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Catatan Kualitas / Lapangan
              <input
                type="text"
                placeholder="Misal: Kematangan seragam, panen pagi bebas residu"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </label>

            {/* Photo Preview + Upload + AI Auto-Grade */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <img
                src={photoUrl}
                alt="Pratinjau foto hasil panen"
                className="w-full sm:w-20 h-28 sm:h-20 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
              />
              <div className="flex-1 flex flex-col gap-2">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Dokumentasi visual panen untuk galeri koperasi &amp; penilaian mutu otomatis.
                </p>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-400 dark:border-slate-600 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Unggah Foto</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleAutoGradePhoto()}
                    disabled={isGradingPhoto}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 disabled:opacity-60 text-xs font-medium text-emerald-800 dark:text-emerald-300 cursor-pointer"
                  >
                    {isGradingPhoto ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    <span>{isGradingPhoto ? 'Menilai Foto...' : 'Nilai Mutu AI'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Finance Ledger Integration Toggle */}
            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={recordToFinance}
                onChange={(e) => setRecordToFinance(e.target.checked)}
                className="mt-0.5 accent-emerald-700"
              />
              <span className="text-slate-700 dark:text-slate-200">
                <strong>Otomatis catat pemasukan ke Buku Kas Keuangan (SDG 8)</strong> — menambahkan{' '}
                <span className="font-mono">{formatIdr(estimatedTotal)}</span> sebagai{' '}
                {inferFinanceCategory(commodity)}.
              </span>
            </label>

            {/* Pending Multi-Batch Queue */}
            {batchQueue.length > 0 && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/20 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-amber-900 dark:text-amber-200">
                    Antrean Panen Hari Ini ({batchQueue.length} batch)
                  </span>
                  <span className="font-mono font-semibold text-amber-900 dark:text-amber-200">
                    {queueTotals.totalKg.toFixed(1)} kg · {formatIdr(queueTotals.totalRevenue)}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {batchQueue.map((item) => (
                    <div
                      key={item.harvest.id}
                      className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900"
                    >
                      <span className="truncate text-slate-800 dark:text-slate-200">
                        {item.harvest.commodity} ({item.harvest.weightKg} kg · {item.harvest.grade})
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-slate-600 dark:text-slate-300">
                          {formatIdr(item.harvest.revenueIdr)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setBatchQueue((prev) =>
                              prev.filter((b) => b.harvest.id !== item.harvest.id)
                            )
                          }
                          aria-label="Hapus dari antrean"
                          className="text-rose-600 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Footer Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={handleAddToQueue}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-700/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Antrean Batch</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer"
                >
                  {batchQueue.length > 0
                    ? `Simpan Semua (${batchQueue.length})`
                    : 'Simpan Laporan Panen'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
