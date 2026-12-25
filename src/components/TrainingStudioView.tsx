import React, { useState, useEffect, useMemo } from 'react';
import {
  FrameworkHyperparameters,
  PairingRegime,
  TrainingEpochMetrics,
  runTrainingSimulation,
  computeModelComplexityProfile,
  DEFAULT_HYPERPARAMETERS,
} from '../utils/multimodalEngine';
import { Play, RotateCcw, CheckCircle2, Sliders, Cpu } from 'lucide-react';

export interface SavedModelCheckpoint {
  id: string;
  name: string;
  timestamp: string;
  params: FrameworkHyperparameters;
  finalValAuroc: number;
  finalValF1: number;
  finalEce: number;
}

interface TrainingStudioViewProps {
  params: FrameworkHyperparameters;
  onChangeParams: (next: FrameworkHyperparameters) => void;
  checkpoints: SavedModelCheckpoint[];
  activeCheckpointId: string;
  onSaveCheckpoint: (ckpt: SavedModelCheckpoint) => void;
  onSelectCheckpoint: (ckpt: SavedModelCheckpoint) => void;
}

export const TrainingStudioView: React.FC<TrainingStudioViewProps> = ({
  params,
  onChangeParams,
  checkpoints,
  activeCheckpointId,
  onSaveCheckpoint,
  onSelectCheckpoint,
}) => {
  const fullHistory = useMemo(() => runTrainingSimulation(params), [params]);
  const complexity = useMemo(
    () => computeModelComplexityProfile(params),
    [params]
  );

  const [visibleEpochCount, setVisibleEpochCount] = useState<number>(
    fullHistory.length
  );
  const [isTraining, setIsTraining] = useState<boolean>(false);

  useEffect(() => {
    if (!isTraining) {
      setVisibleEpochCount(fullHistory.length);
    }
  }, [params, fullHistory.length, isTraining]);

  useEffect(() => {
    if (!isTraining) return;
    if (visibleEpochCount >= fullHistory.length) {
      setIsTraining(false);
      const last = fullHistory[fullHistory.length - 1];
      const newCkpt: SavedModelCheckpoint = {
        id: `ckpt-${Date.now()}`,
        name: `${params.histopathologyBackbone.toUpperCase()} + ${params.colonoscopyBackbone.toUpperCase()} + MLP (${params.pairingRegime.toUpperCase()})`,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        params: { ...params },
        finalValAuroc: last.valAuroc,
        finalValF1: last.valMacroF1,
        finalEce: last.expectedCalibrationError,
      };
      onSaveCheckpoint(newCkpt);
      return;
    }

    const timer = setTimeout(() => {
      setVisibleEpochCount((c) => Math.min(fullHistory.length, c + 2));
    }, 65);
    return () => clearTimeout(timer);
  }, [isTraining, visibleEpochCount, fullHistory, params, onSaveCheckpoint]);

  const handleStartTraining = () => {
    setVisibleEpochCount(1);
    setIsTraining(true);
  };

  const displayedEpochs: TrainingEpochMetrics[] = fullHistory.slice(
    0,
    Math.max(1, visibleEpochCount)
  );
  const currentLatest = displayedEpochs[displayedEpochs.length - 1];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Hyperparameter, Backbone & Optimization Configuration Panel */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-blue-600" />
              Hyperparameter & Architecture Config
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure encoders, resolution, precision, alignment loss & optimizer
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeParams(DEFAULT_HYPERPARAMETERS)}
            className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        {/* Pairing Regime Selector */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-700">
            Cross-Modal Pairing Regime (TCGA-COAD × Kvasir × RNA-seq)
          </span>
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-lg">
            {(['unpaired', 'semipaired', 'paired'] as PairingRegime[]).map(
              (regime) => (
                <button
                  key={regime}
                  type="button"
                  onClick={() =>
                    onChangeParams({ ...params, pairingRegime: regime })
                  }
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    params.pairingRegime === regime
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {regime === 'unpaired'
                    ? 'Unpaired (OT)'
                    : regime === 'semipaired'
                    ? 'Semi-Paired'
                    : 'Paired (100%)'}
                </button>
              )
            )}
          </div>
        </div>

        {/* Semi-Paired Ratio */}
        {params.pairingRegime === 'semipaired' && (
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <label
                htmlFor="semipaired-ratio"
                className="text-slate-600 font-medium"
              >
                Paired Anchor Cohort Fraction
              </label>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {Math.round(params.semiPairedRatio * 100)}%
              </span>
            </div>
            <input
              id="semipaired-ratio"
              type="range"
              min={0.1}
              max={0.9}
              step={0.05}
              value={params.semiPairedRatio}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  semiPairedRatio: parseFloat(e.target.value),
                })
              }
              className="w-full accent-blue-600"
            />
          </div>
        )}

        {/* Encoder Backbones */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="histo-backbone"
              className="text-xs font-medium text-slate-700"
            >
              Histopathology Encoder
            </label>
            <select
              id="histo-backbone"
              value={params.histopathologyBackbone}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  histopathologyBackbone: e.target
                    .value as FrameworkHyperparameters['histopathologyBackbone'],
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value="efficientnet_b0">EfficientNet-B0 (5.3M)</option>
              <option value="efficientnet_b2">EfficientNet-B2 (9.1M)</option>
              <option value="efficientnet_b4">EfficientNet-B4 (19.3M)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="colo-backbone"
              className="text-xs font-medium text-slate-700"
            >
              Colonoscopy Encoder
            </label>
            <select
              id="colo-backbone"
              value={params.colonoscopyBackbone}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  colonoscopyBackbone: e.target
                    .value as FrameworkHyperparameters['colonoscopyBackbone'],
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value="mobilevit_xxs">MobileViT-XXS (1.3M)</option>
              <option value="mobilevit_xs">MobileViT-XS (2.3M)</option>
              <option value="mobilevit_s">MobileViT-S (5.6M)</option>
            </select>
          </div>
        </div>

        {/* Omics MLP Capacity */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="omics-dim"
              className="text-xs font-medium text-slate-700"
            >
              Omics MLP Hidden Dim
            </label>
            <select
              id="omics-dim"
              value={params.omicsHiddenDim}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  omicsHiddenDim: Number(
                    e.target.value
                  ) as FrameworkHyperparameters['omicsHiddenDim'],
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value={128}>128 Units</option>
              <option value={256}>256 Units</option>
              <option value={512}>512 Units</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="omics-layers"
              className="text-xs font-medium text-slate-700"
            >
              Omics Residual Layers
            </label>
            <select
              id="omics-layers"
              value={params.omicsMlpLayers}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  omicsMlpLayers: Number(
                    e.target.value
                  ) as FrameworkHyperparameters['omicsMlpLayers'],
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value={2}>2 Layers (Shallow)</option>
              <option value={3}>3 Layers (Standard)</option>
              <option value={4}>4 Layers (Deep Pathway)</option>
            </select>
          </div>
        </div>

        {/* Input Resolution, Compute Precision, Fusion Dim & Cross-Attention Heads */}
        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="input-res"
              className="text-xs font-medium text-slate-700"
            >
              Spatial Input Resolution
            </label>
            <select
              id="input-res"
              value={params.inputResolution ?? 256}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  inputResolution: Number(
                    e.target.value
                  ) as FrameworkHyperparameters['inputResolution'],
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value={224}>224 × 224 px (Fast)</option>
              <option value={256}>256 × 256 px (Standard)</option>
              <option value={384}>384 × 384 px (HD WSI)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="precision-mode"
              className="text-xs font-medium text-slate-700"
            >
              Compute Precision / Quant
            </label>
            <select
              id="precision-mode"
              value={params.precisionMode ?? 'FP16_AMP'}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  precisionMode: e.target
                    .value as FrameworkHyperparameters['precisionMode'],
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value="FP32">FP32 (32-bit Full)</option>
              <option value="FP16_AMP">FP16 AMP (Mixed)</option>
              <option value="BF16_AMP">BF16 AMP (TensorCore)</option>
              <option value="INT8_PTQ">INT8 PTQ (Quantized)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="fusion-dim"
              className="text-xs font-medium text-slate-700"
            >
              Cross-Modal Fusion Dim
            </label>
            <select
              id="fusion-dim"
              value={params.fusionDim ?? 256}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  fusionDim: Number(
                    e.target.value
                  ) as FrameworkHyperparameters['fusionDim'],
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value={128}>d_model = 128</option>
              <option value={256}>d_model = 256</option>
              <option value={512}>d_model = 512</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="attn-heads"
              className="text-xs font-medium text-slate-700"
            >
              Cross-Attention Heads
            </label>
            <select
              id="attn-heads"
              value={params.crossAttentionHeads ?? 8}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  crossAttentionHeads: Number(
                    e.target.value
                  ) as FrameworkHyperparameters['crossAttentionHeads'],
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value={4}>4 Heads</option>
              <option value={8}>8 Heads</option>
              <option value={16}>16 Heads</option>
            </select>
          </div>
        </div>

        {/* Optimizer, Scheduler, Batch Size, Learning Rate & Weight Decay */}
        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="opt-select"
              className="text-xs font-medium text-slate-700"
            >
              Optimizer Algorithm
            </label>
            <select
              id="opt-select"
              value={params.optimizer ?? 'AdamW'}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  optimizer: e.target
                    .value as FrameworkHyperparameters['optimizer'],
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value="AdamW">AdamW (Decoupled)</option>
              <option value="Lion">Lion (Evo Sign)</option>
              <option value="SAM">SAM (Sharpness-Aware)</option>
              <option value="SGD_Momentum">SGD + Nesterov</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="batch-size"
              className="text-xs font-medium text-slate-700"
            >
              Mini-Batch Size
            </label>
            <select
              id="batch-size"
              value={params.batchSize}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  batchSize: Number(
                    e.target.value
                  ) as FrameworkHyperparameters['batchSize'],
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value={16}>16 Patients / Batch</option>
              <option value={32}>32 Patients / Batch</option>
              <option value={64}>64 Patients / Batch</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="lr-select"
              className="text-xs font-medium text-slate-700"
            >
              Learning Rate (η)
            </label>
            <select
              id="lr-select"
              value={params.learningRate}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  learningRate: parseFloat(e.target.value),
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value={0.0001}>1e-4 (Conservative)</option>
              <option value={0.0003}>3e-4 (Default Cosine)</option>
              <option value={0.0005}>5e-4 (Fast Warmup)</option>
              <option value={0.001}>1e-3 (Aggressive)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="wd-select"
              className="text-xs font-medium text-slate-700"
            >
              Weight Decay (λ_L2)
            </label>
            <select
              id="wd-select"
              value={params.weightDecay ?? 0.01}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  weightDecay: parseFloat(e.target.value),
                })
              }
              className="text-xs border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50 font-mono text-slate-900"
            >
              <option value={0.0001}>1e-4 (Light)</option>
              <option value={0.001}>1e-3 (Moderate)</option>
              <option value={0.01}>1e-2 (Standard AdamW)</option>
              <option value={0.05}>5e-2 (Strong Reg.)</option>
            </select>
          </div>
        </div>

        {/* Contrastive & Optimal Transport Alignment Sliders */}
        <div className="flex flex-col gap-2.5 pt-2 border-t border-slate-100">
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <label htmlFor="info-nce-tau" className="text-slate-600">
                InfoNCE Contrastive Temp (τ)
              </label>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {params.contrastiveTempTau.toFixed(2)}
              </span>
            </div>
            <input
              id="info-nce-tau"
              type="range"
              min={0.03}
              max={0.25}
              step={0.01}
              value={params.contrastiveTempTau}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  contrastiveTempTau: parseFloat(e.target.value),
                })
              }
              className="w-full accent-blue-600"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <label htmlFor="sinkhorn-eps" className="text-slate-600">
                Sinkhorn Entropic Reg. (ε_OT) · {params.sinkhornIterations ?? 50}{' '}
                iters
              </label>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {params.sinkhornEpsilon.toFixed(2)}
              </span>
            </div>
            <input
              id="sinkhorn-eps"
              type="range"
              min={0.01}
              max={0.2}
              step={0.01}
              value={params.sinkhornEpsilon}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  sinkhornEpsilon: parseFloat(e.target.value),
                })
              }
              className="w-full accent-teal-700"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="flex flex-col gap-1">
              <label htmlFor="train-epochs" className="text-xs text-slate-600">
                Training Epochs
              </label>
              <input
                id="train-epochs"
                type="number"
                min={10}
                max={80}
                step={5}
                value={params.epochs}
                onChange={(e) =>
                  onChangeParams({
                    ...params,
                    epochs: Math.max(
                      10,
                      Math.min(80, Number(e.target.value) || 30)
                    ),
                  })
                }
                className="text-xs border border-slate-200 rounded px-2.5 py-1.5 font-mono text-slate-900 bg-slate-50"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="dropout-rate" className="text-xs text-slate-600">
                MLP Dropout ({params.dropoutRate.toFixed(2)})
              </label>
              <input
                id="dropout-rate"
                type="range"
                min={0.05}
                max={0.5}
                step={0.05}
                value={params.dropoutRate}
                onChange={(e) =>
                  onChangeParams({
                    ...params,
                    dropoutRate: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-blue-600 mt-1.5"
              />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleStartTraining}
          disabled={isTraining}
          className="mt-1 w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <Play className="w-4 h-4" />
          {isTraining
            ? `Training Epoch ${visibleEpochCount} / ${fullHistory.length}...`
            : 'Start Multimodal Training Run'}
        </button>
      </div>

      {/* Right Column: FLOPs/Complexity Profiler, Training Curves & Checkpoints */}
      <div className="lg:col-span-8 flex flex-col gap-6">
        {/* Computational Complexity, FLOPs, MACs, Params & VRAM Profiler Card */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Cpu className="w-4 h-4 text-blue-600" />
                Computational Complexity, FLOPs & Parameter Footprint Profiler
              </h3>
              <p className="text-xs text-slate-500 font-mono mt-0.5">
                Resolution {complexity.inputResolution}×{complexity.inputResolution} px ·{' '}
                {complexity.precisionMode} · Optimizer {complexity.optimizer} · Batch{' '}
                {params.batchSize}
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-teal-700 tabular-nums">
              Throughput: {complexity.throughputPatientsPerSec} patients/sec
            </span>
          </div>

          {/* 6 Hardware & Complexity KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">
                Total FLOPs
              </span>
              <span
                data-testid="total-gflops-value"
                className="text-base font-mono font-bold text-slate-900 tabular-nums mt-0.5 block"
              >
                {complexity.totalGflops.toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-500">GFLOPs</span>
              </span>
              <span className="text-[10px] font-mono text-slate-500 block">
                Forward Pass / Case
              </span>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">
                Multiply-Accumulate
              </span>
              <span className="text-base font-mono font-bold text-slate-900 tabular-nums mt-0.5 block">
                {complexity.totalGmacs.toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-500">GMACs</span>
              </span>
              <span className="text-[10px] font-mono text-slate-500 block">
                1 MAC = 2 FLOPs
              </span>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">
                Total Parameters
              </span>
              <span
                data-testid="total-params-value"
                className="text-base font-mono font-bold text-blue-700 tabular-nums mt-0.5 block"
              >
                {complexity.totalParamsM.toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-500">M</span>
              </span>
              <span className="text-[10px] font-mono text-slate-500 block">
                Trainable: {complexity.trainableParamsM.toFixed(2)}M
              </span>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">
                Checkpoint Size
              </span>
              <span className="text-base font-mono font-bold text-slate-900 tabular-nums mt-0.5 block">
                {complexity.checkpointSizeMb.toFixed(1)}{' '}
                <span className="text-xs font-normal text-slate-500">MB</span>
              </span>
              <span className="text-[10px] font-mono text-slate-500 block">
                {complexity.precisionMode} Weights
              </span>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">
                Peak Train VRAM
              </span>
              <span className="text-base font-mono font-bold text-slate-900 tabular-nums mt-0.5 block">
                {complexity.peakTrainingVramGb.toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-500">GB</span>
              </span>
              <span className="text-[10px] font-mono text-slate-500 block">
                Batch {params.batchSize} + {complexity.optimizer}
              </span>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">
                Inference Latency
              </span>
              <span className="text-base font-mono font-bold text-teal-700 tabular-nums mt-0.5 block">
                {complexity.inferenceLatencyMs.toFixed(1)}{' '}
                <span className="text-xs font-normal text-slate-500">ms</span>
              </span>
              <span className="text-[10px] font-mono text-slate-500 block">
                Trimodal + XAI Maps
              </span>
            </div>
          </div>

          {/* Per-Branch FLOPs, MACs & Parameter Breakdown Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Sub-Network Module</th>
                  <th className="py-2 px-3 font-medium">Configured Backbone</th>
                  <th className="py-2 px-3 font-medium text-right">Params (M)</th>
                  <th className="py-2 px-3 font-medium text-right">GFLOPs</th>
                  <th className="py-2 px-3 font-medium text-right">GMACs</th>
                  <th className="py-2 px-3 font-medium text-right">Act. Mem</th>
                  <th className="py-2 px-3 font-medium text-right">Latency</th>
                  <th className="py-2 pl-3 font-medium text-right">Compute Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {complexity.branches.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 pr-3 font-sans font-medium text-slate-900">
                      {b.name}
                    </td>
                    <td className="py-2 px-3 text-slate-600">{b.architectureLabel}</td>
                    <td className="py-2 px-3 text-right font-semibold text-slate-900">
                      {b.paramsM.toFixed(2)}M
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-blue-700">
                      {b.gflops.toFixed(3)}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-600">
                      {b.gmacs.toFixed(3)}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-600">
                      {b.activationMemoryMb} MB
                    </td>
                    <td className="py-2 px-3 text-right text-teal-700">
                      {b.latencyMs.toFixed(2)} ms
                    </td>
                    <td className="py-2 pl-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 bg-slate-100 rounded overflow-hidden">
                          <div
                            className="h-full bg-blue-600"
                            style={{ width: `${Math.max(4, b.computeSharePct)}%` }}
                          />
                        </div>
                        <span className="w-10 text-right">{b.computeSharePct.toFixed(1)}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Epoch Telemetry KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <span className="text-xs text-slate-500 block">Validation AUROC</span>
            <span className="text-2xl font-mono font-bold text-slate-900 tabular-nums">
              {(currentLatest.valAuroc * 100).toFixed(2)}
              <span className="text-xs font-mono text-slate-400 ml-1">%</span>
            </span>
            <span className="text-xs font-mono text-emerald-700 block mt-0.5">
              Epoch {currentLatest.epoch} / {fullHistory.length}
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <span className="text-xs text-slate-500 block">Validation Macro-F1</span>
            <span className="text-2xl font-mono font-bold text-slate-900 tabular-nums">
              {(currentLatest.valMacroF1 * 100).toFixed(2)}
              <span className="text-xs font-mono text-slate-400 ml-1">%</span>
            </span>
            <span className="text-xs font-mono text-slate-500 block mt-0.5">
              4-Class Balanced
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <span className="text-xs text-slate-500 block">Total Hybrid Loss</span>
            <span className="text-2xl font-mono font-bold text-slate-900 tabular-nums">
              {currentLatest.totalLoss.toFixed(4)}
            </span>
            <span className="text-xs font-mono text-slate-500 block mt-0.5">
              CE + InfoNCE + Sinkhorn
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <span className="text-xs text-slate-500 block">Calibration Error (ECE)</span>
            <span className="text-2xl font-mono font-bold text-slate-900 tabular-nums">
              {(currentLatest.expectedCalibrationError * 100).toFixed(2)}
              <span className="text-xs font-mono text-slate-400 ml-1">%</span>
            </span>
            <span className="text-xs font-mono text-teal-700 block mt-0.5">
              Temp T={params.fusionTemperature.toFixed(1)}
            </span>
          </div>
        </div>

        {/* Dual SVG Charts: Loss Decomposition & Validation AUROC/F1 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Multimodal Objective Loss Decomposition
              </h3>
              <span className="text-xs font-mono text-slate-500">
                L_total · L_InfoNCE · L_Sinkhorn
              </span>
            </div>
            <svg viewBox="0 0 360 175" className="w-full h-44 overflow-visible">
              {[0, 0.25, 0.5, 0.75, 1].map((g, idx) => (
                <line
                  key={idx}
                  x1={32}
                  x2={348}
                  y1={15 + g * 135}
                  y2={15 + g * 135}
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                />
              ))}
              <polyline
                fill="none"
                stroke="#1D4ED8"
                strokeWidth="2.2"
                points={displayedEpochs
                  .map((m, i) => {
                    const x = 32 + (i / Math.max(1, fullHistory.length - 1)) * 316;
                    const y = 150 - Math.min(1, m.totalLoss / 2.2) * 130;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
              />
              <polyline
                fill="none"
                stroke="#0D9488"
                strokeWidth="1.8"
                points={displayedEpochs
                  .map((m, i) => {
                    const x = 32 + (i / Math.max(1, fullHistory.length - 1)) * 316;
                    const y = 150 - Math.min(1, m.contrastiveInfoNceLoss / 2.2) * 130;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
              />
              <polyline
                fill="none"
                stroke="#D97706"
                strokeWidth="1.8"
                strokeDasharray="4 2"
                points={displayedEpochs
                  .map((m, i) => {
                    const x = 32 + (i / Math.max(1, fullHistory.length - 1)) * 316;
                    const y = 150 - Math.min(1, m.sinkhornOtLoss / 2.2) * 130;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
              />
              <text x="4" y="22" className="text-[10px] fill-slate-400 font-mono">
                2.2
              </text>
              <text x="4" y="86" className="text-[10px] fill-slate-400 font-mono">
                1.1
              </text>
              <text x="4" y="152" className="text-[10px] fill-slate-400 font-mono">
                0.0
              </text>
            </svg>
            <div className="flex items-center gap-4 text-xs text-slate-600 mt-1 font-mono">
              <span className="text-blue-700">━ Total Loss</span>
              <span className="text-teal-700">━ InfoNCE (Semi-Paired)</span>
              <span className="text-amber-700">┅ Sinkhorn OT (Unpaired)</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Convergence Trajectory (AUROC & Macro-F1)
              </h3>
              <span className="text-xs font-mono text-slate-500">
                5-Fold Cross-Validation
              </span>
            </div>
            <svg viewBox="0 0 360 175" className="w-full h-44 overflow-visible">
              {[0, 0.25, 0.5, 0.75, 1].map((g, idx) => (
                <line
                  key={idx}
                  x1={32}
                  x2={348}
                  y1={15 + g * 135}
                  y2={15 + g * 135}
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                />
              ))}
              <polyline
                fill="none"
                stroke="#1D4ED8"
                strokeWidth="2.2"
                points={displayedEpochs
                  .map((m, i) => {
                    const x = 32 + (i / Math.max(1, fullHistory.length - 1)) * 316;
                    const y = 150 - ((m.valAuroc - 0.5) / 0.5) * 130;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
              />
              <polyline
                fill="none"
                stroke="#9333EA"
                strokeWidth="1.8"
                points={displayedEpochs
                  .map((m, i) => {
                    const x = 32 + (i / Math.max(1, fullHistory.length - 1)) * 316;
                    const y = 150 - ((m.valMacroF1 - 0.5) / 0.5) * 130;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
              />
              <text x="2" y="22" className="text-[10px] fill-slate-400 font-mono">
                1.00
              </text>
              <text x="2" y="86" className="text-[10px] fill-slate-400 font-mono">
                0.75
              </text>
              <text x="2" y="152" className="text-[10px] fill-slate-400 font-mono">
                0.50
              </text>
            </svg>
            <div className="flex items-center gap-4 text-xs text-slate-600 mt-1 font-mono">
              <span className="text-blue-700">
                ━ Val AUROC ({(currentLatest.valAuroc * 100).toFixed(1)}%)
              </span>
              <span className="text-purple-700">
                ━ Val Macro-F1 ({(currentLatest.valMacroF1 * 100).toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>

        {/* Trained Model Checkpoint Registry */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Trained Model Checkpoints & Parameter Snapshots
              </h3>
              <p className="text-xs text-slate-500">
                Select any checkpoint below to apply its architecture and alignment weights to the Diagnostic Testing Workbench
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Checkpoint Architecture</th>
                  <th className="py-2 px-3 font-medium">Regime</th>
                  <th className="py-2 px-3 font-medium text-right">Val AUROC</th>
                  <th className="py-2 px-3 font-medium text-right">Macro-F1</th>
                  <th className="py-2 px-3 font-medium text-right">ECE</th>
                  <th className="py-2 pl-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {checkpoints.map((ckpt) => {
                  const isActive = ckpt.id === activeCheckpointId;
                  return (
                    <tr key={ckpt.id} className={isActive ? 'bg-blue-50/50' : ''}>
                      <td className="py-2.5 pr-3 font-sans font-medium text-slate-900">
                        {ckpt.name}
                        <span className="text-slate-400 font-mono ml-2 text-[11px]">
                          {ckpt.timestamp}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 uppercase">
                        {ckpt.params.pairingRegime}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                        {(ckpt.finalValAuroc * 100).toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700">
                        {(ckpt.finalValF1 * 100).toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600">
                        {(ckpt.finalEce * 100).toFixed(2)}%
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectCheckpoint(ckpt)}
                          className={`px-2.5 py-1 rounded text-xs font-sans font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                            isActive
                              ? 'bg-emerald-700 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          {isActive ? 'Active in Testing' : 'Load Checkpoint'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
