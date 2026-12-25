import React, { useState, useMemo, useEffect } from 'react';
import {
  ClinicalInterventionId,
  CURATED_COHORT_CASES,
  DIAGNOSTIC_CLASSES,
  EvolutionaryPathwayId,
  FrameworkHyperparameters,
  LongitudinalBiomarkerKey,
  PatientCohortCase,
  ProgressionStageTimepoint,
  computeDiseaseProgressionTrajectory,
  computeAgeStratifiedProgressionCorrelation,
  computeTcgaHistoricalTrajectoryDrift,
} from '../utils/multimodalEngine';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  ScatterChart,
  Scatter,
  ZAxis,
  Cell,
} from 'recharts';
import {
  TrendingUp,
  Dna,
  Microscope,
  Eye,
  ShieldCheck,
  Play,
  Box,
  Layers,
  CheckCircle2,
  Users,
  Activity,
  GitCompare,
  AlertTriangle,
} from 'lucide-react';
import { GeneMorphologyCorrelationMatrix } from './GeneMorphologyCorrelationMatrix';

interface DiseaseProgressionViewProps {
  params: FrameworkHyperparameters;
  selectedCase?: PatientCohortCase;
  initialPatientAge?: number;
  onSelectCaseForTesting: (
    c: PatientCohortCase,
    targetTab?: 'testing' | 'colonoscopy_3d'
  ) => void;
}

export const DiseaseProgressionView: React.FC<DiseaseProgressionViewProps> = ({
  params,
  selectedCase = CURATED_COHORT_CASES[0],
  initialPatientAge = 64,
  onSelectCaseForTesting,
}) => {
  const [pathwayId, setPathwayId] = useState<EvolutionaryPathwayId>(
    'canonical_cin_vogelstein'
  );
  const [interventionId, setInterventionId] =
    useState<ClinicalInterventionId>('natural_history');
  const [selectedStageIdx, setSelectedStageIdx] = useState<number>(4);
  const [compareBaselineIdx, setCompareBaselineIdx] = useState<number>(1);

  // Active case tracked for TCGA historical trajectory drift comparison
  const [activeDriftCaseId, setActiveDriftCaseId] = useState<string>(
    selectedCase.id
  );
  const [driftScatterFilter, setDriftScatterFilter] = useState<
    'all' | 'cms_matched' | 'selected_case'
  >('all');
  const [showHistoricalOverlayOnMainPlot, setShowHistoricalOverlayOnMainPlot] =
    useState<boolean>(true);

  // Age & Longitudinal Biomarker Correlation states
  const [patientAge, setPatientAge] = useState<number>(initialPatientAge);
  const [markerKey, setMarkerKey] = useState<LongitudinalBiomarkerKey>(
    'composite_progression_index'
  );
  const [ageChartMetric, setAgeChartMetric] = useState<'risk' | 'marker'>(
    'risk'
  );

  useEffect(() => {
    setPatientAge(initialPatientAge);
  }, [initialPatientAge]);

  useEffect(() => {
    setActiveDriftCaseId(selectedCase.id);
  }, [selectedCase.id]);

  const activeDriftCase = useMemo(
    () =>
      CURATED_COHORT_CASES.find((c) => c.id === activeDriftCaseId) ??
      selectedCase ??
      CURATED_COHORT_CASES[0],
    [activeDriftCaseId, selectedCase]
  );

  const trajectory = useMemo(
    () => computeDiseaseProgressionTrajectory(pathwayId, interventionId, params),
    [pathwayId, interventionId, params]
  );

  const ageCorrelation = useMemo(
    () =>
      computeAgeStratifiedProgressionCorrelation(
        pathwayId,
        interventionId,
        patientAge,
        markerKey,
        params
      ),
    [pathwayId, interventionId, patientAge, markerKey, params]
  );

  const tcgaDrift = useMemo(
    () =>
      computeTcgaHistoricalTrajectoryDrift(
        activeDriftCase,
        pathwayId,
        interventionId,
        patientAge,
        markerKey,
        params
      ),
    [activeDriftCase, pathwayId, interventionId, patientAge, markerKey, params]
  );

  const filteredHistoricalPoints = useMemo(() => {
    if (driftScatterFilter === 'selected_case') {
      return tcgaDrift.historicalScatterPoints.filter(
        (pt) => pt.isSelectedCaseRecord
      );
    }
    if (driftScatterFilter === 'cms_matched') {
      return tcgaDrift.historicalScatterPoints.filter(
        (pt) =>
          pt.isSelectedCaseRecord || pt.cmsSubtype === activeDriftCase.cmsSubtype
      );
    }
    return tcgaDrift.historicalScatterPoints;
  }, [tcgaDrift.historicalScatterPoints, driftScatterFilter, activeDriftCase.cmsSubtype]);

  const activeStage: ProgressionStageTimepoint =
    trajectory.timepoints[selectedStageIdx] ?? trajectory.timepoints[0];
  const compareStage: ProgressionStageTimepoint =
    trajectory.timepoints[compareBaselineIdx] ?? trajectory.timepoints[0];

  const handleLoadStageIntoWorkbench = (
    tp: ProgressionStageTimepoint,
    targetTab: 'testing' | 'colonoscopy_3d'
  ) => {
    const found =
      CURATED_COHORT_CASES.find((c) => c.id === tp.representativeCaseId) ??
      CURATED_COHORT_CASES[0];
    const customized: PatientCohortCase = {
      ...structuredClone(found),
      age: Math.round(patientAge + tp.monthsFromBaseline / 12),
      histopathology: {
        ...found.histopathology,
        sampleImageUrl: tp.histoImageUrl,
        glandularDistortion: tp.glandularDistortion,
        stromalDesmoplasia: tp.stromalDesmoplasia,
      },
      colonoscopy: {
        ...found.colonoscopy,
        sampleImageUrl: tp.coloImageUrl,
        polypSizeMm: tp.polypSizeMm,
        vascularTortuosity: tp.vascularTortuosity,
      },
      omicsLog2TPM: { ...tp.omicsExpressionLog2TPM },
    };
    onSelectCaseForTesting(customized, targetTab);
  };

  // Key genes to plot in the longitudinal transcriptomic dynamics chart
  const trackedGenes = [
    { symbol: 'APC', color: '#2563EB', role: 'Suppressor (5q22)' },
    { symbol: 'TP53', color: '#0284C7', role: 'Suppressor (17p13)' },
    { symbol: 'SMAD4', color: '#0D9488', role: 'Suppressor (18q21)' },
    { symbol: 'CDX2', color: '#059669', role: 'Epithelial Lineage' },
    { symbol: 'KRAS', color: '#D97706', role: 'Oncogene (12p12)' },
    { symbol: 'MYC', color: '#EA580C', role: 'Oncogene (8q24)' },
    { symbol: 'VIM', color: '#E11D48', role: 'EMT Mesenchymal' },
    { symbol: 'VEGFA', color: '#9333EA', role: 'Angiogenesis' },
  ];

  // Format data for the Recharts ComposedChart (with TCGA historical scatter overlay points bound to T0-T5)
  const rechartsTrajectoryData = useMemo(
    () =>
      ageCorrelation.stagePoints.map((pt, idx) => {
        const driftRow = tcgaDrift.stageOverlayRows[idx];
        return {
          ...pt,
          xAxisLabel: `${pt.stageCode} (${pt.patientChronologicalAge}y)`,
          activeGroupRisk:
            ageChartMetric === 'risk' ? pt.patientRiskPct : pt.patientMarkerScore,
          groupUnder50:
            ageChartMetric === 'risk' ? pt.riskUnder50Pct : pt.markerUnder50,
          group50To64:
            ageChartMetric === 'risk' ? pt.risk50To64Pct : pt.marker50To64,
          group65To74:
            ageChartMetric === 'risk' ? pt.risk65To74Pct : pt.marker65To74,
          group75Plus:
            ageChartMetric === 'risk' ? pt.risk75PlusPct : pt.marker75Plus,
          selectedCaseHistoricalPoint:
            ageChartMetric === 'risk'
              ? driftRow?.selectedCaseHistoricalRiskPct ?? null
              : driftRow?.selectedCaseHistoricalMarker ?? null,
          tcgaArchivePrimaryPoint:
            ageChartMetric === 'risk'
              ? driftRow?.tcgaPrimarySampleRiskPct ?? null
              : driftRow?.predictedMarkerScore ?? null,
          tcgaArchiveSecondaryPoint:
            ageChartMetric === 'risk'
              ? driftRow?.tcgaSecondarySampleRiskPct ?? null
              : null,
        };
      }),
    [ageCorrelation.stagePoints, ageChartMetric, tcgaDrift.stageOverlayRows]
  );

  return (
    <div className="space-y-6" data-testid="disease-progression-view">
      {/* Header & Pathway / Intervention Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-blue-600" />
              <h1 className="text-lg font-bold text-slate-900 tracking-tight">
                Longitudinal Disease Progression & Vogelstein Adenoma–Carcinoma Cascade
              </h1>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                6-Stage Multi-Image Atlas (T0 → T5)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Tracks morphological, 3D endoscopic, age-stratified risk, historical TCGA clinical drift, and 12-gene transcriptomic evolution from normal colonic crypts to invasive adenocarcinoma
            </p>
          </div>

          {/* Summary KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Doubling Time (TVDT)
              </div>
              <div className="text-sm font-mono font-bold text-slate-900 mt-0.5">
                {trajectory.tumorVolumeDoublingTimeDays} days
              </div>
            </div>
            <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Peak Malignancy Risk
              </div>
              <div className="text-sm font-mono font-bold text-rose-600 mt-0.5">
                {trajectory.peakMalignancyRiskPct.toFixed(1)}%
              </div>
            </div>
            <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                T5 5-Yr Survival
              </div>
              <div className="text-sm font-mono font-bold text-emerald-700 mt-0.5">
                {trajectory.timepoints[5].fiveYearRfsPct.toFixed(1)}%
              </div>
            </div>
            <div className="px-3 py-2 rounded-lg bg-emerald-50/70 border border-emerald-200">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                Intervention Gain
              </div>
              <div className="text-sm font-mono font-bold text-emerald-800 mt-0.5">
                +{trajectory.netFiveYearSurvivalGainPct.toFixed(1)}% RFS
              </div>
            </div>
          </div>
        </div>

        {/* Pathway & Counterfactual Intervention Selectors */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-6 space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Dna className="w-3.5 h-3.5 text-blue-600" />
              Molecular Evolutionary Pathway:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              {(
                [
                  {
                    id: 'canonical_cin_vogelstein',
                    label: 'Canonical CIN (Vogelstein)',
                    sub: 'APC → KRAS → SMAD4 → TP53',
                  },
                  {
                    id: 'serrated_msih_hypermutated',
                    label: 'Serrated / MSI-H Pathway',
                    sub: 'BRAF V600E → CIMP → MLH1',
                  },
                  {
                    id: 'metabolic_kras_pik3ca',
                    label: 'Metabolic / Mucinous',
                    sub: 'KRAS G13D + PIK3CA E545K',
                  },
                ] as { id: EvolutionaryPathwayId; label: string; sub: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPathwayId(p.id)}
                  className={`text-left px-3 py-2 rounded-lg border transition-all cursor-pointer ${
                    pathwayId === p.id
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{p.label}</div>
                  <div
                    className={`text-[10px] font-mono truncate mt-0.5 ${
                      pathwayId === p.id ? 'text-blue-300' : 'text-slate-500'
                    }`}
                  >
                    {p.sub}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Clinical Surveillance & Intervention Counterfactual:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {(
                [
                  {
                    id: 'natural_history',
                    label: 'Unchecked Natural History (T0 → T5)',
                  },
                  {
                    id: 'emr_polypectomy_t2',
                    label: 'EMR Polypectomy at T2 Adenoma (Preventive)',
                  },
                  {
                    id: 'esd_colectomy_t4',
                    label: 'Oncologic ESD / Colectomy at T4 (Stage I–II)',
                  },
                  {
                    id: 'adjuvant_folfox_t5',
                    label: 'Adjuvant FOLFOX + Bevacizumab at T5',
                  },
                ] as { id: ClinicalInterventionId; label: string }[]
              ).map((intv) => (
                <button
                  key={intv.id}
                  type="button"
                  data-testid={`intervention-btn-${intv.id}`}
                  onClick={() => setInterventionId(intv.id)}
                  className={`text-left px-3 py-2 rounded-lg border text-xs font-medium transition-all cursor-pointer flex items-center justify-between gap-2 ${
                    interventionId === intv.id
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{intv.label}</span>
                  {interventionId === intv.id && (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-200" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Recharts Age-Stratified Longitudinal Marker & Clinical Risk Correlation Section */}
      <section
        className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4"
        data-testid="age-progression-recharts-section"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-3.5">
          <div>
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">
                Age-Stratified Longitudinal Biomarker & Clinical Risk Evolution (T0 → T5)
              </h2>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                {ageCorrelation.assignedAgeGroupLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Correlates patient chronological age ({ageCorrelation.stagePoints[0].patientChronologicalAge} → {ageCorrelation.stagePoints[5].patientChronologicalAge} yrs across T0–T5) with longitudinal biomarker progression, age-group risk divergence, and TCGA historical scatter points
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="toggle-tcga-main-overlay-btn"
              onClick={() =>
                setShowHistoricalOverlayOnMainPlot((prev) => !prev)
              }
              className={`px-2.5 py-1 rounded border text-xs font-mono font-semibold transition-colors cursor-pointer ${
                showHistoricalOverlayOnMainPlot
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              {showHistoricalOverlayOnMainPlot
                ? '● TCGA Scatter Overlay: ON'
                : '○ TCGA Scatter Overlay: OFF'}
            </button>
            <div className="px-2.5 py-1 rounded bg-slate-50 border border-slate-200 text-xs font-mono">
              Age–Risk r = <strong className="text-blue-700">{ageCorrelation.ageRiskCorrelationR}</strong>
            </div>
            <div className="px-2.5 py-1 rounded bg-slate-50 border border-slate-200 text-xs font-mono">
              Age Accel Factor = <strong className="text-rose-600">{ageCorrelation.ageAccelerationFactor}×</strong>
            </div>
          </div>
        </div>

        {/* Interactive Controls for Baseline Age, Age Cohort Presets, and Longitudinal Biomarker Axis */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center bg-slate-50/80 p-3.5 rounded-xl border border-slate-200/80">
          {/* Patient Baseline Age Slider & Cohort Presets */}
          <div className="lg:col-span-5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="patient-baseline-age-slider"
                className="font-semibold text-slate-700"
              >
                Patient Baseline Age at T0:
              </label>
              <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                {patientAge} yrs (T5: {ageCorrelation.stagePoints[5].patientChronologicalAge} yrs)
              </span>
            </div>
            <input
              id="patient-baseline-age-slider"
              data-testid="patient-baseline-age-slider"
              type="range"
              min={34}
              max={86}
              step={1}
              value={patientAge}
              onChange={(e) => setPatientAge(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <div className="grid grid-cols-4 gap-1">
              {[
                { label: '<50 EO-CRC', age: 43 },
                { label: '50–64 Screen', age: 57 },
                { label: '65–74 Older', age: 68 },
                { label: '≥75 Elderly', age: 79 },
              ].map((preset) => {
                const isActive =
                  (preset.age === 43 && patientAge < 50) ||
                  (preset.age === 57 && patientAge >= 50 && patientAge < 65) ||
                  (preset.age === 68 && patientAge >= 65 && patientAge < 75) ||
                  (preset.age === 79 && patientAge >= 75);
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setPatientAge(preset.age)}
                    className={`px-2 py-1 rounded text-[10px] font-mono font-semibold border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Biomarker Selector */}
          <div className="lg:col-span-4 space-y-1.5">
            <label
              htmlFor="longitudinal-marker-select"
              className="text-xs font-semibold text-slate-700 block"
            >
              Correlated Longitudinal Biomarker (T0–T5):
            </label>
            <select
              id="longitudinal-marker-select"
              value={markerKey}
              onChange={(e) =>
                setMarkerKey(e.target.value as LongitudinalBiomarkerKey)
              }
              className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-medium"
            >
              <option value="composite_progression_index">
                Composite Trimodal Progression Index (WSI + Endo + RNA)
              </option>
              <option value="kras_vim_emt_surge">
                Oncogenic & EMT Surge (KRAS + MYC + VIM + VEGFA)
              </option>
              <option value="apc_tp53_smad4_loss">
                Tumor Suppressor Depletion (APC + TP53 + SMAD4 + CDX2)
              </option>
              <option value="cea_ctdna_liquid_biopsy">
                Serum CEA (ng/mL) & ctDNA Liquid Biopsy Burden
              </option>
            </select>
          </div>

          {/* Y-Axis Trajectory Mode Toggle */}
          <div className="lg:col-span-3 space-y-1.5">
            <span className="text-xs font-semibold text-slate-700 block">
              Age-Cohort Curve Metric:
            </span>
            <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-200/80 rounded-lg">
              <button
                type="button"
                onClick={() => setAgeChartMetric('risk')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  ageChartMetric === 'risk'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Clinical Risk (%)
              </button>
              <button
                type="button"
                onClick={() => setAgeChartMetric('marker')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  ageChartMetric === 'marker'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Marker Score
              </button>
            </div>
          </div>
        </div>

        {/* Dual Recharts Visualization Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 7 Cols: Recharts ComposedChart correlating Age Groups & Marker Progression across T0-T5 + Historical TCGA Scatter Overlay */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 p-4 bg-slate-50/40 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Age-Group Risk Trajectories vs. Longitudinal Biomarker Progression (T0 → T5)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Bars show patient {ageCorrelation.markerLabel}; lines compare 4 age cohorts; scatter dots overlay historical TCGA points for {activeDriftCase.tcgaBarcode}
                </p>
              </div>
            </div>

            <div className="h-72 w-full" data-testid="recharts-age-trajectory-plot">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={rechartsTrajectoryData}
                  margin={{ top: 10, right: 16, left: 0, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="xAxisLabel"
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    unit="%"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '11px',
                    }}
                    formatter={(value: number, name: string) => [
                      `${Number(value).toFixed(1)}%`,
                      name,
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceLine
                    y={70}
                    stroke="#E11D48"
                    strokeDasharray="4 4"
                    label={{
                      value: 'Invasive Threshold (70%)',
                      position: 'insideTopRight',
                      fill: '#BE123C',
                      fontSize: 10,
                    }}
                  />
                  <Bar
                    dataKey="patientMarkerScore"
                    name="Patient Longitudinal Marker Score"
                    fill="#CBD5E1"
                    radius={[4, 4, 0, 0]}
                    barSize={26}
                  />
                  <Area
                    type="monotone"
                    dataKey="activeGroupRisk"
                    name={`Predicted Trajectory (${patientAge}y at T0)`}
                    fill="#3B82F6"
                    fillOpacity={0.14}
                    stroke="#1D4ED8"
                    strokeWidth={3}
                  />
                  <Line
                    type="monotone"
                    dataKey="groupUnder50"
                    name="<50 yrs (Early-Onset EO-CRC)"
                    stroke="#8B5CF6"
                    strokeWidth={2}
                    strokeDasharray="4 2"
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="group50To64"
                    name="50–64 yrs (Standard Screening)"
                    stroke="#0D9488"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="group65To74"
                    name="65–74 yrs (Older Adult)"
                    stroke="#D97706"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="group75Plus"
                    name="≥75 yrs (Elderly Drift)"
                    stroke="#E11D48"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  {showHistoricalOverlayOnMainPlot && (
                    <Scatter
                      dataKey="selectedCaseHistoricalPoint"
                      name={`${activeDriftCase.tcgaBarcode} Historical Diagnosis`}
                      fill="#10B981"
                      stroke="#064E3B"
                      strokeWidth={1.5}
                    />
                  )}
                  {showHistoricalOverlayOnMainPlot && (
                    <Scatter
                      dataKey="tcgaArchivePrimaryPoint"
                      name="TCGA-COAD Cohort Historical Points"
                      fill="#F59E0B"
                      stroke="#78350F"
                      strokeWidth={1.5}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Right 5 Cols: Recharts Patient Chronological Age vs Cohort Biomarker Scatter + Liquid Biopsy Table */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 p-4 bg-slate-50/40 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  TCGA-COAD / Kvasir Cohort Age vs. Marker & Risk Distribution
                </h3>
                <span className="text-[10px] font-mono text-slate-500">
                  n = 10 Curated Patients
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mb-2">
                Bubble size encodes polyp diameter (mm); correlates patient age (51–72 yrs) with malignancy risk
              </p>

              <div className="h-44 w-full" data-testid="recharts-cohort-age-scatter">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart
                    margin={{ top: 8, right: 12, bottom: 4, left: -8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      type="number"
                      dataKey="age"
                      name="Patient Age"
                      domain={[48, 76]}
                      unit="y"
                      tick={{ fontSize: 10, fill: '#475569' }}
                    />
                    <YAxis
                      type="number"
                      dataKey="malignancyRiskPct"
                      name="Malignancy Risk"
                      domain={[0, 100]}
                      unit="%"
                      tick={{ fontSize: 10, fill: '#475569' }}
                    />
                    <ZAxis
                      type="number"
                      dataKey="polypSizeMm"
                      range={[45, 220]}
                      name="Polyp Size"
                      unit=" mm"
                    />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '11px',
                      }}
                      formatter={(val: number, name: string) => [
                        name === 'Patient Age'
                          ? `${val} yrs`
                          : name === 'Malignancy Risk'
                          ? `${Number(val).toFixed(1)}%`
                          : `${val} mm`,
                        name,
                      ]}
                    />
                    <Scatter
                      name="TCGA-COAD / Kvasir Cases"
                      data={ageCorrelation.cohortAgeScatter}
                    >
                      {ageCorrelation.cohortAgeScatter.map((entry) => {
                        const fill =
                          entry.malignancyRiskPct >= 75
                            ? '#E11D48'
                            : entry.malignancyRiskPct >= 40
                            ? '#D97706'
                            : '#059669';
                        return <Cell key={entry.caseId} fill={fill} />;
                      })}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Compact Longitudinal Age & Liquid Biopsy Marker Readout Table (T0-T5) */}
            <div className="border-t border-slate-200/80 pt-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Patient Longitudinal Age & Liquid Biopsy Trajectory (CEA & ctDNA VAF)
              </div>
              <div className="grid grid-cols-6 gap-1 text-center font-mono text-[10px]">
                {ageCorrelation.stagePoints.map((pt) => (
                  <button
                    key={pt.stageCode}
                    type="button"
                    onClick={() => setSelectedStageIdx(pt.stageIndex)}
                    className={`p-1.5 rounded border transition-colors cursor-pointer ${
                      pt.stageIndex === selectedStageIdx
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="font-bold">
                      {pt.stageCode} · {pt.patientChronologicalAge}y
                    </div>
                    <div
                      className={
                        pt.stageIndex === selectedStageIdx
                          ? 'text-blue-300'
                          : 'text-blue-700'
                      }
                    >
                      Mkr {pt.patientMarkerScore.toFixed(0)}
                    </div>
                    <div
                      className={
                        pt.stageIndex === selectedStageIdx
                          ? 'text-amber-300 text-[9px]'
                          : 'text-slate-500 text-[9px]'
                      }
                    >
                      CEA {pt.patientCeaNgMl}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Clinical Age-Progression Synthesis Callout */}
        <div className="px-3.5 py-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200/80 flex items-start gap-2.5 text-xs text-slate-800">
          <Activity className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <div>
            <strong className="font-semibold text-slate-900">
              Age-Stratified Clinical Trajectory Synthesis:{' '}
            </strong>
            {ageCorrelation.clinicalAgeInsight}
          </div>
        </div>
      </section>

      {/* NEW: TCGA Historical Diagnosis Scatter Overlay vs. Predicted Case Trajectory (Clinical Drift Visualizer) */}
      <section
        className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4"
        data-testid="tcga-clinical-drift-overlay"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <GitCompare className="w-4 h-4 text-amber-600" />
              <h2 className="text-base font-bold text-slate-900">
                TCGA Historical Diagnosis Scatter Overlay vs. Predicted Case Trajectory (Clinical Drift)
              </h2>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                  tcgaDrift.driftRegime === 'calibrated_concordant'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : tcgaDrift.driftRegime === 'moderate_covariate_drift'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {tcgaDrift.driftRegimeLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Overlays retrospective TCGA-COAD / Kvasir diagnosis points (n = {tcgaDrift.historicalScatterPoints.length} encounters) directly against the model&apos;s predicted longitudinal trajectory for{' '}
              <strong className="text-slate-800 font-mono">
                {activeDriftCase.tcgaBarcode} ({activeDriftCase.cmsSubtype})
              </strong>{' '}
              to quantify covariate, subtype, and intervention drift
            </p>
          </div>

          {/* Drift KPI Badges */}
          <div className="grid grid-cols-3 gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Selected Case Drift
              </div>
              <div
                className="text-xs font-mono font-bold text-emerald-700"
                data-testid="selected-case-mean-drift"
              >
                ±{tcgaDrift.selectedCaseMeanDriftPct.toFixed(1)}%
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Cohort Mean |Δ Drift|
              </div>
              <div
                className="text-xs font-mono font-bold text-amber-700"
                data-testid="cohort-mean-abs-drift"
              >
                {tcgaDrift.meanAbsoluteRiskDriftPct.toFixed(1)}% (RMS {tcgaDrift.rootMeanSquareDriftPct.toFixed(1)}%)
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Peak Stage Drift
              </div>
              <div className="text-xs font-mono font-bold text-rose-600">
                {tcgaDrift.maxStageDriftPct.toFixed(1)}% at {tcgaDrift.maxDriftStageCode}
              </div>
            </div>
          </div>
        </div>

        {/* Case Selector & Historical Point Filter Toolbar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center bg-slate-50/80 p-3 rounded-xl border border-slate-200/80">
          <div className="lg:col-span-6 flex flex-wrap items-center gap-2">
            <label
              htmlFor="drift-case-selector"
              className="text-xs font-semibold text-slate-700 shrink-0"
            >
              Selected Patient Case for Drift Trajectory:
            </label>
            <select
              id="drift-case-selector"
              data-testid="drift-case-selector"
              value={activeDriftCase.id}
              onChange={(e) => {
                const nextCase = CURATED_COHORT_CASES.find(
                  (c) => c.id === e.target.value
                );
                if (nextCase) {
                  setActiveDriftCaseId(nextCase.id);
                  setPatientAge(nextCase.age);
                }
              }}
              className="flex-1 min-w-[220px] text-xs font-mono bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 font-semibold"
            >
              {CURATED_COHORT_CASES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.tcgaBarcode} · {c.cmsSubtype} · Age {c.age}y ({DIAGNOSTIC_CLASSES[c.groundTruthClass].shortLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-6 flex flex-wrap items-center justify-end gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">
              Scatter Overlay Filter:
            </span>
            {(
              [
                {
                  id: 'all',
                  label: `All TCGA Historical (${tcgaDrift.historicalScatterPoints.length})`,
                },
                {
                  id: 'cms_matched',
                  label: `${activeDriftCase.cmsSubtype} Matched`,
                },
                {
                  id: 'selected_case',
                  label: `${activeDriftCase.tcgaBarcode} History Only`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                data-testid={`drift-filter-${f.id}`}
                onClick={() => setDriftScatterFilter(f.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                  driftScatterFilter === f.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Dual Recharts Drift Charts: (Left) Stage Trajectory with Scatter Overlay, (Right) Observed vs Predicted Clinical Drift Scatter */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 7 Cols: ComposedChart with Model Predicted Trajectory Line + Confidence Band + Historical TCGA Scatter Points */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 p-4 bg-slate-50/40 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Predicted Case Trajectory vs. Historical TCGA Diagnosis Scatter Overlay (T0 → T5)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Blue curve = model predicted trajectory for {activeDriftCase.tcgaBarcode}; green & amber scatter points = historical TCGA diagnoses; bars = stage mean |Δ drift|
                </p>
              </div>
            </div>

            <div className="h-72 w-full" data-testid="recharts-tcga-trajectory-drift-overlay">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={tcgaDrift.stageOverlayRows}
                  margin={{ top: 10, right: 16, left: 0, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="xAxisLabel"
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    unit="%"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '11px',
                    }}
                    formatter={(value: number, name: string) => [
                      `${Number(value).toFixed(1)}%`,
                      name,
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="stageMeanAbsDriftPct"
                    name="Stage Mean |Δ Clinical Drift| (%)"
                    fill="#FDA4AF"
                    radius={[4, 4, 0, 0]}
                    barSize={22}
                  />
                  <Area
                    type="monotone"
                    dataKey="predictedUpperBandPct"
                    name="Predicted 95% Upper Confidence Bound"
                    fill="#93C5FD"
                    fillOpacity={0.18}
                    stroke="#60A5FA"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                  <Line
                    type="monotone"
                    dataKey="predictedRiskPct"
                    name={`Model Predicted Trajectory (${activeDriftCase.tcgaBarcode})`}
                    stroke="#1D4ED8"
                    strokeWidth={3}
                    dot={{ r: 4, fill: '#1D4ED8' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="tcgaCohortMeanHistoricalRiskPct"
                    name="TCGA Historical Mean Diagnosis Curve"
                    stroke="#64748B"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    dot={{ r: 3, fill: '#64748B' }}
                  />
                  <Scatter
                    dataKey="selectedCaseHistoricalRiskPct"
                    name={`${activeDriftCase.tcgaBarcode} Historical Encounters`}
                    fill="#10B981"
                    stroke="#064E3B"
                    strokeWidth={2}
                  />
                  <Scatter
                    dataKey="tcgaPrimarySampleRiskPct"
                    name="TCGA Primary Historical Cohort Points"
                    fill="#F59E0B"
                    stroke="#78350F"
                    strokeWidth={1.5}
                  />
                  <Scatter
                    dataKey="tcgaSecondarySampleRiskPct"
                    name="TCGA Secondary Historical Cohort Points"
                    fill="#8B5CF6"
                    stroke="#4C1D95"
                    strokeWidth={1.5}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Right 5 Cols: ScatterChart of Historical Observed Risk vs. Model Predicted Trajectory Risk + Stage Drift Residual Table */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 p-4 bg-slate-50/40 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Clinical Drift Parity Scatter (Observed TCGA vs. Predicted)
                </h3>
                <span className="text-[10px] font-mono text-slate-500">
                  n = {filteredHistoricalPoints.length} Diagnosis Points
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mb-2">
                Points above/below the dashed diagonal indicate positive/negative clinical drift (Δ = Observed − Predicted)
              </p>

              <div className="h-44 w-full" data-testid="recharts-clinical-drift-parity-scatter">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart
                    margin={{ top: 8, right: 12, bottom: 4, left: -8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      type="number"
                      dataKey="predictedTrajectoryRiskPct"
                      name="Predicted Trajectory Risk"
                      domain={[0, 100]}
                      unit="%"
                      tick={{ fontSize: 10, fill: '#475569' }}
                    />
                    <YAxis
                      type="number"
                      dataKey="historicalObservedRiskPct"
                      name="Historical TCGA Risk"
                      domain={[0, 100]}
                      unit="%"
                      tick={{ fontSize: 10, fill: '#475569' }}
                    />
                    <ZAxis
                      type="number"
                      dataKey="polypSizeMm"
                      range={[45, 190]}
                      name="Lesion Size"
                      unit=" mm"
                    />
                    <ReferenceLine
                      segment={[
                        { x: 0, y: 0 },
                        { x: 100, y: 100 },
                      ]}
                      stroke="#64748B"
                      strokeDasharray="4 4"
                    />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '11px',
                      }}
                      formatter={(val: number, name: string) => [
                        name === 'Lesion Size'
                          ? `${Number(val).toFixed(1)} mm`
                          : `${Number(val).toFixed(1)}%`,
                        name,
                      ]}
                    />
                    <Scatter
                      name="TCGA Historical Diagnoses"
                      data={filteredHistoricalPoints}
                    >
                      {filteredHistoricalPoints.map((pt) => {
                        const fill = pt.isSelectedCaseRecord
                          ? '#10B981'
                          : pt.absRiskDriftPct >= 15
                          ? '#E11D48'
                          : '#F59E0B';
                        return <Cell key={pt.pointId} fill={fill} />;
                      })}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Stage-by-Stage Clinical Drift Residual Table (T0-T5) */}
            <div className="border-t border-slate-200/80 pt-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Stage-by-Stage Clinical Drift Residuals ({activeDriftCase.tcgaBarcode} vs. Model)
              </div>
              <div className="grid grid-cols-6 gap-1 text-center font-mono text-[10px]">
                {tcgaDrift.stageOverlayRows.map((row) => {
                  const delta =
                    row.selectedCaseDriftDeltaPct ??
                    Number(
                      (
                        row.tcgaCohortMeanHistoricalRiskPct -
                        row.predictedRiskPct
                      ).toFixed(1)
                    );
                  const isHigh = Math.abs(delta) >= 12;
                  return (
                    <div
                      key={row.stageCode}
                      className="p-1.5 rounded border border-slate-200 bg-white"
                    >
                      <div className="font-bold text-slate-800">
                        {row.stageCode}
                      </div>
                      <div className="text-[9px] text-slate-500">
                        Pred {row.predictedRiskPct.toFixed(0)}%
                      </div>
                      <div
                        className={`font-bold ${
                          isHigh
                            ? 'text-rose-600'
                            : Math.abs(delta) <= 5
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {delta >= 0 ? `+${delta.toFixed(1)}%` : `${delta.toFixed(1)}%`}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Clinical Drift Narrative Banner */}
        <div className="px-3.5 py-2.5 rounded-lg bg-amber-50/70 border border-amber-200/80 flex items-start gap-2.5 text-xs text-slate-800">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong className="font-semibold text-slate-900">
              Clinical Drift Interpretation:{' '}
            </strong>
            {tcgaDrift.driftClinicalNarrative}
          </div>
        </div>
      </section>

      {/* NEW: 12-Gene TCGA-COAD Panel × Physical Polyp Morphology Correlation Matrix Sub-Component */}
      <GeneMorphologyCorrelationMatrix
        pathwayId={pathwayId}
        interventionId={interventionId}
        params={params}
        activeStageIdx={selectedStageIdx}
        onSelectStageIdx={setSelectedStageIdx}
      />

      {/* 6-Stage Longitudinal Visual Progression Timeline Strip (12 Paired Images!) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
              6-Stage Colorectal Tumorigenesis Visual Atlas ({trajectory.cmsTrajectoryLabel})
            </h2>
            <p className="text-xs text-slate-500">
              Click any longitudinal stage card (T0 → T5) to inspect its paired H&E histopathology WSI, colonoscopy frame, 3D volume, and gene expression shift
            </p>
          </div>
          <div className="text-xs font-mono text-slate-500">
            Active Stage:{' '}
            <strong className="text-slate-900">
              {activeStage.stageCode} ({activeStage.monthsFromBaseline} mo · Age{' '}
              {(patientAge + activeStage.monthsFromBaseline / 12).toFixed(1)}y)
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {trajectory.timepoints.map((tp) => {
            const isSelected = tp.stageIndex === selectedStageIdx;
            const riskColor =
              tp.malignancyRiskPct >= 75
                ? 'text-rose-600 bg-rose-50 border-rose-200'
                : tp.malignancyRiskPct >= 40
                ? 'text-amber-700 bg-amber-50 border-amber-200'
                : 'text-emerald-700 bg-emerald-50 border-emerald-200';

            return (
              <div
                key={tp.stageCode}
                role="button"
                tabIndex={0}
                data-testid={`progression-stage-card-${tp.stageCode}`}
                onClick={() => setSelectedStageIdx(tp.stageIndex)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setSelectedStageIdx(tp.stageIndex);
                  }
                }}
                className={`rounded-xl border p-2.5 transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-blue-500/40'
                    : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-white hover:border-slate-300'
                }`}
              >
                <div>
                  {/* Stage Header */}
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <span
                      className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded ${
                        isSelected
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200 text-slate-800'
                      }`}
                    >
                      {tp.stageCode} · {tp.monthsFromBaseline}m
                    </span>
                    <span
                      className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${
                        isSelected
                          ? 'bg-slate-800 text-amber-300 border-slate-700'
                          : riskColor
                      }`}
                    >
                      Risk {tp.malignancyRiskPct.toFixed(0)}%
                    </span>
                  </div>

                  {/* Dual Paired Thumbnail Images (H&E + Colonoscopy) */}
                  <div className="grid grid-cols-2 gap-1 rounded-lg overflow-hidden border border-slate-300/60 bg-slate-950 mb-2">
                    <div className="relative h-20 overflow-hidden">
                      <img
                        src={tp.histoImageUrl}
                        alt={`${tp.stageCode} Histopathology`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0.5 left-0.5 bg-slate-900/80 text-[9px] font-mono text-white px-1 rounded">
                        H&E
                      </span>
                    </div>
                    <div className="relative h-20 overflow-hidden">
                      <img
                        src={tp.coloImageUrl}
                        alt={`${tp.stageCode} Colonoscopy`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0.5 right-0.5 bg-slate-900/80 text-[9px] font-mono text-emerald-300 px-1 rounded">
                        Endo
                      </span>
                    </div>
                  </div>

                  <div className="text-xs font-bold leading-snug line-clamp-2">
                    {tp.title}
                  </div>
                </div>

                <div className="mt-2 pt-2 border-t border-slate-200/20 space-y-1 text-[10px] font-mono">
                  <div className="flex items-center justify-between">
                    <span className={isSelected ? 'text-slate-400' : 'text-slate-500'}>
                      3D Size:
                    </span>
                    <span className="font-semibold">
                      {tp.polypSizeMm.toFixed(1)} mm ({tp.volumeCm3.toFixed(2)} cm³)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={isSelected ? 'text-slate-400' : 'text-slate-500'}>
                      Drivers:
                    </span>
                    <span
                      className={`font-semibold truncate ${
                        isSelected ? 'text-blue-300' : 'text-blue-700'
                      }`}
                    >
                      {tp.keyDriverGenes.join(', ')}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Stage Deep-Dive & Side-by-Side Stage Comparator */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 8 Cols: High-Resolution Paired H&E + Colonoscopy Inspector with Stage Comparison */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-xs font-bold">
                  {activeStage.stageCode} ({activeStage.monthsFromBaseline} Months)
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {activeStage.title}
                </h3>
                {activeStage.interventionApplied && (
                  <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">
                    Intervention Applied
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeStage.subtitle} · Diagnostic Class:{' '}
                <strong className="text-slate-800">
                  {DIAGNOSTIC_CLASSES[activeStage.diagnosticClass].label}
                </strong>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleLoadStageIntoWorkbench(activeStage, 'testing')}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Play className="w-3.5 h-3.5" />
                Inspect in XAI Workbench
              </button>
              <button
                type="button"
                onClick={() =>
                  handleLoadStageIntoWorkbench(activeStage, 'colonoscopy_3d')
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Box className="w-3.5 h-3.5" />
                3D Volumetric View
              </button>
            </div>
          </div>

          {/* High-Resolution Side-by-Side Histopathology WSI & Colonoscopy Frame */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-950 flex flex-col">
              <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Microscope className="w-3.5 h-3.5 text-pink-400" />
                  Histopathology WSI ({activeStage.stageCode})
                </span>
                <span className="font-mono text-[11px] text-slate-300">
                  Distortion {(activeStage.glandularDistortion * 100).toFixed(0)}% · Desmoplasia {(activeStage.stromalDesmoplasia * 100).toFixed(0)}%
                </span>
              </div>
              <div className="relative h-64 w-full bg-slate-950 overflow-hidden">
                <img
                  src={activeStage.histoImageUrl}
                  alt={activeStage.histoCaption}
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-2 left-2 right-2 bg-slate-950/85 backdrop-blur-xs text-white px-2.5 py-1.5 rounded border border-slate-700/80 text-[11px]">
                  {activeStage.histoCaption}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-950 flex flex-col">
              <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-emerald-400" />
                  In-Vivo Colonoscopy ({activeStage.stageCode})
                </span>
                <span className="font-mono text-[11px] text-emerald-300">
                  {activeStage.polypSizeMm.toFixed(1)} mm · {activeStage.volumeCm3.toFixed(2)} cm³
                </span>
              </div>
              <div className="relative h-64 w-full bg-slate-950 overflow-hidden">
                <img
                  src={activeStage.coloImageUrl}
                  alt={activeStage.coloCaption}
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-2 left-2 right-2 bg-slate-950/85 backdrop-blur-xs text-white px-2.5 py-1.5 rounded border border-slate-700/80 text-[11px]">
                  {activeStage.coloCaption}
                </div>
              </div>
            </div>
          </div>

          {/* Molecular Trigger & Clinical Action Banner */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Molecular Cascade Trigger Event ({activeStage.stageCode})
              </div>
              <p className="text-xs font-medium text-slate-800 mt-1">
                {activeStage.molecularTriggerEvent}
              </p>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Guideline Surveillance / Clinical Action
              </div>
              <p className="text-xs font-medium text-slate-800 mt-1">
                {activeStage.clinicalRecommendation}
              </p>
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Stage-to-Stage Delta Comparator & 3D Mensuration Metrics */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  Stage Progression Delta ({compareStage.stageCode} → {activeStage.stageCode})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Compare {activeStage.stageCode} against any earlier/later stage
                </p>
              </div>
              <select
                aria-label="Compare Baseline Stage"
                value={compareBaselineIdx}
                onChange={(e) => setCompareBaselineIdx(Number(e.target.value))}
                className="text-xs font-mono bg-slate-100 border border-slate-200 rounded px-2 py-1 text-slate-800"
              >
                {trajectory.timepoints.map((t) => (
                  <option key={t.stageCode} value={t.stageIndex}>
                    vs {t.stageCode} ({t.monthsFromBaseline}m)
                  </option>
                ))}
              </select>
            </div>

            {/* Visual Mini Comparison */}
            <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-2.5 rounded-lg border border-slate-200/80">
              <div className="space-y-1">
                <div className="text-[10px] font-mono font-semibold text-slate-500">
                  Baseline {compareStage.stageCode} ({compareStage.polypSizeMm.toFixed(1)} mm)
                </div>
                <div className="grid grid-cols-2 gap-1 h-16 rounded overflow-hidden border border-slate-300">
                  <img
                    src={compareStage.histoImageUrl}
                    alt="Baseline H&E"
                    className="w-full h-full object-cover"
                  />
                  <img
                    src={compareStage.coloImageUrl}
                    alt="Baseline Endo"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-[10px] font-mono font-semibold text-blue-700">
                  Target {activeStage.stageCode} ({activeStage.polypSizeMm.toFixed(1)} mm)
                </div>
                <div className="grid grid-cols-2 gap-1 h-16 rounded overflow-hidden border border-blue-400">
                  <img
                    src={activeStage.histoImageUrl}
                    alt="Target H&E"
                    className="w-full h-full object-cover"
                  />
                  <img
                    src={activeStage.coloImageUrl}
                    alt="Target Endo"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>

            {/* Quantitative Progression Deltas */}
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Elapsed Time Window</span>
                <span className="font-mono font-bold text-slate-900">
                  {activeStage.monthsFromBaseline - compareStage.monthsFromBaseline >= 0 ? '+' : ''}
                  {activeStage.monthsFromBaseline - compareStage.monthsFromBaseline} months
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">3D Tumor Volume Shift</span>
                <span className="font-mono font-bold text-slate-900">
                  {compareStage.volumeCm3.toFixed(2)} → {activeStage.volumeCm3.toFixed(2)} cm³
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Submucosal Invasion Depth</span>
                <span className="font-mono font-bold text-slate-900">
                  {compareStage.submucosalInvasionUm} → {activeStage.submucosalInvasionUm} μm
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Kikuchi / Haggitt Level</span>
                <span className="font-mono font-semibold text-slate-800 text-[11px]">
                  {activeStage.kikuchiLevel}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Malignancy Risk Delta</span>
                <span className="font-mono font-bold text-rose-600">
                  {compareStage.malignancyRiskPct.toFixed(1)}% → {activeStage.malignancyRiskPct.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-slate-500">5-Yr Relapse-Free Survival</span>
                <span className="font-mono font-bold text-emerald-700">
                  {compareStage.fiveYearRfsPct.toFixed(1)}% → {activeStage.fiveYearRfsPct.toFixed(1)}%
                </span>
              </div>
            </div>
          </div>

          {/* Class Posterior Bar at Active Stage */}
          <div className="pt-3 border-t border-slate-100 space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {activeStage.stageCode} Multimodal Class Posteriors
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  'normal_mucosa',
                  'adenomatous_polyp',
                  'stage_i_ii_coad',
                  'stage_iii_iv_coad',
                ] as const
              ).map((cid) => {
                const pct = (activeStage.classProbabilities[cid] ?? 0) * 100;
                return (
                  <div
                    key={cid}
                    className="p-1.5 rounded bg-slate-50 border border-slate-200/80 text-center"
                  >
                    <div className="text-[9px] text-slate-500 truncate">
                      {DIAGNOSTIC_CLASSES[cid].shortLabel}
                    </div>
                    <div className="text-xs font-mono font-bold text-slate-900">
                      {pct.toFixed(1)}%
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Longitudinal Quantitative Trajectory Charts (3D Growth & Transcriptomic Cascade) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Malignancy Risk, 5-Yr Survival & 3D Tumor Volume Curve */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                3D Volumetric Growth & Malignancy Risk vs. Survival Trajectory
              </h3>
              <p className="text-[11px] text-slate-500">
                Gompertzian 3D lesion expansion (cm³), Malignancy Risk (%), and 5-Year RFS (%) across T0–T5
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-mono">
              <span className="text-rose-600 font-semibold">● Malignancy Risk %</span>
              <span className="text-emerald-600 font-semibold">● 5-Yr Survival %</span>
              <span className="text-blue-600 font-semibold">■ 3D Volume (cm³)</span>
            </div>
          </div>

          <svg
            viewBox="0 0 560 220"
            className="w-full h-52 bg-slate-50/60 rounded-lg border border-slate-200/80"
          >
            {[0, 25, 50, 75, 100].map((val) => {
              const y = 185 - (val / 100) * 150;
              return (
                <g key={val}>
                  <line
                    x1={48}
                    y1={y}
                    x2={525}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={40}
                    y={y + 3}
                    textAnchor="end"
                    className="text-[9px] fill-slate-400 font-mono"
                  >
                    {val}%
                  </text>
                </g>
              );
            })}

            {trajectory.timepoints.map((tp, idx) => {
              const x = 68 + idx * 86;
              const maxVol = 10.0;
              const barH = Math.min(150, (tp.volumeCm3 / maxVol) * 150);
              return (
                <g
                  key={tp.stageCode}
                  onClick={() => setSelectedStageIdx(idx)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x - 14}
                    y={185 - barH}
                    width={28}
                    height={barH}
                    rx={3}
                    fill={idx === selectedStageIdx ? '#2563EB' : '#93C5FD'}
                    opacity={0.45}
                  />
                  <text
                    x={x}
                    y={204}
                    textAnchor="middle"
                    className={`text-[10px] font-mono ${
                      idx === selectedStageIdx
                        ? 'fill-slate-900 font-bold'
                        : 'fill-slate-500'
                    }`}
                  >
                    {tp.stageCode} ({tp.monthsFromBaseline}m)
                  </text>
                </g>
              );
            })}

            <polyline
              fill="none"
              stroke="#E11D48"
              strokeWidth={2.5}
              points={trajectory.timepoints
                .map((tp, idx) => {
                  const x = 68 + idx * 86;
                  const y = 185 - (tp.malignancyRiskPct / 100) * 150;
                  return `${x},${y}`;
                })
                .join(' ')}
            />

            <polyline
              fill="none"
              stroke="#059669"
              strokeWidth={2.5}
              points={trajectory.timepoints
                .map((tp, idx) => {
                  const x = 68 + idx * 86;
                  const y = 185 - (tp.fiveYearRfsPct / 100) * 150;
                  return `${x},${y}`;
                })
                .join(' ')}
            />

            {trajectory.timepoints.map((tp, idx) => {
              const x = 68 + idx * 86;
              const yRisk = 185 - (tp.malignancyRiskPct / 100) * 150;
              const ySurv = 185 - (tp.fiveYearRfsPct / 100) * 150;
              return (
                <g key={`pts-${tp.stageCode}`}>
                  <circle
                    cx={x}
                    cy={yRisk}
                    r={idx === selectedStageIdx ? 5.5 : 4}
                    fill="#E11D48"
                    stroke="#FFFFFF"
                    strokeWidth={1.5}
                  />
                  <circle
                    cx={x}
                    cy={ySurv}
                    r={idx === selectedStageIdx ? 5.5 : 4}
                    fill="#059669"
                    stroke="#FFFFFF"
                    strokeWidth={1.5}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Chart 2: Longitudinal Multi-Gene RNA-seq Expression Cascade */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Transcriptomic Cascade Dynamics (log₂ TPM across T0 → T5)
              </h3>
              <p className="text-[11px] text-slate-500">
                Tumor suppressor loss (APC, SMAD4, TP53, CDX2) vs. oncogene & EMT activation (KRAS, MYC, VIM, VEGFA)
              </p>
            </div>
          </div>

          <svg
            viewBox="0 0 560 220"
            className="w-full h-52 bg-slate-50/60 rounded-lg border border-slate-200/80"
          >
            {[2, 4, 6, 8].map((val) => {
              const y = 185 - ((val - 1) / 8.5) * 150;
              return (
                <g key={val}>
                  <line
                    x1={48}
                    y1={y}
                    x2={525}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={40}
                    y={y + 3}
                    textAnchor="end"
                    className="text-[9px] fill-slate-400 font-mono"
                  >
                    {val}.0
                  </text>
                </g>
              );
            })}

            {trackedGenes.map((g) => {
              const pts = trajectory.timepoints
                .map((tp, idx) => {
                  const x = 68 + idx * 86;
                  const expr = tp.omicsExpressionLog2TPM[g.symbol] ?? 5.0;
                  const y = 185 - ((expr - 1) / 8.5) * 150;
                  return `${x},${y}`;
                })
                .join(' ');
              return (
                <polyline
                  key={g.symbol}
                  fill="none"
                  stroke={g.color}
                  strokeWidth={2}
                  points={pts}
                />
              );
            })}

            {trajectory.timepoints.map((tp, idx) => {
              const x = 68 + idx * 86;
              return (
                <text
                  key={tp.stageCode}
                  x={x}
                  y={204}
                  textAnchor="middle"
                  className={`text-[10px] font-mono ${
                    idx === selectedStageIdx
                      ? 'fill-slate-900 font-bold'
                      : 'fill-slate-500'
                  }`}
                >
                  {tp.stageCode}
                </text>
              );
            })}
          </svg>

          {/* Gene Legend */}
          <div className="grid grid-cols-4 gap-1.5 pt-1">
            {trackedGenes.map((g) => {
              const val = activeStage.omicsExpressionLog2TPM[g.symbol] ?? 5.0;
              return (
                <div
                  key={g.symbol}
                  className="px-2 py-1 rounded bg-slate-50 border border-slate-200/80 flex items-center justify-between text-[10px] font-mono"
                >
                  <span className="font-bold flex items-center gap-1">
                    <span
                      className="w-2 h-2 rounded-full inline-block"
                      style={{ backgroundColor: g.color }}
                    />
                    {g.symbol}
                  </span>
                  <span className="text-slate-700">{val.toFixed(1)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
