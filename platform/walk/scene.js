import * as T from 'three';
import { ranger } from './models.js';
import { grove, stag, pickups } from './grove.js';
import { getTarget } from './trip.js';
import { oldBar } from './anchors.js';

export function clearing(canvas) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, canvas, powerPreference: 'high-performance' });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(48, 1, .05, 133);
  const hero = ranger(scene), companion = stag(scene), props = pickups(scene);
  const reveal = grove(scene);
  scene.fog = new T.FogExp2(0xc7e2e6, .03);
  const ambient = new T.HemisphereLight(0xfff9e7, 0xa5c6cb, 2.14);
  scene.add(ambient);
  const sun = new T.DirectionalLight(0xffedc2, 2.13);
  sun.position.set(-8, 13, -5);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -12, right: 12, bottom: -12, top: 12, near: .1, far: 38 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = .023;
  sun.shadow.bias = -.0003;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  scene.add(sun);

  let width = 1, height = 1;
  const v = new T.Vector3();
  const ray = new T.Raycaster();
  const ground = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const deer = getTarget('deer');
  function resize() {
    width = canvas.clientWidth; height = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(1.65, window.devicePixelRatio || 1, Math.sqrt(2260000 / (width * height))));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
  }
  function project({ x, z, h }) {
    v.set(x, h, z).applyMatrix4(camera.matrixWorldInverse);
    const px = height * camera.projectionMatrix.elements[5] / (-2 * v.z);
    v.applyMatrix4(camera.projectionMatrix);
    return { x: (v.x + 1) * width / 2, y: (1 - v.y) * height / 2, z: v.z, px };
  }
  function floor(x, y) {
    ray.setFromCamera({ x: 2 * x / width - 1, y: 1 - 2 * y / height }, camera);
    const at = ray.ray.intersectPlane(ground, v);
    if (!at || ray.ray.origin.distanceTo(at) > 28) return null;
    return { x: at.x, z: at.z };
  }

  function draw(trip, { yaw, heading, pitch, step, clock, trial, preview, windowBox }) {
    const actor = trip.hero;
    const well = trip.deer.hp === trip.deer.hpMax;
    hero.root.position.set(actor.x, 0, actor.z);
    hero.root.rotation.y = heading;
    hero.root.visible = !trial && preview !== 'deer';
    companion.root.visible = !preview || preview === 'deer';
    props.plant.visible = props.rack.visible = !preview && !trial;
    props.wind.visible = props.rack.visible && trip.present('wind');
    props.fruit.visible = props.plant.visible && trip.present('fruit');
    props.wind.rotation.y = Math.sin(clock * 1.2) * .13;
    props.fruit.position.y = .765 + Math.sin(clock * 2.71) * .035;
    hero.pose(clock, step, trip.state.equip);
    companion.pose(clock, well);

    const aspect = width / height;
    // Compare against the same framing each time without moving the player.
    const focus = trial || preview === 'deer' ? deer : actor;
    const exhibit = !!preview;
    // In portrait, fit the face into the space between live stats and the
    // sheet. Both can move when the chosen actions change or text wraps.
    const portrait = exhibit && windowBox && windowBox.bottom > 0;
    const gap = portrait ? Math.max(64, windowBox.bottom - windowBox.top) : 0;
    const distance = portrait ? Math.max(4.25, height / gap * (preview === 'deer' ? 1.72 : 1.53)) : 3.76;
    const radius = trial ? 5 : exhibit ? distance : 5.35 + Math.min(2.25, Math.max(0, .96 - aspect) * 4.6);
    const focusY = preview === 'deer' ? (well ? 1.44 : 1.26) : 1.44;
    const altitude = trial ? deer.h : exhibit ? (portrait ? focusY : .92) : 1.23;
    const rise = trial ? 2 : exhibit ? .55 : 1.16 + pitch;
    const angle = exhibit ? (preview === 'deer' ? -.8 : Math.PI + heading - .52) : yaw;
    camera.fov = trial ? 62 : exhibit ? 46 : 49;
    camera.position.set(focus.x + Math.sin(angle) * radius, altitude + rise, focus.z + Math.cos(angle) * radius);
    camera.lookAt(focus.x, altitude, focus.z);
    camera.clearViewOffset();
    if (trial) {
      // Reserve the lower edge for controls without changing the scale.
      const side = height <= 540 || width >= 860;
      camera.setViewOffset(width, height, side ? width * .23 : 0, side ? height * .07 : height * .245, width, height);
    } else if (exhibit) {
      if (!portrait) {
        const center = height <= 540 ? .18 : width <= 1020 ? .22 : .245;
        camera.setViewOffset(width, height, width * (.5 - center), height * .07, width, height);
      } else {
        camera.setViewOffset(width, height, 0, (height - windowBox.top - windowBox.bottom) / 2, width, height);
      }
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // One reference to the camera is used for the controls and for drawing.
    reveal(focus, camera.position);
    renderer.render(scene, camera);
    if (portrait) {
      const face = (preview === 'deer' ? companion : hero).facePoint();
      const center = project({ x: face.x, h: face.y, z: face.z });
      canvas.dataset.faceY = String(Math.round(center.y));
    } else if (canvas.hasAttribute('data-face-y')) delete canvas.dataset.faceY;
  }
  resize();
  return {
    draw, resize, floor, project,
    bar: (hp) => oldBar(project, deer, hp),
  };
}
