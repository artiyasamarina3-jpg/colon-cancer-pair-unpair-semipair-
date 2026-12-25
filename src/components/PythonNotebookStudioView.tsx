import React, { useState, useRef, useMemo } from 'react';
import {
  FrameworkHyperparameters,
  ModelComplexityProfile,
  MultimodalDiagnosisResult,
  PatientCohortCase,
} from '../utils/multimodalEngine';
import {
  IpynbCell,
  IpynbCellOutput,
  IpynbNotebook,
  IpynbPlotData,
  IpynbTableData,
  SAMPLE_EXTERNAL_IPYNB_JSON,
  buildDefaultColoXaiNotebooks,
  executeNotebookCell,
  parseIpynbJson,
  serializeIpynbJson,
  serializePythonScript,
} from '../utils/ipynbEngine';
import {
  Play,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Download,
  Upload,
  FileCode,
  Terminal,
  CheckCircle2,
  Copy,
  Check,
  RotateCcw,
  RefreshCw,
  Code2,
  FileText,
  Sparkles,
  AlertCircle,
} from 'lucide-react';

interface PythonNotebookStudioViewProps {
  patientCase: PatientCohortCase;
  params: FrameworkHyperparameters;
  inferenceResult: MultimodalDiagnosisResult;
  complexityProfile: ModelComplexityProfile;
  onUpdateParams: React.Dispatch<React.SetStateAction<FrameworkHyperparameters>>;
  onUpdatePatientCase: React.Dispatch<React.SetStateAction<PatientCohortCase>>;
}

export const PythonNotebookStudioView: React.FC<PythonNotebookStudioViewProps> = ({
  patientCase,
  params,
  inferenceResult,
  complexityProfile,
  onUpdateParams,
  onUpdatePatientCase,
}) => {
  const defaultNotebooks = useMemo(
    () => buildDefaultColoXaiNotebooks(patientCase, params, inferenceResult),
    // Rebuild default templates when user resets or first mounts
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [patientCase.id]
  );

  const [notebooksMap, setNotebooksMap] =
    useState<Record<string, IpynbNotebook>>(defaultNotebooks);
  const [activeNotebookId, setActiveNotebookId] = useState<string>(
    'coloxai-multimodal-pipeline'
  );
  const [executionCounter, setExecutionCounter] = useState<number>(4);
  const [autoSyncWorkbench, setAutoSyncWorkbench] = useState<boolean>(true);
  const [lastSyncBanner, setLastSyncBanner] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [showPasteModal, setShowPasteModal] = useState<boolean>(false);
  const [pasteJsonText, setPasteJsonText] = useState<string>(
    SAMPLE_EXTERNAL_IPYNB_JSON
  );
  const [pasteFilename, setPasteFilename] = useState<string>(
    'Custom_Experiment.ipynb'
  );
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const [copiedJson, setCopiedJson] = useState<boolean>(false);
  const [editingMarkdownIds, setEditingMarkdownIds] = useState<
    Record<string, boolean>
  >({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeNotebook: IpynbNotebook =
    notebooksMap[activeNotebookId] ??
    Object.values(notebooksMap)[0] ??
    defaultNotebooks['coloxai-multimodal-pipeline'];

  const executionContext = useMemo(
    () => ({
      patientCase,
      params,
      inferenceResult,
      complexityProfile,
    }),
    [patientCase, params, inferenceResult, complexityProfile]
  );

  const applyWorkbookSync = (
    syncedParams: Partial<FrameworkHyperparameters>,
    syncedCase: {
      polypSizeMm?: number;
      glandularDistortion?: number;
    }
  ) => {
    const changes: string[] = [];
    if (Object.keys(syncedParams).length > 0) {
      onUpdateParams((prev) => ({ ...prev, ...syncedParams }));
      Object.entries(syncedParams).forEach(([k, v]) => {
        changes.push(`${k}=${v}`);
      });
    }
    if (
      syncedCase.polypSizeMm !== undefined ||
      syncedCase.glandularDistortion !== undefined
    ) {
      onUpdatePatientCase((prev) => ({
        ...prev,
        histopathology: {
          ...prev.histopathology,
          ...(syncedCase.glandularDistortion !== undefined
            ? { glandularDistortion: syncedCase.glandularDistortion }
            : {}),
        },
        colonoscopy: {
          ...prev.colonoscopy,
          ...(syncedCase.polypSizeMm !== undefined
            ? { polypSizeMm: syncedCase.polypSizeMm }
            : {}),
        },
      }));
      if (syncedCase.polypSizeMm !== undefined) {
        changes.push(`polypSizeMm=${syncedCase.polypSizeMm}mm`);
      }
      if (syncedCase.glandularDistortion !== undefined) {
        changes.push(`glandularDistortion=${syncedCase.glandularDistortion}`);
      }
    }
    if (changes.length > 0) {
      setLastSyncBanner(
        `Synced Python variables to live ColoXAI Workbench: ${changes.join(', ')}`
      );
    }
  };

  const handleRunCell = (cellId: string) => {
    const targetCell = activeNotebook.cells.find((c) => c.id === cellId);
    if (!targetCell) return;

    const result = executeNotebookCell(
      targetCell,
      executionContext,
      executionCounter
    );
    setExecutionCounter(result.nextExecutionCount);

    setNotebooksMap((prev) => ({
      ...prev,
      [activeNotebook.id]: {
        ...activeNotebook,
        cells: activeNotebook.cells.map((c) =>
          c.id === cellId ? result.updatedCell : c
        ),
      },
    }));

    if (autoSyncWorkbench) {
      applyWorkbookSync(result.syncedParamsPartial, result.syncedCasePartial);
    }
  };

  const handleRunAllCells = () => {
    let counter = executionCounter;
    let combinedParams: Partial<FrameworkHyperparameters> = {};
    let combinedCase: { polypSizeMm?: number; glandularDistortion?: number } = {};

    const updatedCells = activeNotebook.cells.map((cell) => {
      const res = executeNotebookCell(cell, executionContext, counter);
      counter = res.nextExecutionCount;
      combinedParams = { ...combinedParams, ...res.syncedParamsPartial };
      combinedCase = { ...combinedCase, ...res.syncedCasePartial };
      return res.updatedCell;
    });

    setExecutionCounter(counter);
    setNotebooksMap((prev) => ({
      ...prev,
      [activeNotebook.id]: {
        ...activeNotebook,
        cells: updatedCells,
      },
    }));

    if (autoSyncWorkbench) {
      applyWorkbookSync(combinedParams, combinedCase);
    }
  };

  const handleUpdateCellSource = (cellId: string, newSource: string) => {
    setNotebooksMap((prev) => ({
      ...prev,
      [activeNotebook.id]: {
        ...activeNotebook,
        cells: activeNotebook.cells.map((c) =>
          c.id === cellId ? { ...c, source: newSource } : c
        ),
      },
    }));
  };

  const handleToggleCellType = (cellId: string) => {
    setNotebooksMap((prev) => ({
      ...prev,
      [activeNotebook.id]: {
        ...activeNotebook,
        cells: activeNotebook.cells.map((c) =>
          c.id === cellId
            ? {
                ...c,
                cell_type: c.cell_type === 'code' ? 'markdown' : 'code',
                outputs: c.cell_type === 'code' ? [] : c.outputs,
              }
            : c
        ),
      },
    }));
  };

  const handleAddCell = (cellType: 'code' | 'markdown', afterCellId?: string) => {
    const newCell: IpynbCell = {
      id: `cell-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      cell_type: cellType,
      execution_count: null,
      metadata: {},
      source:
        cellType === 'code'
          ? `# Custom ColoXAI Python Cell\nprint(f"Case: {tcga_barcode} | Stage: {predicted_stage} | Risk: {malignancy_risk:.1f}%")\ncoloxai.diagnose()`
          : `### Clinical Analysis Note\nDocument multimodal findings for case \`${patientCase.tcgaBarcode}\` here.`,
      outputs: [],
    };

    if (cellType === 'markdown') {
      setEditingMarkdownIds((prev) => ({ ...prev, [newCell.id]: true }));
    }

    setNotebooksMap((prev) => {
      const currentCells = [...activeNotebook.cells];
      if (!afterCellId) {
        currentCells.push(newCell);
      } else {
        const idx = currentCells.findIndex((c) => c.id === afterCellId);
        if (idx >= 0) {
          currentCells.splice(idx + 1, 0, newCell);
        } else {
          currentCells.push(newCell);
        }
      }
      return {
        ...prev,
        [activeNotebook.id]: {
          ...activeNotebook,
          cells: currentCells,
        },
      };
    });
  };

  const handleMoveCell = (cellId: string, direction: 'up' | 'down') => {
    setNotebooksMap((prev) => {
      const cells = [...activeNotebook.cells];
      const idx = cells.findIndex((c) => c.id === cellId);
      if (idx < 0) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= cells.length) return prev;
      const temp = cells[idx];
      cells[idx] = cells[targetIdx];
      cells[targetIdx] = temp;
      return {
        ...prev,
        [activeNotebook.id]: {
          ...activeNotebook,
          cells,
        },
      };
    });
  };

  const handleDeleteCell = (cellId: string) => {
    if (activeNotebook.cells.length <= 1) return;
    setNotebooksMap((prev) => ({
      ...prev,
      [activeNotebook.id]: {
        ...activeNotebook,
        cells: activeNotebook.cells.filter((c) => c.id !== cellId),
      },
    }));
  };

  const handleClearOutputs = () => {
    setNotebooksMap((prev) => ({
      ...prev,
      [activeNotebook.id]: {
        ...activeNotebook,
        cells: activeNotebook.cells.map((c) => ({
          ...c,
          execution_count: null,
          outputs: [],
        })),
      },
    }));
  };

  const handleResetDefaultNotebooks = () => {
    const fresh = buildDefaultColoXaiNotebooks(
      patientCase,
      params,
      inferenceResult
    );
    setNotebooksMap(fresh);
    setActiveNotebookId('coloxai-multimodal-pipeline');
    setImportError(null);
    setLastSyncBanner('Reset ColoXAI notebooks and synced to current patient case.');
  };

  const importRawNotebookString = (rawText: string, filename: string) => {
    try {
      setImportError(null);
      const parsed = parseIpynbJson(rawText, filename);
      setNotebooksMap((prev) => ({
        ...prev,
        [parsed.id]: parsed,
      }));
      setActiveNotebookId(parsed.id);
      setShowPasteModal(false);
      setLastSyncBanner(
        `Imported "${parsed.filename}" (${parsed.cells.length} cells, nbformat v${parsed.nbformat}.${parsed.nbformat_minor})`
      );
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Failed to parse .ipynb file'
      );
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result ?? '');
      importRawNotebookString(content, file.name);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result ?? '');
      importRawNotebookString(content, file.name);
    };
    reader.readAsText(file);
  };

  const handleDownloadIpynb = () => {
    const jsonString = serializeIpynbJson(activeNotebook);
    const blob = new Blob([jsonString], { type: 'application/x-ipynb+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeNotebook.filename.endsWith('.ipynb')
      ? activeNotebook.filename
      : `${activeNotebook.filename}.ipynb`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadPy = () => {
    const pyString = serializePythonScript(activeNotebook);
    const blob = new Blob([pyString], { type: 'text/x-python' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeNotebook.filename.replace(/\.ipynb$/i, '') + '.py';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyIpynbJson = () => {
    const jsonString = serializeIpynbJson(activeNotebook);
    navigator.clipboard?.writeText(jsonString);
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  const handleAppendSnippet = (cellId: string, snippet: string) => {
    setNotebooksMap((prev) => ({
      ...prev,
      [activeNotebook.id]: {
        ...activeNotebook,
        cells: activeNotebook.cells.map((c) =>
          c.id === cellId
            ? {
                ...c,
                source: c.source.trim()
                  ? `${c.source.trim()}\n${snippet}`
                  : snippet,
              }
            : c
        ),
      },
    }));
  };

  return (
    <div className="flex flex-col gap-6" data-testid="python-notebook-studio">
      {/* Top Header & .ipynb File Dropzone / Import Card */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={handleDropFile}
        className={`bg-white border rounded-lg p-5 transition-colors ${
          isDraggingOver
            ? 'border-blue-600 bg-blue-50/40 ring-2 ring-blue-500/20'
            : 'border-slate-200'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-mono font-semibold bg-slate-900 text-white">
                <Terminal className="w-3.5 h-3.5 text-blue-400" />
                Jupyter .ipynb Lab
              </span>
              <span className="text-xs font-mono text-slate-500">
                Kernel: {activeNotebook.metadata.kernelspec.display_name} · nbformat v
                {activeNotebook.nbformat}.{activeNotebook.nbformat_minor}
              </span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Python &amp; Jupyter Notebook (`.ipynb`) Multimodal Studio
            </h1>
            <p className="text-xs text-slate-600">
              Import your own <code className="font-mono text-slate-800">.ipynb</code> Jupyter
              Notebooks or <code className="font-mono text-slate-800">.py</code> scripts,
              execute cells against the live TCGA-COAD + Kvasir cohort, and synchronize
              hyperparameters directly with the workbench.
            </p>
          </div>

          {/* Primary Import / Upload .ipynb Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".ipynb,.py,.json"
              onChange={handleFileUpload}
              data-testid="ipynb-file-input"
              className="hidden"
              aria-label="Upload Jupyter Notebook .ipynb or .py file"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              data-testid="upload-ipynb-btn"
              className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload .ipynb / .py File
            </button>

            <button
              type="button"
              onClick={() => setShowPasteModal((v) => !v)}
              data-testid="toggle-paste-ipynb-btn"
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileCode className="w-3.5 h-3.5 text-blue-600" />
              {showPasteModal ? 'Close JSON Importer' : 'Paste / Load .ipynb JSON'}
            </button>

            <button
              type="button"
              onClick={handleDownloadIpynb}
              data-testid="export-ipynb-btn"
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-teal-700" />
              Export .ipynb
            </button>

            <button
              type="button"
              onClick={handleDownloadPy}
              data-testid="export-py-btn"
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5 text-slate-600" />
              Export .py
            </button>
          </div>
        </div>

        {/* Optional Raw .ipynb JSON Paste / Sample Loader Drawer */}
        {showPasteModal && (
          <div
            data-testid="paste-ipynb-drawer"
            className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Import Raw Jupyter Notebook (`.ipynb` JSON or Python `# %%` Script)
                </h2>
                <p className="text-xs text-slate-500">
                  Paste the contents of any `.ipynb` file below, or click &ldquo;Import
                  Notebook&rdquo; to load the pre-filled custom experiment notebook.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="paste-ipynb-filename" className="text-xs font-mono text-slate-600">
                  Filename:
                </label>
                <input
                  id="paste-ipynb-filename"
                  type="text"
                  value={pasteFilename}
                  onChange={(e) => setPasteFilename(e.target.value)}
                  className="px-2.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded text-slate-900 w-52"
                />
              </div>
            </div>

            <textarea
              aria-label="Raw .ipynb JSON Content"
              data-testid="paste-ipynb-textarea"
              rows={8}
              value={pasteJsonText}
              onChange={(e) => setPasteJsonText(e.target.value)}
              className="w-full p-3 font-mono text-xs bg-slate-900 text-slate-100 rounded-lg border border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setPasteJsonText(SAMPLE_EXTERNAL_IPYNB_JSON);
                  setPasteFilename('Custom_Experiment.ipynb');
                }}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Reset to Sample External `.ipynb` JSON
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteModal(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-md bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="confirm-import-ipynb"
                  onClick={() => importRawNotebookString(pasteJsonText, pasteFilename)}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                >
                  Import Notebook into Studio
                </button>
              </div>
            </div>
          </div>
        )}

        {importError && (
          <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2 text-xs text-rose-800">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{importError}</span>
          </div>
        )}

        {lastSyncBanner && (
          <div
            data-testid="notebook-sync-banner"
            className="mt-3 px-3.5 py-2 bg-teal-50 border border-teal-200 rounded-lg flex items-center justify-between gap-2 text-xs text-teal-900"
          >
            <div className="flex items-center gap-2 font-mono">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{lastSyncBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setLastSyncBanner(null)}
              className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Notebook Selector Tabs & Live Context Status Bar */}
        <div className="mt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {Object.values(notebooksMap).map((nb) => {
              const isSelected = nb.id === activeNotebook.id;
              return (
                <button
                  key={nb.id}
                  type="button"
                  onClick={() => setActiveNotebookId(nb.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-mono flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <FileCode className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span>{nb.filename}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded ${
                      isSelected
                        ? 'bg-slate-800 text-blue-300'
                        : 'bg-slate-200/70 text-slate-600'
                    }`}
                  >
                    {nb.cells.length} cells
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-600">
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-sans text-xs text-slate-700">
              <input
                type="checkbox"
                checked={autoSyncWorkbench}
                onChange={(e) => setAutoSyncWorkbench(e.target.checked)}
                className="rounded accent-blue-600"
              />
              <span>Live Sync Python Variables to Workbench</span>
            </label>
            <span className="text-slate-300">|</span>
            <span>
              Case: <strong className="text-slate-900">{patientCase.tcgaBarcode}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              Risk:{' '}
              <strong className="text-blue-700">
                {inferenceResult.malignancyRiskScore.toFixed(1)}%
              </strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              FLOPs:{' '}
              <strong className="text-teal-700">
                {complexityProfile.totalGflops.toFixed(2)} GFLOPs
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Notebook Execution & Cell Management Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="run-all-cells-btn"
            onClick={handleRunAllCells}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Run All Cells
          </button>

          <button
            type="button"
            data-testid="add-code-cell-btn"
            onClick={() => handleAddCell('code')}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-blue-600" />
            Code Cell
          </button>

          <button
            type="button"
            data-testid="add-markdown-cell-btn"
            onClick={() => handleAddCell('markdown')}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-teal-700" />
            Markdown Cell
          </button>

          <button
            type="button"
            onClick={handleClearOutputs}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md flex items-center gap-1 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Clear Outputs
          </button>

          <button
            type="button"
            onClick={handleResetDefaultNotebooks}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md flex items-center gap-1 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync Templates with Case
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyIpynbJson}
            className="px-2.5 py-1.5 text-xs font-mono text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {copiedJson ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                Copied .ipynb JSON
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy .ipynb JSON
              </>
            )}
          </button>
        </div>
      </div>

      {/* Interactive Notebook Cells Stream */}
      <div className="flex flex-col gap-4" data-testid="notebook-cells-list">
        {activeNotebook.cells.map((cell, idx) => {
          const isCode = cell.cell_type === 'code';
          const isEditingMd = editingMarkdownIds[cell.id] ?? false;

          return (
            <div
              key={cell.id}
              data-testid={`notebook-cell-${idx}`}
              className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-2xs transition-all"
            >
              {/* Cell Top Bar */}
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`font-mono text-xs font-bold px-2 py-0.5 rounded ${
                      isCode
                        ? 'bg-slate-900 text-blue-300'
                        : 'bg-teal-50 text-teal-800 border border-teal-200'
                    }`}
                  >
                    {isCode
                      ? `In [${cell.execution_count ?? ' '}]`
                      : `Markdown [${idx + 1}]`}
                  </span>

                  <span className="text-[11px] font-mono text-slate-400">
                    id: {cell.id}
                  </span>

                  {isCode && (
                    <div className="hidden md:flex items-center gap-1 ml-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                        Quick Insert:
                      </span>
                      {(
                        [
                          ['model.summary()', 'model.summary()'],
                          ['coloxai.diagnose()', 'coloxai.diagnose()'],
                          ['DeepSHAP', 'coloxai.plot_shap()'],
                          ['ROC Curve', 'coloxai.plot_roc()'],
                          ['8×8 Attention', 'coloxai.plot_attention()'],
                        ] as [string, string][]
                      ).map(([label, snippet]) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => handleAppendSnippet(cell.id, snippet)}
                          className="px-1.5 py-0.5 text-[10px] font-mono bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 rounded transition-colors cursor-pointer"
                        >
                          +{label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cell Action Controls */}
                <div className="flex items-center gap-1.5">
                  {isCode ? (
                    <button
                      type="button"
                      data-testid={`run-cell-btn-${idx}`}
                      onClick={() => handleRunCell(cell.id)}
                      className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      Run Cell
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingMarkdownIds((prev) => ({
                          ...prev,
                          [cell.id]: !isEditingMd,
                        }))
                      }
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                    >
                      {isEditingMd ? 'Render Markdown' : 'Edit Markdown'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleToggleCellType(cell.id)}
                    aria-label={`Switch cell ${idx + 1} to ${
                      isCode ? 'Markdown' : 'Code'
                    }`}
                    className="px-2 py-1 text-[11px] font-mono text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded flex items-center gap-1 cursor-pointer"
                  >
                    {isCode ? (
                      <>
                        <FileText className="w-3 h-3" />
                        To MD
                      </>
                    ) : (
                      <>
                        <Code2 className="w-3 h-3" />
                        To Code
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMoveCell(cell.id, 'up')}
                    disabled={idx === 0}
                    aria-label={`Move cell ${idx + 1} up`}
                    className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 bg-white border border-slate-200 rounded cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMoveCell(cell.id, 'down')}
                    disabled={idx === activeNotebook.cells.length - 1}
                    aria-label={`Move cell ${idx + 1} down`}
                    className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 bg-white border border-slate-200 rounded cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteCell(cell.id)}
                    disabled={activeNotebook.cells.length <= 1}
                    aria-label={`Delete cell ${idx + 1}`}
                    className="p-1 text-slate-500 hover:text-rose-600 disabled:opacity-30 bg-white border border-slate-200 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Cell Editor or Rendered Markdown */}
              <div className="p-4">
                {isCode ? (
                  <div className="relative">
                    <textarea
                      aria-label={`Python code editor for cell ${idx + 1}`}
                      data-testid={`cell-editor-${idx}`}
                      rows={Math.max(3, Math.min(16, cell.source.split('\n').length))}
                      value={cell.source}
                      onChange={(e) =>
                        handleUpdateCellSource(cell.id, e.target.value)
                      }
                      onKeyDown={(e) => {
                        if (e.shiftKey && e.key === 'Enter') {
                          e.preventDefault();
                          handleRunCell(cell.id);
                        }
                      }}
                      className="w-full p-3.5 font-mono text-xs leading-relaxed bg-slate-950 text-slate-100 rounded-lg border border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <span className="absolute bottom-2.5 right-3 text-[10px] font-mono text-slate-400 pointer-events-none">
                      Shift+Enter to run
                    </span>
                  </div>
                ) : isEditingMd ? (
                  <textarea
                    aria-label={`Markdown editor for cell ${idx + 1}`}
                    rows={Math.max(3, cell.source.split('\n').length)}
                    value={cell.source}
                    onChange={(e) =>
                      handleUpdateCellSource(cell.id, e.target.value)
                    }
                    className="w-full p-3 font-mono text-xs bg-slate-50 text-slate-900 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                ) : (
                  <div
                    onDoubleClick={() =>
                      setEditingMarkdownIds((prev) => ({
                        ...prev,
                        [cell.id]: true,
                      }))
                    }
                    className="prose prose-slate max-w-none text-xs text-slate-700 space-y-1.5"
                  >
                    {cell.source.split('\n').map((line, lIdx) => {
                      if (line.startsWith('# ')) {
                        return (
                          <h2
                            key={lIdx}
                            className="text-base font-bold text-slate-900 tracking-tight"
                          >
                            {renderInlineMarkdown(line.slice(2))}
                          </h2>
                        );
                      }
                      if (line.startsWith('## ') || line.startsWith('### ')) {
                        return (
                          <h3
                            key={lIdx}
                            className="text-sm font-semibold text-slate-800"
                          >
                            {renderInlineMarkdown(line.replace(/^#+\s*/, ''))}
                          </h3>
                        );
                      }
                      if (line.startsWith('- ')) {
                        return (
                          <div key={lIdx} className="pl-3 flex items-start gap-1.5">
                            <span className="text-blue-600 font-bold">•</span>
                            <span>{renderInlineMarkdown(line.slice(2))}</span>
                          </div>
                        );
                      }
                      return (
                        <p key={lIdx} className="leading-relaxed">
                          {renderInlineMarkdown(line)}
                        </p>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Cell Outputs Area */}
              {isCode && cell.outputs.length > 0 && (
                <div
                  data-testid={`cell-outputs-${idx}`}
                  className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50/60 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                    <span>Out [{cell.execution_count ?? idx + 1}]:</span>
                    <span>{cell.outputs.length} output artifact(s)</span>
                  </div>

                  {cell.outputs.map((out, outIdx) => (
                    <NotebookOutputRenderer key={outIdx} output={out} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Quick-Add Bar & Live Variable Cheat Sheet */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
          <div className="text-xs text-slate-600">
            <strong className="font-semibold text-slate-900">
              Live Python Kernel Variables:
            </strong>{' '}
            <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              tcga_barcode
            </code>
            ,{' '}
            <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              malignancy_risk
            </code>
            ,{' '}
            <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              pairing_regime
            </code>
            ,{' '}
            <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              learning_rate
            </code>
            ,{' '}
            <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              fusion_temperature
            </code>
            ,{' '}
            <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              polyp_size_mm
            </code>
            ,{' '}
            <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              glandular_distortion
            </code>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleAddCell('code')}
            className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Append Code Cell
          </button>
        </div>
      </div>
    </div>
  );
};

const NotebookOutputRenderer: React.FC<{ output: IpynbCellOutput }> = ({
  output,
}) => {
  if (output.output_type === 'error') {
    return (
      <div className="p-3 bg-rose-50 border border-rose-200 rounded-md font-mono text-xs text-rose-900 whitespace-pre-wrap">
        <div className="font-bold text-rose-700 mb-1">
          {output.ename}: {output.evalue}
        </div>
        {(output.traceback ?? []).join('\n')}
      </div>
    );
  }

  if (output.output_type === 'stream') {
    return (
      <pre className="p-3 bg-slate-900 text-emerald-300 font-mono text-xs rounded-md overflow-x-auto leading-relaxed">
        {(output.text ?? []).join('')}
      </pre>
    );
  }

  const tableData: IpynbTableData | undefined =
    output.data?.['application/vnd.coloxai.table+json'];
  const plotData: IpynbPlotData | undefined =
    output.data?.['application/vnd.coloxai.plot+json'];
  const pngBase64: string | undefined = output.data?.['image/png'];
  const plainText: string[] | undefined = output.data?.['text/plain'];

  return (
    <div className="flex flex-col gap-3">
      {tableData && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-800">
            {tableData.title}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  {tableData.headers.map((h, i) => (
                    <th key={i} className="py-2 px-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tableData.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/80">
                    {row.map((val, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-1.5 px-3 tabular-nums ${
                          cIdx === 0
                            ? 'font-semibold text-slate-900'
                            : 'text-slate-700'
                        }`}
                      >
                        {val}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {plotData && <InlineNotebookPlot plot={plotData} />}

      {pngBase64 && (
        <div className="p-3 bg-white border border-slate-200 rounded-md flex flex-col items-start gap-1.5">
          <span className="text-[11px] font-mono text-slate-500">
            Embedded .ipynb Display Data (image/png):
          </span>
          <img
            src={`data:image/png;base64,${pngBase64}`}
            alt="Notebook output figure"
            className="max-h-80 rounded border border-slate-200"
          />
        </div>
      )}

      {!tableData && !plotData && !pngBase64 && plainText && (
        <pre className="p-3 bg-white border border-slate-200 text-slate-800 font-mono text-xs rounded-md overflow-x-auto">
          {plainText.join('')}
        </pre>
      )}
    </div>
  );
};

const InlineNotebookPlot: React.FC<{ plot: IpynbPlotData }> = ({ plot }) => {
  if (plot.plotType === 'shap_waterfall' && plot.bars) {
    return (
      <div className="p-4 bg-white border border-slate-200 rounded-md flex flex-col gap-3">
        <div>
          <h4 className="text-xs font-bold text-slate-900">{plot.title}</h4>
          <p className="text-[11px] font-mono text-slate-500">{plot.subtitle}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          {plot.bars.map((b) => {
            const widthPct = Math.min(100, Math.max(6, Math.abs(b.value) * 260));
            return (
              <div
                key={b.label}
                className="grid grid-cols-12 items-center gap-2 text-xs font-mono"
              >
                <span className="col-span-2 font-semibold text-slate-900">
                  {b.label}
                </span>
                <span className="col-span-2 text-[11px] text-slate-500 tabular-nums">
                  {b.secondary}
                </span>
                <div className="col-span-6 h-2.5 bg-slate-100 rounded overflow-hidden flex items-center">
                  <div
                    className={`h-full rounded ${
                      b.positive ? 'bg-rose-600' : 'bg-emerald-600'
                    }`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
                <span
                  className={`col-span-2 text-right font-semibold tabular-nums ${
                    b.positive ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {b.value >= 0 ? `+${b.value.toFixed(3)}` : b.value.toFixed(3)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (plot.plotType === 'roc_curve' && plot.points) {
    const svgW = 520;
    const svgH = 200;
    const padL = 40;
    const padR = 20;
    const padT = 16;
    const padB = 28;
    const innerW = svgW - padL - padR;
    const innerH = svgH - padT - padB;

    const toCoord = (x: number, y: number) => {
      const cx = padL + x * innerW;
      const cy = padT + (1 - y) * innerH;
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    };

    const trimodalPolyline = plot.points
      .map((p) => toCoord(p.x, p.y))
      .join(' ');
    const histoPolyline = plot.points
      .map((p) => toCoord(p.x, p.secondaryY ?? p.y * 0.9))
      .join(' ');

    return (
      <div className="p-4 bg-white border border-slate-200 rounded-md flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-slate-900">{plot.title}</h4>
            <p className="text-[11px] font-mono text-slate-500">
              {plot.subtitle}
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            <span className="text-blue-600 font-semibold">
              ━ Trimodal Fusion (WSI + Endo + Omics)
            </span>
            <span className="text-teal-700">╌ WSI Only Baseline</span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full max-w-xl h-48 border border-slate-100 rounded bg-slate-50/40"
        >
          <line
            x1={padL}
            y1={padT + innerH}
            x2={padL + innerW}
            y2={padT}
            stroke="#CBD5E1"
            strokeDasharray="4 4"
          />
          <polyline
            fill="none"
            stroke="#0F766E"
            strokeWidth="2"
            strokeDasharray="4 3"
            points={histoPolyline}
          />
          <polyline
            fill="none"
            stroke="#2563EB"
            strokeWidth="2.5"
            points={trimodalPolyline}
          />
          <text
            x={padL + innerW / 2}
            y={svgH - 6}
            textAnchor="middle"
            className="text-[10px] fill-slate-500 font-mono"
          >
            False Positive Rate (1 - Specificity)
          </text>
        </svg>
      </div>
    );
  }

  if (plot.plotType === 'attention_heatmap' && plot.grid) {
    return (
      <div className="p-4 bg-white border border-slate-200 rounded-md flex flex-col gap-2.5">
        <div>
          <h4 className="text-xs font-bold text-slate-900">{plot.title}</h4>
          <p className="text-[11px] font-mono text-slate-500">{plot.subtitle}</p>
        </div>
        <div className="grid grid-cols-8 gap-1 max-w-md">
          {plot.grid.flatMap((row, rIdx) =>
            row.map((val, cIdx) => {
              const pct = Math.round(val * 100);
              const bg =
                val >= 0.75
                  ? 'bg-rose-600 text-white'
                  : val >= 0.5
                  ? 'bg-amber-500 text-white'
                  : val >= 0.25
                  ? 'bg-blue-100 text-blue-900'
                  : 'bg-slate-100 text-slate-600';
              return (
                <div
                  key={`${rIdx}-${cIdx}`}
                  className={`py-1.5 text-center rounded text-[10px] font-mono tabular-nums ${bg}`}
                >
                  {pct}%
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  return null;
};

function renderInlineMarkdown(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

