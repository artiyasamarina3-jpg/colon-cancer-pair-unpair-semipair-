import React, { useState, useMemo } from 'react';
import {
  ClinicalInterventionId,
  EvolutionaryPathwayId,
  FrameworkHyperparameters,
  GeneMorphologyCorrelationCell,
  PolypMorphologyFeatureId,
  computeGeneMorphologyCorrelationMatrix,
} from '../utils/multimodalEngine';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  Grid,
  Dna,
  Microscope,
  TrendingUp,
  Sparkles,
  CheckCircle2,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';

interface GeneMorphologyCorrelationMatrixProps {
  pathwayId: EvolutionaryPathwayId;
  interventionId: ClinicalInterventionId;
  params: FrameworkHyperparameters;
  activeStageIdx: number;
  onSelectStageIdx?: (idx: number) => void;
}

type CorrelationMetricMode = 'pearsonR' | 'spearmanRho' | 'rSquared';
type GeneRoleFilter =
  | 'all'
  | 'Tumor Suppressor'
  | 'Oncogene'
  | 'MMR_Lineage_EMT';

export const GeneMorphologyCorrelationMatrix: React.FC<
  GeneMorphologyCorrelationMatrixProps
> = ({
  pathwayId,
  interventionId,
  params,
  activeStageIdx,
  onSelectStageIdx,
}) => {
  const [metricMode, setMetricMode] =
    useState<CorrelationMetricMode>('pearsonR');
  const [roleFilter, setRoleFilter] = useState<GeneRoleFilter>('all');
  const [selectedGeneSymbol, setSelectedGeneSymbol] = useState<string>('KRAS');
  const [selectedFeatureId, setSelectedFeatureId] =
    useState<PolypMorphologyFeatureId>('polypSizeMm');

  const matrix = useMemo(
    () =>
      computeGeneMorphologyCorrelationMatrix(
        pathwayId,
        interventionId,
        params
      ),
    [pathwayId, interventionId, params]
  );

  const filteredGeneRows = useMemo(() => {
    if (roleFilter === 'all') return matrix.geneRows;
    if (roleFilter === 'MMR_Lineage_EMT') {
      return matrix.geneRows.filter(
        (r) =>
          r.gene.role === 'MMR / Genomic Stability' ||
          r.gene.role === 'Lineage / EMT'
      );
    }
    return matrix.geneRows.filter((r) => r.gene.role === roleFilter);
  }, [matrix.geneRows, roleFilter]);

  const activeCell: GeneMorphologyCorrelationCell = useMemo(() => {
    const foundRow =
      matrix.geneRows.find((r) => r.gene.symbol === selectedGeneSymbol) ??
      matrix.geneRows[0];
    return (
      foundRow.cells[selectedFeatureId] ??
      foundRow.cells.polypSizeMm ??
      matrix.allCells[0]
    );
  }, [matrix, selectedGeneSymbol, selectedFeatureId]);

  const activeGeneRow = useMemo(
    () =>
      matrix.geneRows.find((r) => r.gene.symbol === activeCell.geneSymbol) ??
      matrix.geneRows[0],
    [matrix.geneRows, activeCell.geneSymbol]
  );

  // Helper to style each heatmap cell based on correlation strength & direction
  const getCellVisualStyle = (
    cell: GeneMorphologyCorrelationCell,
    mode: CorrelationMetricMode
  ): { bgClass: string; textClass: string; borderClass: string } => {
    if (mode === 'rSquared') {
      const r2 = cell.rSquared;
      if (r2 >= 0.85) {
        return {
          bgClass: 'bg-indigo-600',
          textClass: 'text-white',
          borderClass: 'border-indigo-700',
        };
      }
      if (r2 >= 0.65) {
        return {
          bgClass: 'bg-indigo-500',
          textClass: 'text-white',
          borderClass: 'border-indigo-600',
        };
      }
      if (r2 >= 0.4) {
        return {
          bgClass: 'bg-indigo-100',
          textClass: 'text-indigo-950',
          borderClass: 'border-indigo-300',
        };
      }
      return {
        bgClass: 'bg-slate-100',
        textClass: 'text-slate-600',
        borderClass: 'border-slate-200',
      };
    }

    const val = mode === 'pearsonR' ? cell.pearsonR : cell.spearmanRho;
    if (val >= 0.85) {
      return {
        bgClass: 'bg-rose-600',
        textClass: 'text-white',
        borderClass: 'border-rose-700',
      };
    }
    if (val >= 0.6) {
      return {
        bgClass: 'bg-rose-500',
        textClass: 'text-white',
        borderClass: 'border-rose-600',
      };
    }
    if (val >= 0.3) {
      return {
        bgClass: 'bg-rose-100',
        textClass: 'text-rose-900',
        borderClass: 'border-rose-300',
      };
    }
    if (val <= -0.85) {
      return {
        bgClass: 'bg-blue-700',
        textClass: 'text-white',
        borderClass: 'border-blue-800',
      };
    }
    if (val <= -0.6) {
      return {
        bgClass: 'bg-blue-600',
        textClass: 'text-white',
        borderClass: 'border-blue-700',
      };
    }
    if (val <= -0.3) {
      return {
        bgClass: 'bg-blue-100',
        textClass: 'text-blue-900',
        borderClass: 'border-blue-300',
      };
    }
    return {
      bgClass: 'bg-slate-100',
      textClass: 'text-slate-600',
      borderClass: 'border-slate-200',
    };
  };

  const formatCellMetric = (
    cell: GeneMorphologyCorrelationCell,
    mode: CorrelationMetricMode
  ): string => {
    if (mode === 'rSquared') {
      return `${(cell.rSquared * 100).toFixed(0)}%`;
    }
    const v = mode === 'pearsonR' ? cell.pearsonR : cell.spearmanRho;
    return `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
  };

  const regressionSortedPoints = useMemo(
    () =>
      [...activeCell.stagePoints].sort(
        (a, b) => a.geneExpressionLog2TPM - b.geneExpressionLog2TPM
      ),
    [activeCell.stagePoints]
  );

  return (
    <section
      className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5"
      data-testid="gene-morphology-correlation-matrix-section"
    >
      {/* Top Header & Summary KPI Cards */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Grid className="w-4 h-4 text-rose-600" />
            <h2 className="text-base font-bold text-slate-900">
              12-Gene TCGA-COAD Panel × Physical Polyp Morphology Correlation Matrix (T0 → T5)
            </h2>
            <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-rose-50 text-rose-700 border border-rose-200">
              12 Genes × 8 Morphology Features (96 Longitudinal Pairs)
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Quantifies the statistical relationship (Pearson <span className="font-mono">r</span>, Spearman rank <span className="font-mono">ρ</span>, explained variance <span className="font-mono">R²</span>, and Benjamini-Hochberg FDR <span className="font-mono">q</span>-value) between longitudinal RNA-seq expression (<span className="font-mono">log₂ TPM</span>) and macroscopic 3D polyp / microscopic crypt morphology across tumorigenesis
          </p>
        </div>

        {/* 4 Summary Statistical Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Panel Mean |r|
            </div>
            <div
              className="text-xs font-mono font-bold text-slate-900"
              data-testid="matrix-panel-mean-abs-r"
            >
              |r| = {matrix.panelMeanAbsPearsonR.toFixed(2)} ({matrix.significantPairsCount}/{matrix.totalPairsCount} sig)
            </div>
          </div>

          <div className="px-3 py-1.5 rounded-lg bg-rose-50/70 border border-rose-200 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-600">
              Top Positive Driver
            </div>
            <div
              className="text-xs font-mono font-bold text-rose-800"
              data-testid="matrix-top-positive-pair"
            >
              {matrix.topPositiveOncogenicPair.geneSymbol} ×{' '}
              {matrix.topPositiveOncogenicPair.featureShortLabel} (+
              {matrix.topPositiveOncogenicPair.pearsonR.toFixed(2)})
            </div>
          </div>

          <div className="px-3 py-1.5 rounded-lg bg-blue-50/70 border border-blue-200 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-600">
              Top Suppressor Loss
            </div>
            <div
              className="text-xs font-mono font-bold text-blue-800"
              data-testid="matrix-top-inverse-pair"
            >
              {matrix.topInverseSuppressorPair.geneSymbol} ×{' '}
              {matrix.topInverseSuppressorPair.featureShortLabel} (
              {matrix.topInverseSuppressorPair.pearsonR.toFixed(2)})
            </div>
          </div>

          <div className="px-3 py-1.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600">
              Spotlight Pair R²
            </div>
            <div
              className="text-xs font-mono font-bold text-indigo-900"
              data-testid="matrix-active-spotlight-r2"
            >
              {activeCell.geneSymbol} × {activeCell.featureShortLabel}:{' '}
              {(activeCell.rSquared * 100).toFixed(1)}%
            </div>
          </div>
        </div>
      </div>

      {/* Controls Bar: Metric Mode, Gene Role Filter, and Heatmap Legend */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-center bg-slate-50/90 p-3 rounded-xl border border-slate-200/80">
        {/* Metric Selector */}
        <div className="xl:col-span-4 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-600 mr-1">
            Metric:
          </span>
          {(
            [
              { id: 'pearsonR', label: 'Pearson r' },
              { id: 'spearmanRho', label: 'Spearman ρ' },
              { id: 'rSquared', label: 'Variance R²' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              data-testid={`corr-metric-mode-${m.id}`}
              onClick={() => setMetricMode(m.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                metricMode === m.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Role Filter */}
        <div className="xl:col-span-5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-600 mr-1">
            Gene Panel Filter:
          </span>
          {(
            [
              { id: 'all', label: 'All 12 Genes' },
              { id: 'Oncogene', label: 'Oncogenes (5)' },
              { id: 'Tumor Suppressor', label: 'Tumor Suppressors (3)' },
              { id: 'MMR_Lineage_EMT', label: 'MMR & Lineage/EMT (4)' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              data-testid={`corr-role-filter-${f.id}`}
              onClick={() => setRoleFilter(f.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                roleFilter === f.id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Colorbar Legend */}
        <div className="xl:col-span-3 flex flex-wrap items-center justify-end gap-2 text-[10px] font-mono">
          <span className="px-1.5 py-0.5 rounded bg-blue-700 text-white font-semibold">
            -1.0 Inverse (Suppressor)
          </span>
          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
            0.0
          </span>
          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-semibold">
            +1.0 Positive (Driver)
          </span>
        </div>
      </div>

      {/* Interactive 12x8 Correlation Matrix Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
        <table
          className="w-full border-collapse text-left"
          data-testid="gene-morphology-correlation-table"
        >
          <thead>
            {/* Modality Group Super-Header */}
            <tr className="bg-slate-900 text-white text-[10px] font-mono uppercase tracking-wider">
              <th
                colSpan={2}
                className="py-2 px-3 border-r border-slate-700 text-slate-300"
              >
                TCGA-COAD 12-Gene RNA-seq Panel (T0 → T5)
              </th>
              <th
                colSpan={6}
                className="py-2 px-3 text-center border-r border-slate-700 text-emerald-300"
              >
                3D Endoscopic Polyp Macro-Morphology (Colonoscopy / MobileViT + 3D Mensuration)
              </th>
              <th
                colSpan={2}
                className="py-2 px-3 text-center text-pink-300"
              >
                Histopathological Micro-Architecture (WSI)
              </th>
            </tr>
            {/* Individual Morphology Feature Headers */}
            <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-700">
              <th className="py-2.5 px-3 min-w-[155px] border-r border-slate-200">
                Gene Symbol & Pathway
              </th>
              <th className="py-2.5 px-2.5 min-w-[95px] text-right border-r border-slate-200 font-mono text-[10px]">
                Δ log₂TPM (T0→T5)
              </th>
              {matrix.features.map((feat) => {
                const isSelectedCol = feat.id === activeCell.featureId;
                return (
                  <th
                    key={feat.id}
                    className={`py-2 px-2 text-center min-w-[92px] border-r border-slate-200 last:border-r-0 transition-colors ${
                      isSelectedCol ? 'bg-amber-50/90 text-slate-950' : ''
                    }`}
                  >
                    <div className="font-bold text-[11px] leading-tight">
                      {feat.shortLabel}
                    </div>
                    <div className="text-[9px] font-mono text-slate-500">
                      Unit: {feat.unit}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200 text-xs">
            {filteredGeneRows.map((row) => {
              const isSelectedRow = row.gene.symbol === activeCell.geneSymbol;
              const isUp = row.netLog2FoldChange >= 0;
              return (
                <tr
                  key={row.gene.symbol}
                  className={`transition-colors ${
                    isSelectedRow ? 'bg-amber-50/40' : 'hover:bg-slate-50/80'
                  }`}
                >
                  {/* Gene Identity Cell */}
                  <td className="py-2 px-3 border-r border-slate-200">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono font-bold text-slate-900 text-xs flex items-center gap-1">
                        <Dna className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        {row.gene.symbol}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold ${
                          row.gene.role === 'Oncogene'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : row.gene.role === 'Tumor Suppressor'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : row.gene.role === 'MMR / Genomic Stability'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-purple-50 text-purple-700 border border-purple-200'
                        }`}
                      >
                        {row.gene.role === 'MMR / Genomic Stability'
                          ? 'MMR'
                          : row.gene.role}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 truncate mt-0.5">
                      {row.gene.pathway} · <span className="font-mono">{row.gene.chromosome}</span>
                    </div>
                  </td>

                  {/* T0 -> T5 Expression Fold Change Cell */}
                  <td className="py-2 px-2.5 text-right border-r border-slate-200 font-mono">
                    <div className="text-[11px] font-bold text-slate-800 flex items-center justify-end gap-0.5">
                      {isUp ? (
                        <ArrowUpRight className="w-3 h-3 text-rose-600 shrink-0" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3 text-blue-600 shrink-0" />
                      )}
                      <span
                        className={isUp ? 'text-rose-700' : 'text-blue-700'}
                      >
                        {isUp ? '+' : ''}
                        {row.netLog2FoldChange.toFixed(1)}
                      </span>
                    </div>
                    <div className="text-[9px] text-slate-400">
                      {row.t0ExpressionLog2TPM.toFixed(1)} → {row.t5ExpressionLog2TPM.toFixed(1)}
                    </div>
                  </td>

                  {/* 8 Morphology Feature Correlation Cells */}
                  {matrix.features.map((feat) => {
                    const cell = row.cells[feat.id];
                    const isSelectedCell =
                      cell.geneSymbol === activeCell.geneSymbol &&
                      cell.featureId === activeCell.featureId;
                    const style = getCellVisualStyle(cell, metricMode);

                    return (
                      <td
                        key={feat.id}
                        className="p-1 border-r border-slate-200 last:border-r-0 text-center"
                      >
                        <button
                          type="button"
                          data-testid={`corr-cell-${cell.geneSymbol}-${cell.featureId}`}
                          onClick={() => {
                            setSelectedGeneSymbol(cell.geneSymbol);
                            setSelectedFeatureId(cell.featureId);
                          }}
                          title={`${cell.geneSymbol} vs. ${cell.featureLabel}: r = ${cell.pearsonR.toFixed(2)}, ρ = ${cell.spearmanRho.toFixed(2)}, R² = ${(cell.rSquared * 100).toFixed(1)}%, FDR q = ${cell.fdrQValue.toExponential(1)}`}
                          className={`w-full py-1.5 px-1.5 rounded-md border font-mono text-xs transition-all cursor-pointer flex flex-col items-center justify-center ${
                            style.bgClass
                          } ${style.textClass} ${style.borderClass} ${
                            isSelectedCell
                              ? 'ring-2 ring-amber-400 ring-offset-1 scale-[1.03] shadow-sm font-extrabold'
                              : 'hover:opacity-90 font-bold'
                          }`}
                        >
                          <div className="leading-none flex items-center gap-0.5">
                            <span>{formatCellMetric(cell, metricMode)}</span>
                            {cell.significanceStars !== 'ns' && (
                              <span className="text-[9px] opacity-90">
                                {cell.significanceStars}
                              </span>
                            )}
                          </div>
                          <div className="text-[9px] opacity-80 mt-0.5 font-normal">
                            {metricMode === 'rSquared'
                              ? `r=${cell.pearsonR >= 0 ? '+' : ''}${cell.pearsonR.toFixed(2)}`
                              : `R²=${(cell.rSquared * 100).toFixed(0)}%`}
                          </div>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Coupled Drill-Down Inspector for Selected (Gene, Morphology Feature) Pair */}
      <div
        className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4"
        data-testid="gene-morphology-coupled-inspector"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-slate-900 text-white font-mono text-xs font-bold">
              Selected Pair: {activeCell.geneSymbol} × {activeCell.featureLabel}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-xs font-mono font-semibold border ${
                activeCell.couplingDirection === 'positive_driver'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : activeCell.couplingDirection === 'inverse_suppressor'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-slate-100 text-slate-700 border-slate-300'
              }`}
            >
              {activeCell.couplingDirection === 'positive_driver'
                ? 'Positive Morpho-Transcriptomic Driver'
                : activeCell.couplingDirection === 'inverse_suppressor'
                ? 'Inverse Tumor Suppressor Restraint'
                : 'Weak / Homeostatic Coupling'}
            </span>
            <span className="text-xs text-slate-500 font-mono">
              ({activeGeneRow.gene.ensemblId} · {activeCell.pathway})
            </span>
          </div>

          {/* Exact Biostatistical Readout Strip */}
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
            <span className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-800">
              Pearson <strong>r = {activeCell.pearsonR >= 0 ? '+' : ''}{activeCell.pearsonR.toFixed(3)}</strong>
            </span>
            <span className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-800">
              Spearman <strong>ρ = {activeCell.spearmanRho >= 0 ? '+' : ''}{activeCell.spearmanRho.toFixed(3)}</strong>
            </span>
            <span className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-800">
              Variance <strong>R² = {(activeCell.rSquared * 100).toFixed(1)}%</strong>
            </span>
            <span className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-800">
              t = <strong>{activeCell.tStatistic.toFixed(2)}</strong> (FDR q ={' '}
              <strong>
                {activeCell.fdrQValue < 0.001
                  ? '<0.001'
                  : activeCell.fdrQValue.toFixed(4)}
              </strong>{' '}
              {activeCell.significanceStars})
            </span>
          </div>
        </div>

        {/* Dual Recharts Visualizations: (Left) Coupled T0->T5 Co-Evolution, (Right) Cross-Stage OLS Regression Fit */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 7 Cols: Dual-Axis Longitudinal Co-Progression Chart (T0 -> T5) */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-indigo-600" />
                  Longitudinal Co-Evolution: {activeCell.geneSymbol} Expression vs. {activeCell.featureShortLabel} (T0 → T5)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Left axis = {activeCell.geneSymbol} RNA-seq expression (log₂ TPM); Right axis = Physical {activeCell.featureLabel} ({activeCell.featureUnit})
                </p>
              </div>
            </div>

            <div
              className="h-64 w-full"
              data-testid="recharts-gene-morphology-coevolution"
            >
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={activeCell.stagePoints}
                  margin={{ top: 10, right: 16, left: 0, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="stageCode"
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    yAxisId="leftGene"
                    domain={[1, 9.5]}
                    tick={{ fontSize: 11, fill: '#4F46E5' }}
                    label={{
                      value: `${activeCell.geneSymbol} (log₂ TPM)`,
                      angle: -90,
                      position: 'insideLeft',
                      style: { fontSize: 10, fill: '#4F46E5' },
                    }}
                  />
                  <YAxis
                    yAxisId="rightMorph"
                    orientation="right"
                    tick={{ fontSize: 11, fill: '#E11D48' }}
                    unit={activeCell.featureUnit === '%' ? '%' : ` ${activeCell.featureUnit}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '11px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    yAxisId="rightMorph"
                    dataKey="morphologyValue"
                    name={`${activeCell.featureLabel} (${activeCell.featureUnit})`}
                    fill="#FDA4AF"
                    stroke="#E11D48"
                    strokeWidth={1}
                    radius={[4, 4, 0, 0]}
                    barSize={26}
                  />
                  <Line
                    yAxisId="leftGene"
                    type="monotone"
                    dataKey="geneExpressionLog2TPM"
                    name={`${activeCell.geneSymbol} Expression (log₂ TPM)`}
                    stroke="#4F46E5"
                    strokeWidth={3}
                    dot={{ r: 4.5, fill: '#4F46E5' }}
                  />
                  <ReferenceLine
                    x={
                      activeCell.stagePoints[activeStageIdx]?.stageCode ?? 'T4'
                    }
                    yAxisId="leftGene"
                    stroke="#0F172A"
                    strokeDasharray="3 3"
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Right 5 Cols: Cross-Stage Linear Regression Fit + Stage Readout Table */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <Microscope className="w-3.5 h-3.5 text-rose-600" />
                  OLS Linear Regression Fit ({activeCell.geneSymbol} → {activeCell.featureShortLabel})
                </h3>
                <span className="text-[10px] font-mono text-slate-500">
                  Slope β₁ = {activeCell.regressionSlope >= 0 ? '+' : ''}
                  {activeCell.regressionSlope.toFixed(2)} {activeCell.featureUnit}/log₂TPM
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mb-2">
                Observed T0–T5 morphology values vs. ordinary least squares linear model prediction
              </p>

              <div
                className="h-44 w-full"
                data-testid="recharts-gene-morphology-regression"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={regressionSortedPoints}
                    margin={{ top: 8, right: 12, bottom: 4, left: -6 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      type="number"
                      dataKey="geneExpressionLog2TPM"
                      name={`${activeCell.geneSymbol} log₂ TPM`}
                      domain={['dataMin - 0.3', 'dataMax + 0.3']}
                      tick={{ fontSize: 10, fill: '#475569' }}
                    />
                    <YAxis
                      type="number"
                      tick={{ fontSize: 10, fill: '#475569' }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '11px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="olsFittedMorphologyValue"
                      name="OLS Linear Regression Line"
                      stroke="#64748B"
                      strokeWidth={2}
                      strokeDasharray="5 3"
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="morphologyValue"
                      name={`Observed ${activeCell.featureShortLabel} (${activeCell.featureUnit})`}
                      stroke="#E11D48"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#E11D48' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 6-Stage Compact Coupling Strip */}
            <div className="border-t border-slate-200/80 pt-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Stage-by-Stage {activeCell.geneSymbol} vs. {activeCell.featureShortLabel} Progression
              </div>
              <div className="grid grid-cols-6 gap-1 text-center font-mono text-[10px]">
                {activeCell.stagePoints.map((sp) => {
                  const isCurrent = sp.stageIndex === activeStageIdx;
                  return (
                    <button
                      key={sp.stageCode}
                      type="button"
                      onClick={() => onSelectStageIdx?.(sp.stageIndex)}
                      className={`p-1.5 rounded border transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="font-bold">{sp.stageCode}</div>
                      <div
                        className={`text-[9px] ${
                          isCurrent ? 'text-indigo-300' : 'text-indigo-700'
                        }`}
                      >
                        {sp.geneExpressionLog2TPM.toFixed(1)} TPM
                      </div>
                      <div
                        className={`font-bold ${
                          isCurrent ? 'text-rose-300' : 'text-rose-700'
                        }`}
                      >
                        {sp.morphologyValue}
                        {activeCell.featureUnit === '%' ? '%' : ''}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Biological Pathway & Morphogenetic Mechanism Callout */}
        <div className="px-3.5 py-2.5 rounded-lg bg-white border border-slate-200 flex items-start gap-2.5 text-xs text-slate-800">
          <Sparkles className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <strong className="font-semibold text-slate-900">
              Morphogenetic & Transcriptomic Mechanism ({activeCell.geneSymbol} → {activeCell.featureShortLabel}):{' '}
            </strong>
            {activeCell.mechanisticInterpretation}
          </div>
        </div>
      </div>
    </section>
  );
};
