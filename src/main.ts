import * as THREE from 'three';
import './style.css';

// 初期セットアップ確認用の最小シーン（3DS風のローポリ＋低解像度レンダリング）
const app = document.querySelector<HTMLDivElement>('#app')!;

// 3DS上画面相当の内部解像度で描画し、CSSで拡大してドット感を出す
const INTERNAL_WIDTH = 400;
const INTERNAL_HEIGHT = 240;

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(1);
renderer.setSize(INTERNAL_WIDTH, INTERNAL_HEIGHT, false);
renderer.domElement.style.width = '100%';
renderer.domElement.style.height = '100%';
renderer.domElement.style.imageRendering = 'pixelated';
renderer.domElement.style.objectFit = 'contain';
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1f33);
scene.fog = new THREE.Fog(0x1a1f33, 8, 30);

const camera = new THREE.PerspectiveCamera(50, INTERNAL_WIDTH / INTERNAL_HEIGHT, 0.1, 100);
camera.position.set(0, 4, 8);
camera.lookAt(0, 0.5, 0);

scene.add(new THREE.HemisphereLight(0x8899ff, 0x221133, 0.9));
const sun = new THREE.DirectionalLight(0xffeedd, 1.2);
sun.position.set(5, 10, 4);
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshLambertMaterial({ color: 0x2f4a3a }),
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// プレイヤー仮モデル（ローポリ）
const player = new THREE.Mesh(
  new THREE.IcosahedronGeometry(0.6, 0),
  new THREE.MeshLambertMaterial({ color: 0xc9b37e, flatShading: true }),
);
player.position.y = 0.6;
scene.add(player);

window.addEventListener('resize', () => renderer.setSize(INTERNAL_WIDTH, INTERNAL_HEIGHT, false));

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  player.rotation.y = t * 0.8;
  player.position.y = 0.6 + Math.sin(t * 2) * 0.1;
  renderer.render(scene, camera);
});
