import React from 'react';
import {
  FrameworkHyperparameters,
  computeEvaluationBenchmarks,
  DIAGNOSTIC_CLASSES,
  DiagnosticClassId,
} from '../utils/multimodalEngine';
import { Download } from 'lucide-react';

interface EvaluationBenchmarksViewProps {
  params: FrameworkHyperparameters;
}

export const EvaluationBenchmarksView: React.FC<EvaluationBenchmarksViewProps> = ({
  params,
}) => {
  const { ablationTable, confusionMatrix, rocCurvePoints } =
    computeEvaluationBenchmarks(params);

  const classOrder: DiagnosticClassId[] = [
    'normal_mucosa',
    'adenomatous_polyp',
    'stage_i_ii_coad',
    'stage_iii_iv_coad',
  ];

  const handleExportCsv = () => {
    const headers = [
      'Model',
      'Modalities',
      'Regime',
      'Params_M',
      'GFLOPs',
      'GMACs',
      'Latency_ms',
      'AUROC',
      'AUPRC',
      'Macro_F1',
      'Sensitivity',
      'Specificity',
      'ECE',
      'Survival_C_Index',
    ];
    const rows = ablationTable.map((r) =>
      [
        `"${r.modelName}"`,
        `"${r.modalitiesUsed}"`,
        r.pairingRegime,
        r.paramsM,
        r.gflops,
        r.gmacs,
        r.latencyMs,
        r.auroc,
        r.auprc,
        r.macroF1,
        r.sensitivity,
        r.specificity,
        r.ece,
        r.cIndexSurvival,
      ].join(',')
    );
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', 'coloxai_multimodal_ablation_benchmarks.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Top Row: ROC Curves & 4x4 Confusion Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Multi-Regime ROC Curve */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Receiver Operating Characteristic (ROC) · Regime Comparison
              </h2>
              <p className="text-xs text-slate-500">
                Held-out TCGA-COAD + Kvasir test split (n = 240 cases across 4 diagnostic classes)
              </p>
            </div>
          </div>

          <svg viewBox="0 0 380 220" className="w-full h-56 overflow-visible">
            {[0, 0.25, 0.5, 0.75, 1].map((v, i) => (
              <line
                key={i}
                x1={40}
                x2={350}
                y1={20 + v * 165}
                y2={20 + v * 165}
                stroke="#E2E8F0"
                strokeDasharray="3 3"
              />
            ))}
            {/* Random guess diagonal */}
            <line
              x1={40}
              y1={185}
              x2={350}
              y2={20}
              stroke="#94A3B8"
              strokeDasharray="4 4"
              strokeWidth="1.2"
            />
            {/* Paired Trimodal Curve */}
            <polyline
              fill="none"
              stroke="#1D4ED8"
              strokeWidth="2.5"
              points={rocCurvePoints
                .map((p) => `${(40 + p.fpr * 310).toFixed(1)},${(185 - p.tprPaired * 165).toFixed(1)}`)
                .join(' ')}
            />
            {/* Semi-Paired Trimodal Curve */}
            <polyline
              fill="none"
              stroke="#0D9488"
              strokeWidth="2.2"
              points={rocCurvePoints
                .map((p) => `${(40 + p.fpr * 310).toFixed(1)},${(185 - p.tprSemiPaired * 165).toFixed(1)}`)
                .join(' ')}
            />
            {/* Unpaired Trimodal Curve */}
            <polyline
              fill="none"
              stroke="#D97706"
              strokeWidth="2"
              points={rocCurvePoints
                .map((p) => `${(40 + p.fpr * 310).toFixed(1)},${(185 - p.tprUnpaired * 165).toFixed(1)}`)
                .join(' ')}
            />
            {/* Unimodal Histopathology Curve */}
            <polyline
              fill="none"
              stroke="#64748B"
              strokeWidth="1.6"
              strokeDasharray="4 2"
              points={rocCurvePoints
                .map((p) => `${(40 + p.fpr * 310).toFixed(1)},${(185 - p.tprUnimodalHisto * 165).toFixed(1)}`)
                .join(' ')}
            />
            <text x="6" y="24" className="text-[10px] fill-slate-500 font-mono">1.0</text>
            <text x="6" y="106" className="text-[10px] fill-slate-500 font-mono">0.5</text>
            <text x="6" y="188" className="text-[10px] fill-slate-500 font-mono">0.0</text>
            <text x="40" y="205" className="text-[10px] fill-slate-500 font-mono">FPR 0.0</text>
            <text x="175" y="205" className="text-[10px] fill-slate-500 font-mono">0.5</text>
            <text x="315" y="205" className="text-[10px] fill-slate-500 font-mono">1.0</text>
          </svg>

          <div className="grid grid-cols-2 gap-2 text-xs font-mono mt-2 pt-2 border-t border-slate-100">
            <span className="text-blue-700">━ Trimodal Paired (AUROC 0.976)</span>
            <span className="text-teal-700">━ Trimodal Semi-Paired (AUROC 0.954)</span>
            <span className="text-amber-700">━ Trimodal Unpaired OT (AUROC 0.928)</span>
            <span className="text-slate-600">┅ EfficientNet-B4 Only (AUROC 0.884)</span>
          </div>
        </div>

        {/* 4x4 Multi-Class Confusion Matrix */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                4-Class Diagnostic Confusion Matrix (n = 240)
              </h2>
              <p className="text-xs text-slate-500">
                Rows: Ground-Truth Histopathology/Clinical Stage · Columns: Model Prediction
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse font-mono tabular-nums">
              <thead>
                <tr>
                  <th className="p-2 text-left font-sans text-slate-500 border-b border-slate-200">
                    True \ Predicted
                  </th>
                  {classOrder.map((cid) => (
                    <th
                      key={cid}
                      className="p-2 text-center font-sans font-medium text-slate-700 border-b border-slate-200"
                    >
                      {DIAGNOSTIC_CLASSES[cid].shortLabel}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {confusionMatrix.map((rowCounts, rIdx) => {
                  const rowTotal = rowCounts.reduce((a, b) => a + b, 0) || 1;
                  return (
                    <tr key={rIdx} className="border-b border-slate-100">
                      <td className="p-2.5 font-sans font-medium text-slate-900 whitespace-nowrap">
                        {DIAGNOSTIC_CLASSES[classOrder[rIdx]].shortLabel}
                      </td>
                      {rowCounts.map((count, cIdx) => {
                        const isDiag = rIdx === cIdx;
                        const pct = ((count / rowTotal) * 100).toFixed(0);
                        return (
                          <td
                            key={cIdx}
                            className={`p-2.5 text-center rounded ${
                              isDiag
                                ? 'bg-blue-600 text-white font-semibold'
                                : count > 0
                                ? 'bg-amber-50 text-amber-900'
                                : 'text-slate-400'
                            }`}
                          >
                            <div>{count}</div>
                            <div
                              className={`text-[10px] ${
                                isDiag ? 'text-blue-100' : 'text-slate-400'
                              }`}
                            >
                              {pct}%
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bottom Row: Full Ablation & Pairing Regime Benchmark Table */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Modality & Pairing Regime Ablation Study (TCGA-COAD + Kvasir + RNA-seq)
            </h2>
            <p className="text-xs text-slate-500">
              Quantitative comparison of unimodal backbones (EfficientNet-B4, MobileViT-S, Residual MLP) against Unpaired Sinkhorn OT, Semi-Paired InfoNCE, and Fully Paired Trimodal Fusion
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Benchmark CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-3 font-medium">Architecture & Method</th>
                <th className="py-2.5 px-2.5 font-medium">Regime</th>
                <th className="py-2.5 px-2.5 font-medium text-right">Params</th>
                <th className="py-2.5 px-2.5 font-medium text-right">GFLOPs</th>
                <th className="py-2.5 px-2.5 font-medium text-right">GMACs</th>
                <th className="py-2.5 px-2.5 font-medium text-right">Latency</th>
                <th className="py-2.5 px-2.5 font-medium text-right">AUROC</th>
                <th className="py-2.5 px-2.5 font-medium text-right">AUPRC</th>
                <th className="py-2.5 px-2.5 font-medium text-right">Macro-F1</th>
                <th className="py-2.5 px-2.5 font-medium text-right">Sens.</th>
                <th className="py-2.5 px-2.5 font-medium text-right">Spec.</th>
                <th className="py-2.5 px-2.5 font-medium text-right">ECE ↓</th>
                <th className="py-2.5 pl-2.5 font-medium text-right">C-Index</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {ablationTable.map((row) => {
                const isSelectedRegime =
                  row.id.startsWith('tri-') && row.pairingRegime === params.pairingRegime;
                return (
                  <tr
                    key={row.id}
                    className={isSelectedRegime ? 'bg-blue-50/60 font-medium' : 'hover:bg-slate-50'}
                  >
                    <td className="py-2.5 pr-3 font-sans font-medium text-slate-900">
                      <div>{row.modelName}</div>
                      <div className="text-[11px] text-slate-500 font-normal">
                        {row.modalitiesUsed}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 uppercase text-slate-600">
                      {row.pairingRegime}
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-slate-800">
                      {row.paramsM.toFixed(2)}M
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-semibold text-blue-700">
                      {row.gflops.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-slate-600">
                      {row.gmacs.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-slate-600">
                      {row.latencyMs.toFixed(1)}ms
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-semibold text-slate-900">
                      {(row.auroc * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-slate-700">
                      {(row.auprc * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-slate-700">
                      {(row.macroF1 * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-slate-700">
                      {(row.sensitivity * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-slate-700">
                      {(row.specificity * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-teal-700">
                      {(row.ece * 100).toFixed(2)}%
                    </td>
                    <td className="py-2.5 pl-2.5 text-right font-semibold text-blue-700">
                      {row.cIndexSurvival.toFixed(3)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
