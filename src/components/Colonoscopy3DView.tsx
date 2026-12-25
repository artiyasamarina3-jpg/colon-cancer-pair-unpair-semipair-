import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ColonoscopyFeatures,
  FrameworkHyperparameters,
  PatientCohortCase,
  SpatialCellAttribution,
  computeColonoscopy3DMensuration,
} from '../utils/multimodalEngine';
import {
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  Layers,
  Maximize2,
  RotateCcw,
  Ruler,
} from 'lucide-react';

export type SurfaceRenderMode =
  | 'mucosa'
  | 'vit_attention'
  | 'topographic'
  | 'wireframe';

export type CameraViewPreset =
  | 'endoscopic'
  | 'lateral'
  | 'top_down'
  | 'oblique_caliper';

interface Colonoscopy3DViewProps {
  patientCase: PatientCohortCase;
  attentionGrid: SpatialCellAttribution[][];
  backbone: FrameworkHyperparameters['colonoscopyBackbone'];
  onUpdateColonoscopy: (nextColo: ColonoscopyFeatures) => void;
  onResetCase: () => void;
}

/**
 * Generates a realistic 3D volumetric polyp/tumor geometry on a colonic mucosal patch
 * with vertex colors driven by the active surface mode (Endoscopic Mucosa, MobileViT
 * 3D Attention Rollout, Elevation Topographic Contours, or Wireframe).
 */
function buildLesionSurfaceGeometry(
  lengthMm: number,
  widthMm: number,
  heightMm: number,
  colo: ColonoscopyFeatures,
  attentionGrid: SpatialCellAttribution[][],
  surfaceMode: SurfaceRenderMode
): THREE.BufferGeometry {
  const segX = 72;
  const segZ = 72;
  // Patch spans 56mm x 56mm of colonic wall
  const patchSpanMm = 56;
  const geo = new THREE.PlaneGeometry(patchSpanMm, patchSpanMm, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const count = posAttr.count;
  const colors = new Float32Array(count * 3);

  const semiL = Math.max(0.5, lengthMm / 2); // along Z
  const semiW = Math.max(0.5, widthMm / 2); // along X
  const hasLesion = lengthMm >= 0.8;
  const isPedunculated = colo.parisClass.includes('0-Ip');
  const isUlcerated =
    colo.parisClass.includes('IIc') || colo.ulcerationScore > 0.45;

  const sampleAttention = (u: number, v: number): number => {
    const gx = Math.max(0, Math.min(7, u * 7));
    const gy = Math.max(0, Math.min(7, v * 7));
    const c0 = Math.floor(gx);
    const c1 = Math.min(7, c0 + 1);
    const r0 = Math.floor(gy);
    const r1 = Math.min(7, r0 + 1);
    const tx = gx - c0;
    const ty = gy - r0;
    const v00 = attentionGrid[r0]?.[c0]?.activation ?? 0.2;
    const v10 = attentionGrid[r0]?.[c1]?.activation ?? 0.2;
    const v01 = attentionGrid[r1]?.[c0]?.activation ?? 0.2;
    const v11 = attentionGrid[r1]?.[c1]?.activation ?? 0.2;
    return (
      (1 - tx) * (1 - ty) * v00 +
      tx * (1 - ty) * v10 +
      (1 - tx) * ty * v01 +
      tx * ty * v11
    );
  };

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);

    // Subtle curvature of the colonic wall + haustral fold ridges
    const wallArchY = -0.008 * x * x;
    const haustralRidge =
      Math.exp(-Math.pow((z - 18) / 4.2, 2)) * 2.4 +
      Math.exp(-Math.pow((z + 19) / 4.2, 2)) * 2.2;

    let lesionY = 0;
    const normR = Math.hypot(x / semiW, z / semiL);

    if (hasLesion && normR < 1.35) {
      // Smooth bell / dome profile
      const baseDome = Math.max(0, Math.cos(Math.min(Math.PI / 2, normR * 1.18)));
      const shapedDome = isPedunculated
        ? Math.pow(baseDome, 0.62)
        : Math.pow(baseDome, 0.85);

      // Lobulation / surface irregularity ripples
      const lobule =
        1 +
        colo.surfaceIrregularity *
          0.22 *
          (Math.sin(x * 0.55) * Math.cos(z * 0.55) +
            0.5 * Math.sin(x * 1.1 + z * 0.9));

      // Central ulceration depression crater for malignant / 0-IIa+IIc lesions
      const crater =
        isUlcerated && normR < 0.65
          ? colo.ulcerationScore *
            0.48 *
            Math.pow(Math.cos((normR / 0.65) * (Math.PI / 2)), 1.5)
          : 0;

      lesionY = Math.max(0, heightMm * (shapedDome * lobule - crater));
    }

    const finalY = wallArchY + haustralRidge * (hasLesion && normR < 1.0 ? 0.25 : 1.0) + lesionY;
    posAttr.setY(i, finalY);

    // Compute vertex color based on surfaceMode
    let r = 0.84;
    let g = 0.44;
    let b = 0.42;

    if (surfaceMode === 'mucosa') {
      const isNbi = colo.imagingMode.includes('NBI');
      if (isNbi) {
        r = 0.52;
        g = 0.68;
        b = 0.66;
      } else {
        // Healthy pink-salmon colonic mucosa with vascular pattern
        const vesselWave = Math.pow(
          Math.abs(Math.sin(x * 0.48 + Math.sin(z * 0.35) * 1.5)),
          12
        );
        r = 0.88 - vesselWave * 0.14;
        g = 0.49 - vesselWave * 0.22;
        b = 0.45 - vesselWave * 0.18;
      }

      if (hasLesion && lesionY > 0.35) {
        const hRatio = Math.min(1, lesionY / Math.max(1, heightMm));
        // Adenomatous / malignant hypervascularerythema
        const erythema = 0.35 + 0.65 * hRatio;
        r = isNbi ? 0.36 + 0.22 * erythema : 0.82 + 0.12 * erythema;
        g = isNbi ? 0.24 - 0.08 * erythema : 0.28 - 0.12 * erythema;
        b = isNbi ? 0.26 : 0.26 - 0.08 * erythema;

        // Ulcerated exudate / fibrin slough in central crater
        if (isUlcerated && normR < 0.48) {
          const exudateMix = (1 - normR / 0.48) * colo.ulcerationScore * 0.75;
          r = r * (1 - exudateMix) + 0.92 * exudateMix;
          g = g * (1 - exudateMix) + 0.84 * exudateMix;
          b = b * (1 - exudateMix) + 0.68 * exudateMix;
        }
      }
    } else if (surfaceMode === 'vit_attention') {
      const u = (x + patchSpanMm / 2) / patchSpanMm;
      const v = (z + patchSpanMm / 2) / patchSpanMm;
      const baseAttn = sampleAttention(u, v);
      const lesionBoost =
        hasLesion && normR < 1.05
          ? Math.max(baseAttn, 0.55 + 0.42 * (1 - normR * 0.75))
          : baseAttn * 0.38;
      const val = Math.max(0.05, Math.min(0.99, lesionBoost));

      // Turbo / Jet scientific colormap (converted to linear RGB for accurate Three.js SRGB output)
      const tmpColor = new THREE.Color();
      if (val < 0.25) {
        const t = val / 0.25;
        tmpColor.setRGB(0.05, 0.15 + t * 0.55, 0.55 + t * 0.42);
      } else if (val < 0.55) {
        const t = (val - 0.25) / 0.3;
        tmpColor.setRGB(0.1 + t * 0.85, 0.75 + t * 0.2, 0.95 * (1 - t));
      } else if (val < 0.8) {
        const t = (val - 0.55) / 0.25;
        tmpColor.setRGB(0.96, 0.92 - t * 0.62, 0.04);
      } else {
        const t = (val - 0.8) / 0.2;
        tmpColor.setRGB(0.98, 0.28 * (1 - t), 0.04);
      }
      tmpColor.convertSRGBToLinear();
      r = tmpColor.r;
      g = tmpColor.g;
      b = tmpColor.b;
    } else if (surfaceMode === 'topographic') {
      // Millimeter elevation contour bands
      const tmpColor = new THREE.Color();
      const elevMm = Math.max(0, lesionY);
      const maxRef = Math.max(4, heightMm);
      const t = Math.min(1, elevMm / maxRef);
      // 2mm contour lines
      const contourStripe = Math.abs((elevMm % 2.0) - 1.0) < 0.13 && elevMm > 0.35;
      if (contourStripe) {
        tmpColor.setRGB(0.98, 0.98, 1.0);
      } else if (elevMm < 0.3) {
        tmpColor.setRGB(0.09, 0.16, 0.28);
      } else {
        tmpColor.setHSL(0.58 * (1 - t), 0.9, 0.46);
      }
      tmpColor.convertSRGBToLinear();
      r = tmpColor.r;
      g = tmpColor.g;
      b = tmpColor.b;
    } else {
      // Wireframe high-contrast cyan/rose
      const tmpColor = new THREE.Color(
        hasLesion && normR < 1.02 ? 0x38bdf8 : 0x475569
      );
      tmpColor.convertSRGBToLinear();
      r = tmpColor.r;
      g = tmpColor.g;
      b = tmpColor.b;
    }

    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export const Colonoscopy3DView: React.FC<Colonoscopy3DViewProps> = ({
  patientCase,
  attentionGrid,
  backbone,
  onUpdateColonoscopy,
  onResetCase,
}) => {
  const colo = patientCase.colonoscopy;

  // Interactive 3D Mensuration Override Sliders
  const [widthRatio, setWidthRatio] = useState<number>(0.8);
  const [elevationFactor, setElevationFactor] = useState<number>(0.52);
  const [lumenDiameterMm, setLumenDiameterMm] = useState<number>(38.0);
  const [surfaceMode, setSurfaceMode] = useState<SurfaceRenderMode>('mucosa');
  const [cameraPreset, setCameraPreset] = useState<CameraViewPreset>('oblique_caliper');
  const [showCalipers, setShowCalipers] = useState<boolean>(true);
  const [showInvasionPlane, setShowInvasionPlane] = useState<boolean>(true);
  const [controlsCollapsed, setControlsCollapsed] = useState<boolean>(false);

  // Sync default aspect ratios when patient case changes
  useEffect(() => {
    const defaultWR = colo.parisClass.includes('0-Ip')
      ? 0.82
      : colo.parisClass.includes('0-Is')
      ? 0.78
      : colo.parisClass.includes('0-IIa+IIc')
      ? 0.84
      : 0.74;
    const defaultEF = colo.parisClass.includes('0-Ip')
      ? 0.68
      : colo.parisClass.includes('0-Is')
      ? 0.52
      : colo.parisClass.includes('0-IIa+IIc')
      ? 0.44
      : 0.34;
    setWidthRatio(defaultWR);
    setElevationFactor(defaultEF);
  }, [patientCase.id, colo.parisClass]);

  const mensuration = useMemo(
    () =>
      computeColonoscopy3DMensuration(colo, {
        lengthMm: colo.polypSizeMm,
        widthRatio,
        elevationFactor,
        lumenDiameterMm,
      }),
    [colo, widthRatio, elevationFactor, lumenDiameterMm]
  );

  // Three.js isolated container & scene references
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    lesionGroup: THREE.Group;
    caliperGroup: THREE.Group;
    requestRender: () => void;
  } | null>(null);

  // Mount Three.js WebGLRenderer once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 460;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1120);
    scene.fog = new THREE.FogExp2(0x0b1120, 0.0085);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 300);
    camera.position.set(28, 24, 32);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });

    // Software WebGL (SwiftShader / llvmpipe) detection per threejs & ultra-mode skills
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const unmaskedRenderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
      : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Mesa OffScreen/i.test(
      unmaskedRenderer
    );

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Ensure container is empty before appending WebGL canvas
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Studio / Endoscopic Environment reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04
    ).texture;

    // Lighting: warm endoscopic xenon/LED light + rim key light
    const ambientLight = new THREE.AmbientLight(0xffeedd, 0.65);
    scene.add(ambientLight);

    const endoKeyLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
    endoKeyLight.position.set(18, 36, 24);
    scene.add(endoKeyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-26, 18, -22);
    scene.add(rimLight);

    // Upper colonic tubular lumen arch for anatomical context
    const lumenArchGeo = new THREE.CylinderGeometry(
      29,
      29,
      58,
      48,
      16,
      true,
      -Math.PI * 0.62,
      Math.PI * 1.24
    );
    lumenArchGeo.rotateZ(Math.PI / 2);
    lumenArchGeo.rotateY(Math.PI / 2);
    const lumenArchMat = new THREE.MeshStandardMaterial({
      color: 0x7f3937,
      roughness: 0.55,
      metalness: 0.05,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.28,
    });
    const lumenArchMesh = new THREE.Mesh(lumenArchGeo, lumenArchMat);
    lumenArchMesh.position.set(0, 12, 0);
    scene.add(lumenArchMesh);

    // Millimeter Reference Grid on Basal Plane (56mm x 56mm, 14 divisions = 4mm per cell)
    const basalGrid = new THREE.GridHelper(56, 14, 0x334155, 0x1e293b);
    basalGrid.position.y = -2.2;
    scene.add(basalGrid);

    const lesionGroup = new THREE.Group();
    const caliperGroup = new THREE.Group();
    scene.add(lesionGroup);
    scene.add(caliperGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 95;
    controls.minDistance = 10;
    controls.target.set(0, 3, 0);

    let renderPending = false;
    const requestRender = () => {
      if (renderPending) return;
      renderPending = true;
      requestAnimationFrame(() => {
        renderPending = false;
        renderer.render(scene, camera);
      });
    };

    controls.addEventListener('change', requestRender);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 460;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', handleResize);

    sceneRef.current = {
      renderer,
      scene,
      camera,
      controls,
      lesionGroup,
      caliperGroup,
      requestRender,
    };

    requestRender();

    return () => {
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      pmremGenerator.dispose();
      lumenArchGeo.dispose();
      lumenArchMat.dispose();
      renderer.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Update Camera View Preset when changed
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    const { camera, controls, requestRender } = ctx;

    if (cameraPreset === 'endoscopic') {
      camera.position.set(0, 11.5, 38);
      controls.target.set(0, 4.0, -2);
    } else if (cameraPreset === 'lateral') {
      camera.position.set(44, 8.0, 0);
      controls.target.set(0, 5.0, 0);
    } else if (cameraPreset === 'top_down') {
      camera.position.set(0.1, 50, 0.1);
      controls.target.set(0, 0, 0);
    } else {
      camera.position.set(34, 27, 38);
      controls.target.set(0, 4.5, 0);
    }

    camera.updateProjectionMatrix();
    controls.update();
    requestRender();
  }, [cameraPreset]);

  // Rebuild 3D Lesion Surface Mesh & 3D Millimeter Calipers whenever parameters change
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    const { lesionGroup, caliperGroup, requestRender } = ctx;

    // Clear previous meshes & dispose geometries/materials
    while (lesionGroup.children.length > 0) {
      const child = lesionGroup.children[0] as THREE.Mesh;
      if (child.geometry) child.geometry.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else if (child.material) {
        child.material.dispose();
      }
      lesionGroup.remove(child);
    }

    while (caliperGroup.children.length > 0) {
      const child = caliperGroup.children[0] as THREE.Object3D & {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material;
      };
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
      caliperGroup.remove(child);
    }

    // Build 3D Lesion Surface
    const surfaceGeo = buildLesionSurfaceGeometry(
      mensuration.lengthMm,
      mensuration.widthMm,
      mensuration.heightMm,
      colo,
      attentionGrid,
      surfaceMode
    );

    const surfaceMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: surfaceMode === 'mucosa' ? 0.26 : 0.42,
      metalness: 0.04,
      clearcoat: surfaceMode === 'mucosa' ? 0.65 : 0.15,
      clearcoatRoughness: 0.22,
      wireframe: surfaceMode === 'wireframe',
      side: THREE.DoubleSide,
    });

    const surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
    lesionGroup.add(surfaceMesh);

    // Build Submucosal Invasion Depth Plane & Root Cylinder if enabled
    if (showInvasionPlane && mensuration.lengthMm >= 0.8) {
      const invDepthMm = Math.min(
        8.5,
        mensuration.estimatedSubmucosalInvasionUm / 450
      );
      const invGeo = new THREE.CylinderGeometry(
        mensuration.widthMm * 0.36,
        mensuration.widthMm * 0.22,
        invDepthMm,
        36
      );
      const invMat = new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.42,
        roughness: 0.4,
      });
      const invMesh = new THREE.Mesh(invGeo, invMat);
      invMesh.position.set(0, -invDepthMm / 2, 0);
      caliperGroup.add(invMesh);

      // Submucosal SMplane ring
      const ringGeo = new THREE.RingGeometry(
        mensuration.widthMm * 0.2,
        mensuration.widthMm * 0.48,
        36
      );
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.set(0, -invDepthMm, 0);
      caliperGroup.add(ringMesh);
    }

    // Build 3D Millimeter Caliper Bounding Box & L / W / H Axis Rulers
    if (showCalipers && mensuration.lengthMm >= 0.8) {
      const L = mensuration.lengthMm;
      const W = mensuration.widthMm;
      const H = mensuration.heightMm;

      // Bounding box wireframe around the lesion (W along X, H along Y, L along Z)
      const boxGeo = new THREE.BoxGeometry(W, H, L);
      const edgesGeo = new THREE.EdgesGeometry(boxGeo);
      boxGeo.dispose();
      const boxLine = new THREE.LineSegments(
        edgesGeo,
        new THREE.LineBasicMaterial({
          color: 0x94a3b8,
          transparent: true,
          opacity: 0.55,
        })
      );
      boxLine.position.set(0, H / 2, 0);
      caliperGroup.add(boxLine);

      // Major Axis L Ruler (Cyan along Z at x = W/2 + 2.2)
      const lPoints = [
        new THREE.Vector3(W / 2 + 2.2, 0.4, -L / 2),
        new THREE.Vector3(W / 2 + 2.2, 0.4, L / 2),
      ];
      const lGeo = new THREE.BufferGeometry().setFromPoints(lPoints);
      const lLine = new THREE.Line(
        lGeo,
        new THREE.LineBasicMaterial({ color: 0x38bdf8 })
      );
      caliperGroup.add(lLine);

      // Minor Axis W Ruler (Emerald along X at z = L/2 + 2.2)
      const wPoints = [
        new THREE.Vector3(-W / 2, 0.4, L / 2 + 2.2),
        new THREE.Vector3(W / 2, 0.4, L / 2 + 2.2),
      ];
      const wGeo = new THREE.BufferGeometry().setFromPoints(wPoints);
      const wLine = new THREE.Line(
        wGeo,
        new THREE.LineBasicMaterial({ color: 0x34d399 })
      );
      caliperGroup.add(wLine);

      // Elevation Height H Ruler (Amber vertical along Y at apex / side)
      const hPoints = [
        new THREE.Vector3(-W / 2 - 2.2, 0, 0),
        new THREE.Vector3(-W / 2 - 2.2, H, 0),
      ];
      const hGeo = new THREE.BufferGeometry().setFromPoints(hPoints);
      const hLine = new THREE.Line(
        hGeo,
        new THREE.LineBasicMaterial({ color: 0xfbbf24 })
      );
      caliperGroup.add(hLine);
    }

    requestRender();
  }, [
    mensuration,
    colo,
    attentionGrid,
    surfaceMode,
    showCalipers,
    showInvasionPlane,
  ]);

  return (
    <div className="flex flex-col gap-6">
      {/* Top 3D Volumetric Mensuration KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3.5 mb-4">
          <div>
            <div className="text-xs font-mono text-slate-500">
              <span>{patientCase.tcgaBarcode}</span>
              <span aria-hidden="true"> · </span>
              <span>{colo.kvasirId}</span>
              <span aria-hidden="true"> · </span>
              <span>{colo.parisClass}</span>
              <span aria-hidden="true"> · </span>
              <span>{colo.kudoPitPattern}</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight mt-0.5">
              3D Endoscopic Surface Reconstruction & Volumetric Mensuration
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCalipers((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded border flex items-center gap-1.5 transition-colors cursor-pointer ${
                showCalipers
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
              3D Millimeter Calipers ({showCalipers ? 'ON' : 'OFF'})
            </button>
            <button
              type="button"
              onClick={() => setShowInvasionPlane((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded border flex items-center gap-1.5 transition-colors cursor-pointer ${
                showInvasionPlane
                  ? 'bg-rose-700 text-white border-rose-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Submucosal Invasion Plane
            </button>
            <button
              type="button"
              onClick={onResetCase}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Dimensions
            </button>
          </div>
        </div>

        {/* 6 Quantitative 3D Mensuration Readout Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-[11px] font-medium text-slate-500 block">
              3D Dimensions (L × W × H)
            </span>
            <span
              data-testid="mensuration-dimensions-mm"
              className="text-sm font-mono font-bold text-slate-900 tabular-nums mt-0.5 block whitespace-nowrap"
            >
              {mensuration.lengthMm.toFixed(1)}×{mensuration.widthMm.toFixed(1)}×
              {mensuration.heightMm.toFixed(1)}
              <span className="text-xs font-normal text-slate-500 ml-1">mm</span>
            </span>
            <span className="text-[11px] font-mono text-sky-700 block mt-0.5">
              Cyan L · Emerald W · Amber H
            </span>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-[11px] font-medium text-slate-500 block">
              3D Lesion Volume
            </span>
            <span
              data-testid="mensuration-volume-mm3"
              className="text-base font-mono font-bold text-slate-900 tabular-nums mt-0.5 block"
            >
              {mensuration.volumeMm3.toLocaleString('en-US', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
              <span className="text-xs font-normal text-slate-500 ml-1">mm³</span>
            </span>
            <span className="text-[11px] font-mono text-slate-500 block mt-0.5">
              {mensuration.volumeCm3.toFixed(2)} cm³ (mL)
            </span>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-[11px] font-medium text-slate-500 block">
              Basal Footprint Area
            </span>
            <span className="text-base font-mono font-bold text-slate-900 tabular-nums mt-0.5 block">
              {mensuration.basalSurfaceAreaMm2.toFixed(1)}
              <span className="text-xs font-normal text-slate-500 ml-1">mm²</span>
            </span>
            <span className="text-[11px] font-mono text-slate-500 block mt-0.5">
              Crater Depth: {mensuration.ulcerCraterDepthMm.toFixed(1)} mm
            </span>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-[11px] font-medium text-slate-500 block">
              Submucosal Invasion
            </span>
            <span className="text-base font-mono font-bold text-rose-700 tabular-nums mt-0.5 block">
              {mensuration.estimatedSubmucosalInvasionUm.toLocaleString('en-US')}
              <span className="text-xs font-normal text-slate-500 ml-1">µm</span>
            </span>
            <span className="text-[11px] font-mono text-slate-600 truncate block mt-0.5">
              {mensuration.kikuchiHaggittLevel}
            </span>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-[11px] font-medium text-slate-500 block">
              Luminal Stenosis
            </span>
            <span className="text-base font-mono font-bold text-slate-900 tabular-nums mt-0.5 block">
              {mensuration.lumenStenosisPct.toFixed(1)}
              <span className="text-xs font-normal text-slate-500 ml-0.5">%</span>
            </span>
            <span className="text-[11px] font-mono text-slate-500 block mt-0.5">
              Lumen Ø {mensuration.lumenDiameterMm.toFixed(0)} mm
            </span>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-[11px] font-medium text-slate-500 block">
              Target R0 Margin
            </span>
            <span className="text-base font-mono font-bold text-teal-700 tabular-nums mt-0.5 block">
              {mensuration.safetyMarginMm > 0
                ? `≥ ${mensuration.safetyMarginMm.toFixed(0)} mm`
                : 'N/A'}
            </span>
            <span className="text-[11px] font-mono text-slate-500 truncate block mt-0.5">
              {backbone.toUpperCase()} 3D Prior
            </span>
          </div>
        </div>
      </div>

      {/* Main 3D Viewport + Orthogonal Cross-Section & Clinical Staging Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: Interactive Three.js WebGL 3D Endoscopic Reconstruction */}
        <div className="lg:col-span-8 bg-[#0B1120] border border-slate-800 rounded-lg overflow-hidden relative flex flex-col">
          {/* Top Overlay Toolbar (Opaque dark surface — no backdrop-filter over WebGL) */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-900 border-b border-slate-800 z-10">
            <div className="flex items-center gap-2 text-xs text-slate-200 font-medium">
              <Box className="w-4 h-4 text-sky-400" />
              <span>3D Volumetric Lumen & Polyp Mesh (Drag to Orbit · Scroll to Zoom)</span>
            </div>

            {/* Surface Rendering Mode Switcher */}
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ['mucosa', 'Endoscopic Mucosa'],
                  ['vit_attention', 'MobileViT 3D Attention'],
                  ['topographic', 'Mm Elevation Map'],
                  ['wireframe', '3D Wireframe'],
                ] as [SurfaceRenderMode, string][]
              ).map(([modeId, modeLabel]) => (
                <button
                  key={modeId}
                  type="button"
                  onClick={() => setSurfaceMode(modeId)}
                  className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                    surfaceMode === modeId
                      ? 'bg-sky-600 text-white font-semibold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {modeLabel}
                </button>
              ))}
            </div>
          </div>

          {/* Dedicated Three.js Canvas Mount Container (Zero React children inside) */}
          <div className="relative w-full h-[460px]">
            <div
              ref={canvasMountRef}
              data-testid="colonoscopy-3d-canvas-container"
              className="w-full h-full cursor-grab active:cursor-grabbing"
            />

            {/* Floating 3D Caliper Legend Overlay (Opaque dark surface) */}
            <div className="absolute top-3 left-3 bg-slate-900/95 border border-slate-700 rounded px-3 py-2 text-[11px] font-mono text-slate-200 pointer-events-none flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-0.5 bg-sky-400 inline-block" />
                <span>Major Axis (L): {mensuration.lengthMm.toFixed(1)} mm</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-0.5 bg-emerald-400 inline-block" />
                <span>Minor Axis (W): {mensuration.widthMm.toFixed(1)} mm</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-0.5 bg-amber-400 inline-block" />
                <span>Elevation (H): {mensuration.heightMm.toFixed(1)} mm</span>
              </div>
              {showInvasionPlane && mensuration.lengthMm >= 0.8 && (
                <div className="flex items-center gap-2 text-rose-300">
                  <span className="w-2.5 h-2 bg-rose-500/70 inline-block rounded-xs" />
                  <span>
                    Invasion Depth: {mensuration.estimatedSubmucosalInvasionUm} µm
                  </span>
                </div>
              )}
            </div>

            {/* Camera Viewpoint Presets Pill Bar */}
            <div className="absolute top-3 right-3 bg-slate-900/95 border border-slate-700 rounded p-1 flex items-center gap-1">
              {(
                [
                  ['oblique_caliper', '3D Caliper View'],
                  ['endoscopic', 'Lumen View'],
                  ['lateral', 'Lateral Profile'],
                  ['top_down', 'Top Pit View'],
                ] as [CameraViewPreset, string][]
              ).map(([presetId, presetLabel]) => (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => setCameraPreset(presetId)}
                  className={`px-2 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                    cameraPreset === presetId
                      ? 'bg-slate-100 text-slate-900 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {presetLabel}
                </button>
              ))}
            </div>
          </div>

          {/* Collapsible Bottom 3D Mensuration & Geometry Control Dock */}
          <div className="bg-slate-900 border-t border-slate-800 px-4 py-3 text-xs text-slate-200">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-100 flex items-center gap-2">
                <Camera className="w-3.5 h-3.5 text-sky-400" />
                Interactive 3D Caliper & Morphology Parameters
              </span>
              <button
                type="button"
                onClick={() => setControlsCollapsed((c) => !c)}
                className="px-2 py-0.5 text-[11px] font-mono text-slate-300 hover:text-white border border-slate-700 rounded flex items-center gap-1 cursor-pointer"
              >
                {controlsCollapsed ? (
                  <>
                    <ChevronUp className="w-3 h-3" /> Show 3D Sliders
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3 h-3" /> Hide 3D Sliders
                  </>
                )}
              </button>
            </div>

            {!controlsCollapsed && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mt-3 pt-3 border-t border-slate-800">
                <div>
                  <div className="flex justify-between mb-1">
                    <label htmlFor="colo3d-length" className="text-slate-300">
                      Major Length L (mm)
                    </label>
                    <span className="font-mono font-semibold text-sky-400 tabular-nums">
                      {colo.polypSizeMm.toFixed(1)} mm
                    </span>
                  </div>
                  <input
                    id="colo3d-length"
                    type="range"
                    min={0}
                    max={45}
                    step={0.5}
                    value={colo.polypSizeMm}
                    onChange={(e) =>
                      onUpdateColonoscopy({
                        ...colo,
                        polypSizeMm: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-sky-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <label htmlFor="colo3d-width-ratio" className="text-slate-300">
                      Width Ratio (W = {mensuration.widthMm.toFixed(1)} mm)
                    </label>
                    <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                      {Math.round(widthRatio * 100)}%
                    </span>
                  </div>
                  <input
                    id="colo3d-width-ratio"
                    type="range"
                    min={0.5}
                    max={1.0}
                    step={0.02}
                    value={widthRatio}
                    onChange={(e) => setWidthRatio(parseFloat(e.target.value))}
                    className="w-full accent-emerald-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <label htmlFor="colo3d-elev" className="text-slate-300">
                      Elevation Factor (H = {mensuration.heightMm.toFixed(1)} mm)
                    </label>
                    <span className="font-mono font-semibold text-amber-400 tabular-nums">
                      {Math.round(elevationFactor * 100)}%
                    </span>
                  </div>
                  <input
                    id="colo3d-elev"
                    type="range"
                    min={0.22}
                    max={0.85}
                    step={0.02}
                    value={elevationFactor}
                    onChange={(e) => setElevationFactor(parseFloat(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <label htmlFor="colo3d-ulcer" className="text-slate-300">
                      Ulceration / Excavation
                    </label>
                    <span className="font-mono font-semibold text-rose-400 tabular-nums">
                      {Math.round(colo.ulcerationScore * 100)}%
                    </span>
                  </div>
                  <input
                    id="colo3d-ulcer"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={colo.ulcerationScore}
                    onChange={(e) =>
                      onUpdateColonoscopy({
                        ...colo,
                        ulcerationScore: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-rose-500"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right 4 Columns: 2D Orthogonal Cross-Section Profile + Optical Reference & Resection Guide */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Card 1: Sagittal 2D Millimeter & Submucosal Layer Cross-Section */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Sagittal Cross-Section & Invasion Profile
                </h2>
                <p className="text-xs text-slate-500 font-mono">
                  Orthogonal L × H Millimeter Scale + SM1–SM3 Layers
                </p>
              </div>
              <Maximize2 className="w-4 h-4 text-slate-400" />
            </div>

            {/* SVG Sagittal Diagram showing Mucosa, SM1, SM2, SM3, Muscularis Propria, and Polyp Dome */}
            <div className="w-full bg-slate-950 rounded-md p-2 border border-slate-800">
              <svg
                viewBox="0 0 320 185"
                className="w-full h-auto block"
                role="img"
                aria-label="Sagittal 3D colonoscopy cross-section profile"
              >
                {/* Histologic Wall Layers below y = 95 */}
                {/* Mucosa (M): y = 95..107 */}
                <rect x="16" y="95" width="288" height="12" fill="#fda4af" opacity="0.35" />
                <text x="20" y="104" fill="#fecdd3" fontSize="8" fontFamily="monospace">
                  Mucosa (M)
                </text>

                {/* Submucosa SM1 (<500 µm): y = 107..122 */}
                <rect x="16" y="107" width="288" height="15" fill="#fb7185" opacity="0.25" />
                <text x="20" y="117" fill="#fda4af" fontSize="8" fontFamily="monospace">
                  SM1 (&lt;500 µm)
                </text>

                {/* Submucosa SM2 (500-1000 µm): y = 122..138 */}
                <rect x="16" y="122" width="288" height="16" fill="#f43f5e" opacity="0.22" />
                <text x="20" y="133" fill="#fda4af" fontSize="8" fontFamily="monospace">
                  SM2 (500–1000 µm)
                </text>

                {/* Submucosa SM3 (>1000 µm): y = 138..155 */}
                <rect x="16" y="138" width="288" height="17" fill="#e11d48" opacity="0.25" />
                <text x="20" y="149" fill="#fecdd3" fontSize="8" fontFamily="monospace">
                  SM3 (&gt;1000 µm)
                </text>

                {/* Muscularis Propria (T2): y = 155..175 */}
                <rect x="16" y="155" width="288" height="20" fill="#881337" opacity="0.55" />
                <text x="20" y="168" fill="#ffe4e6" fontSize="8" fontFamily="monospace">
                  Muscularis Propria (T2+)
                </text>

                {/* Dynamic Lesion Profile Above y = 95 and Invasion Root Below y = 95 */}
                {mensuration.lengthMm >= 0.8 && (() => {
                  const spanPx = Math.min(210, Math.max(28, mensuration.lengthMm * 4.8));
                  const heightPx = Math.min(72, Math.max(10, mensuration.heightMm * 3.6));
                  const craterPx = Math.min(
                    heightPx * 0.55,
                    mensuration.ulcerCraterDepthMm * 3.6
                  );
                  const invPx = Math.min(
                    72,
                    (mensuration.estimatedSubmucosalInvasionUm / 3200) * 65
                  );
                  const cx = 175;
                  const leftX = cx - spanPx / 2;
                  const rightX = cx + spanPx / 2;
                  const topY = 95 - heightPx;

                  const domePath = `M ${leftX} 95 C ${leftX + spanPx * 0.15} ${topY}, ${
                    cx - spanPx * 0.2
                  } ${topY}, ${cx} ${topY + craterPx} C ${
                    cx + spanPx * 0.2
                  } ${topY}, ${rightX - spanPx * 0.15} ${topY}, ${rightX} 95 Z`;

                  return (
                    <g>
                      {/* Submucosal invasion front */}
                      <ellipse
                        cx={cx}
                        cy={95 + invPx * 0.5}
                        rx={spanPx * 0.28}
                        ry={invPx * 0.5}
                        fill="#f43f5e"
                        opacity="0.55"
                        stroke="#fda4af"
                        strokeDasharray="2 2"
                      />
                      {/* Protruding mucosal lesion dome */}
                      <path
                        d={domePath}
                        fill="#e11d48"
                        fillOpacity="0.75"
                        stroke="#fb7185"
                        strokeWidth="1.5"
                      />
                      {/* Caliper L Horizontal Arrow */}
                      <line
                        x1={leftX}
                        y1={topY - 8}
                        x2={rightX}
                        y2={topY - 8}
                        stroke="#38bdf8"
                        strokeWidth="1.5"
                      />
                      <text
                        x={cx}
                        y={Math.max(11, topY - 12)}
                        textAnchor="middle"
                        fill="#38bdf8"
                        fontSize="9"
                        fontFamily="monospace"
                      >
                        L = {mensuration.lengthMm.toFixed(1)} mm
                      </text>
                      {/* Caliper H Vertical Line */}
                      <line
                        x1={rightX + 10}
                        y1={topY}
                        x2={rightX + 10}
                        y2={95}
                        stroke="#fbbf24"
                        strokeWidth="1.5"
                      />
                      <text
                        x={Math.min(300, rightX + 15)}
                        y={95 - heightPx / 2 + 3}
                        fill="#fbbf24"
                        fontSize="9"
                        fontFamily="monospace"
                      >
                        H={mensuration.heightMm.toFixed(1)}mm
                      </text>
                    </g>
                  );
                })()}
              </svg>
            </div>

            <div className="text-xs text-slate-600 space-y-1.5 pt-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Kikuchi / Haggitt Stage:</span>
                <span className="font-mono font-semibold text-slate-900">
                  {mensuration.kikuchiHaggittLevel}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Paris Endoscopic Class:</span>
                <span className="font-mono font-semibold text-slate-900">
                  {colo.parisClass}
                </span>
              </div>
              <div className="pt-1 border-t border-slate-100">
                <span className="text-slate-500 block mb-0.5">
                  ESGE / JGES Resection Guideline:
                </span>
                <span className="font-semibold text-blue-700 block">
                  {mensuration.resectionRecommendation}
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Synchronized 2D Optical Frame Reference */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-teal-700" />
                2D Endoscopic Reference ({colo.kvasirId})
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {colo.imagingMode}
              </span>
            </div>
            <div className="relative rounded overflow-hidden border border-slate-200 h-36 bg-slate-950">
              <img
                src={colo.sampleImageUrl}
                alt={colo.kvasirId}
                className="w-full h-full object-cover"
              />
              <div className="absolute bottom-1.5 right-1.5 bg-slate-900/90 text-white text-[10px] font-mono px-2 py-0.5 rounded">
                {mensuration.lengthMm.toFixed(1)}×{mensuration.widthMm.toFixed(1)}×
                {mensuration.heightMm.toFixed(1)} mm ({mensuration.volumeCm3.toFixed(2)} cm³)
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
