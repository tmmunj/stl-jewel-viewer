import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { DEFAULT_ALLOYS } from './alloys.js';
import { analyzeMesh } from './meshCheck.js';
import { mm3ToCm3, calculateWeights } from './weight.js';

const MODEL_COLOR = '#c8cdd4';

const alloys = DEFAULT_ALLOYS.map((a) => ({ ...a }));
let currentVolumeCm3 = null;
let issueLines = null;

const viewport = document.getElementById('viewport');
const fileInput = document.getElementById('fileInput');
const gridInput = document.getElementById('gridInput');
const issuesInput = document.getElementById('issuesInput');
const dimsEl = document.getElementById('dims');
const meshStatusEl = document.getElementById('meshStatus');
const meshStatsEl = document.getElementById('meshStats');
const volumeEl = document.getElementById('volume');
const weightsEl = document.getElementById('weights');
const customAlloyForm = document.getElementById('customAlloyForm');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14161a);

const camera = new THREE.PerspectiveCamera(
  45,
  viewport.clientWidth / Math.max(viewport.clientHeight, 1),
  0.1,
  5000
);
camera.position.set(35, 28, 35);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(viewport.clientWidth, viewport.clientHeight);
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

scene.add(new THREE.HemisphereLight(0xffffff, 0x333945, 1.1));
const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
keyLight.position.set(60, 80, 50);
scene.add(keyLight);

const gridGroup = new THREE.Group();
scene.add(gridGroup);

function rebuildMillimeterGrid(footprintMm) {
  while (gridGroup.children.length > 0) {
    const child = gridGroup.children.pop();
    child.geometry.dispose();
    if (Array.isArray(child.material)) {
      child.material.forEach((m) => m.dispose());
    } else {
      child.material.dispose();
    }
  }

  const rawSize = Math.max(40, Math.ceil((footprintMm * 1.6) / 10) * 10);
  const sizeMm = Math.min(rawSize, 400);

  const minorGrid = new THREE.GridHelper(sizeMm, sizeMm, 0x2a313d, 0x202630);
  gridGroup.add(minorGrid);

  const majorGrid = new THREE.GridHelper(sizeMm, sizeMm / 10, 0x4b5669, 0x353e4e);
  majorGrid.position.y = 0.002;
  gridGroup.add(majorGrid);

  gridGroup.visible = gridInput.checked;
}

rebuildMillimeterGrid(30);

const modelGroup = new THREE.Group();
scene.add(modelGroup);

const loader = new STLLoader();

function renderWeights() {
  if (currentVolumeCm3 === null) return;
  volumeEl.textContent = `Объём: ${currentVolumeCm3.toFixed(3)} см³`;
  weightsEl.innerHTML = '';

  for (const row of calculateWeights(currentVolumeCm3, alloys)) {
    const li = document.createElement('li');
    li.innerHTML = `<span>${row.name}</span><strong>${row.grams.toFixed(2)} г</strong>`;
    weightsEl.appendChild(li);
  }
}

function loadSTL(buffer) {
  modelGroup.clear();
  issueLines = null;

  const geometry = loader.parse(buffer);
  const report = analyzeMesh(geometry);

  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const offsetY = size.y / 2;
  geometry.translate(-center.x, -center.y + offsetY, -center.z);
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    color: MODEL_COLOR,
    roughness: 0.42,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });

  modelGroup.add(new THREE.Mesh(geometry, material));

  if (report.issueSegments.length > 0) {
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(report.issueSegments, 3));
    lineGeo.translate(-center.x, -center.y + offsetY, -center.z);
    const lineMat = new THREE.LineBasicMaterial({ color: 0xff4d4f });
    issueLines = new THREE.LineSegments(lineGeo, lineMat);
    issueLines.visible = issuesInput.checked;
    modelGroup.add(issueLines);
  }

  rebuildMillimeterGrid(Math.max(size.x, size.z));

  const maxDim = Math.max(size.x, size.y, size.z, 1);
  camera.position.set(maxDim * 1.6, offsetY + maxDim * 1.0, maxDim * 1.6);
  controls.target.set(0, offsetY, 0);
  controls.update();

  dimsEl.textContent = `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} мм`;

  meshStatusEl.textContent = report.isClean
    ? 'Сетка герметична, нормали согласованы'
    : 'Есть дефекты сетки — вес ориентировочный';
  meshStatusEl.className = `status ${report.isClean ? 'ok' : 'warn'}`;

  meshStatsEl.innerHTML = `
    <li><span>Открытые рёбра (дыры)</span><strong>${report.openEdges}</strong></li>
    <li><span>Вывернутые стыки</span><strong>${report.flippedEdges}</strong></li>
    <li><span>Неманифолдные рёбра</span><strong>${report.nonManifoldEdges}</strong></li>
    <li><span>Вывернута вся оболочка</span><strong>${report.invertedShell ? 'Да' : 'Нет'}</strong></li>
  `;

  currentVolumeCm3 = mm3ToCm3(report.volumeMm3);
  renderWeights();
}

fileInput.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  loadSTL(await file.arrayBuffer());
  fileInput.value = '';
});

gridInput.addEventListener('change', () => {
  gridGroup.visible = gridInput.checked;
});

issuesInput.addEventListener('change', () => {
  if (issueLines) issueLines.visible = issuesInput.checked;
});

customAlloyForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = document.getElementById('alloyName').value.trim();
  const density = Number(document.getElementById('alloyDensity').value);
  if (!name || !Number.isFinite(density) || density <= 0) return;

  alloys.push({ name, density, enabled: true });
  customAlloyForm.reset();
  renderWeights();
});

function resizeViewport() {
  const w = viewport.clientWidth;
  const h = Math.max(viewport.clientHeight, 1);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

window.addEventListener('resize', resizeViewport);
new ResizeObserver(resizeViewport).observe(viewport);

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();
