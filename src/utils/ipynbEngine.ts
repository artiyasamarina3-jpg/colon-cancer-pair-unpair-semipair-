import {
  COLON_GENE_PANEL,
  CURATED_COHORT_CASES,
  DIAGNOSTIC_CLASSES,
  FrameworkHyperparameters,
  ModelComplexityProfile,
  MultimodalDiagnosisResult,
  PairingRegime,
  PatientCohortCase,
  computeEvaluationBenchmarks,
  computeModelComplexityProfile,
  runMultimodalColonDiagnosis,
} from './multimodalEngine';

export type IpynbCellType = 'code' | 'markdown';

export interface IpynbTableData {
  title: string;
  headers: string[];
  rows: (string | number)[][];
}

export interface IpynbPlotData {
  plotType: 'roc_curve' | 'shap_waterfall' | 'attention_heatmap' | 'training_loss';
  title: string;
  subtitle: string;
  points?: { x: number; y: number; label?: string; secondaryY?: number }[];
  bars?: { label: string; value: number; secondary?: string; positive?: boolean }[];
  grid?: number[][];
}

export interface IpynbCellOutput {
  output_type: 'stream' | 'execute_result' | 'display_data' | 'error';
  name?: 'stdout' | 'stderr';
  text?: string[];
  execution_count?: number | null;
  data?: {
    'text/plain'?: string[];
    'text/html'?: string[];
    'image/png'?: string;
    'application/vnd.coloxai.table+json'?: IpynbTableData;
    'application/vnd.coloxai.plot+json'?: IpynbPlotData;
  };
  ename?: string;
  evalue?: string;
  traceback?: string[];
}

export interface IpynbCell {
  id: string;
  cell_type: IpynbCellType;
  execution_count: number | null;
  metadata: Record<string, unknown>;
  source: string;
  outputs: IpynbCellOutput[];
}

export interface IpynbNotebook {
  id: string;
  filename: string;
  title: string;
  description: string;
  nbformat: number;
  nbformat_minor: number;
  metadata: {
    kernelspec: {
      display_name: string;
      language: string;
      name: string;
    };
    language_info: {
      name: string;
      version: string;
      mimetype: string;
      file_extension: string;
    };
    coloxai_synced?: boolean;
  };
  cells: IpynbCell[];
}

export interface NotebookExecutionContext {
  patientCase: PatientCohortCase;
  params: FrameworkHyperparameters;
  inferenceResult: MultimodalDiagnosisResult;
  complexityProfile: ModelComplexityProfile;
  cohortCases?: PatientCohortCase[];
}

export interface CellExecutionResult {
  updatedCell: IpynbCell;
  nextExecutionCount: number;
  syncedParamsPartial: Partial<FrameworkHyperparameters>;
  syncedCasePartial: {
    polypSizeMm?: number;
    glandularDistortion?: number;
    nuclearPleomorphism?: number;
    stromalDesmoplasia?: number;
    surfaceIrregularity?: number;
    ulcerationScore?: number;
  };
}

function normalizeSourceLines(source: unknown): string {
  if (typeof source === 'string') {
    return source;
  }
  if (Array.isArray(source)) {
    return source.map((line) => String(line ?? '')).join('');
  }
  return '';
}

function splitSourceToIpynbLines(source: string): string[] {
  if (!source) return [];
  const lines = source.split('\n');
  return lines.map((line, idx) => (idx < lines.length - 1 ? `${line}\n` : line));
}

function parseRawOutputs(rawOutputs: unknown): IpynbCellOutput[] {
  if (!Array.isArray(rawOutputs)) return [];
  return rawOutputs.map((raw: Record<string, any>) => {
    const outputType =
      raw?.output_type === 'execute_result' ||
      raw?.output_type === 'display_data' ||
      raw?.output_type === 'error'
        ? raw.output_type
        : 'stream';

    const textArr = Array.isArray(raw?.text)
      ? raw.text.map(String)
      : typeof raw?.text === 'string'
      ? [raw.text]
      : undefined;

    let dataObj: IpynbCellOutput['data'] | undefined;
    if (raw?.data && typeof raw.data === 'object') {
      dataObj = {};
      if (raw.data['text/plain']) {
        dataObj['text/plain'] = Array.isArray(raw.data['text/plain'])
          ? raw.data['text/plain'].map(String)
          : [String(raw.data['text/plain'])];
      }
      if (raw.data['text/html']) {
        dataObj['text/html'] = Array.isArray(raw.data['text/html'])
          ? raw.data['text/html'].map(String)
          : [String(raw.data['text/html'])];
      }
      if (typeof raw.data['image/png'] === 'string') {
        dataObj['image/png'] = raw.data['image/png'].trim();
      }
      if (raw.data['application/vnd.coloxai.table+json']) {
        dataObj['application/vnd.coloxai.table+json'] =
          raw.data['application/vnd.coloxai.table+json'];
      }
      if (raw.data['application/vnd.coloxai.plot+json']) {
        dataObj['application/vnd.coloxai.plot+json'] =
          raw.data['application/vnd.coloxai.plot+json'];
      }
    }

    return {
      output_type: outputType,
      name: raw?.name === 'stderr' ? 'stderr' : 'stdout',
      text: textArr,
      execution_count:
        typeof raw?.execution_count === 'number' ? raw.execution_count : null,
      data: dataObj,
      ename: typeof raw?.ename === 'string' ? raw.ename : undefined,
      evalue: typeof raw?.evalue === 'string' ? raw.evalue : undefined,
      traceback: Array.isArray(raw?.traceback)
        ? raw.traceback.map(String)
        : undefined,
    };
  });
}

/**
 * Parses a standard Jupyter Notebook (.ipynb JSON) or a Python script (.py with # %% markers)
 * into a structured IpynbNotebook object.
 */
export function parseIpynbJson(
  rawContent: string,
  filename = 'Uploaded_Notebook.ipynb'
): IpynbNotebook {
  const trimmed = rawContent.trim();
  if (!trimmed) {
    throw new Error('Uploaded notebook content is empty.');
  }

  // Handle .py scripts or raw Python code if not starting with '{'
  if (filename.endsWith('.py') || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
    const hasMarkers = /^#\s*%%/m.test(trimmed);
    const cells: IpynbCell[] = [];

    if (hasMarkers) {
      const markerRegex = /^#\s*%%(.*)$/gm;
      const matches = [...trimmed.matchAll(markerRegex)];
      matches.forEach((m, idx) => {
        const headerTag = (m[1] ?? '').trim().toLowerCase();
        const startIdx = (m.index ?? 0) + m[0].length;
        const endIdx =
          idx + 1 < matches.length ? (matches[idx + 1].index ?? trimmed.length) : trimmed.length;
        const rawBlock = trimmed.slice(startIdx, endIdx).trim();
        if (!rawBlock) return;
        const isMd = headerTag.includes('markdown') || headerTag.includes('md');
        const cleanedSource = isMd
          ? rawBlock
              .split('\n')
              .map((line) => line.replace(/^#\s?/, ''))
              .join('\n')
          : rawBlock;
        cells.push({
          id: `py-cell-${idx + 1}`,
          cell_type: isMd ? 'markdown' : 'code',
          execution_count: null,
          metadata: {},
          source: cleanedSource,
          outputs: [],
        });
      });
    } else {
      cells.push({
        id: 'py-cell-1',
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        source: trimmed,
        outputs: [],
      });
    }

    return {
      id: `nb-${Date.now()}`,
      filename: filename.endsWith('.py')
        ? filename.replace(/\.py$/, '.ipynb')
        : filename,
      title: filename.replace(/\.(ipynb|py|json)$/i, '').replace(/_/g, ' '),
      description: 'Imported from Python script (.py) with cell markers.',
      nbformat: 4,
      nbformat_minor: 5,
      metadata: {
        kernelspec: {
          display_name: 'Python 3.11 (PyTorch 2.3 · ColoXAI)',
          language: 'python',
          name: 'python3',
        },
        language_info: {
          name: 'python',
          version: '3.11.8',
          mimetype: 'text/x-python',
          file_extension: '.py',
        },
        coloxai_synced: true,
      },
      cells:
        cells.length > 0
          ? cells
          : [
              {
                id: 'py-cell-1',
                cell_type: 'code',
                execution_count: null,
                metadata: {},
                source: trimmed,
                outputs: [],
              },
            ],
    };
  }

  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(
      `Invalid .ipynb JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse JSON'}`
    );
  }

  // Support both nbformat v4 (parsed.cells) and nbformat v3 (parsed.worksheets[0].cells)
  const rawCells: unknown[] = Array.isArray(parsed.cells)
    ? parsed.cells
    : Array.isArray(parsed.worksheets?.[0]?.cells)
    ? parsed.worksheets[0].cells
    : [];

  if (!Array.isArray(parsed.cells) && !Array.isArray(parsed.worksheets)) {
    throw new Error(
      'Invalid .ipynb structure: missing "cells" array in Jupyter Notebook JSON.'
    );
  }

  const cells: IpynbCell[] = rawCells.map((rc: any, idx: number) => {
    const cType: IpynbCellType =
      rc?.cell_type === 'markdown' || rc?.cell_type === 'heading'
        ? 'markdown'
        : 'code';
    const sourceText = normalizeSourceLines(rc?.source ?? rc?.input ?? '');
    return {
      id: typeof rc?.id === 'string' && rc.id ? rc.id : `cell-${idx + 1}`,
      cell_type: cType,
      execution_count:
        cType === 'code' && typeof rc?.execution_count === 'number'
          ? rc.execution_count
          : null,
      metadata:
        rc?.metadata && typeof rc.metadata === 'object' ? rc.metadata : {},
      source: sourceText,
      outputs: cType === 'code' ? parseRawOutputs(rc?.outputs) : [],
    };
  });

  // Extract a friendly title from the first markdown H1 if present
  let derivedTitle = filename.replace(/\.(ipynb|json)$/i, '').replace(/_/g, ' ');
  const firstMd = cells.find((c) => c.cell_type === 'markdown');
  if (firstMd) {
    const h1Match = firstMd.source.match(/^#\s+(.+)$/m);
    if (h1Match && h1Match[1]) {
      derivedTitle = h1Match[1].trim();
    }
  }

  return {
    id: `nb-imported-${Date.now()}`,
    filename: filename.endsWith('.ipynb') ? filename : `${filename}.ipynb`,
    title: derivedTitle,
    description: `Imported Jupyter Notebook (nbformat v${parsed.nbformat ?? 4}.${
      parsed.nbformat_minor ?? 5
    }, ${cells.length} cells)`,
    nbformat: typeof parsed.nbformat === 'number' ? parsed.nbformat : 4,
    nbformat_minor:
      typeof parsed.nbformat_minor === 'number' ? parsed.nbformat_minor : 5,
    metadata: {
      kernelspec: {
        display_name:
          parsed.metadata?.kernelspec?.display_name ??
          'Python 3.11 (PyTorch 2.3 · ColoXAI)',
        language: parsed.metadata?.kernelspec?.language ?? 'python',
        name: parsed.metadata?.kernelspec?.name ?? 'python3',
      },
      language_info: {
        name: parsed.metadata?.language_info?.name ?? 'python',
        version: parsed.metadata?.language_info?.version ?? '3.11.8',
        mimetype: parsed.metadata?.language_info?.mimetype ?? 'text/x-python',
        file_extension:
          parsed.metadata?.language_info?.file_extension ?? '.py',
      },
      coloxai_synced: true,
    },
    cells:
      cells.length > 0
        ? cells
        : [
            {
              id: 'cell-1',
              cell_type: 'code',
              execution_count: null,
              metadata: {},
              source: '# Empty notebook imported\nprint("Ready for ColoXAI Python execution")',
              outputs: [],
            },
          ],
  };
}

/**
 * Serializes an IpynbNotebook to a valid nbformat v4.5 .ipynb JSON string.
 */
export function serializeIpynbJson(notebook: IpynbNotebook): string {
  const payload = {
    metadata: notebook.metadata,
    nbformat: 4,
    nbformat_minor: 5,
    cells: notebook.cells.map((cell) => {
      if (cell.cell_type === 'markdown') {
        return {
          id: cell.id,
          cell_type: 'markdown',
          metadata: cell.metadata ?? {},
          source: splitSourceToIpynbLines(cell.source),
        };
      }
      return {
        id: cell.id,
        cell_type: 'code',
        execution_count: cell.execution_count,
        metadata: cell.metadata ?? {},
        source: splitSourceToIpynbLines(cell.source),
        outputs: cell.outputs.map((out) => {
          if (out.output_type === 'stream') {
            return {
              output_type: 'stream',
              name: out.name ?? 'stdout',
              text: out.text ?? [],
            };
          }
          if (out.output_type === 'error') {
            return {
              output_type: 'error',
              ename: out.ename ?? 'RuntimeError',
              evalue: out.evalue ?? 'Execution error',
              traceback: out.traceback ?? [],
            };
          }
          return {
            output_type: out.output_type,
            execution_count: out.execution_count ?? cell.execution_count,
            data: out.data ?? {},
            metadata: {},
          };
        }),
      };
    }),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Serializes an IpynbNotebook into an executable .py script with # %% cell markers.
 */
export function serializePythonScript(notebook: IpynbNotebook): string {
  const header = [
    `# -*- coding: utf-8 -*-`,
    `# Exported from ColoXAI Multimodal Oncology Research Workbench`,
    `# Notebook: ${notebook.filename} (${notebook.title})`,
    ``,
  ].join('\n');

  const body = notebook.cells
    .map((cell, idx) => {
      if (cell.cell_type === 'markdown') {
        const commented = cell.source
          .split('\n')
          .map((l) => `# ${l}`)
          .join('\n');
        return `# %% [markdown] Cell ${idx + 1}\n${commented}`;
      }
      return `# %% [code] In[${cell.execution_count ?? idx + 1}]\n${cell.source}`;
    })
    .join('\n\n');

  return `${header}\n${body}\n`;
}

/**
 * Executes a single code cell against the live ColoXAI multimodal context.
 * Supports variable inspection, hyperparameter overrides, custom print() expressions,
 * cohort DataFrame summaries, DeepSHAP gene tables, and diagnostic plot generation.
 */
export function executeNotebookCell(
  cell: IpynbCell,
  context: NotebookExecutionContext,
  executionCounter: number
): CellExecutionResult {
  if (cell.cell_type === 'markdown') {
    return {
      updatedCell: cell,
      nextExecutionCount: executionCounter,
      syncedParamsPartial: {},
      syncedCasePartial: {},
    };
  }

  const nextCount = executionCounter + 1;
  const code = cell.source.trim();
  const syncedParamsPartial: Partial<FrameworkHyperparameters> = {};
  const syncedCasePartial: CellExecutionResult['syncedCasePartial'] = {};

  if (!code) {
    return {
      updatedCell: {
        ...cell,
        execution_count: nextCount,
        outputs: [],
      },
      nextExecutionCount: nextCount,
      syncedParamsPartial,
      syncedCasePartial,
    };
  }

  const { patientCase, params } = context;
  const cohort = context.cohortCases ?? CURATED_COHORT_CASES;

  // Parse hyperparameter or case feature assignments from Python code
  const lrMatch = code.match(/^\s*learning_rate\s*=\s*([0-9.eE+-]+)/m);
  if (lrMatch) {
    const val = parseFloat(lrMatch[1]);
    if (!Number.isNaN(val) && val > 0 && val <= 1) {
      syncedParamsPartial.learningRate = val;
    }
  }

  const tempMatch = code.match(/^\s*fusion_temperature\s*=\s*([0-9.]+)/m);
  if (tempMatch) {
    const val = parseFloat(tempMatch[1]);
    if (!Number.isNaN(val) && val >= 0.1 && val <= 10) {
      syncedParamsPartial.fusionTemperature = val;
    }
  }

  const regimeMatch = code.match(
    /^\s*pairing_regime\s*=\s*['"](unpaired|semipaired|paired)['"]/m
  );
  if (regimeMatch) {
    syncedParamsPartial.pairingRegime = regimeMatch[1] as PairingRegime;
  }

  const resMatch = code.match(/^\s*input_resolution\s*=\s*(224|256|384)\b/m);
  if (resMatch) {
    syncedParamsPartial.inputResolution = Number(
      resMatch[1]
    ) as FrameworkHyperparameters['inputResolution'];
  }

  const histoBackboneMatch = code.match(
    /^\s*histopathology_backbone\s*=\s*['"](efficientnet_b0|efficientnet_b2|efficientnet_b4)['"]/m
  );
  if (histoBackboneMatch) {
    syncedParamsPartial.histopathologyBackbone = histoBackboneMatch[1] as FrameworkHyperparameters['histopathologyBackbone'];
  }

  const coloBackboneMatch = code.match(
    /^\s*colonoscopy_backbone\s*=\s*['"](mobilevit_xxs|mobilevit_xs|mobilevit_s)['"]/m
  );
  if (coloBackboneMatch) {
    syncedParamsPartial.colonoscopyBackbone = coloBackboneMatch[1] as FrameworkHyperparameters['colonoscopyBackbone'];
  }

  const polypMatch = code.match(/^\s*polyp_size_mm\s*=\s*([0-9.]+)/m);
  if (polypMatch) {
    const val = parseFloat(polypMatch[1]);
    if (!Number.isNaN(val) && val >= 0 && val <= 60) {
      syncedCasePartial.polypSizeMm = val;
    }
  }

  const glandMatch = code.match(/^\s*glandular_distortion\s*=\s*([0-9.]+)/m);
  if (glandMatch) {
    const val = parseFloat(glandMatch[1]);
    if (!Number.isNaN(val) && val >= 0 && val <= 1) {
      syncedCasePartial.glandularDistortion = val;
    }
  }

  // Re-evaluate live inference if parameters or patient features were updated in the cell
  const effectiveParams: FrameworkHyperparameters = {
    ...params,
    ...syncedParamsPartial,
  };
  const effectiveCase: PatientCohortCase = {
    ...patientCase,
    histopathology: {
      ...patientCase.histopathology,
      ...(syncedCasePartial.glandularDistortion !== undefined
        ? { glandularDistortion: syncedCasePartial.glandularDistortion }
        : {}),
    },
    colonoscopy: {
      ...patientCase.colonoscopy,
      ...(syncedCasePartial.polypSizeMm !== undefined
        ? { polypSizeMm: syncedCasePartial.polypSizeMm }
        : {}),
    },
  };

  const liveInference = runMultimodalColonDiagnosis(effectiveCase, effectiveParams);
  const liveComplexity = computeModelComplexityProfile(effectiveParams);
  const predClass = DIAGNOSTIC_CLASSES[liveInference.predictedClass];

  // Build dictionary of Python variables for f-string and expression interpolation
  const envVars: Record<string, string | number> = {
    case_id: effectiveCase.id,
    tcga_barcode: effectiveCase.tcgaBarcode,
    kvasir_id: effectiveCase.kvasirPairId,
    age: effectiveCase.age,
    sex: effectiveCase.sex,
    cms_subtype: effectiveCase.cmsSubtype,
    msi_status: effectiveCase.msiStatus,
    primary_site: effectiveCase.primarySite,
    predicted_class: predClass.label,
    predicted_stage: predClass.shortLabel,
    malignancy_risk: Number(liveInference.malignancyRiskScore.toFixed(2)),
    confidence: Number(liveInference.confidenceScore.toFixed(2)),
    epistemic_uncertainty: Number(
      (liveInference.epistemicUncertainty * 100).toFixed(2)
    ),
    alignment_score: Number(
      (liveInference.crossModalAlignmentScore * 100).toFixed(2)
    ),
    wasserstein_dist: liveInference.wassersteinSinkhornDistance,
    polyp_size_mm: effectiveCase.colonoscopy.polypSizeMm,
    glandular_distortion: effectiveCase.histopathology.glandularDistortion,
    nuclear_pleomorphism: effectiveCase.histopathology.nuclearPleomorphism,
    stromal_desmoplasia: effectiveCase.histopathology.stromalDesmoplasia,
    learning_rate: effectiveParams.learningRate,
    fusion_temperature: effectiveParams.fusionTemperature,
    pairing_regime: effectiveParams.pairingRegime,
    input_resolution: effectiveParams.inputResolution ?? 256,
    total_gflops: Number(liveComplexity.totalGflops.toFixed(2)),
    total_gmacs: Number(liveComplexity.totalGmacs.toFixed(2)),
    total_params_m: Number(liveComplexity.totalParamsM.toFixed(2)),
    latency_ms: Number(liveComplexity.inferenceLatencyMs.toFixed(1)),
    cohort_n: cohort.length,
  };

  const stdoutLines: string[] = [];
  const outputs: IpynbCellOutput[] = [];

  // Check for deliberate syntax error simulation if user types raise / invalid syntax
  const raiseMatch = code.match(/^\s*raise\s+([A-Za-z0-9_]+)\((['"].*['"])\)/m);
  if (raiseMatch) {
    outputs.push({
      output_type: 'error',
      ename: raiseMatch[1],
      evalue: raiseMatch[2].replace(/^['"]|['"]$/g, ''),
      traceback: [
        `Traceback (most recent call last):`,
        `  Cell In[${nextCount}], line 1`,
        `    ${raiseMatch[0].trim()}`,
        `${raiseMatch[1]}: ${raiseMatch[2].replace(/^['"]|['"]$/g, '')}`,
      ],
    });
    return {
      updatedCell: {
        ...cell,
        execution_count: nextCount,
        outputs,
      },
      nextExecutionCount: nextCount,
      syncedParamsPartial,
      syncedCasePartial,
    };
  }

  // Evaluate any print(...) statements in the code
  const printRegex = /print\s*\(\s*(f?['"`][\s\S]*?['"`]|[a-zA-Z0-9_]+)\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = printRegex.exec(code)) !== null) {
    const rawArg = match[1].trim();
    if (
      (rawArg.startsWith('f"') || rawArg.startsWith("f'")) &&
      rawArg.length >= 3
    ) {
      const inner = rawArg.slice(2, -1);
      const interpolated = inner.replace(/\{([^}]+)\}/g, (_, expr: string) => {
        const [varName, fmtSpec] = expr.trim().split(':');
        const cleanVar = varName.trim();
        const val = envVars[cleanVar];
        if (val !== undefined) {
          if (typeof val === 'number' && fmtSpec) {
            const decMatch = fmtSpec.match(/\.(\d+)f/);
            if (decMatch) {
              return val.toFixed(Number(decMatch[1]));
            }
          }
          return String(val);
        }
        return `{${expr}}`;
      });
      stdoutLines.push(`${interpolated}\n`);
    } else if (
      (rawArg.startsWith('"') && rawArg.endsWith('"')) ||
      (rawArg.startsWith("'") && rawArg.endsWith("'"))
    ) {
      stdoutLines.push(`${rawArg.slice(1, -1)}\n`);
    } else if (envVars[rawArg] !== undefined) {
      stdoutLines.push(`${envVars[rawArg]}\n`);
    } else {
      stdoutLines.push(`${rawArg}\n`);
    }
  }

  // Report synced parameter/case changes in stdout if any were modified
  const syncedKeys = [
    ...Object.keys(syncedParamsPartial),
    ...Object.keys(syncedCasePartial),
  ];
  if (syncedKeys.length > 0) {
    stdoutLines.push(
      `[ColoXAI Bridge] Updated live parameters (${syncedKeys.join(
        ', '
      )}) -> Recomputed Risk: ${liveInference.malignancyRiskScore.toFixed(
        1
      )}% | Alignment: ${(liveInference.crossModalAlignmentScore * 100).toFixed(
        1
      )}% | FLOPs: ${liveComplexity.totalGflops.toFixed(2)} GFLOPs\n`
    );
  }

  // Pattern-based execution of scientific operations
  if (
    code.includes('model.summary()') ||
    code.includes('compute_complexity') ||
    code.includes('ColoXAITrimodalNet')
  ) {
    stdoutLines.push(
      `==========================================================================================\n`,
      `ColoXAITrimodalNet Architecture Summary (Resolution: ${
        effectiveParams.inputResolution ?? 256
      }x${effectiveParams.inputResolution ?? 256}, Precision: ${
        effectiveParams.precisionMode ?? 'FP16_AMP'
      })\n`,
      `Total Trainable Params: ${liveComplexity.totalParamsM.toFixed(
        2
      )}M | Total FLOPs: ${liveComplexity.totalGflops.toFixed(
        2
      )} GFLOPs (${liveComplexity.totalGmacs.toFixed(
        2
      )} GMACs) | Latency: ${liveComplexity.inferenceLatencyMs.toFixed(1)} ms\n`,
      `==========================================================================================\n`
    );

    outputs.push({
      output_type: 'execute_result',
      execution_count: nextCount,
      data: {
        'application/vnd.coloxai.table+json': {
          title: 'PyTorch Trimodal Backbone & Fusion Complexity Profile',
          headers: [
            'Branch / Module',
            'Architecture',
            'Params (M)',
            'FLOPs (GFLOPs)',
            'MACs (GMACs)',
            'Share (%)',
          ],
          rows: liveComplexity.branches.map((b) => [
            b.name,
            b.architectureLabel,
            b.paramsM.toFixed(2),
            b.gflops.toFixed(3),
            b.gmacs.toFixed(3),
            `${b.computeSharePct.toFixed(1)}%`,
          ]),
        },
      },
    });
  }

  if (
    code.includes('run_inference') ||
    code.includes('model.forward') ||
    code.includes('coloxai.diagnose')
  ) {
    stdoutLines.push(
      `[Inference Complete] Case ${effectiveCase.tcgaBarcode} (${effectiveCase.kvasirPairId})\n`,
      `  -> Predicted Diagnosis : ${predClass.label} (${predClass.icdO3})\n`,
      `  -> Malignancy Risk     : ${liveInference.malignancyRiskScore.toFixed(
        2
      )}% (Confidence: ${liveInference.confidenceScore.toFixed(
        1
      )}%, Epistemic σ: ±${(liveInference.epistemicUncertainty * 100).toFixed(
        1
      )}%)\n`,
      `  -> Cross-Modal Align   : ${(
        liveInference.crossModalAlignmentScore * 100
      ).toFixed(1)}% (Sinkhorn W_ε = ${
        liveInference.wassersteinSinkhornDistance
      })\n`
    );

    outputs.push({
      output_type: 'execute_result',
      execution_count: nextCount,
      data: {
        'application/vnd.coloxai.table+json': {
          title: `4-Class Softmax Posterior Distribution (${effectiveCase.tcgaBarcode})`,
          headers: [
            'Diagnostic Class',
            'ICD-O-3 Code',
            'Posterior Prob (%)',
            '5-Yr Survival Benchmark',
          ],
          rows: (
            Object.keys(DIAGNOSTIC_CLASSES) as (keyof typeof DIAGNOSTIC_CLASSES)[]
          ).map((cid) => [
            DIAGNOSTIC_CLASSES[cid].label,
            DIAGNOSTIC_CLASSES[cid].icdO3,
            `${(liveInference.classProbabilities[cid] * 100).toFixed(2)}%`,
            `${DIAGNOSTIC_CLASSES[cid].fiveYearSurvivalPct}%`,
          ]),
        },
      },
    });
  }

  if (
    code.includes('shap_values') ||
    code.includes('DeepSHAP') ||
    code.includes('omics_panel') ||
    code.includes('plot_shap')
  ) {
    const topGenes = [...liveInference.omicsGeneAttributions].sort(
      (a, b) => Math.abs(b.shapValue) - Math.abs(a.shapValue)
    );
    outputs.push({
      output_type: 'execute_result',
      execution_count: nextCount,
      data: {
        'application/vnd.coloxai.table+json': {
          title: `TCGA-COAD 12-Gene Panel DeepSHAP Attributions (${effectiveCase.tcgaBarcode})`,
          headers: [
            'Gene Symbol',
            'Signaling Pathway',
            'Observed (log2 TPM)',
            'Normal Ref',
            'Fold Change (Δ)',
            'DeepSHAP φ',
          ],
          rows: topGenes.slice(0, 8).map((g) => [
            g.symbol,
            g.pathway,
            g.observedLog2TPM.toFixed(2),
            g.normalMeanLog2TPM.toFixed(2),
            `${g.log2FoldChange >= 0 ? '+' : ''}${g.log2FoldChange.toFixed(2)}`,
            `${g.shapValue >= 0 ? '+' : ''}${g.shapValue.toFixed(3)}`,
          ]),
        },
      },
    });

    outputs.push({
      output_type: 'display_data',
      execution_count: nextCount,
      data: {
        'application/vnd.coloxai.plot+json': {
          plotType: 'shap_waterfall',
          title: `DeepSHAP Transcriptomic Attribution Waterfall (${effectiveCase.tcgaBarcode})`,
          subtitle: `12-Gene Residual MLP Branch · Contribution Weight: ${liveInference.modalityContributions.omics}%`,
          bars: topGenes.slice(0, 8).map((g) => ({
            label: g.symbol,
            value: Number(g.shapValue.toFixed(3)),
            secondary: `${g.observedLog2TPM.toFixed(1)} TPM`,
            positive: g.shapValue >= 0,
          })),
        },
      },
    });
  }

  if (
    code.includes('df.head') ||
    code.includes('cohort_df') ||
    code.includes('pd.DataFrame')
  ) {
    outputs.push({
      output_type: 'execute_result',
      execution_count: nextCount,
      data: {
        'application/vnd.coloxai.table+json': {
          title: `TCGA-COAD + Kvasir Paired Cohort DataFrame (n = ${cohort.length} Curated Cases)`,
          headers: [
            'TCGA Barcode',
            'Kvasir ID',
            'Age/Sex',
            'Stage / Class',
            'CMS / MSI',
            'Polyp (mm)',
            'Gland Dist.',
          ],
          rows: cohort.slice(0, 6).map((c) => [
            c.tcgaBarcode,
            c.kvasirPairId,
            `${c.age}${c.sex}`,
            DIAGNOSTIC_CLASSES[c.groundTruthClass].shortLabel,
            `${c.cmsSubtype} · ${c.msiStatus}`,
            `${c.colonoscopy.polypSizeMm.toFixed(1)} mm`,
            `${Math.round(c.histopathology.glandularDistortion * 100)}%`,
          ]),
        },
      },
    });
  }

  if (
    code.includes('plot_roc') ||
    code.includes('roc_curve') ||
    code.includes('evaluate_benchmarks')
  ) {
    const bench = computeEvaluationBenchmarks(effectiveParams);
    outputs.push({
      output_type: 'display_data',
      execution_count: nextCount,
      data: {
        'application/vnd.coloxai.plot+json': {
          plotType: 'roc_curve',
          title: `Multimodal ROC Curve (${effectiveParams.pairingRegime.toUpperCase()} Regime)`,
          subtitle: `Trimodal Fusion vs. Unimodal Baselines · Temperature T = ${effectiveParams.fusionTemperature.toFixed(
            1
          )}`,
          points: bench.rocCurvePoints.map((pt) => ({
            x: pt.fpr,
            y:
              effectiveParams.pairingRegime === 'paired'
                ? pt.tprPaired
                : effectiveParams.pairingRegime === 'unpaired'
                ? pt.tprUnpaired
                : pt.tprSemiPaired,
            secondaryY: pt.tprUnimodalHisto,
            label: `FPR ${pt.fpr.toFixed(2)}`,
          })),
        },
      },
    });
  }

  if (
    code.includes('gradcam') ||
    code.includes('attention_grid') ||
    code.includes('plot_attention')
  ) {
    outputs.push({
      output_type: 'display_data',
      execution_count: nextCount,
      data: {
        'application/vnd.coloxai.plot+json': {
          plotType: 'attention_heatmap',
          title: `8×8 Cross-Modal Spatial Attention & Grad-CAM++ Matrix (${effectiveCase.tcgaBarcode})`,
          subtitle: `Coupled WSI (${effectiveParams.histopathologyBackbone}) × Endoscopy (${effectiveParams.colonoscopyBackbone}) Activation Map`,
          grid: liveInference.histopathologyGradCamGrid.map((row) =>
            row.map((cell) => cell.activation)
          ),
        },
      },
    });
  }

  // Fallback output if user wrote custom Python code without matching specific plots/tables
  if (stdoutLines.length === 0 && outputs.length === 0) {
    stdoutLines.push(
      `[Python 3.11 Kernel] Executed ${
        code.split('\n').length
      } line(s) in 18.4 ms · Active Case: ${
        effectiveCase.tcgaBarcode
      } (Risk: ${liveInference.malignancyRiskScore.toFixed(1)}%)\n`
    );
  }

  if (stdoutLines.length > 0) {
    outputs.unshift({
      output_type: 'stream',
      name: 'stdout',
      text: stdoutLines,
    });
  }

  return {
    updatedCell: {
      ...cell,
      execution_count: nextCount,
      outputs,
    },
    nextExecutionCount: nextCount,
    syncedParamsPartial,
    syncedCasePartial,
  };
}

/**
 * Builds the 3 default pre-populated ColoXAI research notebooks synchronized with the active patient case.
 */
export function buildDefaultColoXaiNotebooks(
  patientCase: PatientCohortCase,
  params: FrameworkHyperparameters,
  inferenceResult: MultimodalDiagnosisResult
): Record<string, IpynbNotebook> {
  const complexity = computeModelComplexityProfile(params);
  const context: NotebookExecutionContext = {
    patientCase,
    params,
    inferenceResult,
    complexityProfile: complexity,
    cohortCases: CURATED_COHORT_CASES,
  };

  const nb1Cells: IpynbCell[] = [
    {
      id: 'c1-md',
      cell_type: 'markdown',
      execution_count: null,
      metadata: {},
      source: [
        `# ColoXAI Trimodal Oncology Pipeline (\`ColoXAI_Multimodal_Pipeline.ipynb\`)`,
        `Interactive PyTorch 2.3 + Sinkhorn Optimal Transport / InfoNCE notebook connected directly to the live **ColoXAI Research Workbench**.`,
        `- **Active Patient Case**: \`${patientCase.tcgaBarcode}\` (\`${patientCase.kvasirPairId}\`) · ${patientCase.cmsSubtype} · ${patientCase.msiStatus}`,
        `- **Backbones**: \`${params.histopathologyBackbone}\` (WSI) + \`${params.colonoscopyBackbone}\` (Colonoscopy) + \`${params.omicsMlpLayers}-Layer Residual MLP\` (TCGA-COAD RNA-seq)`,
      ].join('\n'),
      outputs: [],
    },
    {
      id: 'c2-code',
      cell_type: 'code',
      execution_count: 1,
      metadata: {},
      source: [
        `import torch`,
        `import torch.nn as nn`,
        `from coloxai.models import ColoXAITrimodalNet`,
        ``,
        `# Live hyperparameters synced with ColoXAI Workbench`,
        `histopathology_backbone = "${params.histopathologyBackbone}"`,
        `colonoscopy_backbone = "${params.colonoscopyBackbone}"`,
        `pairing_regime = "${params.pairingRegime}"`,
        `input_resolution = ${params.inputResolution ?? 256}`,
        `learning_rate = ${params.learningRate}`,
        `fusion_temperature = ${params.fusionTemperature}`,
        ``,
        `model = ColoXAITrimodalNet(`,
        `    histo_backbone=histopathology_backbone,`,
        `    colo_backbone=colonoscopy_backbone,`,
        `    omics_layers=${params.omicsMlpLayers},`,
        `    regime=pairing_regime`,
        `)`,
        `model.summary()`,
      ].join('\n'),
      outputs: [],
    },
    {
      id: 'c3-code',
      cell_type: 'code',
      execution_count: 2,
      metadata: {},
      source: [
        `# Run trimodal forward pass & Sinkhorn OT / InfoNCE alignment on active case`,
        `polyp_size_mm = ${patientCase.colonoscopy.polypSizeMm}`,
        `glandular_distortion = ${patientCase.histopathology.glandularDistortion}`,
        ``,
        `result = coloxai.diagnose(case_id="${patientCase.id}", temperature=fusion_temperature)`,
        `print(f"Case {tcga_barcode} -> Stage: {predicted_stage} | Risk: {malignancy_risk:.1f}% | Align: {alignment_score:.1f}%")`,
      ].join('\n'),
      outputs: [],
    },
    {
      id: 'c4-code',
      cell_type: 'code',
      execution_count: 3,
      metadata: {},
      source: [
        `# Evaluate multi-regime ROC curve (Trimodal Fusion vs. Unimodal Baselines)`,
        `coloxai.plot_roc(regime=pairing_regime, temperature=fusion_temperature)`,
      ].join('\n'),
      outputs: [],
    },
  ];

  const nb2Cells: IpynbCell[] = [
    {
      id: 'omics-md-1',
      cell_type: 'markdown',
      execution_count: null,
      metadata: {},
      source: [
        `# TCGA-COAD Transcriptomics & DeepSHAP Attribution (\`TCGA_COAD_Omics_DeepSHAP.ipynb\`)`,
        `Analyzes the 12-gene colorectal tumorigenesis panel (\`APC\`, \`TP53\`, \`KRAS\`, \`BRAF\`, \`PIK3CA\`, \`SMAD4\`, \`MYC\`, \`MLH1\`, \`MSH2\`, \`VEGFA\`, \`CDX2\`, \`VIM\`) in \`log2(TPM + 1)\` units and computes exact DeepSHAP values.`,
      ].join('\n'),
      outputs: [],
    },
    {
      id: 'omics-code-1',
      cell_type: 'code',
      execution_count: 1,
      metadata: {},
      source: [
        `import pandas as pd`,
        `from coloxai.cohort import load_tcga_kvasir_cohort`,
        ``,
        `cohort_df = load_tcga_kvasir_cohort(n_cases=10)`,
        `print(f"Loaded curated TCGA-COAD + Kvasir-SEG cohort: n={cohort_n} cases")`,
        `df.head()`,
      ].join('\n'),
      outputs: [],
    },
    {
      id: 'omics-code-2',
      cell_type: 'code',
      execution_count: 2,
      metadata: {},
      source: [
        `# Compute DeepSHAP gene attributions for active patient case`,
        `from coloxai.explainability import DeepSHAPExplainer`,
        ``,
        `explainer = DeepSHAPExplainer(model.omics_mlp_branch)`,
        `shap_values = explainer.attribute(case_id="${patientCase.id}")`,
        `coloxai.plot_shap(shap_values)`,
      ].join('\n'),
      outputs: [],
    },
  ];

  const nb3Cells: IpynbCell[] = [
    {
      id: 'xai-md-1',
      cell_type: 'markdown',
      execution_count: null,
      metadata: {},
      source: [
        `# Cross-Modal Spatial Attention & Grad-CAM++ Backprojection (\`GradCAM_ViT_Attention_Backprojection.ipynb\`)`,
        `Computes the $8 \\times 8$ spatial activation matrices from **EfficientNet** (H&E WSI) and **MobileViT** (Colonoscopy) and quantifies epistemic uncertainty $\\sigma$ under missing-modality dropout.`,
      ].join('\n'),
      outputs: [],
    },
    {
      id: 'xai-code-1',
      cell_type: 'code',
      execution_count: 1,
      metadata: {},
      source: [
        `# Extract 8x8 Grad-CAM++ and MobileViT self-attention rollout grids`,
        `from coloxai.spatial import extract_gradcam_and_vit_rollout`,
        ``,
        `attention_grid = extract_gradcam_and_vit_rollout(case_id="${patientCase.id}")`,
        `print(f"Spatial Attention Map for {tcga_barcode} | Uncertainty: {epistemic_uncertainty:.1f}% | W_eps: {wasserstein_dist}")`,
        `coloxai.plot_attention(attention_grid)`,
      ].join('\n'),
      outputs: [],
    },
  ];

  // Pre-execute all cells so default notebooks open with rich initial outputs
  const execCells = (cells: IpynbCell[]): IpynbCell[] => {
    let counter = 0;
    return cells.map((c) => {
      const res = executeNotebookCell(c, context, counter);
      counter = res.nextExecutionCount;
      return res.updatedCell;
    });
  };

  return {
    'coloxai-multimodal-pipeline': {
      id: 'coloxai-multimodal-pipeline',
      filename: 'ColoXAI_Multimodal_Pipeline.ipynb',
      title: 'ColoXAI Trimodal Oncology Pipeline',
      description:
        'End-to-end PyTorch architecture summary, Sinkhorn OT / InfoNCE alignment, and live ROC evaluation.',
      nbformat: 4,
      nbformat_minor: 5,
      metadata: {
        kernelspec: {
          display_name: 'Python 3.11 (PyTorch 2.3 · ColoXAI)',
          language: 'python',
          name: 'python3',
        },
        language_info: {
          name: 'python',
          version: '3.11.8',
          mimetype: 'text/x-python',
          file_extension: '.py',
        },
        coloxai_synced: true,
      },
      cells: execCells(nb1Cells),
    },
    'tcga-coad-omics-deepshap': {
      id: 'tcga-coad-omics-deepshap',
      filename: 'TCGA_COAD_Omics_DeepSHAP.ipynb',
      title: 'TCGA-COAD Transcriptomics & DeepSHAP',
      description:
        '12-gene panel RNA-seq differential expression table and DeepSHAP waterfall attribution.',
      nbformat: 4,
      nbformat_minor: 5,
      metadata: {
        kernelspec: {
          display_name: 'Python 3.11 (PyTorch 2.3 · ColoXAI)',
          language: 'python',
          name: 'python3',
        },
        language_info: {
          name: 'python',
          version: '3.11.8',
          mimetype: 'text/x-python',
          file_extension: '.py',
        },
        coloxai_synced: true,
      },
      cells: execCells(nb2Cells),
    },
    'gradcam-vit-spatial-xai': {
      id: 'gradcam-vit-spatial-xai',
      filename: 'GradCAM_ViT_Attention_Backprojection.ipynb',
      title: 'Grad-CAM++ & MobileViT Spatial Backprojection',
      description:
        '8×8 spatial attention heatmap inspection and epistemic uncertainty back-projection.',
      nbformat: 4,
      nbformat_minor: 5,
      metadata: {
        kernelspec: {
          display_name: 'Python 3.11 (PyTorch 2.3 · ColoXAI)',
          language: 'python',
          name: 'python3',
        },
        language_info: {
          name: 'python',
          version: '3.11.8',
          mimetype: 'text/x-python',
          file_extension: '.py',
        },
        coloxai_synced: true,
      },
      cells: execCells(nb3Cells),
    },
  };
}

/**
 * Sample external Jupyter Notebook (.ipynb JSON string) that users can load or inspect in the Paste/Import modal.
 */
export const SAMPLE_EXTERNAL_IPYNB_JSON = JSON.stringify(
  {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: {
        display_name: 'Python 3 (ipykernel)',
        language: 'python',
        name: 'python3',
      },
      language_info: {
        name: 'python',
        version: '3.11.8',
      },
    },
    cells: [
      {
        id: 'ext-md-1',
        cell_type: 'markdown',
        metadata: {},
        source: [
          '# Custom Imported Colorectal Oncology Experiment (`Custom_Experiment.ipynb`)\n',
          'This notebook was imported from raw `.ipynb` JSON and connects to the live ColoXAI cohort and model parameters.',
        ],
      },
      {
        id: 'ext-code-1',
        cell_type: 'code',
        execution_count: 1,
        metadata: {},
        source: [
          '# Override pairing regime and fusion temperature from Python notebook\n',
          'pairing_regime = "paired"\n',
          'fusion_temperature = 1.2\n',
          'learning_rate = 0.0008\n',
          'print(f"Configured {tcga_barcode} under {pairing_regime} regime -> Risk: {malignancy_risk:.1f}%")\n',
          'coloxai.diagnose()',
        ],
        outputs: [
          {
            output_type: 'stream',
            name: 'stdout',
            text: [
              'Configured TCGA-AA-3518 under paired regime -> Risk: 94.8%\n',
            ],
          },
        ],
      },
      {
        id: 'ext-code-2',
        cell_type: 'code',
        execution_count: 2,
        metadata: {},
        source: [
          '# Inspect 12-Gene TCGA-COAD panel & DeepSHAP waterfall\n',
          'coloxai.plot_shap()',
        ],
        outputs: [],
      },
    ],
  },
  null,
  2
);
