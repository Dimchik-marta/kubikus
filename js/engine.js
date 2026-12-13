// 3D-сцена: поле, детали, призрак, камера, ввод.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { COLOR_MAP, ITEM_MAP } from './catalog.js';
import { buildOccupancy, footprint } from './rules.js';
import { createBodyMaterial, createFixedMaterial, itemGeometry, studGeometry } from './geo.js';

const Y_AXIS = new THREE.Vector3(0, 1, 0);

function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class Studio {
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.field = 20;
    this.bricks = [];
    this.occ = new Map();
    this.buckets = new Map();
    this.selected = null;
    this.tool = 'build';
    this.rot = 0;
    this.held = null;
    this.hiddenUid = null;
    this.selUid = null;
    this.hoverEntry = null;
    this.drag = null;
    this.paintColor = 'red';
    this.hover = null;
    this.interactive = true;
    this.boardOptions = { grid: true, studs: true };
    this.colorCache = new Map();
    this.viewTween = null;
    this._pointer = { x: 0, y: 0, down: null, moved: 0 };
    this._raf = 0;

    this._initRenderer();
    this._initScene();
    this._initBoard();
    this._initGhost();
    this._bindEvents();
    this.fit('iso', true);
    this._loop();
  }

  /* ------------------------------------------------------------- setup */

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 6000);
    this.camera.position.set(34, 30, 34);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.42;

    this.hemi = new THREE.HemisphereLight(0xdfe9ff, 0x28324a, 1.1);
    this.scene.add(this.hemi);

    this.key = new THREE.DirectionalLight(0xfff2df, 2.5);
    this.key.position.set(28, 46, 22);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.03;
    this.scene.add(this.key);

    this.fill = new THREE.DirectionalLight(0x9fc4ff, 0.75);
    this.fill.position.set(-30, 24, -18);
    this.scene.add(this.fill);

    this.rim = new THREE.DirectionalLight(0xffffff, 0.55);
    this.rim.position.set(-8, 18, -40);
    this.scene.add(this.rim);

    // Небо — вертикальный градиент.
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color('#22314f') },
        bottom: { value: new THREE.Color('#080c14') },
      },
      vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vPos; uniform vec3 top; uniform vec3 bottom;
        void main(){ float h = clamp(normalize(vPos).y * 0.5 + 0.55, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.85)), 1.0); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 16), skyMat);
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);

    const tableMat = new THREE.MeshStandardMaterial({ color: 0x0c1220, roughness: 0.95, metalness: 0 });
    this.table = new THREE.Mesh(new THREE.CircleGeometry(2200, 64), tableMat);
    this.table.rotation.x = -Math.PI / 2;
    this.table.position.y = -0.75;
    this.table.receiveShadow = true;
    this.scene.add(this.table);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.85;
    this.controls.panSpeed = 0.9;
    this.controls.zoomSpeed = 0.9;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 400;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minPolarAngle = 0.06;
    this.controls.target.set(0, 2, 0);
    this._cameraTouched = false;
    this.controls.addEventListener('start', () => {
      this._cameraTouched = true;
      this.viewTween = null;
    });
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.bodyMaterial = createBodyMaterial();
    this.fixedMaterial = createFixedMaterial();
  }

  _initBoard() {
    this.board = new THREE.Group();
    this.scene.add(this.board);
    this._buildBoardGeometry();
  }

  _disposeBoard() {
    if (!this.board) return;
    const disposeTree = (obj) => {
      obj.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => m.dispose());
        }
      });
    };
    disposeTree(this.board);
    this.scene.remove(this.board);
  }

  _buildBoardGeometry() {
    this._disposeBoard();
    const N = this.field;
    this.board = new THREE.Group();
    this.scene.add(this.board);

    const plateMat = new THREE.MeshStandardMaterial({ color: 0x1f2a3d, roughness: 0.85, metalness: 0.05 });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(N, 0.7, N), plateMat);
    plate.position.y = -0.35;
    plate.receiveShadow = true;
    plate.castShadow = false;
    this.board.add(plate);

    const rimMat = new THREE.MeshStandardMaterial({ color: 0x2b3a55, roughness: 0.6, metalness: 0.15 });
    const rimH = 0.52;
    const rimT = 0.32;
    const mkRim = (w, d, x, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, rimH, d), rimMat);
      m.position.set(x, -0.35 + rimH / 2, z);
      m.receiveShadow = true;
      m.castShadow = true;
      this.board.add(m);
    };
    mkRim(N + rimT * 2, rimT, 0, N / 2 + rimT / 2);
    mkRim(N + rimT * 2, rimT, 0, -N / 2 - rimT / 2);
    mkRim(rimT, N, N / 2 + rimT / 2, 0);
    mkRim(rimT, N, -N / 2 - rimT / 2, 0);

    // Шипы на плите.
    const studGeo = studGeometry();
    const studMat = new THREE.MeshStandardMaterial({ color: 0x2c3b55, roughness: 0.7, metalness: 0.06 });
    this.boardStuds = new THREE.InstancedMesh(studGeo, studMat, N * N);
    this.boardStuds.receiveShadow = true;
    this.boardStuds.castShadow = false;
    const m4 = new THREE.Matrix4();
    let i = 0;
    for (let x = 0; x < N; x++) {
      for (let z = 0; z < N; z++) {
        m4.makeTranslation(x + 0.5 - N / 2, 0, z + 0.5 - N / 2);
        this.boardStuds.setMatrixAt(i++, m4);
      }
    }
    this.boardStuds.instanceMatrix.needsUpdate = true;
    this.boardStuds.visible = this.boardOptions.studs;
    this.board.add(this.boardStuds);

    // Сетка.
    this.gridGroup = new THREE.Group();
    const minor = [];
    const major = [];
    for (let i = 0; i <= N; i++) {
      const p = i - N / 2;
      const target = i % 5 === 0 ? major : minor;
      target.push(p, 0.012, -N / 2, p, 0.012, N / 2);
      target.push(-N / 2, 0.012, p, N / 2, 0.012, p);
    }
    const mkLines = (arr, opacity) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const m = new THREE.LineBasicMaterial({ color: 0x9fb6dd, transparent: true, opacity, depthWrite: false });
      return new THREE.LineSegments(g, m);
    };
    this.gridGroup.add(mkLines(minor, 0.055));
    this.gridGroup.add(mkLines(major, 0.14));
    this.gridGroup.visible = this.boardOptions.grid;
    this.board.add(this.gridGroup);

    const span = N * 1.9 + 20;
    this.key.position.set(N * 0.55, N * 0.95 + 14, N * 0.4);
    const cam = this.key.shadow.camera;
    cam.left = -N * 0.85;
    cam.right = N * 0.85;
    cam.top = N * 0.85;
    cam.bottom = -N * 0.85;
    cam.near = 1;
    cam.far = span * 3;
    cam.updateProjectionMatrix();
    this.controls.maxDistance = Math.max(60, N * 4.2);
  }

  _initGhost() {
    this.ghostGroup = null;
    this.ghostValidMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff, transparent: true, opacity: 0.55, roughness: 0.3,
      emissive: 0xffffff, emissiveIntensity: 0.22, depthWrite: false,
    });
    this.ghostInvalidMaterial = new THREE.MeshStandardMaterial({
      color: 0xff5c5c, transparent: true, opacity: 0.35, roughness: 0.4,
      emissive: 0xff3030, emissiveIntensity: 0.3, depthWrite: false,
    });
    this.ghostLineMat = new THREE.LineBasicMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.85, depthWrite: false });

    // Подсветка клетки под курсором: видно, в какую клетку встанет угол детали.
    this.cellCursor = new THREE.Mesh(
      new THREE.PlaneGeometry(0.94, 0.94),
      new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.3, depthWrite: false }),
    );
    this.cellCursor.rotation.x = -Math.PI / 2;
    this.cellCursor.visible = false;
    this.cellCursor.renderOrder = 4;
    this.scene.add(this.cellCursor);

    this.outlineGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.hoverOutline = this._makeOutline(0x9fd8ff);
    this.pickOutline = this._makeOutline(0xffd166);
  }

  _makeOutline(color) {
    const line = new THREE.LineSegments(this.outlineGeo, new THREE.LineBasicMaterial({
      color, transparent: true, opacity: 0.95, depthTest: false,
    }));
    line.visible = false;
    line.renderOrder = 9;
    this.scene.add(line);
    return line;
  }

  _outlineTo(line, brick) {
    if (!line) return;
    if (!brick) { line.visible = false; return; }
    const f = footprint(brick);
    const N = this.field;
    line.position.set(brick.x + f.w / 2 - N / 2, brick.level + f.h / 2, brick.z + f.d / 2 - N / 2);
    line.scale.set(f.w + 0.14, f.h + 0.14, f.d + 0.14);
    line.visible = true;
  }

  selectBrick(uid) {
    this.selUid = uid || null;
    const brick = uid ? this.bricks.find((b) => b.uid === uid) : null;
    this._outlineTo(this.pickOutline, brick);
  }

  _outlineColorForTool() {
    if (this.tool === 'paint') return this._color(this.paintColor).getHex();
    if (this.tool === 'erase') return 0xff6b7a;
    if (this.tool === 'move') return 0xffd166;
    return 0x9fd8ff;
  }

  /* ------------------------------------------------------------ модель */

  setModel(bricks, field) {
    if (field && field !== this.field) {
      this.field = field;
      this._buildBoardGeometry();
      this.fit(this.currentView || 'iso', true);
    }
    this.bricks = bricks;
    this.occ = buildOccupancy(bricks, this.field);
    this._sync();
    if (this.selUid && !bricks.some((b) => b.uid === this.selUid)) this.selectBrick(null);
    else if (this.selUid) this.selectBrick(this.selUid);
  }

  setPaletteCounts(counts) {
    this._paletteCounts = counts || {};
  }

  _bucketFor(type) {
    let bucket = this.buckets.get(type);
    if (bucket) return bucket;
    const item = ITEM_MAP[type];
    if (!item) return null;
    const geom = itemGeometry(item);
    const mat = this._materialFor(item);
    const capacity = Math.max(16, (this._paletteCounts?.[type] || 0) + 8);
    const mesh = new THREE.InstancedMesh(geom, mat, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData.entries = [];
    this.scene.add(mesh);
    bucket = { mesh, capacity, type, entries: [] };
    this.buckets.set(type, bucket);
    return bucket;
  }

  _materialFor(item) {
    return item.fixed ? this.fixedMaterial : this.bodyMaterial;
  }

  _recreateBucket(type, need) {
    const old = this.buckets.get(type);
    if (old) {
      this.scene.remove(old.mesh);
      old.mesh.dispose();
      this.buckets.delete(type);
    }
    const item = ITEM_MAP[type];
    const geom = itemGeometry(item);
    const mat = this._materialFor(item);
    const mesh = new THREE.InstancedMesh(geom, mat, need + 8);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData.entries = [];
    this.scene.add(mesh);
    this.buckets.set(type, { mesh, capacity: need + 8, type, entries: [] });
  }

  _color(colorId) {
    let c = this.colorCache.get(colorId);
    if (!c) {
      c = new THREE.Color((COLOR_MAP[colorId] || COLOR_MAP.red).hex);
      this.colorCache.set(colorId, c);
    }
    return c;
  }

  _sync() {
    const needed = new Map();
    for (const b of this.bricks) needed.set(b.type, (needed.get(b.type) || 0) + 1);
    for (const [type, n] of needed) {
      const bucket = this._bucketFor(type);
      if (bucket && bucket.capacity < n + 2) this._recreateBucket(type, n);
    }
    for (const bucket of this.buckets.values()) {
      bucket.mesh.count = 0;
      bucket.entries.length = 0;
      bucket.mesh.userData.entries = bucket.entries;
    }

    const dummy = new THREE.Object3D();
    const studs = [];
    const N = this.field;

    for (const b of this.bricks) {
      if (b.uid === this.hiddenUid) continue;
      const item = ITEM_MAP[b.type];
      if (!item) continue;
      const bucket = this._bucketFor(b.type);
      if (!bucket) continue;
      const idx = bucket.mesh.count;
      if (idx >= bucket.capacity) {
        this._recreateBucket(b.type, this.bricks.length);
        return this._sync();
      }
      const f = footprint(b);
      dummy.position.set(b.x + f.w / 2 - N / 2, b.level, b.z + f.d / 2 - N / 2);
      dummy.rotation.set(0, (b.rot || 0) * (Math.PI / 2), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bucket.mesh.setMatrixAt(idx, dummy.matrix);
      if (!item.fixed) bucket.mesh.setColorAt(idx, this._color(b.color));
      bucket.mesh.count = idx + 1;
      bucket.entries[idx] = b;

      if (item.kind === 'brick' || item.kind === 'plate') {
        const rot = ((b.rot || 0) % 4 + 4) % 4;
        const cos = [1, 0, -1, 0][rot];
        const sin = [0, 1, 0, -1][rot];
        const cx = b.x + f.w / 2 - N / 2;
        const cz = b.z + f.d / 2 - N / 2;
        for (let sx = 0; sx < item.w; sx++) {
          for (let sz = 0; sz < item.d; sz++) {
            const lx = sx - (item.w - 1) / 2;
            const lz = sz - (item.d - 1) / 2;
            const dx = lx * cos + lz * sin;
            const dz = -lx * sin + lz * cos;
            studs.push({ x: cx + dx, y: b.level + item.h, z: cz + dz, color: b.color });
          }
        }
      }
    }

    let topMost = 0;
    for (const b of this.bricks) {
      const f = footprint(b);
      topMost = Math.max(topMost, b.level + f.h);
    }
    for (const bucket of this.buckets.values()) {
      bucket.mesh.instanceMatrix.needsUpdate = true;
      if (bucket.mesh.instanceColor) bucket.mesh.instanceColor.needsUpdate = true;
      // InstancedMesh кэширует bounding-сферу: без пересчёта новые детали не попадают под луч.
      bucket.mesh.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(0, Math.max(2, topMost / 2), 0),
        this.field * 1.05 + 24,
      );
    }

    this._syncStuds(studs);
    this.updateGhost();
  }

  _syncStuds(list) {
    if (!this.studs || this._studCapacity < list.length) {
      if (this.studs) {
        this.scene.remove(this.studs);
        this.studs.dispose();
        this.studs.material.dispose();
      }
      const capacity = Math.max(512, Math.ceil(list.length * 1.4) + 64);
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.05, envMapIntensity: 0.85 });
      this.studs = new THREE.InstancedMesh(studGeometry(), mat, capacity);
      this.studs.castShadow = true;
      this.studs.receiveShadow = true;
      this.studs.frustumCulled = false;
      this.studs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(this.studs);
      this._studCapacity = capacity;
    }
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      m4.makeTranslation(s.x, s.y, s.z);
      this.studs.setMatrixAt(i, m4);
      this.studs.setColorAt(i, this._color(s.color));
    }
    this.studs.count = list.length;
    this.studs.instanceMatrix.needsUpdate = true;
    if (this.studs.instanceColor) this.studs.instanceColor.needsUpdate = true;
  }

  /* ------------------------------------------------------------- призрак */

  setSelected(type, color) {
    const changed = !this.selected || this.selected.type !== type;
    this.selected = type ? { type, color } : null;
    if (color) this.paintColor = color;
    if (changed) this._buildGhost();
    else if (color) this.ghostValidMaterial.color.set(COLOR_MAP[color]?.hex || '#ffffff');
    this.updateGhost();
  }

  setColor(color) {
    this.paintColor = color;
    if (this.selected) this.selected.color = color;
    this.ghostValidMaterial.color.set(COLOR_MAP[color]?.hex || '#ffffff');
    this.ghostValidMaterial.emissive.set(COLOR_MAP[color]?.hex || '#ffffff');
    this.updateGhost();
  }

  _buildGhost() {
    if (this.ghostGroup) {
      this.scene.remove(this.ghostGroup);
      this.ghostGroup.traverse((o) => {
        if (o.geometry && !o.userData.shared) o.geometry.dispose();
        if (o.material && !o.userData.sharedMaterial) o.material.dispose();
      });
      this.ghostGroup = null;
    }
    if (!this.selected) return;
    const item = ITEM_MAP[this.selected.type];
    if (!item) return;
    const geom = itemGeometry(item);
    const group = new THREE.Group();
    const body = new THREE.Mesh(geom, this.ghostValidMaterial);
    body.userData.shared = true;
    body.userData.sharedMaterial = true;
    group.add(body);

    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom, 30), this.ghostLineMat);
    edges.userData.sharedMaterial = true;
    group.add(edges);

    if (item.kind === 'brick' || item.kind === 'plate') {
      const sg = studGeometry();
      for (let sx = 0; sx < item.w; sx++) {
        for (let sz = 0; sz < item.d; sz++) {
          const s = new THREE.Mesh(sg, this.ghostValidMaterial);
          s.userData.shared = true;
          s.userData.sharedMaterial = true;
          s.position.set(sx - (item.w - 1) / 2, item.h, sz - (item.d - 1) / 2);
          group.add(s);
        }
      }
    }
    group.renderOrder = 5;
    group.visible = false;
    this.scene.add(group);
    this.ghostGroup = group;
  }

  setTool(tool) {
    if (tool !== 'move' && this.held?.lifted) {
      this.held = null;
      this.hiddenUid = null;
      this._sync();
    } else if (tool !== 'move' && this.held) {
      this.hooks.onCancelHeld?.(this.held);
      this.held = null;
    }
    this.tool = tool;
    this.drag = null;
    this.canvas.style.cursor = tool === 'build' ? 'crosshair' : tool === 'paint' ? 'copy' : 'pointer';
    this.hoverOutline.material.color.set(this._outlineColorForTool());
    this.updateGhost();
    this._returnToRest();
  }

  _returnToRest() {
    this.controls.enabled = true;
  }

  setRotation(rot) {
    this.rot = ((rot % 4) + 4) % 4;
    this.updateGhost();
  }

  setHeld(brick) {
    const prev = this.hiddenUid;
    this.held = brick || null;
    this.hiddenUid = brick?.lifted ? brick.uid : null;
    if (brick) {
      this.setSelected(brick.type, brick.color);
      this.rot = ((brick.rot || 0) % 4 + 4) % 4;
      this.selectBrick(null);
    }
    if (prev !== this.hiddenUid) this._sync();
    this.updateGhost();
  }

  setInteractive(v) {
    this.interactive = v;
    if (!v) {
      this.hover = null;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      if (this.cellCursor) this.cellCursor.visible = false;
      this._outlineTo(this.hoverOutline, null);
    }
  }

  setBoardOption(key, value) {
    this.boardOptions[key] = value;
    if (key === 'grid' && this.gridGroup) this.gridGroup.visible = value;
    if (key === 'studs' && this.boardStuds) this.boardStuds.visible = value;
  }

  topAt(x, z, ignoreUid = null) {
    const list = this.occ.get(`${x},${z}`);
    if (!list) return 0;
    let top = 0;
    for (const b of list) {
      if (ignoreUid && b.uid === ignoreUid) continue;
      const f = footprint(b);
      top = Math.max(top, b.level + f.h);
    }
    return top;
  }

  screenPoint(brick) {
    const f = footprint(brick);
    const v = new THREE.Vector3(
      brick.x + f.w / 2 - this.field / 2,
      brick.level + f.h,
      brick.z + f.d / 2 - this.field / 2,
    );
    v.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
    };
  }

  /** Шаг по сетке, который на экране выглядит как нажатая стрелка. */
  screenStep(dirX, dirY) {
    const t = this.controls.target;
    const ar = (this.canvas.clientWidth || 1) / Math.max(1, this.canvas.clientHeight || 1);
    const toScreen = (x, y, z) => {
      const p = new THREE.Vector3(x, y, z).project(this.camera);
      return { x: p.x * ar, y: -p.y };
    };
    const o = toScreen(t.x, t.y, t.z);
    const ex = toScreen(t.x + 1, t.y, t.z);
    const ez = toScreen(t.x, t.y, t.z + 1);
    const axes = [
      { dx: 1, dz: 0, vx: ex.x - o.x, vy: ex.y - o.y },
      { dx: -1, dz: 0, vx: o.x - ex.x, vy: o.y - ex.y },
      { dx: 0, dz: 1, vx: ez.x - o.x, vy: ez.y - o.y },
      { dx: 0, dz: -1, vx: o.x - ez.x, vy: o.y - ez.y },
    ];
    let best = axes[0];
    let bestDot = -Infinity;
    for (const a of axes) {
      const len = Math.hypot(a.vx, a.vy) || 1;
      const dot = (a.vx / len) * dirX + (a.vy / len) * dirY;
      if (dot > bestDot) { bestDot = dot; best = a; }
    }
    return { dx: best.dx, dz: best.dz };
  }

  /* --------------------------------------------------------------- ввод */

  _bindEvents() {
    const canvas = this.canvas;
    this._onPointerMove = (e) => this._pointerMove(e);
    this._onPointerDown = (e) => {
      this._pointer.down = { x: e.clientX, y: e.clientY, t: performance.now(), button: e.button };
      this._pointer.moved = 0;
      if (e.button !== 0 || !this.interactive) return;
      this._setNDC(e);
      this._updateHover();
      const entry = this.hover?.entry;
      // Перетаскивание детали в инструменте «Двигать»: камера на время отпускается.
      if (this.tool === 'move' && entry && !this.held) {
        this.drag = { uid: entry.uid, lifted: false };
        this.controls.enabled = false;
      } else if (entry && (this.tool === 'paint' || this.tool === 'erase')) {
        this.controls.enabled = false;
      }
    };
    this._onPointerUp = (e) => {
      const down = this._pointer.down;
      this._pointer.down = null;
      const drag = this.drag;
      this.drag = null;
      this.controls.enabled = true;
      if (!down) return;
      const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      this._setNDC(e);
      this._updateHover();
      const isDrag = dist > 7 || performance.now() - down.t > 700;
      if (isDrag) {
        if (drag?.lifted && this.held) this._dropHeld(this.hover);
        return;
      }
      this._click(down.button);
    };
    this._onPointerLeave = () => {
      this.hover = null;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      if (this.cellCursor) this.cellCursor.visible = false;
      this._outlineTo(this.hoverOutline, null);
    };
    this._onContext = (e) => e.preventDefault();

    canvas.addEventListener('pointermove', this._onPointerMove, { passive: true });
    canvas.addEventListener('pointerdown', this._onPointerDown, { passive: true });
    window.addEventListener('pointerup', this._onPointerUp);
    canvas.addEventListener('pointerleave', this._onPointerLeave);
    canvas.addEventListener('contextmenu', this._onContext);
    canvas.addEventListener('pointercancel', () => {
      this._pointer.down = null;
      this.drag = null;
      this.controls.enabled = true;
    });
  }

  _setNDC(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNDC.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
  }

  _pointerMove(e) {
    this._setNDC(e);
    this._pointer.clientX = e.clientX;
    this._pointer.clientY = e.clientY;
    if (this.drag && this._pointer.down && !this.drag.lifted) {
      const d = Math.hypot(e.clientX - this._pointer.down.x, e.clientY - this._pointer.down.y);
      if (d > 6) {
        this.drag.lifted = true;
        this.hooks.onPickUp?.(this.drag.uid);
      }
    }
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      this._updateHover();
    });
  }

  _updateHover() {
    if (!this.interactive) {
      this.hover = null;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      if (this.cellCursor) this.cellCursor.visible = false;
      this._outlineTo(this.hoverOutline, null);
      return;
    }
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const meshes = [];
    for (const bucket of this.buckets.values()) if (bucket.mesh.count > 0) meshes.push(bucket.mesh);
    const hits = meshes.length ? this.raycaster.intersectObjects(meshes, false) : [];
    const planePoint = new THREE.Vector3();
    const hasPlane = this.raycaster.ray.intersectPlane(this.groundPlane, planePoint);
    const planeDist = hasPlane ? this.raycaster.ray.origin.distanceTo(planePoint) : Infinity;

    let cell = null;
    let entry = null;
    if (hits.length && hits[0].distance <= planeDist + 0.05) {
      const hit = hits[0];
      const entries = hit.object.userData.entries || [];
      entry = entries[hit.instanceId] || null;
      if (!entry) {
        this.hover = null;
        if (this.ghostGroup) this.ghostGroup.visible = false;
        if (this.cellCursor) this.cellCursor.visible = false;
        this._outlineTo(this.hoverOutline, null);
        return;
      }
      const f = footprint(entry);
      const cx = entry.x + f.w / 2 - this.field / 2;
      const cz = entry.z + f.d / 2 - this.field / 2;
      const center = new THREE.Vector3(cx, hit.point.y, cz);
      const p = hit.point.clone().lerp(center, 0.02);
      cell = { x: Math.floor(p.x + this.field / 2), z: Math.floor(p.z + this.field / 2) };
    } else if (hasPlane) {
      cell = { x: Math.floor(planePoint.x + this.field / 2), z: Math.floor(planePoint.z + this.field / 2) };
      if (cell.x < 0 || cell.z < 0 || cell.x >= this.field || cell.z >= this.field) {
        this.hover = null;
        if (this.ghostGroup) this.ghostGroup.visible = false;
        if (this.cellCursor) this.cellCursor.visible = false;
        this._outlineTo(this.hoverOutline, null);
        return;
      }
    } else {
      this.hover = null;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      if (this.cellCursor) this.cellCursor.visible = false;
      this._outlineTo(this.hoverOutline, null);
      return;
    }

    this.hoverEntry = entry;
    this._outlineTo(this.hoverOutline, entry);
    if (entry) this.hoverOutline.material.color.set(this._outlineColorForTool());

    const N = this.field;
    const ignoreUid = this.held?.uid || null;
    const level = this.topAt(cell.x, cell.z, ignoreUid);
    const sel = this.held || this.selected;
    const showGhost = !!this.held || this.tool === 'build';
    if (!showGhost || !sel) {
      this.hover = { cell, level, entry };
      if (this.ghostGroup) this.ghostGroup.visible = false;
      if (this.cellCursor) {
        this.cellCursor.position.set(cell.x + 0.5 - N / 2, level + 0.02, cell.z + 0.5 - N / 2);
        this.cellCursor.material.color.set(this._outlineColorForTool());
        this.cellCursor.visible = true;
      }
      return;
    }

    const item = ITEM_MAP[sel.type];
    if (!item) return;
    const rot = ((this.rot % 4) + 4) % 4;
    const eff = rot % 2 ? { w: item.d, d: item.w } : { w: item.w, d: item.d };
    // Угол детали встаёт в клетку под курсором, а не центр детали: длинную деталь
    // можно точно приставить к краю уже стоящей. У края поля деталь прижимается внутрь.
    const x = Math.max(0, Math.min(cell.x, N - eff.w));
    const z = Math.max(0, Math.min(cell.z, N - eff.d));
    const check = this.hooks.validate?.({ item, x, z, level, rot, uid: ignoreUid }) || { ok: true };
    this.hover = { cell, level, entry, x, z, rot, valid: check.ok, reason: check.reason, item };
    if (this.cellCursor) {
      this.cellCursor.position.set(cell.x + 0.5 - N / 2, level + 0.02, cell.z + 0.5 - N / 2);
      this.cellCursor.material.color.set(check.ok ? 0x9fd8ff : 0xff6b7a);
      this.cellCursor.visible = true;
    }
    this._placeGhost(x, z, level, rot, check.ok);
  }

  _placeGhost(x, z, level, rot, valid) {
    if (!this.ghostGroup) this._buildGhost();
    if (!this.ghostGroup) return;
    const item = ITEM_MAP[(this.held || this.selected)?.type];
    if (!item) return;
    const eff = rot % 2 ? { w: item.d, d: item.w } : { w: item.w, d: item.d };
    this.ghostGroup.position.set(
      x + eff.w / 2 - this.field / 2,
      level,
      z + eff.d / 2 - this.field / 2,
    );
    this.ghostGroup.rotation.y = rot * (Math.PI / 2);
    this.ghostGroup.visible = true;
    const mat = valid ? this.ghostValidMaterial : this.ghostInvalidMaterial;
    this.ghostGroup.traverse((o) => {
      if (o.isMesh && o.material !== this.ghostLineMat) o.material = mat;
    });
    this.ghostLineMat.color.set(valid ? 0xbfe0ff : 0xff8a8a);
  }

  updateGhost() {
    const h = this.hover;
    const canGhost = !!this.held || this.tool === 'build';
    if (this.ghostGroup && canGhost && h && h.x !== undefined) {
      this._placeGhost(h.x, h.z, h.level, h.rot, h.valid);
    } else if (this.ghostGroup) {
      this.ghostGroup.visible = false;
    }
  }

  _dropHeld(h) {
    if (!h) return;
    if (!h.valid) {
      this.hooks.onInvalid?.(h.reason || 'collision');
      return;
    }
    const held = this.held;
    if (!held) return;
    if (held.uid) {
      this.hooks.onMove?.(held.uid, { x: h.x, z: h.z, level: h.level, rot: h.rot });
    } else {
      this.hooks.onPlace?.({
        type: held.type, x: h.x, z: h.z, level: h.level, rot: h.rot,
        color: held.color, held: true,
      });
    }
  }

  _click(button) {
    if (!this.interactive) return;
    const h = this.hover;
    if (!h) return;
    const entry = h.entry;

    if (button === 2) {
      if (this.held) {
        this.hooks.onCancelHeld?.(this.held);
        this.setHeld(null);
        return;
      }
      if (entry) this.hooks.onRemove?.(entry.uid);
      return;
    }
    if (button !== 0) return;

    if (this.tool === 'erase') {
      if (entry) this.hooks.onRemove?.(entry.uid);
      else this.hooks.onInvalid?.('no-target');
      return;
    }
    if (this.tool === 'paint') {
      if (entry) this.hooks.onPaint?.(entry.uid, this.paintColor || this.selected?.color || 'red');
      else this.hooks.onInvalid?.('no-target');
      return;
    }
    if (this.tool === 'move') {
      if (this.held) this._dropHeld(h);
      else if (entry) this.hooks.onPickUp?.(entry.uid);
      else this.hooks.onInvalid?.('no-target');
      return;
    }

    if (this.held) {
      this._dropHeld(h);
      return;
    }
    if (!this.selected) {
      this.hooks.onInvalid?.('no-item');
      return;
    }
    if (!h.valid) {
      this.hooks.onInvalid?.(h.reason);
      return;
    }
    this.hooks.onPlace?.({
      type: this.selected.type,
      x: h.x, z: h.z, level: h.level, rot: h.rot,
      color: this.selected.color || 'red',
    });
  }

  /* ------------------------------------------------------------- камера */

  fit(view = 'iso', instant = false) {
    const N = this.field;
    const aspect = Math.max(0.35, this.camera.aspect || 1.6);
    const vHalf = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const dirs = {
      iso: [0.8, 0.92, 0.8],
      top: [0, 1, 0.02],
      front: [0, 0.55, 1],
      side: [1, 0.55, 0.01],
    };
    const dir = new THREE.Vector3(...(dirs[view] || dirs.iso)).normalize();
    const target = new THREE.Vector3(0, Math.min(3, N * 0.06), 0);
    const right = new THREE.Vector3().crossVectors(Y_AXIS, dir).normalize();
    const upv = new THREE.Vector3().crossVectors(dir, right).normalize();
    const half = N / 2;
    const height = 6;
    // Точное вписывание: расстояние, при котором все восемь углов объёма поля
    // попадают в кадр — иначе на узких экранах поле обрезается по бокам.
    let dist = 0;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (const sy of [0, height]) {
          const p = new THREE.Vector3(sx * half, sy - target.y, sz * half);
          const along = p.dot(dir);
          dist = Math.max(
            dist,
            along + Math.abs(p.dot(right)) / Math.tan(hHalf),
            along + Math.abs(p.dot(upv)) / Math.tan(vHalf),
          );
        }
      }
    }
    // Поле с запасом и сдвигом вверх: нижняя панель инструментов перекрывает край кадра.
    const pad = aspect < 1 ? 1.06 : 1.14;
    const pos = target.clone().addScaledVector(dir, dist * pad);
    const lift = view === 'top' ? 0 : dist * 0.055;
    pos.addScaledVector(upv, -lift);
    target.addScaledVector(upv, -lift);
    this.currentView = view;
    if (instant) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      this.viewTween = null;
    } else {
      this.viewTween = {
        start: performance.now(), dur: 520,
        fromPos: this.camera.position.clone(),
        toPos: pos,
        fromTarget: this.controls.target.clone(),
        toTarget: target,
      };
    }
  }

  screenshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  thumbnail(width = 360, height = 220) {
    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement;
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    const srcRatio = src.width / src.height;
    const dstRatio = width / height;
    let sx = 0, sy = 0, sw = src.width, sh = src.height;
    if (srcRatio > dstRatio) {
      sw = src.height * dstRatio;
      sx = (src.width - sw) / 2;
    } else {
      sh = src.width / dstRatio;
      sy = (src.height - sh) / 2;
    }
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, width, height);
    return c.toDataURL('image/jpeg', 0.72);
  }

  /* --------------------------------------------------------------- цикл */

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const aspect = w / h;
    const changed = Math.abs(aspect - this.camera.aspect) > 0.01;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    // Пока игрок не трогал камеру, кадр пересобирается под новый размер окна.
    if (changed && !this._cameraTouched) this.fit(this.currentView || 'iso', true);
  }

  _loop() {
    const tick = (now) => {
      this._animation = requestAnimationFrame(tick);
      if (this.viewTween) {
        const tw = this.viewTween;
        // Отсчёт от метки старта: на медленном рендере переход не растягивается.
        const k = Math.min(1, (now - tw.start) / tw.dur);
        const e = easeInOut(k);
        this.camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
        this.controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
        if (k >= 1) this.viewTween = null;
      }
      this.controls.update();
      const lim = this.field * 0.75;
      this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -lim, lim);
      this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -lim, lim);
      this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y, 0, Math.max(10, this.field * 0.4));
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  dispose() {
    cancelAnimationFrame(this._animation);
    this._disposeBoard();
    this.buckets.forEach((b) => b.mesh.dispose());
    this.renderer.dispose();
  }
}

