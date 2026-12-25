/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  CURATED_COHORT_CASES,
  DEFAULT_HYPERPARAMETERS,
  DIAGNOSTIC_CLASSES,
  DiagnosticClassId,
  FrameworkHyperparameters,
  ModalityAvailability,
  PairingRegime,
  PatientCohortCase,
  runMultimodalColonDiagnosis,
  computeModelComplexityProfile,
} from './utils/multimodalEngine';
import {
  HistopathologyXaiCanvas,
  ColonoscopyXaiCanvas,
} from './components/ModalityXaiCanvases';
import {
  TrainingStudioView,
  SavedModelCheckpoint,
} from './components/TrainingStudioView';
import { EvaluationBenchmarksView } from './components/EvaluationBenchmarksView';
import { DatasetAndGenomicsView } from './components/DatasetAndGenomicsView';
import { Colonoscopy3DView } from './components/Colonoscopy3DView';
import { CrossModalAttentionMapper } from './components/CrossModalAttentionMapper';
import { DiseaseProgressionView } from './components/DiseaseProgressionView';
import { ClinicalSeverityRadarCard } from './components/ClinicalSeverityRadarCard';
import { PythonNotebookStudioView } from './components/PythonNotebookStudioView';
import {
  Activity,
  RotateCcw,
  Sliders,
  Layers,
  CheckSquare,
  Square,
  Cpu,
  TrendingUp,
  FileCode,
} from 'lucide-react';

type ActiveTab =
  | 'testing'
  | 'progression'
  | 'colonoscopy_3d'
  | 'training'
  | 'evaluation'
  | 'dataset'
  | 'notebook';

const INITIAL_CHECKPOINTS: SavedModelCheckpoint[] = [
  {
    id: 'ckpt-default-semipaired',
    name: 'EFFICIENTNET_B4 + MOBILEVIT_S + MLP (SEMIPAIRED)',
    timestamp: 'Baseline v1',
    params: DEFAULT_HYPERPARAMETERS,
    finalValAuroc: 0.954,
    finalValF1: 0.926,
    finalEce: 0.022,
  },
  {
    id: 'ckpt-default-unpaired',
    name: 'EFFICIENTNET_B4 + MOBILEVIT_S + MLP (UNPAIRED OT)',
    timestamp: 'Baseline OT',
    params: { ...DEFAULT_HYPERPARAMETERS, pairingRegime: 'unpaired', sinkhornEpsilon: 0.05 },
    finalValAuroc: 0.928,
    finalValF1: 0.894,
    finalEce: 0.031,
  },
  {
    id: 'ckpt-default-paired',
    name: 'EFFICIENTNET_B4 + MOBILEVIT_S + MLP (PAIRED 100%)',
    timestamp: 'Oracle Paired',
    params: { ...DEFAULT_HYPERPARAMETERS, pairingRegime: 'paired' },
    finalValAuroc: 0.976,
    finalValF1: 0.951,
    finalEce: 0.016,
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('testing');
  const [selectedBaseCaseId, setSelectedBaseCaseId] = useState<string>(
    CURATED_COHORT_CASES[0].id
  );
  const [editableCase, setEditableCase] = useState<PatientCohortCase>(() =>
    structuredClone(CURATED_COHORT_CASES[0])
  );
  const [params, setParams] = useState<FrameworkHyperparameters>(
    DEFAULT_HYPERPARAMETERS
  );
  const [availability, setAvailability] = useState<ModalityAvailability>({
    histopathology: true,
    colonoscopy: true,
    omics: true,
  });
  const [customHistoImg, setCustomHistoImg] = useState<string | null>(null);
  const [customColoImg, setCustomColoImg] = useState<string | null>(null);
  const [checkpoints, setCheckpoints] =
    useState<SavedModelCheckpoint[]>(INITIAL_CHECKPOINTS);
  const [activeCheckpointId, setActiveCheckpointId] = useState<string>(
    INITIAL_CHECKPOINTS[0].id
  );
  const [inferenceRunCount, setInferenceRunCount] = useState<number>(1);

  const handleSelectCohortCase = (
    c: PatientCohortCase,
    targetTab?: 'testing' | 'colonoscopy_3d'
  ) => {
    setSelectedBaseCaseId(c.id);
    setEditableCase(structuredClone(c));
    setCustomHistoImg(null);
    setCustomColoImg(null);
    if (c.defaultPairingStatus === 'missing_colonoscopy') {
      setAvailability({ histopathology: true, colonoscopy: false, omics: true });
    } else if (c.defaultPairingStatus === 'missing_omics') {
      setAvailability({ histopathology: true, colonoscopy: true, omics: false });
    } else {
      setAvailability({ histopathology: true, colonoscopy: true, omics: true });
    }
    if (targetTab) {
      setActiveTab(targetTab);
    } else if (activeTab !== 'colonoscopy_3d' && activeTab !== 'dataset' && activeTab !== 'progression') {
      setActiveTab('testing');
    }
  };

  const handleResetCaseFeatures = () => {
    const base =
      CURATED_COHORT_CASES.find((c) => c.id === selectedBaseCaseId) ??
      CURATED_COHORT_CASES[0];
    setEditableCase(structuredClone(base));
    setAvailability({ histopathology: true, colonoscopy: true, omics: true });
    setCustomHistoImg(null);
    setCustomColoImg(null);
  };

  const handleSimulateHighUncertainty = () => {
    setParams((prev) => ({
      ...prev,
      pairingRegime: 'unpaired',
      fusionTemperature: 1.35,
    }));
    setAvailability({
      histopathology: true,
      colonoscopy: true,
      omics: false,
    });
    setEditableCase((prev) => ({
      ...prev,
      histopathology: {
        ...prev.histopathology,
        glandularDistortion: 0.64,
        nuclearPleomorphism: 0.58,
        stromalDesmoplasia: 0.52,
      },
      colonoscopy: {
        ...prev.colonoscopy,
        polypSizeMm: 16.5,
        surfaceIrregularity: 0.44,
        ulcerationScore: 0.36,
      },
    }));
  };

  const inferenceResult = useMemo(
    () => runMultimodalColonDiagnosis(editableCase, params, availability),
    [editableCase, params, availability, inferenceRunCount]
  );

  const complexityProfile = useMemo(
    () => computeModelComplexityProfile(params, availability),
    [params, availability]
  );

  const predictedClassInfo = DIAGNOSTIC_CLASSES[inferenceResult.predictedClass];

  const toggleModality = (mod: keyof ModalityAvailability) => {
    const next = { ...availability, [mod]: !availability[mod] };
    if (!next.histopathology && !next.colonoscopy && !next.omics) {
      return; // Keep at least one modality active
    }
    setAvailability(next);
  };

  const handleSaveCheckpoint = (ckpt: SavedModelCheckpoint) => {
    setCheckpoints((prev) => [ckpt, ...prev]);
    setActiveCheckpointId(ckpt.id);
  };

  const handleSelectCheckpoint = (ckpt: SavedModelCheckpoint) => {
    setActiveCheckpointId(ckpt.id);
    setParams({ ...ckpt.params });
    setActiveTab('testing');
  };

  const classOrder: DiagnosticClassId[] = [
    'normal_mucosa',
    'adenomatous_polyp',
    'stage_i_ii_coad',
    'stage_iii_iv_coad',
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Mandatory 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between gap-8 px-6 py-3.5 bg-white border-b border-slate-200 sticky top-0 z-30">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('testing');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          ColoXAI
        </a>

        <nav
          aria-label="Primary Workspace Navigation"
          className="flex items-center gap-6 text-sm font-medium text-slate-600 overflow-x-auto"
        >
          <button
            type="button"
            onClick={() => setActiveTab('testing')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'testing'
                ? 'text-slate-900 border-blue-600 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Diagnostic Testing
          </button>
          <button
            type="button"
            data-testid="nav-tab-progression"
            onClick={() => setActiveTab('progression')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'progression'
                ? 'text-slate-900 border-blue-600 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Disease Progression
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('colonoscopy_3d')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'colonoscopy_3d'
                ? 'text-slate-900 border-blue-600 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            3D Colonoscopy
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('training')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'training'
                ? 'text-slate-900 border-blue-600 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Training Studio
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('evaluation')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'evaluation'
                ? 'text-slate-900 border-blue-600 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Evaluation & Ablation
          </button>
          <button
            type="button"
            data-testid="nav-tab-dataset"
            onClick={() => setActiveTab('dataset')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'dataset'
                ? 'text-slate-900 border-blue-600 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            TCGA & Kvasir Atlas
          </button>
          <button
            type="button"
            data-testid="nav-tab-notebook"
            onClick={() => setActiveTab('notebook')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 flex items-center gap-1.5 ${
              activeTab === 'notebook'
                ? 'text-blue-700 border-blue-600 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            <FileCode className="w-3.5 h-3.5 text-blue-600" />
            Python (.ipynb) Lab
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('testing');
              setInferenceRunCount((n) => n + 1);
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Run Multimodal Inference
          </button>
        </div>
      </header>

      {/* Sub-Header Calibration & 10-Case Visual Multi-Stage Gallery Bar */}
      <div className="bg-white border-b border-slate-200 px-6 py-2.5">
        <div className="max-w-[1440px] mx-auto space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">
                Multi-Stage Clinical Atlas (10 Paired WSI + Endoscopy Cases):
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('progression')}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                View 6-Stage Longitudinal Progression (T0 → T5)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('notebook')}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <FileCode className="w-3.5 h-3.5 text-blue-400" />
                Import / Run Python (.ipynb)
              </button>
            </div>

            {/* Pairing Regime Switcher (Unpaired / Semi-Paired / Paired) */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                Alignment Mode:
              </span>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                {(
                  [
                    ['unpaired', 'Unpaired (Sinkhorn OT)'],
                    ['semipaired', 'Semi-Paired (InfoNCE)'],
                    ['paired', 'Paired (100%)'],
                  ] as [PairingRegime, string][]
                ).map(([reg, label]) => (
                  <button
                    key={reg}
                    type="button"
                    onClick={() =>
                      setParams((p) => ({ ...p, pairingRegime: reg }))
                    }
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      params.pairingRegime === reg
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 10-Case Visual Thumbnail Strip (20 Distinct Paired H&E + Colonoscopy Images) */}
          <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-1.5">
            {CURATED_COHORT_CASES.map((c) => {
              const isSelected = c.id === selectedBaseCaseId;
              const shortStage = DIAGNOSTIC_CLASSES[c.groundTruthClass].shortLabel;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectCohortCase(c)}
                  className={`p-1.5 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs ring-1 ring-blue-500'
                      : 'bg-slate-50/80 text-slate-700 border-slate-200 hover:bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="grid grid-cols-2 gap-0.5 h-8 rounded overflow-hidden border border-slate-300/50 mb-1 bg-slate-950 w-full">
                    <img
                      src={c.histopathology.sampleImageUrl}
                      alt={`${c.tcgaBarcode} H&E`}
                      className="w-full h-full object-cover"
                    />
                    <img
                      src={c.colonoscopy.sampleImageUrl}
                      alt={`${c.tcgaBarcode} Endo`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-[10px] font-mono font-bold truncate w-full">
                    {c.tcgaBarcode.replace('TCGA-', '')}
                  </div>
                  <div
                    className={`text-[9px] font-mono truncate w-full ${
                      isSelected ? 'text-blue-300' : 'text-slate-500'
                    }`}
                  >
                    {shortStage} · {c.colonoscopy.polypSizeMm.toFixed(0)}mm
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {activeTab === 'testing' && (
          <div className="flex flex-col gap-6">
            {/* Top Diagnostic Decision Banner & Modality Availability Controls */}
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left: Primary Explainable Diagnosis Output */}
                <div className="lg:col-span-5 flex flex-col gap-2">
                  <div className="text-xs text-slate-500 font-mono">
                    <span>{editableCase.tcgaBarcode}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{editableCase.kvasirPairId}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{editableCase.primarySite}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{editableCase.cmsSubtype}</span>
                  </div>

                  <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                    {predictedClassInfo.label}
                  </h1>

                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-mono font-semibold text-blue-700">
                      ICD-O-3: {predictedClassInfo.icdO3}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>MSI Status: {editableCase.msiStatus}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      5-Yr Benchmark Survival: {predictedClassInfo.fiveYearSurvivalPct}%
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 pt-1">
                    <strong className="font-semibold text-slate-800">
                      Recommended Clinical Pathway:
                    </strong>{' '}
                    {predictedClassInfo.clinicalAction}
                  </p>
                </div>

                {/* Center: 4-Class Softmax Probability Distribution */}
                <div className="lg:col-span-4 flex flex-col gap-2 border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      Trimodal Class Posterior (T = {params.fusionTemperature.toFixed(1)})
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      Uncertainty ±{(inferenceResult.epistemicUncertainty * 100).toFixed(1)}%
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {classOrder.map((cid) => {
                      const prob = inferenceResult.classProbabilities[cid] * 100;
                      const isPred = cid === inferenceResult.predictedClass;
                      return (
                        <div key={cid} className="flex flex-col gap-0.5 text-xs">
                          <div className="flex justify-between font-mono tabular-nums">
                            <span
                              className={
                                isPred
                                  ? 'font-semibold text-slate-900'
                                  : 'text-slate-600'
                              }
                            >
                              {DIAGNOSTIC_CLASSES[cid].shortLabel}
                            </span>
                            <span
                              className={
                                isPred
                                  ? 'font-bold text-blue-700'
                                  : 'text-slate-600'
                              }
                            >
                              {prob.toFixed(1)}%
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                isPred ? 'bg-blue-600' : 'bg-slate-400'
                              }`}
                              style={{ width: `${Math.max(2, prob)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Key Quantitative Alignment & Malignancy Metrics */}
                <div className="lg:col-span-3 grid grid-cols-2 gap-3 border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-5">
                  <div>
                    <span className="text-xs text-slate-500 block">Malignancy Risk</span>
                    <span
                      data-testid="malignancy-risk-value"
                      className="text-2xl font-mono font-bold text-slate-900 tabular-nums"
                    >
                      {inferenceResult.malignancyRiskScore.toFixed(1)}
                      <span className="text-xs font-mono text-slate-400 ml-0.5">%</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 block">
                      Conf: {inferenceResult.confidenceScore.toFixed(1)}%
                    </span>
                  </div>

                  <div>
                    <span className="text-xs text-slate-500 block">Latent Alignment</span>
                    <span className="text-2xl font-mono font-bold text-teal-700 tabular-nums">
                      {(inferenceResult.crossModalAlignmentScore * 100).toFixed(1)}
                      <span className="text-xs font-mono text-slate-400 ml-0.5">%</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 block">
                      W_ε = {inferenceResult.wassersteinSinkhornDistance}
                    </span>
                  </div>

                  {/* Modality Availability / Semi-Paired Dropout Toggles */}
                  <div className="col-span-2 pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-medium text-slate-500 block mb-1.5">
                      Observed Modalities (Toggle Imputation):
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ['histopathology', 'WSI (EffNet)'],
                          ['colonoscopy', 'Endo (ViT)'],
                          ['omics', 'RNA (MLP)'],
                        ] as [keyof ModalityAvailability, string][]
                      ).map(([modKey, modLabel]) => {
                        const active = availability[modKey];
                        return (
                          <button
                            key={modKey}
                            type="button"
                            onClick={() => toggleModality(modKey)}
                            className={`px-2 py-1 rounded text-[11px] font-mono border flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-amber-50 text-amber-900 border-amber-300'
                            }`}
                          >
                            {active ? (
                              <CheckSquare className="w-3 h-3" />
                            ) : (
                              <Square className="w-3 h-3" />
                            )}
                            {modLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Computational Complexity (FLOPs, MACs, Params, VRAM, Latency) & Quick Architecture Parameter Bar */}
              <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono">
                  <span className="inline-flex items-center gap-1.5 font-sans font-semibold text-slate-800">
                    <Cpu className="w-3.5 h-3.5 text-blue-600" />
                    Compute & FLOPs Profile:
                  </span>
                  <span className="text-slate-700">
                    FLOPs:{' '}
                    <strong
                      data-testid="banner-gflops"
                      className="text-blue-700 font-bold tabular-nums"
                    >
                      {complexityProfile.totalGflops.toFixed(2)} GFLOPs
                    </strong>{' '}
                    ({complexityProfile.totalGmacs.toFixed(2)} GMACs)
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-700">
                    Params:{' '}
                    <strong
                      data-testid="banner-params"
                      className="text-slate-900 font-bold tabular-nums"
                    >
                      {complexityProfile.totalParamsM.toFixed(2)}M
                    </strong>{' '}
                    ({complexityProfile.checkpointSizeMb.toFixed(1)} MB)
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-700">
                    Train VRAM:{' '}
                    <strong className="text-slate-900 font-semibold tabular-nums">
                      {complexityProfile.peakTrainingVramGb.toFixed(2)} GB
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-700">
                    Latency:{' '}
                    <strong className="text-teal-700 font-bold tabular-nums">
                      {complexityProfile.inferenceLatencyMs.toFixed(1)} ms
                    </strong>
                  </span>
                </div>

                {/* Quick Architecture & Hardware Parameter Selectors */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Histopathology Backbone"
                    value={params.histopathologyBackbone}
                    onChange={(e) =>
                      setParams((p) => ({
                        ...p,
                        histopathologyBackbone: e.target
                          .value as FrameworkHyperparameters['histopathologyBackbone'],
                      }))
                    }
                    className="text-[11px] font-mono border border-slate-200 rounded px-2 py-1 bg-slate-50 text-slate-800 cursor-pointer"
                  >
                    <option value="efficientnet_b0">EffNet-B0 (5.3M)</option>
                    <option value="efficientnet_b2">EffNet-B2 (9.1M)</option>
                    <option value="efficientnet_b4">EffNet-B4 (19.3M)</option>
                  </select>

                  <select
                    aria-label="Colonoscopy Backbone"
                    value={params.colonoscopyBackbone}
                    onChange={(e) =>
                      setParams((p) => ({
                        ...p,
                        colonoscopyBackbone: e.target
                          .value as FrameworkHyperparameters['colonoscopyBackbone'],
                      }))
                    }
                    className="text-[11px] font-mono border border-slate-200 rounded px-2 py-1 bg-slate-50 text-slate-800 cursor-pointer"
                  >
                    <option value="mobilevit_xxs">MobileViT-XXS (1.3M)</option>
                    <option value="mobilevit_xs">MobileViT-XS (2.3M)</option>
                    <option value="mobilevit_s">MobileViT-S (5.6M)</option>
                  </select>

                  <select
                    aria-label="Input Resolution"
                    value={params.inputResolution ?? 256}
                    onChange={(e) =>
                      setParams((p) => ({
                        ...p,
                        inputResolution: Number(
                          e.target.value
                        ) as FrameworkHyperparameters['inputResolution'],
                      }))
                    }
                    className="text-[11px] font-mono border border-slate-200 rounded px-2 py-1 bg-slate-50 text-slate-800 cursor-pointer"
                  >
                    <option value={224}>224×224 px</option>
                    <option value={256}>256×256 px</option>
                    <option value={384}>384×384 px</option>
                  </select>

                  <select
                    aria-label="Compute Precision"
                    value={params.precisionMode ?? 'FP16_AMP'}
                    onChange={(e) =>
                      setParams((p) => ({
                        ...p,
                        precisionMode: e.target
                          .value as FrameworkHyperparameters['precisionMode'],
                      }))
                    }
                    className="text-[11px] font-mono border border-slate-200 rounded px-2 py-1 bg-slate-50 text-slate-800 cursor-pointer"
                  >
                    <option value="FP32">FP32</option>
                    <option value="FP16_AMP">FP16 AMP</option>
                    <option value="BF16_AMP">BF16 AMP</option>
                    <option value="INT8_PTQ">INT8 PTQ</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Trimodal Explainable AI (XAI) Inspection Row */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Column 1: Histopathology EfficientNet + Grad-CAM++ */}
              <div className="lg:col-span-4">
                <HistopathologyXaiCanvas
                  histo={editableCase.histopathology}
                  gradCamGrid={inferenceResult.histopathologyGradCamGrid}
                  backbone={params.histopathologyBackbone}
                  isImputed={inferenceResult.modalityImputedFlags.histopathology}
                  customImageUrl={customHistoImg}
                  onUploadCustomImage={setCustomHistoImg}
                />
              </div>

              {/* Column 2: Colonoscopy MobileViT + Self-Attention Rollout */}
              <div className="lg:col-span-4">
                <ColonoscopyXaiCanvas
                  colo={editableCase.colonoscopy}
                  attentionGrid={inferenceResult.colonoscopyAttentionGrid}
                  backbone={params.colonoscopyBackbone}
                  isImputed={inferenceResult.modalityImputedFlags.colonoscopy}
                  customImageUrl={customColoImg}
                  onUploadCustomImage={setCustomColoImg}
                  onOpen3DColonoscopy={() => setActiveTab('colonoscopy_3d')}
                />
              </div>

              {/* Column 3: Omics RNA-seq Residual MLP + DeepSHAP Attribution Waterfall */}
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Omics Branch · {params.omicsMlpLayers}-Layer Residual MLP
                    </h3>
                    <p className="text-xs text-slate-500 font-mono">
                      TCGA-COAD RNA-seq (12-Gene Panel) · DeepSHAP Attribution
                      {inferenceResult.modalityImputedFlags.omics
                        ? ' · Imputed'
                        : ''}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600 tabular-nums">
                    Weight {inferenceResult.modalityContributions.omics}%
                  </span>
                </div>

                <div className="flex flex-col gap-2 max-h-[268px] overflow-y-auto pr-1">
                  {inferenceResult.omicsGeneAttributions.map((g) => {
                    const isPositiveRisk = g.shapValue >= 0;
                    const barWidth = Math.min(100, Math.abs(g.shapValue) * 100);
                    return (
                      <div
                        key={g.symbol}
                        className="flex flex-col gap-0.5 text-xs border-b border-slate-50 pb-1.5"
                      >
                        <div className="flex items-center justify-between font-mono tabular-nums">
                          <div>
                            <span className="font-semibold text-slate-900">
                              {g.symbol}
                            </span>
                            <span className="text-slate-400 ml-1.5 text-[11px] font-sans">
                              {g.pathway}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-slate-500 text-[11px]">
                              {g.observedLog2TPM.toFixed(1)} log2TPM (
                              {g.log2FoldChange >= 0 ? '+' : ''}
                              {g.log2FoldChange.toFixed(1)} FC)
                            </span>
                            <span
                              className={`font-semibold w-14 text-right ${
                                isPositiveRisk
                                  ? 'text-rose-600'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {g.shapValue >= 0 ? '+' : ''}
                              {g.shapValue.toFixed(3)}
                            </span>
                          </div>
                        </div>

                        <div className="w-full h-1.5 bg-slate-100 rounded overflow-hidden flex">
                          <div
                            className={`h-full ${
                              isPositiveRisk ? 'bg-rose-600' : 'bg-emerald-600'
                            }`}
                            style={{ width: `${ Math.max(4, barWidth) }%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-100">
                  <span className="text-rose-600">■ +SHAP Drives Malignancy</span>
                  <span className="text-emerald-700">■ -SHAP Favors Benign</span>
                </div>
              </div>
            </div>

            {/* Cross-Modal Attention & High-Uncertainty Spatial Back-Projection Tool */}
            <CrossModalAttentionMapper
              patientCase={editableCase}
              inferenceResult={inferenceResult}
              params={params}
              customHistoImg={customHistoImg}
              customColoImg={customColoImg}
              onSimulateHighUncertainty={handleSimulateHighUncertainty}
            />

            {/* Interactive Feature Perturbation Sandbox & Right-Hand Clinical Severity Radar Profile */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left 7 Cols: Interactive Patient Perturbation Sliders + 8D Shared Latent Alignment */}
              <div className="lg:col-span-7 flex flex-col gap-6">
                <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                        <Sliders className="w-4 h-4 text-blue-600" />
                        Interactive Multimodal Perturbation & Counterfactual Testing
                      </h2>
                      <p className="text-xs text-slate-500">
                        Modify histological, endoscopic, or RNA-seq gene expression values to test model sensitivity in real time
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetCaseFeatures}
                      className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset Case
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
                    {/* Histopathology Sliders */}
                    <div className="flex flex-col gap-2.5">
                      <span className="font-semibold text-slate-800 border-b border-slate-100 pb-1">
                        Histopathology (EfficientNet)
                      </span>
                      <div>
                        <div className="flex justify-between mb-0.5">
                          <label htmlFor="slider-gland" className="text-slate-600">
                            Glandular Distortion
                          </label>
                          <span className="font-mono font-semibold tabular-nums">
                            {Math.round(editableCase.histopathology.glandularDistortion * 100)}%
                          </span>
                        </div>
                        <input
                          id="slider-gland"
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={editableCase.histopathology.glandularDistortion}
                          onChange={(e) =>
                            setEditableCase((prev) => ({
                              ...prev,
                              histopathology: {
                                ...prev.histopathology,
                                glandularDistortion: parseFloat(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-blue-600"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between mb-0.5">
                          <label htmlFor="slider-nuclear" className="text-slate-600">
                            Nuclear Pleomorphism
                          </label>
                          <span className="font-mono font-semibold tabular-nums">
                            {Math.round(editableCase.histopathology.nuclearPleomorphism * 100)}%
                          </span>
                        </div>
                        <input
                          id="slider-nuclear"
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={editableCase.histopathology.nuclearPleomorphism}
                          onChange={(e) =>
                            setEditableCase((prev) => ({
                              ...prev,
                              histopathology: {
                                ...prev.histopathology,
                                nuclearPleomorphism: parseFloat(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-blue-600"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between mb-0.5">
                          <label htmlFor="slider-desmo" className="text-slate-600">
                            Stromal Desmoplasia
                          </label>
                          <span className="font-mono font-semibold tabular-nums">
                            {Math.round(editableCase.histopathology.stromalDesmoplasia * 100)}%
                          </span>
                        </div>
                        <input
                          id="slider-desmo"
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={editableCase.histopathology.stromalDesmoplasia}
                          onChange={(e) =>
                            setEditableCase((prev) => ({
                              ...prev,
                              histopathology: {
                                ...prev.histopathology,
                                stromalDesmoplasia: parseFloat(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-blue-600"
                        />
                      </div>
                    </div>

                    {/* Colonoscopy Sliders */}
                    <div className="flex flex-col gap-2.5">
                      <span className="font-semibold text-slate-800 border-b border-slate-100 pb-1">
                        Colonoscopy (MobileViT)
                      </span>
                      <div>
                        <div className="flex justify-between mb-0.5">
                          <label htmlFor="slider-polyp-size" className="text-slate-600">
                            Polyp Size (mm)
                          </label>
                          <span className="font-mono font-semibold tabular-nums">
                            {editableCase.colonoscopy.polypSizeMm.toFixed(1)} mm
                          </span>
                        </div>
                        <input
                          id="slider-polyp-size"
                          type="range"
                          min={0}
                          max={40}
                          step={0.5}
                          value={editableCase.colonoscopy.polypSizeMm}
                          onChange={(e) =>
                            setEditableCase((prev) => ({
                              ...prev,
                              colonoscopy: {
                                ...prev.colonoscopy,
                                polypSizeMm: parseFloat(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-teal-700"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between mb-0.5">
                          <label htmlFor="slider-surface" className="text-slate-600">
                            Surface Irregularity
                          </label>
                          <span className="font-mono font-semibold tabular-nums">
                            {Math.round(editableCase.colonoscopy.surfaceIrregularity * 100)}%
                          </span>
                        </div>
                        <input
                          id="slider-surface"
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={editableCase.colonoscopy.surfaceIrregularity}
                          onChange={(e) =>
                            setEditableCase((prev) => ({
                              ...prev,
                              colonoscopy: {
                                ...prev.colonoscopy,
                                surfaceIrregularity: parseFloat(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-teal-700"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between mb-0.5">
                          <label htmlFor="slider-ulcer" className="text-slate-600">
                            Ulceration Score
                          </label>
                          <span className="font-mono font-semibold tabular-nums">
                            {Math.round(editableCase.colonoscopy.ulcerationScore * 100)}%
                          </span>
                        </div>
                        <input
                          id="slider-ulcer"
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={editableCase.colonoscopy.ulcerationScore}
                          onChange={(e) =>
                            setEditableCase((prev) => ({
                              ...prev,
                              colonoscopy: {
                                ...prev.colonoscopy,
                                ulcerationScore: parseFloat(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-teal-700"
                        />
                      </div>
                    </div>

                    {/* Omics Gene Expression Sliders */}
                    <div className="flex flex-col gap-2.5">
                      <span className="font-semibold text-slate-800 border-b border-slate-100 pb-1">
                        Omics RNA-seq (log2 TPM)
                      </span>
                      {(['APC', 'KRAS', 'VIM'] as const).map((geneSym) => (
                        <div key={geneSym}>
                          <div className="flex justify-between mb-0.5">
                            <label htmlFor={`slider-gene-${geneSym}`} className="text-slate-600 font-mono">
                              {geneSym} Expression
                            </label>
                            <span className="font-mono font-semibold tabular-nums">
                              {(editableCase.omicsLog2TPM[geneSym] ?? 5.0).toFixed(1)}
                            </span>
                          </div>
                          <input
                            id={`slider-gene-${geneSym}`}
                            type="range"
                            min={1.0}
                            max={9.5}
                            step={0.1}
                            value={editableCase.omicsLog2TPM[geneSym] ?? 5.0}
                            onChange={(e) =>
                              setEditableCase((prev) => ({
                                ...prev,
                                omicsLog2TPM: {
                                  ...prev.omicsLog2TPM,
                                  [geneSym]: parseFloat(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-purple-700"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Shared Latent Embedding Space & Explainable Narrative */}
                <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-3 flex-1">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                        <Layers className="w-4 h-4 text-teal-700" />
                        Cross-Modal Latent Alignment & XAI Synthesis
                      </h2>
                      <p className="text-xs text-slate-500">
                        8D Shared Representation Space ({params.pairingRegime.toUpperCase()} Regime)
                      </p>
                    </div>
                  </div>

                  {/* 8D Shared Latent Heatmap Strip */}
                  <div className="flex flex-col gap-1.5 text-xs font-mono">
                    {(
                      [
                        ['EffNet-WSI', inferenceResult.latentEmbeddings.histopathology8D],
                        ['MobileViT', inferenceResult.latentEmbeddings.colonoscopy8D],
                        ['Omics-MLP', inferenceResult.latentEmbeddings.omics8D],
                        ['Fused-Z', inferenceResult.latentEmbeddings.fused8D],
                      ] as [string, number[]][]
                    ).map(([label, vec]) => (
                      <div key={label} className="grid grid-cols-10 items-center gap-1">
                        <span className="col-span-2 text-[11px] text-slate-600 truncate">
                          {label}
                        </span>
                        {vec.map((v, i) => {
                          const norm = (v + 1) / 2; // 0..1
                          const bg =
                            norm > 0.65
                              ? 'bg-blue-600 text-white'
                              : norm > 0.35
                              ? 'bg-teal-100 text-teal-900'
                              : 'bg-slate-100 text-slate-600';
                          return (
                            <div
                              key={i}
                              className={`py-1 text-center rounded text-[10px] tabular-nums ${bg}`}
                            >
                              {v >= 0 ? `+${v.toFixed(1)}` : v.toFixed(1)}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>

                  {/* Automated Clinical Explainability Summary */}
                  <div className="border-t border-slate-100 pt-2.5 flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-blue-600" />
                      Multimodal Explainability Trace
                    </span>
                    <ul className="text-xs text-slate-600 space-y-1.5 leading-relaxed">
                      {inferenceResult.xaiClinicalSummary.map((line, idx) => (
                        <li key={idx}>• {line}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Right 5 Cols: Recharts Clinical Indices Radar Profile vs. Cohort Average */}
              <div className="lg:col-span-5 flex flex-col">
                <ClinicalSeverityRadarCard patientCase={editableCase} />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'progression' && (
          <DiseaseProgressionView
            params={params}
            selectedCase={editableCase}
            initialPatientAge={editableCase.age}
            onSelectCaseForTesting={handleSelectCohortCase}
          />
        )}

        {activeTab === 'colonoscopy_3d' && (
          <Colonoscopy3DView
            patientCase={editableCase}
            attentionGrid={inferenceResult.colonoscopyAttentionGrid}
            backbone={params.colonoscopyBackbone}
            onUpdateColonoscopy={(nextColo) =>
              setEditableCase((prev) => ({
                ...prev,
                colonoscopy: nextColo,
              }))
            }
            onResetCase={handleResetCaseFeatures}
          />
        )}

        {activeTab === 'training' && (
          <TrainingStudioView
            params={params}
            onChangeParams={setParams}
            checkpoints={checkpoints}
            activeCheckpointId={activeCheckpointId}
            onSaveCheckpoint={handleSaveCheckpoint}
            onSelectCheckpoint={handleSelectCheckpoint}
          />
        )}

        {activeTab === 'evaluation' && <EvaluationBenchmarksView params={params} />}

        {activeTab === 'dataset' && (
          <DatasetAndGenomicsView
            selectedCase={editableCase}
            onSelectCaseForTesting={handleSelectCohortCase}
          />
        )}

        {activeTab === 'notebook' && (
          <PythonNotebookStudioView
            patientCase={editableCase}
            params={params}
            inferenceResult={inferenceResult}
            complexityProfile={complexityProfile}
            onUpdateParams={setParams}
            onUpdatePatientCase={setEditableCase}
          />
        )}
      </main>

      {/* Quiet Scientific Footer */}
      <footer className="border-t border-slate-200 bg-white px-6 py-4 mt-8">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            ColoXAI Multimodal Oncology Research Workbench · Histopathology (EfficientNet) · Colonoscopy (MobileViT) · Transcriptomics (Residual MLP)
          </div>
          <div className="font-mono">
            Cohorts: TCGA-COAD · Kvasir-SEG / HyperKvasir · Ensembl GRCh38 · Human Protein Atlas
          </div>
        </div>
      </footer>
    </div>
  );
}
