import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// 위치와 크기는 마커 가로 길이 1을 기준으로 한다.
const AERIAL_Y = -0.32;
const AERIAL_WIDTH = 0.62;
const AERIAL_Z = 0.002;
const MODEL_Y = 0.21;
const MODEL_SCALE = 0.64;
const MODEL_Z = 0.03;
const EXPOSURE = 1.25;
// three r160의 meshbasic 셰이더에서 라이트맵에 1/π를 곱한다.
const LIGHTMAP_INTENSITY = 1.7 * Math.PI;
const BASE_SHADOW_FILL = 0.14;
const DECK_CANOPY_SHADOW_FILL = 0.40;
const DECK_UNDER_CANOPY_MATERIALS = new Set([
  "deck_wood",
  "wood__lm_deck",
  "grey_metal__lm_deck",
  "bronze_metal__lm_deck",
  "silver_metal__lm_deck",
  "concrete__lm_deck",
  "canopy_fabric__lm_deck"
]);
const LIGHTMAP_SHADER_TARGET =
  "reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;";

export function configureParkRenderer(renderer) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMappingExposure = EXPOSURE;
}

function toBasicMaterial(source, materials) {
  if (materials.has(source)) return materials.get(source);

  const bakedWater = source.name === "water_baked";
  const spray = source.name === "water_spray";
  const material = new THREE.MeshBasicMaterial({
    name: source.name,
    map: spray ? null : source.map,
    color: bakedWater ? 0xffffff : source.color,
    lightMap: bakedWater || spray ? null : source.emissiveMap ?? null,
    lightMapIntensity: LIGHTMAP_INTENSITY,
    transparent: spray || source.transparent,
    opacity: spray ? 0.75 : source.opacity,
    alphaTest: source.alphaTest,
    depthWrite: source.depthWrite,
    side: source.side,
    toneMapped: !bakedWater
  });
  if (material.lightMap) {
    const shadowFill = DECK_UNDER_CANOPY_MATERIALS.has(source.name)
      ? DECK_CANOPY_SHADOW_FILL
      : BASE_SHADOW_FILL;
    const fillLiteral = shadowFill.toFixed(3);
    material.customProgramCacheKey = () => `park-lm-fill-${fillLiteral}`;
    material.onBeforeCompile = (shader) => {
      if (!shader.fragmentShader.includes(LIGHTMAP_SHADER_TARGET)) return;
      shader.fragmentShader = shader.fragmentShader.replace(
        LIGHTMAP_SHADER_TARGET,
        `vec3 parkLmLight = lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;\n` +
        `reflectedLight.indirectDiffuse += parkLmLight + vec3(${fillLiteral}) * (vec3(1.0) - clamp(parkLmLight, 0.0, 1.0));`
      );
    };
  }
  materials.set(source, material);
  return material;
}

function fitModel({ scene: model, animations }, targetSize = MODEL_SCALE) {
  // 장면 아래에 숨긴 애니메이션 객체는 정적 모델 크기에서 뺀다.
  const animated = new Set(animations.flatMap((clip) => clip.tracks.map((track) => {
    const { nodeName } = THREE.PropertyBinding.parseTrackName(track.name);
    return model.getObjectByName(nodeName) ?? model.getObjectByProperty("uuid", nodeName);
  })));

  model.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const meshBox = new THREE.Box3();
  const materials = new Map();
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map((material) => toBasicMaterial(material, materials))
      : toBasicMaterial(mesh.material, materials);

    for (let node = mesh; node; node = node.parent) {
      if (animated.has(node)) return;
    }
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union(meshBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld));
  });

  const { x, y, z } = box.getSize(new THREE.Vector3());
  const maxDimension = Math.max(x, y, z);
  if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
    throw new Error("모델 크기 계산 오류");
  }

  const center = box.getCenter(new THREE.Vector3());
  model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
  const modelRoot = new THREE.Group();
  modelRoot.scale.setScalar(targetSize / maxDimension);
  modelRoot.add(model);

  const mixer = animations.length ? new THREE.AnimationMixer(model) : null;
  for (const clip of animations) mixer.clipAction(clip).play();
  return { modelRoot, mixer };
}

export async function loadParkModel(
  url = new URL("./model.glb", import.meta.url).href,
  targetSize = MODEL_SCALE,
  onProgress = undefined
) {
  const gltf = await new GLTFLoader().loadAsync(url, onProgress);
  const { modelRoot, mixer } = fitModel(gltf, targetSize);
  return { modelRoot, fitScale: modelRoot.scale.x, mixer };
}

export function createPark() {
  const group = new THREE.Group();
  const modelMoveGroup = new THREE.Group();
  const aerialMoveGroup = new THREE.Group();
  group.add(modelMoveGroup, aerialMoveGroup);

  // 조감도 이미지는 쓰지 않는다(사용자 요청 11/30: 영상으로 대체). aerial은 null.
  const ready = new GLTFLoader().loadAsync(new URL("./model.glb", import.meta.url).href).then((gltf) => {
    const { modelRoot, mixer } = fitModel(gltf);
    const orientation = new THREE.Group();
    orientation.position.set(0, MODEL_Y, MODEL_Z);
    orientation.rotation.x = Math.PI / 2;
    orientation.add(modelRoot);
    modelMoveGroup.add(orientation);

    return { modelRoot, aerial: null, mixer };
  });

  return { group, modelMoveGroup, aerialMoveGroup, ready };
}
