import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CrossModalAttentionLink,
  CrossModalSpatialCell,
  FrameworkHyperparameters,
  MultimodalInferenceResult,
  PatientCohortCase,
  computeCrossModalSpatialBridge,
} from '../utils/multimodalEngine';
import {
  AlertTriangle,
  ArrowLeftRight,
  Crosshair,
  Eye,
  Sparkles,
} from 'lucide-react';

export type CrossModalMapMode =
  | 'uncertainty_weighted'
  | 'cross_attention'
  | 'conditional_query'
  | 'spatial_uncertainty';

interface CrossModalAttentionMapperProps {
  patientCase: PatientCohortCase;
  inferenceResult: MultimodalInferenceResult;
  params: FrameworkHyperparameters;
  customHistoImg: string | null;
  customColoImg: string | null;
  onSimulateHighUncertainty: () => void;
}

function turboHeatRgb(val: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, val));
  const r = Math.round(
    255 * Math.min(1, Math.max(0, 1.5 - Math.abs(4 * x - 3)))
  );
  const g = Math.round(
    255 * Math.min(1, Math.max(0, 1.5 - Math.abs(4 * x - 2)))
  );
  const b = Math.round(
    255 * Math.min(1, Math.max(0, 1.5 - Math.abs(4 * x - 1)))
  );
  return [r, g, b];
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  fallbackColor: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, dw, dh);
  ctx.clip();
  if (img && img.complete && img.naturalWidth > 0) {
    const scale = Math.max(dw / img.naturalWidth, dh / img.naturalHeight);
    const sw = dw / scale;
    const sh = dh / scale;
    const sx = (img.naturalWidth - sw) / 2;
    const sy = (img.naturalHeight - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  } else {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(dx, dy, dw, dh);
  }
  ctx.restore();
}

function drawSmoothBackprojectedField(
  ctx: CanvasRenderingContext2D,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  grid: CrossModalSpatialCell[][],
  mode: CrossModalMapMode,
  opacity: number
) {
  const off = document.createElement('canvas');
  off.width = dw;
  off.height = dh;
  const octx = off.getContext('2d');
  if (!octx) return;

  const cellW = dw / 8;
  const cellH = dh / 8;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = grid[r]?.[c];
      if (!cell) continue;

      const score =
        mode === 'uncertainty_weighted'
          ? cell.uncertaintyWeightedAttention
          : mode === 'cross_attention'
          ? cell.crossModalAttention
          : mode === 'conditional_query'
          ? cell.conditionalAttention
          : cell.spatialUncertainty;

      if (score < 0.2) continue;

      const cx = (c + 0.5) * cellW;
      const cy = (r + 0.5) * cellH;
      const radius = Math.max(cellW, cellH) * 1.45;

      const [red, green, blue] = turboHeatRgb(score);
      const grad = octx.createRadialGradient(cx, cy, 2, cx, cy, radius);
      const peakAlpha = Math.min(0.88, Math.pow(score, 1.25) * opacity);
      grad.addColorStop(0, `rgba(${red}, ${green}, ${blue}, ${peakAlpha})`);
      grad.addColorStop(
        0.55,
        `rgba(${red}, ${green}, ${blue}, ${peakAlpha * 0.45})`
      );
      grad.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);

      octx.fillStyle = grad;
      octx.beginPath();
      octx.arc(cx, cy, radius, 0, Math.PI * 2);
      octx.fill();
    }
  }

  ctx.save();
  ctx.drawImage(off, dx, dy, dw, dh);

  // Draw dashed iso-uncertainty contour rings around high-uncertainty cells
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = grid[r]?.[c];
      if (!cell) continue;
      if (cell.spatialUncertainty >= 0.42 && cell.crossModalAttention >= 0.52) {
        const cx = dx + (c + 0.5) * cellW;
        const cy = dy + (r + 0.5) * cellH;
        ctx.beginPath();
        ctx.setLineDash([3, 2]);
        ctx.arc(cx, cy, cellW * 0.48, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export const CrossModalAttentionMapper: React.FC<
  CrossModalAttentionMapperProps
> = ({
  patientCase,
  inferenceResult,
  params,
  customHistoImg,
  customColoImg,
  onSimulateHighUncertainty,
}) => {
  const [mapMode, setMapMode] = useState<CrossModalMapMode>(
    'uncertainty_weighted'
  );
  const [overlayOpacity, setOverlayOpacity] = useState<number>(0.48);
  const [querySelection, setQuerySelection] = useState<{
    modality: 'histopathology' | 'colonoscopy';
    row: number;
    col: number;
  }>({ modality: 'histopathology', row: 3, col: 3 });
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);

  const histoImgRef = useRef<HTMLImageElement | null>(null);
  const coloImgRef = useRef<HTMLImageElement | null>(null);
  const dualCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgTick, setImgTick] = useState<number>(0);

  const histoSrc = customHistoImg || patientCase.histopathology.sampleImageUrl;
  const coloSrc = customColoImg || patientCase.colonoscopy.sampleImageUrl;

  useEffect(() => {
    const hImg = new Image();
    hImg.crossOrigin = 'anonymous';
    hImg.onload = () => {
      histoImgRef.current = hImg;
      setImgTick((t) => t + 1);
    };
    hImg.src = histoSrc;
  }, [histoSrc]);

  useEffect(() => {
    const cImg = new Image();
    cImg.crossOrigin = 'anonymous';
    cImg.onload = () => {
      coloImgRef.current = cImg;
      setImgTick((t) => t + 1);
    };
    cImg.src = coloSrc;
  }, [coloSrc]);

  const bridgeResult = useMemo(
    () =>
      computeCrossModalSpatialBridge(
        patientCase,
        inferenceResult,
        params,
        querySelection
      ),
    [patientCase, inferenceResult, params, querySelection]
  );

  const activeLink: CrossModalAttentionLink = useMemo(() => {
    if (selectedLinkId) {
      const found = bridgeResult.topCouplingLinks.find(
        (l) => l.id === selectedLinkId
      );
      if (found) return found;
    }
    return bridgeResult.topCouplingLinks[0];
  }, [bridgeResult.topCouplingLinks, selectedLinkId]);

  // Render synchronized dual-image canvas with cross-modal attention back-projection & Bezier coupling beams
  useEffect(() => {
    const canvas = dualCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width; // 920
    const H = canvas.height; // 330
    const paneW = 412;
    const paneH = H;
    const leftX = 0;
    const rightX = W - paneW; // 508
    const bridgeX = paneW;
    const bridgeW = rightX - bridgeX; // 96

    ctx.clearRect(0, 0, W, H);

    // 1. Draw Original Histopathology WSI (Left) and Original Colonoscopy Frame (Right)
    drawCoverImage(
      ctx,
      histoImgRef.current,
      leftX,
      0,
      paneW,
      paneH,
      '#3B0764'
    );
    drawCoverImage(
      ctx,
      coloImgRef.current,
      rightX,
      0,
      paneW,
      paneH,
      '#450A0A'
    );

    // 2. Back-project Cross-Modal Attention & Spatial Uncertainty onto Both Original Images
    drawSmoothBackprojectedField(
      ctx,
      leftX,
      0,
      paneW,
      paneH,
      bridgeResult.histoSpatialGrid,
      mapMode,
      overlayOpacity
    );
    drawSmoothBackprojectedField(
      ctx,
      rightX,
      0,
      paneW,
      paneH,
      bridgeResult.coloSpatialGrid,
      mapMode,
      overlayOpacity
    );

    // 3. Draw Center Latent Bridge Column Background
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(bridgeX, 0, bridgeW, H);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bridgeX, 0);
    ctx.lineTo(bridgeX, H);
    ctx.moveTo(rightX, 0);
    ctx.lineTo(rightX, H);
    ctx.stroke();

    // Label in center bridge
    ctx.save();
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CROSS-MODAL', bridgeX + bridgeW / 2, 20);
    ctx.fillText('LATENT BRIDGE', bridgeX + bridgeW / 2, 33);
    ctx.restore();

    const cellW = paneW / 8;
    const cellH = paneH / 8;

    // 4. Draw Top-6 Cross-Modal Attention & Optimal Transport Coupling Beams
    bridgeResult.topCouplingLinks.forEach((link, idx) => {
      const isFocused = activeLink && link.id === activeLink.id;
      const sx = leftX + (link.histoCol + 0.5) * cellW;
      const sy = (link.histoRow + 0.5) * cellH;
      const tx = rightX + (link.coloCol + 0.5) * cellW;
      const ty = (link.coloRow + 0.5) * cellH;

      const midX = bridgeX + bridgeW / 2;
      const midY = 58 + idx * 43;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(
        bridgeX - 18,
        sy,
        midX - 18,
        midY,
        midX,
        midY
      );
      ctx.bezierCurveTo(
        midX + 18,
        midY,
        rightX + 18,
        ty,
        tx,
        ty
      );

      const isHighUncLink = link.localUncertainty >= 0.38;
      if (isFocused) {
        ctx.strokeStyle = isHighUncLink
          ? 'rgba(251, 191, 36, 0.98)'
          : 'rgba(56, 189, 248, 0.98)';
        ctx.lineWidth = 2.8;
      } else {
        ctx.strokeStyle = isHighUncLink
          ? 'rgba(251, 191, 36, 0.45)'
          : 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = 1.4;
      }
      ctx.stroke();

      // Draw Gene Node Pill in Center Bridge
      ctx.fillStyle = isFocused ? '#1E293B' : '#0F172A';
      ctx.strokeStyle = isFocused
        ? isHighUncLink
          ? '#FBBF24'
          : '#38BDF8'
        : '#475569';
      ctx.lineWidth = isFocused ? 1.8 : 1;
      ctx.beginPath();
      ctx.roundRect(midX - 30, midY - 10, 60, 20, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isFocused ? '#F8FAFC' : '#CBD5E1';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(link.coupledGeneSymbol, midX, midY + 3.5);

      // Draw Endpoint Anchor Reticles on WSI and Colonoscopy
      const radius = isFocused ? 6 : 4;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = isFocused ? '#FBBF24' : '#38BDF8';
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(tx, ty, radius, 0, Math.PI * 2);
      ctx.fillStyle = isFocused ? '#FBBF24' : '#34D399';
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();
    });

    // 5. Highlight Active Query Reticle Box on Both Images
    if (activeLink) {
      const hx = leftX + activeLink.histoCol * cellW;
      const hy = activeLink.histoRow * cellH;
      const cx = rightX + activeLink.coloCol * cellW;
      const cy = activeLink.coloRow * cellH;

      ctx.save();
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(hx + 2, hy + 2, cellW - 4, cellH - 4);
      ctx.strokeRect(cx + 2, cy + 2, cellW - 4, cellH - 4);
      ctx.restore();
    }
  }, [bridgeResult, mapMode, overlayOpacity, activeLink, imgTick]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = dualCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    const paneW = 412;
    const rightX = canvas.width - paneW;

    if (x <= paneW) {
      const col = Math.min(7, Math.max(0, Math.floor((x / paneW) * 8)));
      const row = Math.min(7, Math.max(0, Math.floor((y / canvas.height) * 8)));
      setQuerySelection({ modality: 'histopathology', row, col });
      setMapMode('conditional_query');
      setSelectedLinkId(null);
    } else if (x >= rightX) {
      const col = Math.min(
        7,
        Math.max(0, Math.floor(((x - rightX) / paneW) * 8))
      );
      const row = Math.min(7, Math.max(0, Math.floor((y / canvas.height) * 8)));
      setQuerySelection({ modality: 'colonoscopy', row, col });
      setMapMode('conditional_query');
      setSelectedLinkId(null);
    }
  };

  const handleSelectLinkRow = (link: CrossModalAttentionLink) => {
    setSelectedLinkId(link.id);
    setQuerySelection({
      modality: 'histopathology',
      row: link.histoRow,
      col: link.histoCol,
    });
  };

  return (
    <div
      data-testid="cross-modal-attention-mapper"
      className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4"
    >
      {/* Top Header & Uncertainty Regime Status */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-3.5">
        <div>
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Cross-Modal Attention & High-Uncertainty Spatial Back-Projection
            </h2>
            <span
              className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded ${
                bridgeResult.isHighUncertaintyRegime
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              {bridgeResult.isHighUncertaintyRegime
                ? `High-Uncertainty Focus (σ = ${(inferenceResult.epistemicUncertainty * 100).toFixed(1)}%)`
                : `Low-Uncertainty Concordant (σ = ${(inferenceResult.epistemicUncertainty * 100).toFixed(1)}%)`}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Maps transformer cross-attention weights and Sinkhorn OT transport mass back onto the original H&E histopathology and colonoscopy frames to reveal where the model looks under diagnostic uncertainty
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="simulate-high-uncertainty-btn"
            onClick={() => {
              onSimulateHighUncertainty();
              setMapMode('uncertainty_weighted');
            }}
            className="px-3 py-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Simulate High-Uncertainty Diagnosis
          </button>
        </div>
      </div>

      {/* Mode Selector Bar & Opacity Control */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-2.5 rounded-lg border border-slate-200/80">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-slate-600 mr-1">
            Back-Projection Mode:
          </span>
          {(
            [
              ['uncertainty_weighted', 'High-Uncertainty Focus (Attn × σ)'],
              ['cross_attention', 'Bidirectional Cross-Attention'],
              ['conditional_query', 'Interactive Click-to-Query (H ↔ C)'],
              ['spatial_uncertainty', 'Spatial Discordance Map (σ_local)'],
            ] as [CrossModalMapMode, string][]
          ).map(([mId, mLabel]) => (
            <button
              key={mId}
              type="button"
              onClick={() => setMapMode(mId)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mapMode === mId
                  ? 'bg-slate-900 text-white font-semibold'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {mLabel}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-600">
          <label htmlFor="cross-map-opacity" className="whitespace-nowrap">
            Heatmap Opacity:
          </label>
          <input
            id="cross-map-opacity"
            type="range"
            min={0.15}
            max={0.85}
            step={0.05}
            value={overlayOpacity}
            onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
            className="w-24 accent-blue-600"
          />
          <span className="font-mono font-semibold tabular-nums w-9 text-right">
            {Math.round(overlayOpacity * 100)}%
          </span>
        </div>
      </div>

      {/* Main Grid: Dual Synchronized Canvas (8 Cols) + Top Coupled Correspondences Table (4 Cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Columns: Dual Synchronized Histopathology <-> Colonoscopy Canvas */}
        <div className="lg:col-span-8 flex flex-col gap-2.5">
          <div className="grid grid-cols-2 text-xs font-mono text-slate-600 px-1">
            <div className="flex items-center justify-between pr-6">
              <span className="font-semibold text-slate-900">
                WSI Histopathology ({patientCase.histopathology.slideId})
              </span>
              <span className="text-blue-700">
                Click patch to query →
              </span>
            </div>
            <div className="flex items-center justify-between pl-6">
              <span className="text-teal-700">
                ← Click token to query
              </span>
              <span className="font-semibold text-slate-900">
                Colonoscopy ({patientCase.colonoscopy.kvasirId})
              </span>
            </div>
          </div>

          <div className="relative rounded-lg overflow-hidden border border-slate-300 bg-slate-950">
            <canvas
              ref={dualCanvasRef}
              width={920}
              height={330}
              onClick={handleCanvasClick}
              data-testid="cross-modal-dual-canvas"
              className="w-full h-auto block cursor-crosshair"
            />
            <div className="bg-slate-900 text-slate-200 px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 font-mono">
              <span className="truncate">
                <Crosshair className="w-3.5 h-3.5 inline mr-1.5 text-amber-400" />
                Active Bridge: WSI ({activeLink.histoRow},{activeLink.histoCol}){' '}
                [{activeLink.histoRegionLabel}] ↔ Endo ({activeLink.coloRow},
                {activeLink.coloCol}) [{activeLink.coloRegionLabel}]
              </span>
              <span className="text-amber-300 font-semibold shrink-0 tabular-nums">
                Attn {(activeLink.attentionWeight * 100).toFixed(1)}% · σ_local{' '}
                {(activeLink.localUncertainty * 100).toFixed(1)}% · Gene{' '}
                {activeLink.coupledGeneSymbol}
              </span>
            </div>
          </div>

          {/* Diagnostic Uncertainty Explanation Banner */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold text-slate-900">
                Spatial Attention & Uncertainty Synthesis:
              </strong>{' '}
              {bridgeResult.uncertaintyDiagnosticNarrative}
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Top Cross-Modal Attention & Uncertainty Hotspots Table */}
        <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-blue-600" />
                Top Coupled ROI Correspondences
              </h3>
              <p className="text-[11px] text-slate-500">
                Select any row to spotlight its WSI ↔ Endoscopy beam
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-600 tabular-nums">
              Discordance {(bridgeResult.meanSpatialDiscordance * 100).toFixed(1)}%
            </span>
          </div>

          <div className="flex flex-col gap-1.5 max-h-[310px] overflow-y-auto pr-0.5">
            {bridgeResult.topCouplingLinks.map((link) => {
              const isSelected = activeLink && link.id === activeLink.id;
              const isHighUnc = link.localUncertainty >= 0.38;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleSelectLinkRow(link)}
                  className={`w-full text-left p-2.5 rounded border transition-colors cursor-pointer flex flex-col gap-1 ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="font-semibold">
                      WSI({link.histoRow},{link.histoCol}) ↔ Endo({link.coloRow},
                      {link.coloCol})
                    </span>
                    <span
                      className={`font-semibold ${
                        isSelected
                          ? 'text-amber-300'
                          : isHighUnc
                          ? 'text-amber-700'
                          : 'text-blue-700'
                      }`}
                    >
                      Attn {(link.attentionWeight * 100).toFixed(0)}% · σ{' '}
                      {(link.localUncertainty * 100).toFixed(0)}%
                    </span>
                  </div>

                  <div
                    className={`text-[11px] truncate ${
                      isSelected ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {link.histoRegionLabel} ↔ {link.coloRegionLabel}
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-mono pt-0.5">
                    <span
                      className={
                        isSelected ? 'text-cyan-300' : 'text-teal-700'
                      }
                    >
                      Bridge Gene: {link.coupledGeneSymbol} (SHAP{' '}
                      {link.coupledGeneShap >= 0 ? '+' : ''}
                      {link.coupledGeneShap.toFixed(2)})
                    </span>
                    <span
                      className={
                        isSelected ? 'text-slate-400' : 'text-slate-400'
                      }
                    >
                      OT Γ={link.sinkhornTransportMass.toFixed(2)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-1 border-t border-slate-200 flex items-center justify-between text-[11px] font-mono text-slate-500">
            <span className="text-amber-600">┅ Dashed Ring: High Local σ</span>
            <span className="text-sky-600">━ Bezier: Cross-Attn Beam</span>
          </div>
        </div>
      </div>
    </div>
  );
};
