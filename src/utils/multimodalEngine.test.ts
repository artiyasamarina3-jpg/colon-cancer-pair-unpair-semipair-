import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURATED_COHORT_CASES,
  DEFAULT_HYPERPARAMETERS,
  COLON_GENE_PANEL,
  runMultimodalColonDiagnosis,
  runTrainingSimulation,
  computeEvaluationBenchmarks,
  computeColonoscopy3DMensuration,
  computeModelComplexityProfile,
  computeCrossModalSpatialBridge,
  computeDiseaseProgressionTrajectory,
  computeAgeStratifiedProgressionCorrelation,
  computeTcgaHistoricalTrajectoryDrift,
  computeGeneMorphologyCorrelationMatrix,
  computeCohortAgeDistribution,
  computePatientClinicalRadarProfile,
  POLYP_MORPHOLOGY_FEATURES,
} from './multimodalEngine';
import {
  parseIpynbJson,
  serializeIpynbJson,
  serializePythonScript,
  executeNotebookCell,
  buildDefaultColoXaiNotebooks,
  SAMPLE_EXTERNAL_IPYNB_JSON,
} from './ipynbEngine';

test('Multimodal inference classifies Stage III-IV COAD and Normal Mucosa accurately across regimes', () => {
  const advancedCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-aa-3518')!;
  const normalCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-d5-6540-norm')!;

  const resAdvanced = runMultimodalColonDiagnosis(advancedCase, DEFAULT_HYPERPARAMETERS);
  assert.equal(resAdvanced.predictedClass, 'stage_iii_iv_coad');
  assert.ok(resAdvanced.malignancyRiskScore > 75, 'Advanced COAD should have high malignancy risk score');
  assert.equal(resAdvanced.histopathologyGradCamGrid.length, 8);
  assert.equal(resAdvanced.colonoscopyAttentionGrid.length, 8);
  assert.equal(resAdvanced.omicsGeneAttributions.length, COLON_GENE_PANEL.length);

  const resNormal = runMultimodalColonDiagnosis(normalCase, DEFAULT_HYPERPARAMETERS);
  assert.equal(resNormal.predictedClass, 'normal_mucosa');
  assert.ok(resNormal.malignancyRiskScore < 25, 'Normal mucosa should have low malignancy risk score');
});

test('Semi-paired and Unpaired missing-modality imputation increases epistemic uncertainty while preserving prediction', () => {
  const stage12Case = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-a6-2671')!;

  const fullAvailResult = runMultimodalColonDiagnosis(stage12Case, DEFAULT_HYPERPARAMETERS, {
    histopathology: true,
    colonoscopy: true,
    omics: true,
  });

  const missingColoResult = runMultimodalColonDiagnosis(stage12Case, DEFAULT_HYPERPARAMETERS, {
    histopathology: true,
    colonoscopy: false,
    omics: true,
  });

  assert.equal(missingColoResult.modalityImputedFlags.colonoscopy, true);
  assert.equal(missingColoResult.modalityImputedFlags.histopathology, false);
  assert.ok(
    missingColoResult.epistemicUncertainty > fullAvailResult.epistemicUncertainty,
    'Missing modality should increase epistemic uncertainty'
  );
  const probSum = Object.values(missingColoResult.classProbabilities).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(probSum - 1.0) < 0.01, 'Class probabilities must sum to 1.0');
});

test('Training simulation reduces loss and improves validation AUROC across epochs', () => {
  const epochs = 20;
  const history = runTrainingSimulation({
    ...DEFAULT_HYPERPARAMETERS,
    epochs,
    pairingRegime: 'semipaired',
  });

  assert.equal(history.length, epochs);
  assert.ok(
    history[epochs - 1].totalLoss < history[0].totalLoss,
    'Final epoch total loss must be lower than initial epoch loss'
  );
  assert.ok(
    history[epochs - 1].valAuroc > history[0].valAuroc,
    'Final epoch validation AUROC must be higher than initial epoch AUROC'
  );
});

test('Evaluation benchmark generator produces valid ablation table, 4x4 confusion matrix, and monotonic ROC points', () => {
  const benchmarks = computeEvaluationBenchmarks(DEFAULT_HYPERPARAMETERS);
  assert.equal(benchmarks.ablationTable.length, 6);
  assert.equal(benchmarks.confusionMatrix.length, 4);
  assert.equal(benchmarks.confusionMatrix[0].length, 4);
  assert.ok(benchmarks.rocCurvePoints.length >= 10);
  assert.equal(benchmarks.rocCurvePoints[0].fpr, 0);
  assert.equal(benchmarks.rocCurvePoints[benchmarks.rocCurvePoints.length - 1].fpr, 1);
});

test('3D Colonoscopy volumetric mensuration computes accurate LxWxH dimensions, volume, and invasion depth', () => {
  const advancedCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-aa-3518')!;
  const adenomaCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-kvasir-adenoma-0142')!;
  const normalCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-d5-6540-norm')!;

  const mAdv = computeColonoscopy3DMensuration(advancedCase.colonoscopy);
  assert.equal(mAdv.lengthMm, 34.0);
  assert.ok(mAdv.widthMm > 20 && mAdv.widthMm <= 34.0);
  assert.ok(mAdv.heightMm > 8);
  assert.ok(mAdv.volumeMm3 > 2000, '34mm invasive tumor should exceed 2000 mm3 volume');
  assert.ok(mAdv.estimatedSubmucosalInvasionUm >= 2000);
  assert.equal(mAdv.kikuchiHaggittLevel, 'T2–T4 (Muscularis Propria / Transmural)');

  const mAdenoma = computeColonoscopy3DMensuration(adenomaCase.colonoscopy);
  assert.equal(mAdenoma.lengthMm, 12.0);
  assert.ok(mAdenoma.volumeMm3 > 100 && mAdenoma.volumeMm3 < mAdv.volumeMm3);

  const mNorm = computeColonoscopy3DMensuration(normalCase.colonoscopy);
  assert.equal(mNorm.lengthMm, 0.0);
  assert.equal(mNorm.volumeMm3, 0.0);
  assert.equal(mNorm.kikuchiHaggittLevel, 'Normal (Intact Mucosa)');
});

test('Model complexity profiler calculates accurate FLOPs, MACs, Params (M), VRAM, and Latency', () => {
  const baseProfile = computeModelComplexityProfile(DEFAULT_HYPERPARAMETERS);
  assert.ok(baseProfile.totalParamsM > 20, 'B4 + MobileViT-S + MLP + Fusion should exceed 20M params');
  assert.ok(baseProfile.totalGflops > 5.0, 'Total GFLOPs at 256x256 should exceed 5 GFLOPs');
  assert.equal(baseProfile.branches.length, 4);

  const highResFp32 = computeModelComplexityProfile({
    ...DEFAULT_HYPERPARAMETERS,
    inputResolution: 384,
    precisionMode: 'FP32',
  });
  assert.ok(
    highResFp32.totalGflops > baseProfile.totalGflops,
    '384x384 input resolution must require more GFLOPs than 256x256'
  );
  assert.ok(
    highResFp32.checkpointSizeMb > baseProfile.checkpointSizeMb,
    'FP32 checkpoint must be larger in MB than FP16_AMP'
  );
});

test('Cross-modal spatial bridge maps cross-attention and epistemic uncertainty onto 8x8 WSI and Endoscopy grids', () => {
  const patientCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-a6-2671')!;
  const infMissing = runMultimodalColonDiagnosis(patientCase, DEFAULT_HYPERPARAMETERS, {
    histopathology: true,
    colonoscopy: false,
    omics: true,
  });

  const bridge = computeCrossModalSpatialBridge(
    patientCase,
    infMissing,
    DEFAULT_HYPERPARAMETERS,
    { modality: 'histopathology', row: 3, col: 3 }
  );

  assert.equal(bridge.histoSpatialGrid.length, 8);
  assert.equal(bridge.coloSpatialGrid.length, 8);
  assert.equal(bridge.topCouplingLinks.length, 6);
  assert.equal(bridge.isHighUncertaintyRegime, true);
  assert.ok(
    bridge.histoSpatialGrid[3][3].uncertaintyWeightedAttention > 0,
    'Center ROI should have positive uncertainty-weighted cross-modal attention'
  );
});

test('Longitudinal disease progression simulates 6-stage tumorigenesis cascade and endoscopic intervention response', () => {
  assert.equal(CURATED_COHORT_CASES.length, 10, 'Cohort should contain 10 distinct clinical cases');

  const naturalTraj = computeDiseaseProgressionTrajectory(
    'canonical_cin_vogelstein',
    'natural_history',
    DEFAULT_HYPERPARAMETERS
  );
  assert.equal(naturalTraj.timepoints.length, 6);
  assert.equal(naturalTraj.timepoints[0].stageCode, 'T0');
  assert.equal(naturalTraj.timepoints[5].stageCode, 'T5');
  assert.ok(
    naturalTraj.timepoints[5].malignancyRiskPct > naturalTraj.timepoints[0].malignancyRiskPct,
    'Natural history T5 malignancy risk must exceed T0 baseline'
  );
  assert.ok(
    naturalTraj.timepoints[5].volumeMm3 > naturalTraj.timepoints[2].volumeMm3,
    'Natural history T5 3D volume must exceed T2 adenoma volume'
  );

  const emrTraj = computeDiseaseProgressionTrajectory(
    'canonical_cin_vogelstein',
    'emr_polypectomy_t2',
    DEFAULT_HYPERPARAMETERS
  );
  assert.equal(emrTraj.timepoints[3].interventionApplied, true);
  assert.ok(
    emrTraj.timepoints[5].fiveYearRfsPct > naturalTraj.timepoints[5].fiveYearRfsPct,
    'EMR polypectomy at T2 must significantly improve 5-year survival at T5'
  );
  assert.ok(emrTraj.netFiveYearSurvivalGainPct > 30);
});

test('Age-stratified progression correlation computes T0-T5 marker and clinical risk curves across age groups', () => {
  const eoResult = computeAgeStratifiedProgressionCorrelation(
    'canonical_cin_vogelstein',
    'natural_history',
    44,
    'composite_progression_index',
    DEFAULT_HYPERPARAMETERS
  );
  assert.equal(eoResult.assignedAgeGroupId, 'early_onset_under_50');
  assert.equal(eoResult.stagePoints.length, 6);
  assert.equal(eoResult.cohortAgeScatter.length, 10);
  assert.ok(
    eoResult.stagePoints[5].patientChronologicalAge > eoResult.stagePoints[0].patientChronologicalAge,
    'Chronological age must advance from T0 to T5'
  );

  const elderlyResult = computeAgeStratifiedProgressionCorrelation(
    'canonical_cin_vogelstein',
    'natural_history',
    78,
    'composite_progression_index',
    DEFAULT_HYPERPARAMETERS
  );
  assert.equal(elderlyResult.assignedAgeGroupId, 'elderly_75_plus');
  assert.ok(
    elderlyResult.stagePoints[2].risk75PlusPct > elderlyResult.stagePoints[2].risk50To64Pct,
    'Elderly >=75 cohort must exhibit higher T2 adenoma clinical risk than 50-64 screening cohort'
  );
  assert.ok(
    elderlyResult.stagePoints[5].patientMarkerScore > elderlyResult.stagePoints[0].patientMarkerScore,
    'Longitudinal marker progression score must increase from T0 to T5'
  );
});

test('TCGA historical diagnosis scatter overlay quantifies clinical drift against predicted case trajectory', () => {
  const selectedCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-aa-3518')!;
  const driftNatural = computeTcgaHistoricalTrajectoryDrift(
    selectedCase,
    'canonical_cin_vogelstein',
    'natural_history',
    selectedCase.age,
    'composite_progression_index',
    DEFAULT_HYPERPARAMETERS
  );

  assert.equal(driftNatural.stageOverlayRows.length, 6);
  assert.ok(
    driftNatural.historicalScatterPoints.length >= 18,
    'Should include multi-stage historical TCGA diagnosis points plus selected case records'
  );
  assert.ok(
    driftNatural.stageOverlayRows[5].selectedCaseHistoricalRiskPct !== null,
    'Selected Stage III-IV case must have an anchor historical diagnosis point at T5'
  );

  const driftEmr = computeTcgaHistoricalTrajectoryDrift(
    selectedCase,
    'canonical_cin_vogelstein',
    'emr_polypectomy_t2',
    selectedCase.age,
    'composite_progression_index',
    DEFAULT_HYPERPARAMETERS
  );
  assert.ok(
    driftEmr.meanAbsoluteRiskDriftPct > driftNatural.meanAbsoluteRiskDriftPct,
    'Post-intervention trajectory should diverge strongly from untreated historical TCGA cancer diagnoses'
  );
});

test('12-Gene panel vs. physical polyp morphology correlation matrix computes valid Pearson r, Spearman rho, R2, and FDR q-values across T0-T5', () => {
  const matrix = computeGeneMorphologyCorrelationMatrix(
    'canonical_cin_vogelstein',
    'natural_history',
    DEFAULT_HYPERPARAMETERS
  );

  assert.equal(matrix.geneRows.length, 12, 'Must include all 12 TCGA-COAD genes');
  assert.equal(matrix.features.length, POLYP_MORPHOLOGY_FEATURES.length, 'Must include all 8 polyp morphology features');
  assert.equal(matrix.allCells.length, 12 * 8, 'Must compute 96 gene-morphology correlation cells');

  for (const cell of matrix.allCells) {
    assert.ok(cell.pearsonR >= -1 && cell.pearsonR <= 1, `Invalid Pearson r for ${cell.geneSymbol} vs ${cell.featureId}`);
    assert.ok(cell.spearmanRho >= -1 && cell.spearmanRho <= 1, `Invalid Spearman rho for ${cell.geneSymbol} vs ${cell.featureId}`);
    assert.ok(cell.rSquared >= 0 && cell.rSquared <= 1, `Invalid R^2 for ${cell.geneSymbol} vs ${cell.featureId}`);
    assert.ok(cell.pValue >= 0 && cell.pValue <= 1, `Invalid p-value for ${cell.geneSymbol} vs ${cell.featureId}`);
    assert.ok(cell.fdrQValue >= 0 && cell.fdrQValue <= 1, `Invalid FDR q-value for ${cell.geneSymbol} vs ${cell.featureId}`);
    assert.equal(cell.stagePoints.length, 6, 'Each cell must contain 6 stage points (T0-T5)');
  }

  // Verify biologically grounded directional signs:
  // Oncogenes/EMT drivers (KRAS, MYC, VEGFA, VIM) must correlate positively with polypSizeMm and stromalDesmoplasia
  const krasRow = matrix.geneRows.find((r) => r.gene.symbol === 'KRAS')!;
  const vimRow = matrix.geneRows.find((r) => r.gene.symbol === 'VIM')!;
  assert.ok(krasRow.cells.polypSizeMm.pearsonR > 0.85, 'KRAS must strongly positively correlate with polyp diameter');
  assert.ok(vimRow.cells.stromalDesmoplasia.pearsonR > 0.85, 'VIM must strongly positively correlate with stromal desmoplasia');

  // Tumor suppressors / differentiation markers (APC, TP53, SMAD4, CDX2) must correlate negatively with polypSizeMm and glandularDistortion
  const apcRow = matrix.geneRows.find((r) => r.gene.symbol === 'APC')!;
  const tp53Row = matrix.geneRows.find((r) => r.gene.symbol === 'TP53')!;
  const cdx2Row = matrix.geneRows.find((r) => r.gene.symbol === 'CDX2')!;
  assert.ok(apcRow.cells.polypSizeMm.pearsonR < -0.75, 'APC loss must inversely correlate with polyp diameter');
  assert.ok(tp53Row.cells.submucosalInvasionUm.pearsonR < -0.8, 'TP53 inactivation must inversely correlate with submucosal invasion depth');
  assert.ok(cdx2Row.cells.glandularDistortion.pearsonR < -0.85, 'CDX2 loss must inversely correlate with glandular distortion');

  // Verify pathway sensitivity: serrated MSI-H pathway should show strong negative correlation for MLH1
  const serratedMatrix = computeGeneMorphologyCorrelationMatrix(
    'serrated_msih_hypermutated',
    'natural_history',
    DEFAULT_HYPERPARAMETERS
  );
  const mlh1Serrated = serratedMatrix.geneRows.find((r) => r.gene.symbol === 'MLH1')!;
  assert.ok(
    mlh1Serrated.cells.polypSizeMm.pearsonR < -0.8,
    'MLH1 epigenetic silencing in serrated pathway must strongly inversely correlate with polyp growth'
  );
});

test('Dynamic TCGA cohort age distribution histogram computes accurate bins, cohort stats, and patient age context across stratifications', () => {
  const case68 = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-aa-3518')!; // age 68, Stage III-IV, CMS4, MSS
  const fullDist = computeCohortAgeDistribution(case68, 'full_tcga_coad', 'all');

  assert.equal(fullDist.totalCohortN, 520, 'Full TCGA-COAD reference cohort should total 520 cases');
  assert.equal(fullDist.bins.length, 10, 'Histogram should have 10 age brackets from 30-39 to 80+');
  assert.equal(fullDist.patientAge, 68);
  assert.equal(fullDist.patientBinLabel, '65–69');

  const activePatientBins = fullDist.bins.filter((b) => b.isPatientBin);
  assert.equal(activePatientBins.length, 1, 'Exactly one age bin must be marked as the active patient bin');
  assert.equal(activePatientBins[0].binLabel, '65–69');

  const sumCounts = fullDist.bins.reduce((acc, b) => acc + b.selectedCohortCount, 0);
  assert.equal(sumCounts, fullDist.totalCohortN, 'Sum of bin counts must equal totalCohortN');

  // Verify stage-matched vs CMS-matched vs early-onset override reactivity
  const normalCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-az-4315-norm2')!; // age 51, Normal Control
  const normalStageDist = computeCohortAgeDistribution(normalCase, 'stage_matched', 'paired');
  assert.equal(normalStageDist.patientBinLabel, '50–54');
  assert.ok(
    normalStageDist.cohortMeanAge < fullDist.cohortMeanAge,
    'Normal screening control subcohort should have a younger mean age than full TCGA-COAD cancer cohort'
  );

  // Verify early-onset (<50 yrs) custom age override
  const earlyOnsetSim = computeCohortAgeDistribution(case68, 'cms_matched', 'all', 42);
  assert.equal(earlyOnsetSim.patientAge, 42);
  assert.equal(earlyOnsetSim.patientBinLabel, '40–44');
  assert.equal(earlyOnsetSim.patientOnsetCategory, 'early_onset_under_50');
  assert.ok(earlyOnsetSim.patientAgeZScore < -1.0, '42-year-old patient should have negative Z-score relative to cohort mean');
  assert.ok(earlyOnsetSim.patientAgePercentile < 15, '42-year-old patient should be below 15th age percentile');
});

test('Patient clinical severity radar profile maps all 6 histopathology & colonoscopy indices against cohort averages', () => {
  const advancedCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-aa-3518')!;
  const normalCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-d5-6540-norm')!;

  const advRadar = computePatientClinicalRadarProfile(advancedCase, CURATED_COHORT_CASES, 'full_cohort');
  assert.equal(advRadar.axes.length, 6, 'Radar profile must contain all 6 clinical indices');

  const expectedLabels = [
    'Glandular Distortion',
    'Nuclear Pleomorphism',
    'Stromal Desmoplasia',
    'Polyp Size',
    'Surface Irregularity',
    'Ulceration Score',
  ];
  assert.deepEqual(
    advRadar.axes.map((a) => a.axisLabel),
    expectedLabels
  );

  // Advanced Stage III-IV case should exceed cohort average on all 6 indices
  assert.equal(advRadar.elevatedIndicesCount, 6);
  assert.ok(
    advRadar.compositePatientSeverityPct > advRadar.compositeCohortAveragePct,
    'Advanced COAD composite severity must exceed cohort average'
  );
  assert.equal(advRadar.severityTier, 'Critical / Invasive Profile');

  // Normal control case should fall below cohort average on all 6 indices
  const normRadar = computePatientClinicalRadarProfile(normalCase, CURATED_COHORT_CASES, 'full_cohort');
  assert.equal(normRadar.elevatedIndicesCount, 0);
  assert.ok(
    normRadar.compositePatientSeverityPct < normRadar.compositeCohortAveragePct,
    'Normal control composite severity must be lower than cohort average'
  );
  assert.equal(normRadar.severityTier, 'Low / Benign Profile');

  // Stage-matched comparison mode should update activeReferencePct
  const stageMatchedRadar = computePatientClinicalRadarProfile(advancedCase, CURATED_COHORT_CASES, 'stage_matched');
  assert.ok(
    stageMatchedRadar.compositeActiveRefPct > advRadar.compositeCohortAveragePct,
    'Stage III-IV matched reference mean must exceed full cohort average'
  );
});

test('Jupyter .ipynb parser and serializer support nbformat v4 JSON, .py scripts, and live Python cell execution', () => {
  const parsedNb = parseIpynbJson(SAMPLE_EXTERNAL_IPYNB_JSON, 'Custom_Experiment.ipynb');
  assert.equal(parsedNb.nbformat, 4);
  assert.equal(parsedNb.cells.length, 3);
  assert.equal(parsedNb.cells[0].cell_type, 'markdown');
  assert.equal(parsedNb.cells[1].cell_type, 'code');
  assert.ok(parsedNb.cells[1].source.includes('pairing_regime = "paired"'));
  assert.equal(parsedNb.cells[1].outputs.length, 1);

  // Round-trip serialize to .ipynb JSON and re-parse
  const serializedJson = serializeIpynbJson(parsedNb);
  const reparsedNb = parseIpynbJson(serializedJson, 'RoundTrip.ipynb');
  assert.equal(reparsedNb.cells.length, 3);
  assert.equal(reparsedNb.cells[1].source, parsedNb.cells[1].source);

  // Parse a .py script with # %% cell markers
  const pyScript = serializePythonScript(parsedNb);
  const parsedFromPy = parseIpynbJson(pyScript, 'Exported_Pipeline.py');
  assert.equal(parsedFromPy.cells.length, 3);
  assert.ok(parsedFromPy.filename.endsWith('.ipynb'));

  // Execute code cell and verify parameter & case feature sync
  const patientCase = CURATED_COHORT_CASES.find((c) => c.id === 'case-tcga-aa-3518')!;
  const infResult = runMultimodalColonDiagnosis(patientCase, DEFAULT_HYPERPARAMETERS);
  const complexity = computeModelComplexityProfile(DEFAULT_HYPERPARAMETERS);

  const execRes = executeNotebookCell(
    parsedNb.cells[1],
    {
      patientCase,
      params: DEFAULT_HYPERPARAMETERS,
      inferenceResult: infResult,
      complexityProfile: complexity,
    },
    5
  );

  assert.equal(execRes.nextExecutionCount, 6);
  assert.equal(execRes.updatedCell.execution_count, 6);
  assert.equal(execRes.syncedParamsPartial.pairingRegime, 'paired');
  assert.equal(execRes.syncedParamsPartial.fusionTemperature, 1.2);
  assert.equal(execRes.syncedParamsPartial.learningRate, 0.0008);
  assert.ok(execRes.updatedCell.outputs.length >= 2, 'Executed cell should produce stream and table outputs');

  // Verify default ColoXAI notebooks build cleanly with pre-executed outputs
  const defaultNbs = buildDefaultColoXaiNotebooks(patientCase, DEFAULT_HYPERPARAMETERS, infResult);
  assert.ok(defaultNbs['coloxai-multimodal-pipeline'].cells.length >= 4);
  assert.ok(defaultNbs['tcga-coad-omics-deepshap'].cells.length >= 3);
  assert.ok(defaultNbs['gradcam-vit-spatial-xai'].cells.length >= 2);
});




