import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CalendarPlus,
  CheckCircle2,
  Circle,
  CloudRain,
  Download,
  Droplets,
  FlaskConical,
  Layers,
  RotateCcw,
  Sprout,
  Tractor,
  TrendingUp,
} from 'lucide-react';
import type { CareTask, FarmPlot, WeatherForecast } from '../types/kompos';

interface PmAasModuleProps {
  plots: FarmPlot[];
  weather: WeatherForecast | null;
  onAddTask: (task: CareTask) => void;
  onAskAssistant: (prompt: string) => void;
}

interface SopStep {
  id: string;
  phase: 'Persiapan' | 'Benih & Tanam' | 'Air AWD' | 'Nutrisi & Panen';
  title: string;
  dayRange: string;
  detail: string;
  toolSpec: string;
}

const STORAGE_KEY = 'kompos_pmaas_checklist_v1';

const PM_AAS_PRINCIPLES = [
  {
    code: '01',
    title: 'Tanam Rapat dalam Baris',
    desc: 'Sistem Tabela (Legowo 4:1 / 6:1) jarak dalam baris ±3 cm, 2–3 benih/titik, meningkatkan populasi hingga 800 ribu–1,2 juta rumpun/ha.',
  },
  {
    code: '02',
    title: 'Efisiensi Sumber Daya',
    desc: 'Pengaturan air berselang (AWD) dan pemupukan presisi tepat jenis, waktu, dosis, dan cara menekan pemborosan air & pupuk.',
  },
  {
    code: '03',
    title: 'Mekanisasi Pertanian',
    desc: 'Integrasi traktor rotavator, drum seeder / ATABELA, drone semprot, dan combine harvester untuk memangkas biaya tenaga kerja.',
  },
  {
    code: '04',
    title: 'Skala Luas Terintegrasi',
    desc: 'Pengelolaan berbasis klaster kelompok tani/korporasi agar jadwal tanam serempak, efisiensi alsintan tinggi, dan daya tawar kuat.',
  },
  {
    code: '05',
    title: 'Intensifikasi Produksi',
    desc: 'Optimalisasi lahan eksisting untuk mendongkrak produktivitas dari rata-rata 5–6 ton/ha menuju potensi 10–12,4 ton/ha.',
  },
  {
    code: '06',
    title: 'Teknologi Adaptif',
    desc: 'Penyesuaian varietas unggul baru (VUB), koreksi pH dolomit, kompos organik, dan jadwal tanam mengikuti kondisi cuaca lokal.',
  },
];

const SOP_STEPS: SopStep[] = [
  {
    id: 'step-tillage',
    phase: 'Persiapan',
    title: 'Olah Tanah I & II + Pengembalian Bahan Organik',
    dayRange: 'H-14 s/d H-7',
    detail:
      'Lumpurkan dan ratakan lahan sempurna. Dekomposisi jerami in-situ atau aplikasikan kompos matang minimal 3 ton/ha untuk mengangkat C-organik tanah.',
    toolSpec: 'Traktor Roda 2/4 + Rotavator',
  },
  {
    id: 'step-dolomite',
    phase: 'Persiapan',
    title: 'Koreksi pH Tanah dengan Dolomit',
    dayRange: 'H-7',
    detail:
      'Uji pH probe IoT: pH ≤ 5,5 beri 1.000 kg/ha dolomit; pH 5,5–6,0 beri 500 kg/ha; pH > 6,0 tidak perlu kapur tambahan agar serapan hara maksimal.',
    toolSpec: 'Sensor pH Probe + Spreader',
  },
  {
    id: 'step-seed',
    phase: 'Benih & Tanam',
    title: 'Seleksi, Perendaman & Pemeraman Benih VUB',
    dayRange: 'H-2 s/d H-1',
    detail:
      'Gunakan benih VUB berdaya kecambah >80% (misal Inpari 42 GSR / Inpari 47) 70–100 kg/ha. Rendam 12 jam dan peram 12 jam sampai radikula ±1 mm.',
    toolSpec: 'Karung Jaring + Air Bersih',
  },
  {
    id: 'step-tabela',
    phase: 'Benih & Tanam',
    title: 'Tabela pada Kondisi Tanah Macak-Macak',
    dayRange: '0 HST',
    detail:
      'Tanam langsung tanpa genangan dengan pola Legowo 4:1 atau 6:1 (lorong cahaya ±50 cm, dalam baris ±3 cm). Pastikan aman dari hujan lebat ±5 hari pertama.',
    toolSpec: 'Drum Seeder / ATABELA / TR4',
  },
  {
    id: 'step-awd-start',
    phase: 'Air AWD',
    title: 'Pengaturan Air Berselang AWD (Basah–Kering)',
    dayRange: '10–65 HST',
    detail:
      'Genangi 2–3 cm lalu biarkan surut alami hingga batas pipa pantau AWD sebelum diairi kembali untuk menghemat air dan memperdalam perakaran.',
    toolSpec: 'Pipa Pantau AWD + Sensor Kelembapan',
  },
  {
    id: 'step-npk',
    phase: 'Nutrisi & Panen',
    title: 'Pemupukan Dasar NPK Presisi',
    dayRange: '10–14 HST',
    detail:
      'Aplikasi NPK terukur 300–400 kg/ha sesuai kebutuhan lokasi saat tanah lembap agar tidak tercuci aliran air permukaan.',
    toolSpec: 'Granule Spreader / Dosis Terukur',
  },
  {
    id: 'step-urea-silica',
    phase: 'Nutrisi & Panen',
    title: 'Pupuk Susulan Urea (BWD) & Silika Cair',
    dayRange: '40–45 HST',
    detail:
      'Berikan Urea ±300 kg/ha bertahap sesuai pembacaan Bagan Warna Daun (BWD) dan semprotkan silika cair 3 L/ha untuk memperkokoh batang anti rebah.',
    toolSpec: 'BWD + Sprayer / Drone Pertanian',
  },
  {
    id: 'step-harvest',
    phase: 'Nutrisi & Panen',
    title: 'Pengeringan Akhir & Panen Mekanis',
    dayRange: '100–115 HST',
    detail:
      'Keringkan lahan 7–10 hari sebelum panen saat 90–95% malai menguning. Gunakan combine harvester untuk menekan susut hasil pascapanen.',
    toolSpec: 'Combine Harvester',
  },
];

function loadCheckedSteps(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export const PmAasModule: React.FC<PmAasModuleProps> = ({
  plots,
  weather,
  onAddTask,
  onAskAssistant,
}) => {
  const [selectedPlotId, setSelectedPlotId] = useState(plots[0]?.id || '');
  const [areaUnit, setAreaUnit] = useState<'ha' | 'sqm'>('ha');
  const [areaValue, setAreaValue] = useState('1');
  const [soilPhInput, setSoilPhInput] = useState<string>(
    String(plots[0]?.soilPh ?? 5.7)
  );
  const [seedRateKgHa, setSeedRateKgHa] = useState('85');
  const [npkRateKgHa, setNpkRateKgHa] = useState('350');
  const [legowoPattern, setLegowoPattern] = useState<'4:1' | '6:1'>('4:1');
  const [awdLevelCm, setAwdLevelCm] = useState('-10');
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>(loadCheckedSteps);
  const [scheduledToast, setScheduledToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(checkedSteps));
    } catch {
      // Ignore storage error
    }
  }, [checkedSteps]);

  const selectedPlot = useMemo(
    () => plots.find((p) => p.id === selectedPlotId) || plots[0],
    [plots, selectedPlotId]
  );

  const handleSyncFromPlot = (plotId: string) => {
    setSelectedPlotId(plotId);
    const p = plots.find((item) => item.id === plotId);
    if (p) {
      setSoilPhInput(String(p.soilPh));
      setAreaUnit('sqm');
      setAreaValue(String(p.areaSqm));
    }
  };

  const areaHa = useMemo(() => {
    const raw = Math.max(0.01, Number(areaValue) || 1);
    return areaUnit === 'ha' ? raw : raw / 10000;
  }, [areaUnit, areaValue]);

  const phVal = Math.min(9, Math.max(3.5, Number(soilPhInput) || 6.0));
  const dolomiteRateKgHa = phVal <= 5.5 ? 1000 : phVal <= 6.0 ? 500 : 0;
  const dolomiteStatus =
    phVal <= 5.5
      ? 'Tanah Asam (pH ≤ 5,5) — Wajib Dolomit 1 ton/ha'
      : phVal <= 6.0
        ? 'Agak Asam (pH 5,5–6,0) — Rekomendasi Dolomit 500 kg/ha'
        : 'Ideal (pH > 6,0) — Tidak Perlu Dolomit Tambahan';

  const seedKg = Math.round(Number(seedRateKgHa) * areaHa * 10) / 10;
  const compostKg = Math.round(3000 * areaHa);
  const dolomiteKg = Math.round(dolomiteRateKgHa * areaHa);
  const npkKg = Math.round(Number(npkRateKgHa) * areaHa * 10) / 10;
  const ureaKg = Math.round(300 * areaHa * 10) / 10;
  const silicaLiters = Math.round(3 * areaHa * 100) / 100;

  const awdWaterDepth = Number(awdLevelCm);
  const awdAction =
    awdWaterDepth <= -15
      ? {
          status: 'Wajib Genangi Segera (2–3 cm)',
          tone: 'text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40',
          advice:
            'Muka air sudah turun melewati ambang aman -15 cm di bawah permukaan. Buka saluran irigasi agar tidak terjadi cekaman air.',
        }
      : awdWaterDepth <= -8
        ? {
            status: 'Fase Aerasi Akar Optimal',
            tone: 'text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40',
            advice:
              'Kondisi ideal untuk penghematan air dan oksigenasi akar. Bersiap mengairi ketika muka air mencapai -15 cm.',
          }
        : {
            status: 'Lahan Terairi / Siap Surut Alami',
            tone: 'text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40',
            advice:
              'Tutup pintu air sementara dan biarkan air surut alami agar menghemat hingga ±25–30% air irigasi.',
          };

  const rainRiskHigh = (weather?.rainProbabilityPct ?? 0) >= 60;
  const completedCount = SOP_STEPS.filter((s) => checkedSteps[s.id]).length;
  const progressPct = Math.round((completedCount / SOP_STEPS.length) * 100);

  const toggleStep = (id: string) => {
    setCheckedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleScheduleToCalendar = (step: SopStep) => {
    const today = new Date().toISOString().slice(0, 10);
    const type: CareTask['type'] =
      step.phase === 'Air AWD'
        ? 'Penyiraman'
        : step.phase === 'Nutrisi & Panen'
          ? 'Pemupukan'
          : step.id === 'step-tillage'
            ? 'Kompos'
            : 'Inspeksi';

    onAddTask({
      id: `pmaas-${step.id}-${Date.now()}`,
      plotId: selectedPlot?.id || 'plot-01',
      plotName: selectedPlot?.name || 'Klaster Lahan PM-AAS',
      title: `[PM-AAS] ${step.title}`,
      type,
      date: today,
      time: step.phase === 'Air AWD' ? '06:30' : '07:00',
      dosageNote: `${step.dayRange} · ${step.toolSpec} — Luas hitung ${(areaHa).toFixed(2)} ha`,
      weatherAdjusted: Boolean(weather),
      completed: false,
    });
    setScheduledToast(`"${step.title}" ditambahkan ke Kalender & Tugas.`);
    window.setTimeout(() => setScheduledToast(null), 3500);
  };

  const handleDownloadSop = () => {
    const lines = [
      'SOP BUDIDAYA METODE PM-AAS TECHNOLOGY — KOMPOS',
      '(Pertanian Modern – Advanced Agricultural System)',
      `Luas Lahan: ${areaHa.toFixed(2)} ha | pH Tanah: ${phVal.toFixed(1)} | Pola Legowo: ${legowoPattern}`,
      '',
      'KEBUTUHAN INPUT TERUKUR:',
      `- Benih VUB (daya kecambah >80%): ${seedKg} kg`,
      `- Kompos / Pupuk Organik: ${compostKg} kg`,
      `- Dolomit (Kapur Pertanian): ${dolomiteKg} kg (${dolomiteStatus})`,
      `- Pupuk NPK Presisi: ${npkKg} kg`,
      `- Pupuk Urea (Bertahap + BWD): ${ureaKg} kg`,
      `- Pupuk Silika Cair: ${silicaLiters} Liter`,
      '',
      'TAHAPAN SOP LAPANGAN:',
      ...SOP_STEPS.map(
        (s, idx) =>
          `${idx + 1}. [${s.dayRange}] ${s.title}\n   Alat: ${s.toolSpec}\n   Panduan: ${s.detail}`
      ),
      '',
      'TARGET PRODUKTIVITAS PM-AAS: 10,0 – 12,4 ton/ha (Konvensional: 5,0 – 6,0 ton/ha)',
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SOP-PM-AAS-KOMPOS-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-3xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            <Layers className="w-4 h-4" />
            <span>PM-AAS · Pertanian Modern – Advanced Agricultural System</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Metode PM-AAS Technology
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Kerangka intensifikasi budidaya modern terintegrasi — menggabungkan tanam rapat dalam baris (Tabela), mekanisasi alsintan, pengairan berselang (AWD), kompos organik, dan koreksi pH dolomit untuk melipatgandakan hasil panen serta menekan biaya produksi.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadSop}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Unduh SOP Offline</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onAskAssistant(
                `Bantu susun rencana penerapan Metode PM-AAS Technology untuk lahan seluas ${areaHa.toFixed(2)} ha dengan pH tanah ${phVal.toFixed(1)}, pola Legowo ${legowoPattern}, serta integrasi kompos mandiri dan pengairan AWD.`
              )
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Bot className="w-4 h-4" />
            <span>Konsultasi Asisten PM-AAS</span>
          </button>
        </div>
      </section>

      {scheduledToast && (
        <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{scheduledToast}</span>
        </div>
      )}

      {/* 6 Core Principles Grid */}
      <section aria-label="6 Prinsip Utama PM-AAS" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {PM_AAS_PRINCIPLES.map((item) => (
          <div
            key={item.code}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                PRINSIP {item.code}
              </span>
              <Sprout className="w-4 h-4 text-emerald-600/80 dark:text-emerald-400/80" />
            </div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{item.title}</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
          </div>
        ))}
      </section>

      {/* Calculator + Comparison Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Precision PM-AAS Input Calculator */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2.5">
              <FlaskConical className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Kalkulator Dosis Presisi PM-AAS
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Hitung otomatis benih VUB, dolomit berbasis pH, kompos, NPK, Urea, dan silika cair
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => {
                  setAreaUnit('ha');
                  setAreaValue(String(Math.max(0.1, Number(areaHa.toFixed(2)))));
                }}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  areaUnit === 'ha'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Hektar (ha)
              </button>
              <button
                type="button"
                onClick={() => {
                  setAreaUnit('sqm');
                  setAreaValue(String(Math.round(areaHa * 10000)));
                }}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  areaUnit === 'sqm'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Meter² (m²)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Tarik Data Sensor Lahan
              <select
                value={selectedPlotId}
                onChange={(e) => handleSyncFromPlot(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {plots.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (pH {p.soilPh})
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Luas Lahan ({areaUnit === 'ha' ? 'ha' : 'm²'})
              <input
                type="number"
                step={areaUnit === 'ha' ? '0.1' : '100'}
                min={areaUnit === 'ha' ? '0.05' : '50'}
                value={areaValue}
                onChange={(e) => setAreaValue(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </label>

            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              pH Tanah Saat Ini
              <input
                type="number"
                step="0.1"
                min="3.5"
                max="9.0"
                value={soilPhInput}
                onChange={(e) => setSoilPhInput(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </label>

            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Takaran Benih (70–100 kg/ha)
              <input
                type="number"
                min="70"
                max="100"
                value={seedRateKgHa}
                onChange={(e) => setSeedRateKgHa(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </label>

            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Takaran NPK (300–400 kg/ha)
              <input
                type="number"
                min="300"
                max="400"
                step="10"
                value={npkRateKgHa}
                onChange={(e) => setNpkRateKgHa(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </label>

            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Pola Jajar Legowo</span>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                {(['4:1', '6:1'] as const).map((pat) => (
                  <button
                    key={pat}
                    type="button"
                    onClick={() => setLegowoPattern(pat)}
                    className={`py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      legowoPattern === pat
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Legowo {pat}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div
            className={`p-3 rounded-lg border text-xs font-medium ${
              dolomiteRateKgHa === 1000
                ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                : dolomiteRateKgHa === 500
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                  : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            {dolomiteStatus}
          </div>

          {/* Calculated Output Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              { label: 'Benih VUB (>80% kecambah)', value: `${seedKg.toLocaleString('id-ID')} kg` },
              { label: 'Kompos Organik (min 3 t/ha)', value: `${compostKg.toLocaleString('id-ID')} kg` },
              { label: 'Kapur Dolomit (pH)', value: `${dolomiteKg.toLocaleString('id-ID')} kg` },
              { label: 'Pupuk NPK Presisi', value: `${npkKg.toLocaleString('id-ID')} kg` },
              { label: 'Pupuk Urea (Split + BWD)', value: `${ureaKg.toLocaleString('id-ID')} kg` },
              { label: 'Silika Cair (Anti Rebah)', value: `${silicaLiters.toLocaleString('id-ID')} L` },
            ].map((out) => (
              <div
                key={out.label}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50"
              >
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{out.label}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {out.value}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Right: AWD Water Monitor + Productivity Comparison */}
        <div className="lg:col-span-5 space-y-6">
          {/* AWD Water & 5-Day Tabela Weather Safety */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Droplets className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Kendali Pengairan AWD &amp; Cuaca Tabela
                </h2>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300">
                  Muka Air Pipa Pantau AWD
                </span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {awdLevelCm} cm
                </span>
              </div>
              <input
                type="range"
                min={-20}
                max={5}
                step={1}
                value={awdLevelCm}
                onChange={(e) => setAwdLevelCm(e.target.value)}
                aria-label="Muka air pipa pantau AWD dalam sentimeter"
                className="w-full accent-emerald-700 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>-20 cm (Kering)</span>
                <span>-15 cm (Batas Airi)</span>
                <span>+5 cm (Genang)</span>
              </div>
            </div>

            <div className={`p-3 rounded-lg border text-xs space-y-1 ${awdAction.tone}`}>
              <p className="font-semibold">{awdAction.status}</p>
              <p className="opacity-90 leading-relaxed">{awdAction.advice}</p>
            </div>

            <div
              className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                rainRiskHigh
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300'
              }`}
            >
              {rainRiskHigh ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              ) : (
                <CloudRain className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              )}
              <div>
                <p className="font-semibold">
                  Syarat Cuaca Tabela ({weather?.rainProbabilityPct ?? 30}% peluang hujan)
                </p>
                <p className="mt-0.5 leading-relaxed">
                  {rainRiskHigh
                    ? 'Peluang hujan tinggi. Tunda penaburan benih langsung (Tabela) agar benih tidak hanyut; pastikan bebas hujan lebat ±5 hari pascatanam.'
                    : 'Cuaca cukup kondusif untuk penanaman benih langsung (Tabela) pada kondisi tanah macak-macak.'}
                </p>
              </div>
            </div>
          </section>

          {/* Productivity Comparison Bar Chart */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Perbandingan Hasil: Konvensional vs PM-AAS
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Potensi panen pada lahan hitung {areaHa.toFixed(2)} ha
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Konvensional (5,5 t/ha)</span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {(5.5 * areaHa).toFixed(2)} ton
                  </span>
                </div>
                <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-slate-400 dark:bg-slate-500 rounded-full" style={{ width: '44%' }} />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-medium text-emerald-800 dark:text-emerald-300">
                    PM-AAS Konservatif (10,0 t/ha)
                  </span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {(10.0 * areaHa).toFixed(2)} ton
                  </span>
                </div>
                <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-600 rounded-full" style={{ width: '81%' }} />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-medium text-emerald-900 dark:text-emerald-200">
                    PM-AAS Optimal (12,4 t/ha)
                  </span>
                  <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                    {(12.4 * areaHa).toFixed(2)} ton
                  </span>
                </div>
                <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-700 rounded-full" style={{ width: '100%' }} />
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Interactive SOP Checklist (Offline Persisted) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Tractor className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Daftar Periksa SOP Lapangan PM-AAS ({completedCount}/{SOP_STEPS.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tersimpan otomatis di perangkat untuk panduan kerja lapangan offline
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
              {progressPct}%
            </span>
            <button
              type="button"
              onClick={() => setCheckedSteps({})}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-emerald-700 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {SOP_STEPS.map((step) => {
            const done = Boolean(checkedSteps[step.id]);
            return (
              <div
                key={step.id}
                className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                  done
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleStep(step.id)}
                  className="text-left flex items-start gap-3 cursor-pointer"
                >
                  {done ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {step.dayRange}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">{step.phase}</span>
                    </div>
                    <h3
                      className={`text-sm font-semibold ${
                        done
                          ? 'text-emerald-900 dark:text-emerald-200 line-through decoration-emerald-600/60'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {step.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {step.detail}
                    </p>
                  </div>
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                    Alat: {step.toolSpec}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleScheduleToCalendar(step)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
                  >
                    <CalendarPlus className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>Jadwalkan</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
