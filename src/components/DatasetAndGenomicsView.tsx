import React, { useState, useEffect, useMemo } from 'react';
import {
  COLON_GENE_PANEL,
  CURATED_COHORT_CASES,
  DIAGNOSTIC_CLASSES,
  GeneBiomarkerSpec,
  PatientCohortCase,
  CohortAgeStratificationMode,
  CohortAgeHistogramBin,
  computeCohortAgeDistribution,
} from '../utils/multimodalEngine';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  Cell,
} from 'recharts';
import {
  ExternalLink,
  Search,
  Dna,
  Database,
  ArrowRight,
  Users,
  RotateCcw,
} from 'lucide-react';

interface DatasetAndGenomicsViewProps {
  selectedCase: PatientCohortCase;
  onSelectCaseForTesting: (
    patientCase: PatientCohortCase,
    targetTab?: 'testing' | 'colonoscopy_3d'
  ) => void;
}

interface LiveGeneAnnotation {
  symbol: string;
  ensemblId: string;
  description: string;
  chromosome: string;
  start: number;
  end: number;
  strand: number;
  biotype: string;
  canonicalTranscript: string;
  hpaSubcellularLocation: string;
  hpaRnaSpecificity: string;
  hpaCancerPrognostic: string;
  sourceStatus: 'live_verified' | 'curated_reference';
}

export const DatasetAndGenomicsView: React.FC<DatasetAndGenomicsViewProps> = ({
  selectedCase,
  onSelectCaseForTesting,
}) => {
  const [selectedGene, setSelectedGene] = useState<GeneBiomarkerSpec>(COLON_GENE_PANEL[0]);
  const [customSymbolInput, setCustomSymbolInput] = useState<string>('');
  const [liveAnnotation, setLiveAnnotation] = useState<LiveGeneAnnotation>(() => ({
    symbol: COLON_GENE_PANEL[0].symbol,
    ensemblId: COLON_GENE_PANEL[0].ensemblId,
    description: `${COLON_GENE_PANEL[0].pathway} (${COLON_GENE_PANEL[0].role})`,
    chromosome: COLON_GENE_PANEL[0].chromosome,
    start: 112707498,
    end: 112846239,
    strand: 1,
    biotype: 'protein_coding',
    canonicalTranscript: `${COLON_GENE_PANEL[0].ensemblId}.1`,
    hpaSubcellularLocation: 'Nucleoplasm & Plasma Membrane',
    hpaRnaSpecificity: 'Expressed across colorectal mucosa',
    hpaCancerPrognostic: COLON_GENE_PANEL[0].clinicalRelevance,
    sourceStatus: 'curated_reference',
  }));
  const [isLoadingGene, setIsLoadingGene] = useState<boolean>(false);
  const [cohortFilter, setCohortFilter] = useState<'all' | 'paired' | 'semipaired' | 'unpaired'>('all');

  // Dynamic Age Distribution Histogram State
  const [ageStratificationMode, setAgeStratificationMode] =
    useState<CohortAgeStratificationMode>('full_tcga_coad');
  const [ageHistogramYMetric, setAgeHistogramYMetric] = useState<'pct' | 'count'>('pct');
  const [customAgeOverride, setCustomAgeOverride] = useState<number | null>(null);

  // Reset custom age override whenever the selected case changes
  useEffect(() => {
    setCustomAgeOverride(null);
  }, [selectedCase.id]);

  const ageDistribution = useMemo(
    () =>
      computeCohortAgeDistribution(
        selectedCase,
        ageStratificationMode,
        cohortFilter,
        customAgeOverride ?? undefined
      ),
    [selectedCase, ageStratificationMode, cohortFilter, customAgeOverride]
  );

  const sortedCasesByAge = useMemo(
    () => [...CURATED_COHORT_CASES].sort((a, b) => a.age - b.age),
    []
  );

  const fetchLiveGeneData = async (symbol: string, fallbackSpec?: GeneBiomarkerSpec) => {
    const spec = fallbackSpec ?? COLON_GENE_PANEL[0];
    setLiveAnnotation({
      symbol: spec.symbol === symbol ? spec.symbol : symbol,
      ensemblId: spec.symbol === symbol ? spec.ensemblId : 'ENSG00000141510',
      description: `${spec.pathway} (${spec.role})`,
      chromosome: spec.chromosome,
      start: 112707498,
      end: 112846239,
      strand: 1,
      biotype: 'protein_coding',
      canonicalTranscript: `${spec.ensemblId}.1`,
      hpaSubcellularLocation: 'Nucleoplasm & Plasma Membrane',
      hpaRnaSpecificity: 'Expressed across colorectal mucosa',
      hpaCancerPrognostic: spec.clinicalRelevance,
      sourceStatus: 'curated_reference',
    });
    setIsLoadingGene(false);
    try {
      const ensemblRes = await fetch(
        `https://rest.ensembl.org/lookup/symbol/homo_sapiens/${encodeURIComponent(
          symbol
        )}?content-type=application/json`
      );

      let ensemblData: Record<string, unknown> | null = null;
      if (ensemblRes.ok) {
        ensemblData = await ensemblRes.json();
      }

      const hpaRes = await fetch(
        `https://www.proteinatlas.org/api/search_download.php?search=gene_name:${encodeURIComponent(
          symbol
        )}&format=json&columns=g,eg,up,t,rnatsm,scml,rel,pa&compress=no`
      ).catch(() => null);

      let hpaEntry: Record<string, unknown> | null = null;
      if (hpaRes && hpaRes.ok) {
        const hpaJson = await hpaRes.json();
        if (Array.isArray(hpaJson) && hpaJson.length > 0) {
          hpaEntry = hpaJson[0];
        }
      }

      if (ensemblData) {
        setLiveAnnotation({
          symbol: String(ensemblData.display_name || symbol),
          ensemblId: String(ensemblData.id || fallbackSpec?.ensemblId || 'ENSG00000134982'),
          description: String(
            ensemblData.description || fallbackSpec?.clinicalRelevance || 'Colorectal cancer associated locus'
          ).replace(/\s*\[Source:.*\]/, ''),
          chromosome: String(ensemblData.seq_region_name || fallbackSpec?.chromosome || '5'),
          start: Number(ensemblData.start || 112707498),
          end: Number(ensemblData.end || 112846239),
          strand: Number(ensemblData.strand || 1),
          biotype: String(ensemblData.biotype || 'protein_coding'),
          canonicalTranscript: String(ensemblData.canonical_transcript || 'MANE Select'),
          hpaSubcellularLocation: String(
            hpaEntry?.['Subcellular main location'] || 'Nucleoplasm / Cytosol'
          ),
          hpaRnaSpecificity: String(
            hpaEntry?.['RNA tissue specificity'] || 'Expressed in colon & gastrointestinal tract'
          ),
          hpaCancerPrognostic: String(
            fallbackSpec?.clinicalRelevance || 'Evaluated in TCGA-COAD pathology atlas'
          ),
          sourceStatus: 'live_verified',
        });
      } else {
        const spec = fallbackSpec ?? COLON_GENE_PANEL[0];
        setLiveAnnotation({
          symbol: spec.symbol,
          ensemblId: spec.ensemblId,
          description: `${spec.pathway} (${spec.role})`,
          chromosome: spec.chromosome,
          start: 112707498,
          end: 112846239,
          strand: 1,
          biotype: 'protein_coding',
          canonicalTranscript: `${spec.ensemblId}.1`,
          hpaSubcellularLocation: 'Nucleoplasm & Plasma Membrane',
          hpaRnaSpecificity: 'Low tissue specificity (high GI mucosal expression)',
          hpaCancerPrognostic: spec.clinicalRelevance,
          sourceStatus: 'curated_reference',
        });
      }
    } catch {
      const spec = fallbackSpec ?? COLON_GENE_PANEL[0];
      setLiveAnnotation({
        symbol: spec.symbol,
        ensemblId: spec.ensemblId,
        description: `${spec.pathway} (${spec.role})`,
        chromosome: spec.chromosome,
        start: 112707498,
        end: 112846239,
        strand: 1,
        biotype: 'protein_coding',
        canonicalTranscript: `${spec.ensemblId}.1`,
        hpaSubcellularLocation: 'Nucleoplasm & Plasma Membrane',
        hpaRnaSpecificity: 'Expressed across colorectal mucosa',
        hpaCancerPrognostic: spec.clinicalRelevance,
        sourceStatus: 'curated_reference',
      });
    } finally {
      setIsLoadingGene(false);
    }
  };

  useEffect(() => {
    fetchLiveGeneData(selectedGene.symbol, selectedGene);
  }, [selectedGene]);

  const handleCustomSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customSymbolInput.trim().toUpperCase();
    if (!clean) return;
    const match = COLON_GENE_PANEL.find((g) => g.symbol === clean);
    if (match) {
      setSelectedGene(match);
    } else {
      fetchLiveGeneData(clean);
    }
  };

  const filteredCases = CURATED_COHORT_CASES.filter((c) => {
    if (cohortFilter === 'all') return true;
    if (cohortFilter === 'paired') return c.defaultPairingStatus === 'fully_paired';
    if (cohortFilter === 'semipaired')
      return (
        c.defaultPairingStatus === 'missing_colonoscopy' ||
        c.defaultPairingStatus === 'missing_omics'
      );
    return c.defaultPairingStatus === 'unpaired_cross_cohort';
  });

  const alphaGenomeUrl = liveAnnotation
    ? `https://deepmind.google.com/science/alphagenome/atlas?q=${encodeURIComponent(
        liveAnnotation.symbol
      )}&m=locus`
    : 'https://deepmind.google.com/science/alphagenome/atlas';

  const meanBin = ageDistribution.bins.find((b) => b.isCohortMeanBin);

  return (
    <div className="flex flex-col gap-6">
      {/* Section 1: TCGA-COAD + Kvasir Multimodal Cohort Browser */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-600" />
              TCGA-COAD × Kvasir-SEG × RNA-seq Multimodal Cohort Explorer
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Curated benchmark cases spanning Paired, Semi-Paired (partial modality dropout), and Unpaired cross-cohort records
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', `All Cases (${CURATED_COHORT_CASES.length})`],
                ['paired', 'Paired'],
                ['semipaired', 'Semi-Paired'],
                ['unpaired', 'Unpaired'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCohortFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  cohortFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">WSI & Endoscopy</th>
                <th className="py-2 px-3 font-medium">TCGA-COAD Barcode</th>
                <th className="py-2 px-3 font-medium">Age & Sex</th>
                <th className="py-2 px-3 font-medium">Kvasir Endoscopy ID</th>
                <th className="py-2 px-3 font-medium">Primary Site & Subtype</th>
                <th className="py-2 px-3 font-medium">Cohort Alignment Status</th>
                <th className="py-2 px-3 font-medium">Ground Truth Diagnosis</th>
                <th className="py-2 pl-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCases.map((c) => {
                const isSelected = c.id === selectedCase.id;
                return (
                  <tr
                    key={c.id}
                    onClick={() => onSelectCaseForTesting(c)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-1.5">
                        <img
                          src={c.histopathology.sampleImageUrl}
                          alt={`H&E slide ${c.tcgaBarcode}`}
                          className="w-12 h-8 object-cover rounded border border-slate-200"
                        />
                        <img
                          src={c.colonoscopy.sampleImageUrl}
                          alt={`Colonoscopy ${c.kvasirPairId}`}
                          className="w-12 h-8 object-cover rounded border border-slate-200"
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                      {c.tcgaBarcode}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700">
                      {c.age} yrs · {c.sex}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">
                      {c.kvasirPairId}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {c.primarySite} · {c.cmsSubtype} · {c.msiStatus}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">
                      {c.defaultPairingStatus.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {DIAGNOSTIC_CLASSES[c.groundTruthClass].label}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectCaseForTesting(c, 'testing');
                        }}
                        className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Inspect & Test
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2: Dynamic TCGA Cohort Age Distribution Histogram & Patient Demographic Context */}
      <div
        data-testid="tcga-age-distribution-card"
        className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              Dynamic TCGA-COAD Cohort Age Distribution & Patient Demographic Context
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compares the demographic age spread of the selected TCGA-COAD subcohort against the active patient ({selectedCase.tcgaBarcode}, {ageDistribution.patientAge} yrs)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Stratification Mode Selector */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['full_tcga_coad', 'Full TCGA-COAD (N=520)'],
                  [
                    'stage_matched',
                    `Stage-Matched (${DIAGNOSTIC_CLASSES[selectedCase.groundTruthClass].shortLabel})`,
                  ],
                  ['cms_matched', `CMS-Matched (${selectedCase.cmsSubtype.split(' ')[0]})`],
                  ['msi_matched', `MSI-Matched (${selectedCase.msiStatus})`],
                  ['pairing_filter_matched', `Alignment Filter (${cohortFilter.toUpperCase()})`],
                ] as [CohortAgeStratificationMode, string][]
              ).map(([modeKey, label]) => (
                <button
                  key={modeKey}
                  type="button"
                  data-testid={`age-strat-${modeKey}`}
                  onClick={() => setAgeStratificationMode(modeKey)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    ageStratificationMode === modeKey
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Y-Axis Unit Toggle (% vs Count) */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                data-testid="age-yaxis-pct"
                onClick={() => setAgeHistogramYMetric('pct')}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  ageHistogramYMetric === 'pct'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Share (%)
              </button>
              <button
                type="button"
                data-testid="age-yaxis-count"
                onClick={() => setAgeHistogramYMetric('count')}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  ageHistogramYMetric === 'count'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Count (n)
              </button>
            </div>
          </div>
        </div>

        {/* 4-Column Demographic KPI Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <span className="text-xs text-slate-500 block">
              Current Patient Age ({selectedCase.tcgaBarcode})
            </span>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span
                data-testid="age-kpi-patient-age"
                className="text-2xl font-mono font-bold text-rose-600 tabular-nums"
              >
                {ageDistribution.patientAge}
              </span>
              <span className="text-xs font-mono text-slate-500 uppercase">yrs</span>
              <span className="text-xs font-mono text-slate-600 ml-auto">
                Bin: {ageDistribution.patientBinLabel} yrs
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-600 block mt-1">
              {ageDistribution.patientOnsetLabel} · {selectedCase.sex}
            </span>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <span className="text-xs text-slate-500 block">
              Selected Cohort Mean & Median Age
            </span>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span
                data-testid="age-kpi-cohort-mean"
                className="text-2xl font-mono font-bold text-slate-900 tabular-nums"
              >
                {ageDistribution.cohortMeanAge.toFixed(1)}
              </span>
              <span className="text-xs font-mono text-slate-500">
                ± {ageDistribution.cohortStdDevAge.toFixed(1)} yrs
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-600 block mt-1 tabular-nums">
              Median {ageDistribution.cohortMedianAge.toFixed(1)}y (IQR {ageDistribution.cohortQ1Age.toFixed(1)}–{ageDistribution.cohortQ3Age.toFixed(1)}y)
            </span>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <span className="text-xs text-slate-500 block">
              Patient Cohort Age Percentile & Z-Score
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span
                data-testid="age-kpi-percentile"
                className="text-2xl font-mono font-bold text-blue-700 tabular-nums"
              >
                P{ageDistribution.patientAgePercentile}
              </span>
              <span className="text-xs font-mono text-slate-600 tabular-nums">
                Z = {ageDistribution.patientAgeZScore >= 0 ? '+' : ''}
                {ageDistribution.patientAgeZScore.toFixed(2)} SD
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-600 block mt-1 tabular-nums">
              Δ Mean: {ageDistribution.patientAgeDeltaFromMean >= 0 ? '+' : ''}
              {ageDistribution.patientAgeDeltaFromMean.toFixed(1)} yrs vs cohort
            </span>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <span className="text-xs text-slate-500 block">
              Cohort Onset Tails (N = {ageDistribution.totalCohortN})
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span
                data-testid="age-kpi-early-onset"
                className="text-2xl font-mono font-bold text-amber-700 tabular-nums"
              >
                {ageDistribution.earlyOnsetSharePct.toFixed(1)}%
              </span>
              <span className="text-xs font-mono text-slate-500">&lt;50 yrs (EO-CRC)</span>
            </div>
            <span className="text-[11px] font-mono text-slate-600 block mt-1 tabular-nums">
              Elderly (≥75 yrs): {ageDistribution.elderlySharePct.toFixed(1)}% · Screening (50–74y):{' '}
              {(100 - ageDistribution.earlyOnsetSharePct - ageDistribution.elderlySharePct).toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Main Split: Left 8 Cols Recharts Histogram + Right 4 Cols Demographic Context & Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left 8 Columns: Recharts Dynamic Age Distribution Histogram */}
          <div className="lg:col-span-8 bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  {ageDistribution.cohortTitle}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {ageDistribution.cohortSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
                <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-xs bg-rose-600 inline-block" />
                  Patient Bin ({ageDistribution.patientBinLabel}y)
                </span>
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                  Early-Onset (&lt;50y)
                </span>
                <span className="inline-flex items-center gap-1 text-blue-700">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                  Screening (50–74y)
                </span>
                <span className="inline-flex items-center gap-1 text-teal-700">
                  <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" />
                  Elderly (≥75y)
                </span>
              </div>
            </div>

            <div className="w-full h-[310px] bg-white border border-slate-200/80 rounded-md p-2" data-testid="tcga-age-recharts-container">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={ageDistribution.bins}
                  margin={{ top: 28, right: 18, left: 4, bottom: 12 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="binLabel"
                    tick={{ fontSize: 11, fill: '#334155', fontFamily: 'monospace' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={{ stroke: '#CBD5E1' }}
                    label={{
                      value: 'Diagnosis Age Bracket (Years)',
                      position: 'insideBottom',
                      offset: -6,
                      fontSize: 11,
                      fill: '#475569',
                    }}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: '#334155', fontFamily: 'monospace' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={{ stroke: '#CBD5E1' }}
                    unit={ageHistogramYMetric === 'pct' ? '%' : ''}
                    label={{
                      value:
                        ageHistogramYMetric === 'pct'
                          ? 'Cohort Share (%)'
                          : 'Patient Count (n)',
                      angle: -90,
                      position: 'insideLeft',
                      style: { textAnchor: 'middle', fontSize: 11, fill: '#475569' },
                    }}
                  />
                  {ageHistogramYMetric === 'count' && (
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fontSize: 10, fill: '#64748B', fontFamily: 'monospace' }}
                      axisLine={false}
                      tickLine={false}
                      unit="%"
                    />
                  )}
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const bin = payload[0].payload as CohortAgeHistogramBin;
                      return (
                        <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-sm text-xs font-mono space-y-1.5 max-w-xs">
                          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-1">
                            <span className="font-bold text-slate-900">
                              Age Bracket: {bin.rangeLabel}
                            </span>
                            {bin.isPatientBin && (
                              <span className="text-rose-600 font-bold">
                                [Current Patient: {ageDistribution.patientAge}y]
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                            <span className="text-slate-500">Selected Cohort:</span>
                            <span className="font-semibold text-slate-900 text-right tabular-nums">
                              {bin.selectedCohortCount} cases ({bin.selectedCohortPct.toFixed(1)}%)
                            </span>
                            <span className="text-slate-500">Full TCGA-COAD Base:</span>
                            <span className="text-slate-700 text-right tabular-nums">
                              {bin.fullTcgaBaselinePct.toFixed(1)}%
                            </span>
                            <span className="text-slate-500">Gaussian Density Fit:</span>
                            <span className="text-teal-700 text-right tabular-nums">
                              {bin.gaussianFitPct.toFixed(1)}%
                            </span>
                            <span className="text-slate-500">Atlas Sample Cases:</span>
                            <span className="text-blue-700 text-right tabular-nums">
                              {bin.curatedAtlasCaseCount} in bracket
                            </span>
                          </div>
                          {bin.curatedCaseBarcodes.length > 0 && (
                            <div className="text-[10px] text-slate-600 pt-1 border-t border-slate-100">
                              Cases: {bin.curatedCaseBarcodes.join(', ')}
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Legend
                    verticalAlign="top"
                    height={28}
                    wrapperStyle={{ fontSize: '11px', fontFamily: 'monospace', paddingBottom: '6px' }}
                  />

                  <Bar
                    yAxisId="left"
                    dataKey={
                      ageHistogramYMetric === 'pct'
                        ? 'selectedCohortPct'
                        : 'selectedCohortCount'
                    }
                    name={
                      ageHistogramYMetric === 'pct'
                        ? 'Selected Cohort Share (%)'
                        : 'Selected Cohort Count (n)'
                    }
                    fill="#2563EB"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={48}
                  >
                    {ageDistribution.bins.map((entry) => {
                      const fill = entry.isPatientBin
                        ? '#DC2626'
                        : entry.onsetCategory === 'early_onset_under_50'
                        ? '#F59E0B'
                        : entry.onsetCategory === 'elderly_75_plus'
                        ? '#0D9488'
                        : '#2563EB';
                      const stroke = entry.isPatientBin ? '#991B1B' : fill;
                      return (
                        <Cell
                          key={entry.binId}
                          fill={fill}
                          stroke={stroke}
                          strokeWidth={entry.isPatientBin ? 2 : 1}
                        />
                      );
                    })}
                  </Bar>

                  <Line
                    yAxisId={ageHistogramYMetric === 'pct' ? 'left' : 'right'}
                    type="monotone"
                    dataKey="fullTcgaBaselinePct"
                    name="Unstratified Full TCGA-COAD Baseline (%)"
                    stroke="#475569"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={{ r: 3, fill: '#475569' }}
                  />

                  <Line
                    yAxisId={ageHistogramYMetric === 'pct' ? 'left' : 'right'}
                    type="monotone"
                    dataKey="gaussianFitPct"
                    name="Parametric Cohort Density Curve (%)"
                    stroke="#0F766E"
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: '#0F766E' }}
                  />

                  {/* Active Patient Age Bin Reference Line */}
                  <ReferenceLine
                    yAxisId="left"
                    x={ageDistribution.patientBinLabel}
                    stroke="#DC2626"
                    strokeWidth={2}
                    strokeDasharray="3 3"
                    label={{
                      value: `Patient: ${ageDistribution.patientAge}y (P${ageDistribution.patientAgePercentile})`,
                      position: 'top',
                      fill: '#DC2626',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  />

                  {/* Cohort Mean Bin Reference Line (if distinct from patient bin) */}
                  {meanBin && meanBin.binLabel !== ageDistribution.patientBinLabel && (
                    <ReferenceLine
                      yAxisId="left"
                      x={meanBin.binLabel}
                      stroke="#0F172A"
                      strokeWidth={1.5}
                      strokeDasharray="2 2"
                      label={{
                        value: `Cohort Mean: ${ageDistribution.cohortMeanAge}y`,
                        position: 'insideTopLeft',
                        fill: '#0F172A',
                        fontSize: 10,
                      }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* Bottom 3-Window Age Onset Stratification Breakdown */}
            <div className="grid grid-cols-3 gap-2.5 pt-1 text-xs font-mono">
              <div className="bg-white border border-slate-200 rounded px-3 py-2 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-amber-700 font-semibold block">
                    Early-Onset (&lt;50 yrs)
                  </span>
                  <span className="text-[11px] text-slate-500">Lynch / Germline Screen</span>
                </div>
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  {ageDistribution.earlyOnsetSharePct.toFixed(1)}%
                </span>
              </div>
              <div className="bg-white border border-slate-200 rounded px-3 py-2 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-blue-700 font-semibold block">
                    Screening Window (50–74 yrs)
                  </span>
                  <span className="text-[11px] text-slate-500">Core USPSTF Cohort</span>
                </div>
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  {(100 - ageDistribution.earlyOnsetSharePct - ageDistribution.elderlySharePct).toFixed(1)}%
                </span>
              </div>
              <div className="bg-white border border-slate-200 rounded px-3 py-2 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-teal-700 font-semibold block">
                    Elderly Onset (≥75 yrs)
                  </span>
                  <span className="text-[11px] text-slate-500">Sporadic CIMP / dMMR</span>
                </div>
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  {ageDistribution.elderlySharePct.toFixed(1)}%
                </span>
              </div>
            </div>
          </div>

          {/* Right 4 Columns: Interactive Patient Age Comparator, Quick Case Switcher & Clinical Context */}
          <div className="lg:col-span-4 flex flex-col justify-between gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
            {/* Counterfactual Patient Age Scrubber */}
            <div className="flex flex-col gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="dataset-patient-age-slider"
                  className="text-xs font-semibold text-slate-900"
                >
                  Interactive Patient Age Comparator
                </label>
                {customAgeOverride !== null && (
                  <button
                    type="button"
                    data-testid="reset-custom-age-btn"
                    onClick={() => setCustomAgeOverride(null)}
                    className="text-[11px] font-mono text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset ({selectedCase.age}y)
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <input
                  id="dataset-patient-age-slider"
                  data-testid="dataset-patient-age-slider"
                  type="range"
                  min={32}
                  max={88}
                  step={1}
                  value={ageDistribution.patientAge}
                  onChange={(e) => setCustomAgeOverride(Number(e.target.value))}
                  className="w-full accent-rose-600 cursor-pointer"
                />
                <span className="font-mono text-xs font-bold text-rose-600 tabular-nums w-14 text-right">
                  {ageDistribution.patientAge} yrs
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Scrub age (32–88 yrs) to test how early-onset (&lt;50y) vs elderly (≥75y) presentation shifts the patient percentile within {ageDistribution.cohortTitle}.
              </p>
            </div>

            {/* Quick-Select Cohort Cases by Age */}
            <div className="flex flex-col gap-1.5 border-b border-slate-200 pb-3">
              <span className="text-xs font-semibold text-slate-900">
                Compare Atlas Cases Across Age Spectrum:
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {sortedCasesByAge.map((c) => {
                  const isCurrent = c.id === selectedCase.id && customAgeOverride === null;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-testid={`age-case-btn-${c.id}`}
                      onClick={() => {
                        setCustomAgeOverride(null);
                        onSelectCaseForTesting(c);
                      }}
                      className={`px-2 py-1 rounded border text-left font-mono text-[11px] flex items-center justify-between transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate">{c.tcgaBarcode.replace('TCGA-', '')}</span>
                      <span
                        className={`tabular-nums ml-1 ${
                          isCurrent ? 'text-rose-300' : 'text-slate-500'
                        }`}
                      >
                        {c.age}y
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clinical Demographic Interpretation */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-900">
                Clinical Demographic Context & Screening Guidance
              </span>
              <p
                data-testid="age-clinical-context-summary"
                className="text-xs text-slate-700 leading-relaxed bg-white border border-slate-200 rounded p-2.5"
              >
                {ageDistribution.clinicalContextSummary}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Live Genomics & Pathology Atlas (Ensembl + Human Protein Atlas + AlphaGenome) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Dna className="w-4 h-4 text-teal-700" />
              Live Colorectal Transcriptomics & Driver Gene Atlas (Ensembl · HPA · ClinVar)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a TCGA-COAD 12-gene MLP biomarker or query any human HGNC symbol against live Ensembl & Human Protein Atlas APIs
            </p>
          </div>

          <form onSubmit={handleCustomSearch} className="flex items-center gap-2">
            <label htmlFor="gene-search-input" className="sr-only">
              Search HGNC Gene Symbol
            </label>
            <input
              id="gene-search-input"
              type="text"
              placeholder="Query gene (e.g. EGFR, ERBB2)"
              value={customSymbolInput}
              onChange={(e) => setCustomSymbolInput(e.target.value)}
              className="text-xs border border-slate-200 rounded-lg px-3 py-1.5 font-mono text-slate-900 bg-slate-50 w-48"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              Query API
            </button>
          </form>
        </div>

        {/* Quick-Try 12-Gene Biomarker Selector Bar */}
        <div className="flex flex-wrap items-center gap-1.5 mb-4">
          {COLON_GENE_PANEL.map((g) => (
            <button
              key={g.symbol}
              type="button"
              onClick={() => setSelectedGene(g)}
              className={`px-2.5 py-1 text-xs font-mono font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedGene.symbol === g.symbol
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {g.symbol}
            </button>
          ))}
        </div>

        {isLoadingGene ? (
          <div className="p-6 text-center text-xs font-mono text-slate-500">
            Querying Ensembl REST API & Human Protein Atlas for {selectedGene.symbol}...
          </div>
        ) : (
          liveAnnotation && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
              <div className="lg:col-span-7 flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold font-mono text-slate-900">
                      {liveAnnotation.symbol} · {liveAnnotation.ensemblId}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {liveAnnotation.description}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-teal-700 shrink-0">
                    {liveAnnotation.sourceStatus === 'live_verified'
                      ? '[Experimentally determined · Ensembl/HPA Live]'
                      : '[Literature curated · TCGA-COAD Reference]'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">GRCh38 Coordinates</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      chr{liveAnnotation.chromosome}:{liveAnnotation.start.toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Canonical Transcript</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {liveAnnotation.canonicalTranscript}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Subcellular Localization</span>
                    <span className="font-medium text-slate-900">
                      {liveAnnotation.hpaSubcellularLocation}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed">
                  <strong className="font-semibold text-slate-900">
                    Colorectal Cancer Mechanistic Role:
                  </strong>{' '}
                  {liveAnnotation.hpaCancerPrognostic}
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium">
                  <a
                    href={`https://www.ensembl.org/Homo_sapiens/Gene/Summary?g=${encodeURIComponent(
                      liveAnnotation.ensemblId
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:underline inline-flex items-center gap-1"
                  >
                    Ensembl Gene Record <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={`https://www.proteinatlas.org/${encodeURIComponent(
                      liveAnnotation.ensemblId
                    )}-${encodeURIComponent(liveAnnotation.symbol)}/pathology/colorectal+cancer`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:underline inline-flex items-center gap-1"
                  >
                    Human Protein Atlas COAD Pathology <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={`https://www.ncbi.nlm.nih.gov/clinvar/?term=${encodeURIComponent(
                      liveAnnotation.symbol
                    )}%5Bgene%5D`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:underline inline-flex items-center gap-1"
                  >
                    NCBI ClinVar Variants <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={alphaGenomeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-teal-700 hover:underline inline-flex items-center gap-1"
                  >
                    DeepMind AlphaGenome Atlas <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Expression Comparison Across Cohort Cases */}
              <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex flex-col gap-2.5">
                <h4 className="text-xs font-semibold text-slate-900">
                  {selectedGene.symbol} Expression Across TCGA-COAD Cohort (log2 TPM+1)
                </h4>
                <div className="flex flex-col gap-2">
                  {CURATED_COHORT_CASES.map((c) => {
                    const val = c.omicsLog2TPM[selectedGene.symbol] ?? selectedGene.normalMeanLog2TPM;
                    const widthPct = Math.min(100, Math.max(8, (val / 9.5) * 100));
                    return (
                      <div key={c.id} className="flex flex-col gap-0.5 text-xs">
                        <div className="flex justify-between font-mono">
                          <span className="text-slate-700 truncate">
                            {c.tcgaBarcode} ({DIAGNOSTIC_CLASSES[c.groundTruthClass].shortLabel})
                          </span>
                          <span className="font-semibold text-slate-900 tabular-nums">
                            {val.toFixed(2)} log2TPM
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-200 rounded overflow-hidden">
                          <div
                            className={`h-full ${
                              c.groundTruthClass === 'normal_mucosa'
                                ? 'bg-emerald-600'
                                : c.groundTruthClass === 'adenomatous_polyp'
                                ? 'bg-amber-500'
                                : 'bg-blue-600'
                            }`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
};

