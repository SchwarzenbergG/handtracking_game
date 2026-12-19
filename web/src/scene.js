import * as THREE from "three";
import { HOME_VIEW, orbitOffset } from "./camera.js";
import { ROOM } from "./frames.js";
import { curvePoint } from "./shot.js";

const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

const UP = new THREE.Vector3(0, 1, 0);

function boxMesh(box, color) {
  const geometry = new THREE.BoxGeometry(
    box.maxX - box.minX,
    box.maxY - box.minY,
    box.maxZ - box.minZ,
  );
  const material = new THREE.MeshBasicMaterial({ color, wireframe: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(
    (box.minX + box.maxX) / 2,
    (box.minY + box.maxY) / 2,
    (box.minZ + box.maxZ) / 2,
  );
  return mesh;
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x0e1218);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 40);
  const look = new THREE.Vector3(HOME_VIEW.lookX, HOME_VIEW.lookY, HOME_VIEW.lookZ);
  let yaw = HOME_VIEW.yaw;
  let pitch = HOME_VIEW.pitch;
  let radius = HOME_VIEW.radius;
  const held = new Set();

  function placeCamera() {
    const offset = orbitOffset(yaw, pitch, radius);
    camera.position.set(look.x + offset.x, look.y + offset.y, look.z + offset.z);
    camera.lookAt(look);
  }

  function viewKey(event) {
    const element = event.target;
    if (element && element.closest && element.closest("input, select, textarea, button, .guide, .library, .side")) return false;
    return ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyW", "KeyS", "KeyR"].includes(event.code);
  }

  window.addEventListener("keydown", (event) => {
    if (!viewKey(event)) return;
    held.add(event.code);
    if (event.code === "KeyR") {
      yaw = HOME_VIEW.yaw;
      pitch = HOME_VIEW.pitch;
      radius = HOME_VIEW.radius;
    }
    event.preventDefault();
  });
  window.addEventListener("keyup", (event) => {
    held.delete(event.code);
  });
  placeCamera();

  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const key = new THREE.DirectionalLight(0xfff4e5, 1.1);
  key.position.set(1.2, 3.2, 2.4);
  scene.add(key);

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x2a3848,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 6), wallMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -1);
  scene.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 6),
    new THREE.MeshStandardMaterial({ color: 0x121820, side: THREE.DoubleSide }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 3, -1);
  scene.add(ceiling);

  function wall(width, height, x, y, z, rotationY) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), wallMaterial);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotationY;
    scene.add(mesh);
  }
  wall(4, 3, 0, 1.5, -4, 0);
  wall(6, 3, -2, 1.5, -1, Math.PI / 2);
  wall(6, 3, 2, 1.5, -1, -Math.PI / 2);

  const target = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 32),
    new THREE.MeshStandardMaterial({
      color: 0xc4554a,
      emissive: 0x5a1c18,
      side: THREE.DoubleSide,
    }),
  );
  target.position.set(0, 1.5, -3.8);
  scene.add(target);
  scene.add(boxMesh(ROOM.target, 0x8d949c));

  const hand = new THREE.Group();
  const jointGeometry = new THREE.SphereGeometry(0.028, 12, 10);
  const jointMaterial = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.45 });
  const joints = Array.from({ length: 21 }, () => {
    const mesh = new THREE.Mesh(jointGeometry, jointMaterial);
    hand.add(mesh);
    return mesh;
  });
  const boneGeometry = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
  const boneMaterial = new THREE.MeshStandardMaterial({ color: 0xc9d2dc, roughness: 0.5 });
  const bones = CONNECTIONS.map(() => {
    const mesh = new THREE.Mesh(boneGeometry, boneMaterial);
    hand.add(mesh);
    return mesh;
  });
  hand.visible = false;
  scene.add(hand);

  const direction = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const strands = [];

  function resize() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function updateHand(points) {
    hand.visible = Boolean(points);
    if (!points) return;
    points.forEach((joint, index) => {
      joints[index].position.set(joint.x, joint.y, joint.z);
    });
    CONNECTIONS.forEach(([start, end], index) => {
      from.set(points[start].x, points[start].y, points[start].z);
      to.set(points[end].x, points[end].y, points[end].z);
      const length = from.distanceTo(to);
      const bone = bones[index];
      bone.position.copy(from).add(to).multiplyScalar(0.5);
      bone.scale.y = Math.max(length, 0.001);
      direction.copy(to).sub(from);
      if (direction.lengthSq() > 1e-8) {
        bone.quaternion.setFromUnitVectors(UP, direction.normalize());
      }
    });
  }

  function launch(origin, aim, hit) {
    const material = new THREE.MeshStandardMaterial({
      color: hit.kind === "target" ? 0xf4f7fb : 0xb7c0ca,
      emissive: hit.kind === "target" ? 0x8fb4d8 : 0x22262b,
      roughness: 0.35,
    });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    scene.add(mesh);
    strands.push({
      origin,
      direction: aim,
      hit,
      distance: 0,
      done: false,
      scored: false,
      mesh,
    });
  }

  function rebuild(strand) {
    const steps = Math.max(2, Math.ceil(strand.distance / 0.12));
    const points = [];
    for (let step = 0; step <= steps; step += 1) {
      const along = strand.distance * (step / steps);
      const point = curvePoint(strand.origin, strand.direction, along);
      points.push(new THREE.Vector3(point.x, point.y, point.z));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    strand.mesh.geometry.dispose();
    strand.mesh.geometry = new THREE.TubeGeometry(curve, steps, 0.012, 5, false);
  }

  function update(dt) {
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (held.has("ArrowLeft")) yaw -= 0.9 * step;
    if (held.has("ArrowRight")) yaw += 0.9 * step;
    if (held.has("ArrowUp")) pitch += 0.7 * step;
    if (held.has("ArrowDown")) pitch -= 0.7 * step;
    if (held.has("KeyW")) radius -= 2.4 * step;
    if (held.has("KeyS")) radius += 2.4 * step;
    pitch = Math.max(-1, Math.min(1, pitch));
    radius = Math.max(1.8, Math.min(14, radius));
    placeCamera();

    let scored = 0;
    for (const strand of strands) {
      if (!strand.done) {
        strand.distance = Math.min(strand.hit.distance, strand.distance + dt * 7);
        if (strand.distance >= strand.hit.distance - 1e-3) {
          strand.done = true;
          if (strand.hit.kind === "target" && !strand.scored) {
            strand.scored = true;
            scored += 1;
            target.material.emissive.setHex(0xf0d2a0);
            setTimeout(() => target.material.emissive.setHex(0x5a1c18), 280);
          }
        }
      }
      if (strand.distance > 0.02) rebuild(strand);
    }
    renderer.render(scene, camera);
    return scored;
  }

  function clearStrands() {
    for (const strand of strands) {
      scene.remove(strand.mesh);
      strand.mesh.geometry.dispose();
      strand.mesh.material.dispose();
    }
    strands.length = 0;
  }

  resize();
  return { resize, updateHand, launch, update, clearStrands, target };
}
