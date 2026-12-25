import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Tooltip,
  Legend,
} from 'recharts';
import {
  CURATED_COHORT_CASES,
  PatientCohortCase,
  ClinicalRadarComparisonMode,
  computePatientClinicalRadarProfile,
} from '../utils/multimodalEngine';
import { Activity } from 'lucide-react';

interface ClinicalSeverityRadarCardProps {
  patientCase: PatientCohortCase;
}

export const ClinicalSeverityRadarCard: React.FC<
  ClinicalSeverityRadarCardProps
> = ({ patientCase }) => {
  const [comparisonMode, setComparisonMode] =
    useState<ClinicalRadarComparisonMode>('full_cohort');

  const radarProfile = useMemo(
    () =>
      computePatientClinicalRadarProfile(
        patientCase,
        CURATED_COHORT_CASES,
        comparisonMode
      ),
    [patientCase, comparisonMode]
  );

  const severityGlyph =
    radarProfile.severityTier === 'Critical / Invasive Profile'
      ? '✖'
      : radarProfile.severityTier === 'Low / Benign Profile'
      ? '●'
      : '▲';

  const severityToneClass =
    radarProfile.severityTier === 'Critical / Invasive Profile'
      ? 'text-rose-700'
      : radarProfile.severityTier === 'High / Localized Malignant'
      ? 'text-amber-700'
      : radarProfile.severityTier === 'Moderate / Pre-Malignant'
      ? 'text-blue-700'
      : 'text-emerald-700';

  return (
    <div
      data-testid="clinical-severity-radar-card"
      className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4 h-full"
    >
      {/* Header & Benchmark Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5 whitespace-nowrap">
            <Activity className="w-4 h-4 text-blue-600 shrink-0" />
            Clinical Indices Radar Profile vs. Cohort Average
          </h2>
          <p className="text-[11px] text-slate-500 truncate">
            6-Axis Histopathology &amp; Endoscopy Severity Calibration (
            <span className="font-mono">{patientCase.tcgaBarcode}</span>)
          </p>
        </div>

        {/* Interactive Comparison Benchmark Controls */}
        <div
          role="group"
          aria-label="Radar Cohort Benchmark Reference"
          className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0"
        >
          {(
            [
              ['full_cohort', 'Cohort Avg'],
              ['stage_matched', 'Stage Mean'],
              ['benign_baseline', 'Benign Ref'],
            ] as [ClinicalRadarComparisonMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              data-testid={`radar-mode-${mode}`}
              onClick={() => setComparisonMode(mode)}
              className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                comparisonMode === mode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Quantitative Severity KPI Strip */}
      <div className="grid grid-cols-3 gap-2.5 bg-slate-50/80 border border-slate-200/80 rounded-lg p-3">
        <div>
          <span className="text-[11px] text-slate-500 block whitespace-nowrap">
            Composite Severity
          </span>
          <div className="flex items-baseline gap-1.5">
            <span
              data-testid="radar-composite-severity"
              className="text-lg font-mono font-bold text-slate-900 tabular-nums"
            >
              {radarProfile.compositePatientSeverityPct.toFixed(1)}%
            </span>
            <span
              className={`text-[11px] font-mono font-semibold tabular-nums ${
                radarProfile.compositeDeltaVsCohortPct >= 0
                  ? 'text-rose-600'
                  : 'text-emerald-700'
              }`}
            >
              {radarProfile.compositeDeltaVsCohortPct >= 0 ? '+' : ''}
              {radarProfile.compositeDeltaVsCohortPct.toFixed(1)}%
            </span>
          </div>
          <span className="text-[10px] font-mono text-slate-500 block whitespace-nowrap">
            Cohort Mean: {radarProfile.compositeCohortAveragePct.toFixed(1)}%
          </span>
        </div>

        <div className="border-l border-slate-200 pl-2.5">
          <span className="text-[11px] text-slate-500 block whitespace-nowrap">
            Branch Subscores
          </span>
          <div className="text-xs font-mono font-semibold text-slate-900 tabular-nums mt-0.5 whitespace-nowrap">
            WSI: {radarProfile.histoSubscorePct.toFixed(0)}% · Endo:{' '}
            {radarProfile.coloSubscorePct.toFixed(0)}%
          </div>
          <span className="text-[10px] font-mono text-slate-500 block mt-0.5 whitespace-nowrap">
            {radarProfile.elevatedIndicesCount}/6 Axes &gt; Cohort Avg
          </span>
        </div>

        <div className="border-l border-slate-200 pl-2.5 min-w-0">
          <span className="text-[11px] text-slate-500 block whitespace-nowrap">
            Severity Profile
          </span>
          <div
            data-testid="radar-severity-tier"
            className={`text-[11px] font-mono font-bold mt-0.5 whitespace-nowrap truncate ${severityToneClass}`}
          >
            {severityGlyph} {radarProfile.severityTier.replace(' Profile', '')}
          </div>
          <span className="text-[10px] font-mono text-slate-500 block mt-0.5 whitespace-nowrap truncate">
            Top: {radarProfile.dominantDriverAxis}
          </span>
        </div>
      </div>

      {/* Recharts 6-Axis Spider / Radar Chart */}
      <div
        data-testid="clinical-radar-chart-container"
        className="w-full h-[270px] bg-slate-50/40 border border-slate-100 rounded-lg pt-2"
      >
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart
            cx="50%"
            cy="50%"
            outerRadius="70%"
            data={radarProfile.axes}
          >
            <PolarGrid stroke="#CBD5E1" strokeDasharray="2 2" />
            <PolarAngleAxis
              dataKey="axisLabel"
              tick={{
                fill: '#334155',
                fontSize: 11,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontWeight: 600,
              }}
            />
            <PolarRadiusAxis
              angle={30}
              domain={[0, 100]}
              tickCount={5}
              tick={{
                fill: '#64748B',
                fontSize: 9,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}
              tickFormatter={(v) => `${v}%`}
            />

            {/* Cohort Average Baseline Polygon */}
            <Radar
              name="Cohort Average (N=10)"
              dataKey="cohortAveragePct"
              stroke="#64748B"
              strokeWidth={1.75}
              strokeDasharray="4 3"
              fill="#94A3B8"
              fillOpacity={0.16}
              isAnimationActive={false}
            />

            {/* Optional Secondary Reference Overlay (Stage Mean or Benign Baseline) */}
            {comparisonMode !== 'full_cohort' && (
              <Radar
                name={radarProfile.referenceLabel}
                dataKey="activeReferencePct"
                stroke="#0D9488"
                strokeWidth={1.75}
                strokeDasharray="2 2"
                fill="#14B8A6"
                fillOpacity={0.14}
                isAnimationActive={false}
              />
            )}

            {/* Current Patient Clinical Profile Polygon */}
            <Radar
              name={`Patient (${patientCase.tcgaBarcode})`}
              dataKey="patientScorePct"
              stroke="#2563EB"
              strokeWidth={2.25}
              fill="#2563EB"
              fillOpacity={0.24}
              dot={{ r: 3.5, fill: '#2563EB', strokeWidth: 1, stroke: '#FFFFFF' }}
              isAnimationActive={false}
            />

            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const row = payload[0].payload;
                return (
                  <div className="bg-slate-900 text-white text-xs p-2.5 rounded-lg shadow-md border border-slate-700 font-mono space-y-1">
                    <div className="font-sans font-semibold text-white border-b border-slate-700 pb-1">
                      {row.axisLabel}{' '}
                      <span className="text-slate-400 font-normal">
                        · {row.modality}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 tabular-nums">
                      <span className="text-blue-300">Patient Current:</span>
                      <span className="font-bold">{row.patientRawDisplay}</span>
                    </div>
                    <div className="flex justify-between gap-4 tabular-nums">
                      <span className="text-slate-300">Cohort Average:</span>
                      <span>{row.cohortRawDisplay}</span>
                    </div>
                    {comparisonMode !== 'full_cohort' && (
                      <div className="flex justify-between gap-4 tabular-nums">
                        <span className="text-teal-300">
                          {radarProfile.referenceLabel}:
                        </span>
                        <span>{row.activeReferencePct.toFixed(1)}%</span>
                      </div>
                    )}
                    <div className="flex justify-between gap-4 pt-1 border-t border-slate-800 tabular-nums">
                      <span className="text-slate-400">Delta vs. Cohort:</span>
                      <span
                        className={
                          row.deltaVsCohortPct >= 0
                            ? 'text-rose-400 font-semibold'
                            : 'text-emerald-400 font-semibold'
                        }
                      >
                        {row.deltaVsCohortPct >= 0 ? '+' : ''}
                        {row.deltaVsCohortPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                );
              }}
            />
            <Legend
              wrapperStyle={{
                fontSize: '11px',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                paddingTop: '4px',
              }}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>

      {/* 6-Index Clinical Calibration Readout Table */}
      <div className="border-t border-slate-100 pt-2.5">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 mb-1.5 whitespace-nowrap">
          <span>6-Index Per-Axis Calibration (Patient vs. Cohort)</span>
          <span className="font-mono text-slate-400 font-normal">
            Polyp Size: 40 mm = 100%
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs font-mono">
          {radarProfile.axes.map((axis) => {
            const isElevated = axis.deltaVsCohortPct >= 0;
            const compactPatientVal =
              axis.axisId === 'polypSize'
                ? `${Math.round(axis.patientScorePct)}% (${patientCase.colonoscopy.polypSizeMm.toFixed(0)}mm)`
                : `${Math.round(axis.patientScorePct)}%`;
            return (
              <div
                key={axis.axisId}
                data-testid={`radar-axis-row-${axis.axisId}`}
                className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200/70 tabular-nums"
              >
                <div className="min-w-0 pr-1.5">
                  <span className="font-sans font-medium text-slate-800 text-[11px] block truncate">
                    {axis.axisLabel}
                  </span>
                  <span className="text-[10px] text-slate-500 whitespace-nowrap block">
                    Pt: <strong className="text-slate-900">{compactPatientVal}</strong> · Avg: {axis.cohortAveragePct.toFixed(0)}%
                  </span>
                </div>
                <span
                  className={`text-[11px] font-semibold shrink-0 ${
                    isElevated ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {isElevated ? '+' : ''}
                  {axis.deltaVsCohortPct.toFixed(1)}%
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
