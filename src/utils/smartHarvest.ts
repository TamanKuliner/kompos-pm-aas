import type { FarmPlot, HarvestRecord, MarketPriceItem } from '../types/kompos';

export interface ParsedHarvestSuggestion {
  plotId: string;
  commodity: string;
  weightKg: number;
  grade: HarvestRecord['grade'];
  pricePerKg: number;
  date: string;
  notes: string;
  recordToFinance: boolean;
  confidencePct: number;
  reasoning: string;
  source: 'ai' | 'offline';
}

export function formatIdr(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export function getUnitPricePerKg(item: MarketPriceItem): number {
  const unitLower = item.unit.toLowerCase();
  const numMatch = unitLower.match(/(\d+(?:[.,]\d+)?)/);
  if (unitLower.includes('kg') && numMatch) {
    const qty = Number(numMatch[1].replace(',', '.'));
    if (qty > 0) return Math.round(item.priceIdr / qty);
  }
  return Math.round(item.priceIdr);
}

export function getGradePriceFactor(grade: HarvestRecord['grade']): number {
  if (grade === 'Grade A') return 1;
  if (grade === 'Grade B') return 0.85;
  return 0.65;
}

export function matchMarketPrice(
  commodity: string,
  marketPrices: MarketPriceItem[]
): { item: MarketPriceItem; pricePerKg: number } | null {
  const q = commodity.trim().toLowerCase();
  if (!q || marketPrices.length === 0) return null;

  const keywords = q.split(/\s+/).filter((w) => w.length >= 3);
  let bestItem: MarketPriceItem | null = null;
  let bestScore = 0;

  for (const item of marketPrices) {
    const target = item.commodity.toLowerCase();
    let score = 0;
    if (target.includes(q) || q.includes(target)) score += 10;
    for (const kw of keywords) {
      if (target.includes(kw)) score += 3;
    }
    // Common synonym matches
    if (q.includes('cabai') && target.includes('cabai')) score += 4;
    if (q.includes('rawit') && target.includes('rawit')) score += 4;
    if (q.includes('tomat') && target.includes('tomat')) score += 4;
    if ((q.includes('pakcoy') || q.includes('pokcoy') || q.includes('sawi')) && target.includes('pakcoy'))
      score += 4;
    if (q.includes('kompos') && target.includes('kompos')) score += 4;
    if (q.includes('lele') && target.includes('lele')) score += 4;
    if (q.includes('bawang') && target.includes('bawang')) score += 4;

    if (score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  if (!bestItem || bestScore === 0) return null;
  return { item: bestItem, pricePerKg: getUnitPricePerKg(bestItem) };
}

export function inferFinanceCategory(
  commodity: string
): 'Penjualan Panen' | 'Penjualan Kompos' {
  return commodity.toLowerCase().includes('kompos')
    ? 'Penjualan Kompos'
    : 'Penjualan Panen';
}

export function parseHarvestOffline(
  rawText: string,
  plots: FarmPlot[],
  marketPrices: MarketPriceItem[]
): ParsedHarvestSuggestion {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const today = new Date().toISOString().slice(0, 10);

  // Date detection
  let date = today;
  if (lower.includes('kemarin')) {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    date = d.toISOString().slice(0, 10);
  } else {
    const isoMatch = text.match(/(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) date = isoMatch[1];
  }

  // Plot detection
  let plot = plots[0];
  if (lower.includes('lembang') || lower.includes('pakcoy') || lower.includes('selada') || lower.includes('blok b')) {
    plot = plots.find((p) => p.name.toLowerCase().includes('lembang') || p.id === 'plot-02') || plot;
  } else if (lower.includes('batu') || lower.includes('bioflok') || lower.includes('kompos') || lower.includes('blok c')) {
    plot = plots.find((p) => p.name.toLowerCase().includes('batu') || p.id === 'plot-03') || plot;
  } else if (lower.includes('merapi') || lower.includes('sleman') || lower.includes('blok a') || lower.includes('cabai')) {
    plot = plots.find((p) => p.name.toLowerCase().includes('merapi') || p.id === 'plot-01') || plot;
  }

  // Commodity detection
  let commodity = plot?.commodity.split('&')[0].trim() || 'Hasil Panen Koperasi';
  const knownCommodities: [string, string][] = [
    ['cabai rawit', 'Cabai Rawit Merah Organik'],
    ['cabai', 'Cabai Rawit Merah Organik'],
    ['cabe', 'Cabai Rawit Merah Organik'],
    ['tomat cherry', 'Tomat Cherry Organik'],
    ['tomat', 'Tomat Organik'],
    ['pakcoy', 'Pakcoy Hidro-Kompos'],
    ['pokcoy', 'Pakcoy Hidro-Kompos'],
    ['selada', 'Selada Romaine Organik'],
    ['kompos', 'Kompos Vermikultur Matang'],
    ['bawang merah', 'Bawang Merah Organik'],
    ['bawang', 'Bawang Merah Organik'],
    ['lele', 'Ikan Lele Bioflok Segar'],
  ];
  for (const [needle, label] of knownCommodities) {
    if (lower.includes(needle)) {
      commodity = label;
      break;
    }
  }

  // Weight extraction with unit conversion
  let weightKg = 15;
  const weightMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(kg|kilo|kilogram|ons|kuintal|kwintal|ton|karung)\b/);
  if (weightMatch) {
    const num = Number(weightMatch[1].replace(',', '.'));
    const unit = weightMatch[2];
    if (num > 0) {
      if (unit === 'ons') weightKg = num * 0.1;
      else if (unit === 'kuintal' || unit === 'kwintal') weightKg = num * 100;
      else if (unit === 'ton') weightKg = num * 1000;
      else if (unit === 'karung') weightKg = num * 25;
      else weightKg = num;
    }
  } else {
    const fallbackNum = lower.match(/(\d+(?:[.,]\d+)?)/);
    if (fallbackNum) {
      const parsed = Number(fallbackNum[1].replace(',', '.'));
      if (parsed > 0 && parsed < 5000) weightKg = parsed;
    }
  }
  weightKg = Number(Math.max(0.5, weightKg).toFixed(1));

  // Grade detection
  let grade: HarvestRecord['grade'] = 'Grade A';
  if (lower.includes('grade c') || lower.includes('sortir') || lower.includes('cacat') || lower.includes('reject')) {
    grade = 'Grade C';
  } else if (lower.includes('grade b') || lower.includes('sedang') || lower.includes('campur') || lower.includes('lumayan')) {
    grade = 'Grade B';
  } else if (lower.includes('grade a') || lower.includes('bagus') || lower.includes('premium') || lower.includes('mulus') || lower.includes('segar')) {
    grade = 'Grade A';
  }

  // Explicit price detection (supports "45rb", "45.000", "45000/kg")
  const matched = matchMarketPrice(commodity, marketPrices);
  const basePrice = matched ? matched.pricePerKg : 25000;
  let pricePerKg = Math.round((basePrice * getGradePriceFactor(grade)) / 500) * 500;

  const rbMatch = lower.match(/(?:rp\.?\s*|harga\s*)(\d+(?:[.,]\d+)?)\s*(rb|ribu|k)\b/);
  const fullPriceMatch = lower.match(/(?:rp\.?\s*|harga\s*)(\d{1,3}(?:[.\s]\d{3})+|\d{4,6})\b/);
  if (rbMatch) {
    const val = Number(rbMatch[1].replace(',', '.')) * 1000;
    if (val >= 1000) pricePerKg = Math.round(val);
  } else if (fullPriceMatch) {
    const val = Number(fullPriceMatch[1].replace(/[.\s]/g, ''));
    if (val >= 1000) pricePerKg = Math.round(val);
  }

  // Finance ledger detection
  const recordToFinance =
    lower.includes('laku') ||
    lower.includes('terjual') ||
    lower.includes('jual') ||
    lower.includes('bayar') ||
    lower.includes('cash') ||
    lower.includes('tunai') ||
    lower.includes('qris') ||
    lower.includes('kas') ||
    lower.includes('transfer');

  return {
    plotId: plot?.id || plots[0]?.id || 'plot-01',
    commodity,
    weightKg,
    grade,
    pricePerKg,
    date,
    notes: text,
    recordToFinance,
    confidencePct: 74,
    reasoning: matched
      ? `Diekstrak lokal (offline). Referensi harga: ${matched.item.commodity} ${formatIdr(matched.pricePerKg)}/kg (${grade}).`
      : 'Diekstrak secara lokal (offline) dari catatan lapangan.',
    source: 'offline',
  };
}
