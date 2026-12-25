import React, { useEffect, useRef, useState } from 'react';
import {
  ColonoscopyFeatures,
  HistopathologyFeatures,
  SpatialCellAttribution,
  computeColonoscopy3DMensuration,
} from '../utils/multimodalEngine';
import { Upload, RotateCcw, Crosshair, Box } from 'lucide-react';

type OverlayMode = 'smooth_heatmap' | 'contour' | 'raw_image';

function turboColormap(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  // Smooth publication-grade Turbo/Jet RGB interpolation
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

function renderSmoothGaussianHeatmap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  grid: SpatialCellAttribution[][],
  opacity: number
) {
  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const octx = offscreen.getContext('2d');
  if (!octx) return;

  const cellW = width / 8;
  const cellH = height / 8;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const act = grid[r]?.[c]?.activation ?? 0;
      if (act < 0.22) continue;
      const cx = (c + 0.5) * cellW;
      const cy = (r + 0.5) * cellH;
      const radius = Math.max(cellW, cellH) * 1.45;

      const [red, green, blue] = turboColormap(act);
      const grad = octx.createRadialGradient(cx, cy, 2, cx, cy, radius);
      const peakAlpha = Math.min(0.88, Math.pow(act, 1.35) * opacity);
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
  ctx.drawImage(offscreen, 0, 0, width, height);
  ctx.restore();
}

interface HistopathologyCanvasProps {
  histo: HistopathologyFeatures;
  gradCamGrid: SpatialCellAttribution[][];
  backbone: string;
  isImputed: boolean;
  customImageUrl: string | null;
  onUploadCustomImage: (url: string | null) => void;
}

export const HistopathologyXaiCanvas: React.FC<HistopathologyCanvasProps> = ({
  histo,
  gradCamGrid,
  backbone,
  isImputed,
  customImageUrl,
  onUploadCustomImage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const [imgReadyTick, setImgReadyTick] = useState<number>(0);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('smooth_heatmap');
  const [heatmapOpacity, setHeatmapOpacity] = useState<number>(0.38);
  const [selectedCell, setSelectedCell] = useState<SpatialCellAttribution>(
    gradCamGrid[3]?.[3] ?? {
      row: 3,
      col: 3,
      activation: 0.82,
      regionLabel: 'Cribriform Gland',
    }
  );

  const activeImageSrc = customImageUrl || histo.sampleImageUrl;

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImgRef.current = img;
      setImgReadyTick((t) => t + 1);
    };
    img.src = activeImageSrc;
  }, [activeImageSrc]);

  useEffect(() => {
    if (gradCamGrid[selectedCell.row]?.[selectedCell.col]) {
      setSelectedCell(gradCamGrid[selectedCell.row][selectedCell.col]);
    }
  }, [gradCamGrid]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    // 1. Draw real clinical H&E Whole-Slide Image patch
    if (loadedImgRef.current && loadedImgRef.current.complete) {
      const img = loadedImgRef.current;
      // Cover crop math
      const scale = Math.max(width / img.width, height / img.height);
      const sw = width / scale;
      const sh = height / scale;
      const sx = (img.width - sw) / 2;
      const sy = (img.height - sh) / 2;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
    } else {
      ctx.fillStyle = '#FCE7F3';
      ctx.fillRect(0, 0, width, height);
    }

    // 2. Render Smooth Grad-CAM++ or ROI Contour
    const cellW = width / 8;
    const cellH = height / 8;

    if (overlayMode === 'smooth_heatmap') {
      renderSmoothGaussianHeatmap(
        ctx,
        width,
        height,
        gradCamGrid,
        heatmapOpacity
      );
    } else if (overlayMode === 'contour') {
      // Draw high-activation ROI contours on top of unobstructed H&E slide
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const act = gradCamGrid[r]?.[c]?.activation ?? 0;
          if (act >= 0.68) {
            const cx = (c + 0.5) * cellW;
            const cy = (r + 0.5) * cellH;
            ctx.beginPath();
            ctx.arc(cx, cy, cellW * 0.55, 0, Math.PI * 2);
            ctx.strokeStyle =
              act > 0.82 ? 'rgba(239, 68, 68, 0.9)' : 'rgba(250, 204, 21, 0.85)';
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }
        }
      }
    }

    // 3. Draw subtle precision reticle around selected ROI patch
    const rx = selectedCell.col * cellW;
    const ry = selectedCell.row * cellH;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx + 2, ry + 2, cellW - 4, cellH - 4);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 1, ry + 1, cellW - 2, cellH - 2);
    ctx.restore();
  }, [
    histo,
    gradCamGrid,
    overlayMode,
    heatmapOpacity,
    selectedCell,
    imgReadyTick,
  ]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const col = Math.min(7, Math.max(0, Math.floor((x / rect.width) * 8)));
    const row = Math.min(7, Math.max(0, Math.floor((y / rect.height) * 8)));
    if (gradCamGrid[row]?.[col]) {
      setSelectedCell(gradCamGrid[row][col]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUploadCustomImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-3">
      <div className="flex flex-col gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            Histopathology · {backbone.toUpperCase()}
          </h3>
          <span className="text-[11px] text-slate-500 font-mono truncate">
            {histo.slideId} · {histo.magnification}
            {isImputed ? ' · Imputed' : ''}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center bg-slate-100 p-0.5 rounded border border-slate-200">
            {(
              [
                ['smooth_heatmap', 'Grad-CAM++'],
                ['contour', 'Contour'],
                ['raw_image', 'Raw H&E'],
              ] as [OverlayMode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setOverlayMode(m)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  overlayMode === m
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <label className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors whitespace-nowrap shrink-0 flex items-center gap-1">
              <Upload className="w-3 h-3" />
              Upload WSI
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Upload custom histopathology slide image"
              />
            </label>
            {customImageUrl && (
              <button
                type="button"
                onClick={() => onUploadCustomImage(null)}
                className="p-1 text-xs text-slate-500 hover:text-slate-900 border border-slate-200 rounded cursor-pointer"
                title="Reset to TCGA-COAD slide"
                aria-label="Reset histopathology slide"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="relative rounded overflow-hidden border border-slate-200 bg-slate-950">
        <canvas
          ref={canvasRef}
          width={480}
          height={320}
          onClick={handleCanvasClick}
          data-testid="histopathology-xai-canvas"
          className="w-full h-56 object-cover cursor-crosshair block"
        />
        <div className="absolute bottom-2 left-2 right-2 bg-slate-900/85 text-white px-2.5 py-1.5 rounded text-xs flex items-center justify-between gap-2 backdrop-blur-xs">
          <span className="font-mono truncate">
            <Crosshair className="w-3 h-3 inline mr-1 text-cyan-400" />
            ROI ({selectedCell.row},{selectedCell.col}): {selectedCell.regionLabel}
          </span>
          <span className="font-mono font-semibold text-amber-300 shrink-0 tabular-nums">
            CAM {(selectedCell.activation * 100).toFixed(1)}%
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 text-xs text-slate-600 pt-0.5">
        <label htmlFor="gradcam-opacity" className="font-medium whitespace-nowrap">
          Grad-CAM++ Intensity
        </label>
        <input
          id="gradcam-opacity"
          type="range"
          min={0.1}
          max={0.85}
          step={0.05}
          value={heatmapOpacity}
          onChange={(e) => {
            setHeatmapOpacity(parseFloat(e.target.value));
            if (overlayMode === 'raw_image') setOverlayMode('smooth_heatmap');
          }}
          className="w-full accent-blue-600"
        />
        <span className="font-mono tabular-nums w-10 text-right">
          {Math.round(heatmapOpacity * 100)}%
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-100 text-xs">
        <div>
          <span className="text-slate-500 block">Gland Distortion</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {(histo.glandularDistortion * 100).toFixed(0)}%
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Pleomorphism</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {(histo.nuclearPleomorphism * 100).toFixed(0)}%
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Desmoplasia</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {(histo.stromalDesmoplasia * 100).toFixed(0)}%
          </span>
        </div>
      </div>
    </div>
  );
};

interface ColonoscopyCanvasProps {
  colo: ColonoscopyFeatures;
  attentionGrid: SpatialCellAttribution[][];
  backbone: string;
  isImputed: boolean;
  customImageUrl: string | null;
  onUploadCustomImage: (url: string | null) => void;
  onOpen3DColonoscopy?: () => void;
}

export const ColonoscopyXaiCanvas: React.FC<ColonoscopyCanvasProps> = ({
  colo,
  attentionGrid,
  backbone,
  isImputed,
  customImageUrl,
  onUploadCustomImage,
  onOpen3DColonoscopy,
}) => {
  const mensuration3D = computeColonoscopy3DMensuration(colo);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const [imgReadyTick, setImgReadyTick] = useState<number>(0);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('smooth_heatmap');
  const [attnOpacity, setAttnOpacity] = useState<number>(0.36);
  const [selectedPatch, setSelectedPatch] = useState<SpatialCellAttribution>(
    attentionGrid[3]?.[4] ?? {
      row: 3,
      col: 4,
      activation: 0.85,
      regionLabel: 'Polyp Core',
    }
  );

  const activeImageSrc = customImageUrl || colo.sampleImageUrl;

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImgRef.current = img;
      setImgReadyTick((t) => t + 1);
    };
    img.src = activeImageSrc;
  }, [activeImageSrc]);

  useEffect(() => {
    if (attentionGrid[selectedPatch.row]?.[selectedPatch.col]) {
      setSelectedPatch(attentionGrid[selectedPatch.row][selectedPatch.col]);
    }
  }, [attentionGrid]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    // 1. Draw real clinical Kvasir Colonoscopy Endoscopic Frame
    if (loadedImgRef.current && loadedImgRef.current.complete) {
      const img = loadedImgRef.current;
      const scale = Math.max(width / img.width, height / img.height);
      const sw = width / scale;
      const sh = height / scale;
      const sx = (img.width - sw) / 2;
      const sy = (img.height - sh) / 2;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
    } else {
      ctx.fillStyle = '#450A0A';
      ctx.fillRect(0, 0, width, height);
    }

    const cellW = width / 8;
    const cellH = height / 8;

    // 2. Render Smooth MobileViT Self-Attention Rollout Field or Attention Graph
    if (overlayMode === 'smooth_heatmap') {
      renderSmoothGaussianHeatmap(
        ctx,
        width,
        height,
        attentionGrid,
        attnOpacity
      );
    }

    if (overlayMode === 'smooth_heatmap' || overlayMode === 'contour') {
      // Draw MobileViT global transformer attention arcs from selected query patch to top-3 patches
      const allPatches = attentionGrid
        .flat()
        .sort((a, b) => b.activation - a.activation);
      const topTargets = allPatches.slice(0, 4);
      const srcX = (selectedPatch.col + 0.5) * cellW;
      const srcY = (selectedPatch.row + 0.5) * cellH;

      for (const tgt of topTargets) {
        if (tgt.row === selectedPatch.row && tgt.col === selectedPatch.col)
          continue;
        const dstX = (tgt.col + 0.5) * cellW;
        const dstY = (tgt.row + 0.5) * cellH;
        ctx.beginPath();
        ctx.moveTo(srcX, srcY);
        ctx.lineTo(dstX, dstY);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(dstX, dstY, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FACC15';
        ctx.fill();
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // 3. Highlight selected query token patch
    const rx = selectedPatch.col * cellW;
    const ry = selectedPatch.row * cellH;
    ctx.save();
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(rx + 2, ry + 2, cellW - 4, cellH - 4);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 1, ry + 1, cellW - 2, cellH - 2);
    ctx.restore();
  }, [
    colo,
    attentionGrid,
    overlayMode,
    attnOpacity,
    selectedPatch,
    imgReadyTick,
  ]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const col = Math.min(7, Math.max(0, Math.floor((x / rect.width) * 8)));
    const row = Math.min(7, Math.max(0, Math.floor((y / rect.height) * 8)));
    if (attentionGrid[row]?.[col]) {
      setSelectedPatch(attentionGrid[row][col]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUploadCustomImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-3">
      <div className="flex flex-col gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            Colonoscopy · {backbone.toUpperCase()}
          </h3>
          <span className="text-[11px] text-slate-500 font-mono truncate">
            {colo.kvasirId} · {colo.imagingMode}
            {isImputed ? ' · Imputed' : ''}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center bg-slate-100 p-0.5 rounded border border-slate-200">
            {(
              [
                ['smooth_heatmap', 'ViT Rollout'],
                ['contour', 'Attn Graph'],
                ['raw_image', 'Raw Endo'],
              ] as [OverlayMode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setOverlayMode(m)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  overlayMode === m
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <label className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors whitespace-nowrap shrink-0 flex items-center gap-1">
              <Upload className="w-3 h-3" />
              Upload Frame
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Upload custom colonoscopy image"
              />
            </label>
            {customImageUrl && (
              <button
                type="button"
                onClick={() => onUploadCustomImage(null)}
                className="p-1 text-xs text-slate-500 hover:text-slate-900 border border-slate-200 rounded cursor-pointer"
                title="Reset to Kvasir frame"
                aria-label="Reset colonoscopy frame"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="relative rounded overflow-hidden border border-slate-200 bg-slate-950">
        <canvas
          ref={canvasRef}
          width={480}
          height={320}
          onClick={handleCanvasClick}
          data-testid="colonoscopy-xai-canvas"
          className="w-full h-56 object-cover cursor-crosshair block"
        />
        <div className="absolute bottom-2 left-2 right-2 bg-slate-900/85 text-white px-2.5 py-1.5 rounded text-xs flex items-center justify-between gap-2 backdrop-blur-xs">
          <span className="font-mono truncate">
            <Crosshair className="w-3 h-3 inline mr-1 text-amber-400" />
            Token ({selectedPatch.row},{selectedPatch.col}):{' '}
            {selectedPatch.regionLabel}
          </span>
          <span className="font-mono font-semibold text-cyan-300 shrink-0 tabular-nums">
            Attn {(selectedPatch.activation * 100).toFixed(1)}%
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 text-xs text-slate-600 pt-0.5">
        <label htmlFor="attn-opacity" className="font-medium whitespace-nowrap">
          Attention Intensity
        </label>
        <input
          id="attn-opacity"
          type="range"
          min={0.1}
          max={0.85}
          step={0.05}
          value={attnOpacity}
          onChange={(e) => {
            setAttnOpacity(parseFloat(e.target.value));
            if (overlayMode === 'raw_image') setOverlayMode('smooth_heatmap');
          }}
          className="w-full accent-teal-700"
        />
        <span className="font-mono tabular-nums w-10 text-right">
          {Math.round(attnOpacity * 100)}%
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-100 text-xs items-center">
        <div>
          <span className="text-slate-500 block">3D Size (L×W×H)</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums text-[11px]">
            {mensuration3D.lengthMm.toFixed(1)}×{mensuration3D.widthMm.toFixed(1)}×
            {mensuration3D.heightMm.toFixed(1)} mm
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">3D Volume</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {mensuration3D.volumeCm3.toFixed(2)} cm³
          </span>
        </div>
        <div className="flex justify-end">
          {onOpen3DColonoscopy ? (
            <button
              type="button"
              onClick={onOpen3DColonoscopy}
              className="px-2 py-1 text-[11px] font-medium bg-teal-50 text-teal-800 hover:bg-teal-100 border border-teal-200 rounded flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Box className="w-3 h-3" />
              3D View
            </button>
          ) : (
            <div>
              <span className="text-slate-500 block">Vascularity</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {(colo.vascularTortuosity * 100).toFixed(0)}%
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

