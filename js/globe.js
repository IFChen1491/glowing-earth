/**
 * globe.js
 * Three.js WebGL 發光 3D 地球引擎
 * - 程序化高解析地球貼圖 + 客製 GLSL Fresnel 大氣發光暈（常態冷青 / 風暴赤紅琥珀動態切換）
 * - 拖曳慣性旋轉、滾輪縮放、自動旋轉、平滑城市聚焦
 * - 3D 城市光標、流量光柱、可點擊 Raycast 感應球、2D 投影浮動標籤
 * - 城市間 3D 動態弧線與粒子流，流量風暴時自動強化選取城市的路徑與衝擊波環
 */
(function (global) {
  'use strict';

  const GLOBE_RADIUS = 100;
  const UP_VEC = new THREE.Vector3(0, 1, 0);

  function latLonToVector3(lat, lon, radius) {
    const phi = ((lon + 180) / 360) * Math.PI * 2;
    const theta = ((90 - lat) / 180) * Math.PI;
    const x = -radius * Math.cos(phi) * Math.sin(theta);
    const y = radius * Math.cos(theta);
    const z = radius * Math.sin(phi) * Math.sin(theta);
    return new THREE.Vector3(x, y, z);
  }

  function createGlowParticleTexture() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.6, 'rgba(180, 240, 255, 0.35)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  class GlowingEarthEngine {
    constructor(options) {
      this.container = options.container;
      this.labelsContainer = options.labelsContainer;
      this.simulator = options.simulator;
      this.onSelectCity = options.onSelectCity || function () {};
      this.onHoverCity = options.onHoverCity || function () {};

      this.width = this.container.clientWidth || 1280;
      this.height = this.container.clientHeight || 720;

      this.autoRotate = true;
      this.isDragging = false;
      this.isPinching = false;
      this.activePointers = new Map();
      this.lastPinchDist = 0;
      this.pointerDownPos = { x: 0, y: 0 };
      this.lastPointerPos = { x: 0, y: 0 };
      this.pointerMoved = false;
      this.velocity = { x: 0, y: 0 };
      this.baseCameraDistance = this._computeBaseDistance(this.width, this.height);
      this.cameraDistance = this.baseCameraDistance;
      this.targetCameraDistance = this.baseCameraDistance;

      this.focusTarget = null; // { rx, ry }
      this.clock = new THREE.Clock();
      this.stormBlend = 0; // 0 = 常態, 1 = 流量風暴

      this.cityObjects = {};
      this.hitTargets = [];
      this.routeObjects = [];
      this.labelEls = {};
      this.hoveredCityId = null;

      this._initScene();
      this._buildStarfield();
      this._buildEarth();
      this._buildAtmosphere();
      this._buildOrbitalRings();
      this._buildCities();
      this._buildShockwaves();
      this._buildRoutesAndParticles();
      this._buildLabels();
      this._bindEvents();

      // 初始朝向台北（亞太核心）
      this.focusCity(this.simulator.selectedCityId, true);
      this.syncVisualState();
      this._animate();
    }

    _initScene() {
      this.scene = new THREE.Scene();

      this.camera = new THREE.PerspectiveCamera(42, this.width / this.height, 1, 2000);
      this.camera.position.set(0, 0, this.cameraDistance);

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(this.width, this.height);
      this.renderer.setClearColor(0x000000, 0);
      this.container.appendChild(this.renderer.domElement);

      this.raycaster = new THREE.Raycaster();
      this.pointerNdc = new THREE.Vector2(-99, -99);

      // 主光組（柔和宇宙冷調光源）
      const ambient = new THREE.AmbientLight(0x8ec5ff, 0.85);
      this.scene.add(ambient);

      const keyLight = new THREE.DirectionalLight(0xcbeeff, 1.35);
      keyLight.position.set(220, 140, 260);
      this.scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
      rimLight.position.set(-240, -90, -140);
      this.scene.add(rimLight);
      this.rimLight = rimLight;

      // 地球整體容器（用於平滑旋轉）
      this.globeGroup = new THREE.Group();
      this.globeGroup.rotation.order = 'XYZ';
      this.scene.add(this.globeGroup);
    }

    _buildStarfield() {
      const count = 2200;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      let s = 918273;
      const rand = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };

      for (let i = 0; i < count; i++) {
        const r = 460 + rand() * 520;
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.cos(phi);
        positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

        const tint = rand();
        colors[i * 3] = tint > 0.75 ? 0.75 : 0.9;
        colors[i * 3 + 1] = tint > 0.4 ? 0.92 : 0.85;
        colors[i * 3 + 2] = 1.0;
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const mat = new THREE.PointsMaterial({
        size: 1.75,
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      });

      this.starfield = new THREE.Points(geom, mat);
      this.scene.add(this.starfield);
    }

    _buildEarth() {
      const { colorCanvas, specCanvas } = global.EarthMapFactory.createEarthTextures();
      const colorTex = new THREE.CanvasTexture(colorCanvas);
      colorTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      const specTex = new THREE.CanvasTexture(specCanvas);

      const earthGeom = new THREE.SphereGeometry(GLOBE_RADIUS, 72, 72);
      const earthMat = new THREE.MeshPhongMaterial({
        map: colorTex,
        emissiveMap: colorTex,
        emissive: new THREE.Color(0x2d8fd5),
        emissiveIntensity: 0.72,
        specularMap: specTex,
        specular: new THREE.Color(0x226688),
        shininess: 24
      });

      this.earthMesh = new THREE.Mesh(earthGeom, earthMat);
      this.globeGroup.add(this.earthMesh);

      // 微光科技經緯線外殼
      const gridGeom = new THREE.SphereGeometry(GLOBE_RADIUS + 0.35, 36, 18);
      const gridMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.065,
        depthWrite: false
      });
      this.gridShell = new THREE.Mesh(gridGeom, gridMat);
      this.globeGroup.add(this.gridShell);
    }

    _buildAtmosphere() {
      // 內層 Fresnel 邊緣發光
      const innerGeom = new THREE.SphereGeometry(GLOBE_RADIUS + 1.2, 64, 64);
      this.innerAtmoUniforms = {
        uColor: { value: new THREE.Color(0x22d3ee) },
        uIntensity: { value: 0.85 }
      };
      const innerMat = new THREE.ShaderMaterial({
        uniforms: this.innerAtmoUniforms,
        vertexShader: [
          'varying vec3 vNormal;',
          'varying vec3 vViewDir;',
          'void main() {',
          '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
          '  vNormal = normalize(normalMatrix * normal);',
          '  vViewDir = normalize(-mvPos.xyz);',
          '  gl_Position = projectionMatrix * mvPos;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uColor;',
          'uniform float uIntensity;',
          'varying vec3 vNormal;',
          'varying vec3 vViewDir;',
          'void main() {',
          '  float rim = 1.0 - max(dot(vNormal, vViewDir), 0.0);',
          '  float glow = pow(rim, 3.1) * uIntensity;',
          '  gl_FragColor = vec4(uColor, glow);',
          '}'
        ].join('\n'),
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        transparent: true,
        depthWrite: false
      });
      this.globeGroup.add(new THREE.Mesh(innerGeom, innerMat));

      // 外層大氣發光光環（Corona）
      const outerGeom = new THREE.SphereGeometry(GLOBE_RADIUS * 1.17, 64, 64);
      this.outerAtmoUniforms = {
        uColor: { value: new THREE.Color(0x0ea5e9) },
        uIntensity: { value: 1.05 }
      };
      const outerMat = new THREE.ShaderMaterial({
        uniforms: this.outerAtmoUniforms,
        vertexShader: [
          'varying vec3 vNormal;',
          'varying vec3 vViewDir;',
          'void main() {',
          '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
          '  vNormal = normalize(normalMatrix * normal);',
          '  vViewDir = normalize(-mvPos.xyz);',
          '  gl_Position = projectionMatrix * mvPos;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uColor;',
          'uniform float uIntensity;',
          'varying vec3 vNormal;',
          'varying vec3 vViewDir;',
          'void main() {',
          '  float intensity = pow(max(0.68 - dot(vNormal, -vViewDir), 0.0), 3.4) * uIntensity;',
          '  gl_FragColor = vec4(uColor, intensity);',
          '}'
        ].join('\n'),
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false
      });
      this.scene.add(new THREE.Mesh(outerGeom, outerMat));
    }

    _buildOrbitalRings() {
      this.orbitalGroup = new THREE.Group();
      const ring1Geom = new THREE.RingGeometry(GLOBE_RADIUS * 1.24, GLOBE_RADIUS * 1.246, 128);
      const ring1Mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.22,
        depthWrite: false
      });
      const ring1 = new THREE.Mesh(ring1Geom, ring1Mat);
      ring1.rotation.x = Math.PI * 0.43;
      ring1.rotation.y = 0.2;
      this.orbitalGroup.add(ring1);
      this.orbitalRing1 = ring1;

      const ring2Geom = new THREE.RingGeometry(GLOBE_RADIUS * 1.33, GLOBE_RADIUS * 1.334, 128);
      const ring2Mat = new THREE.MeshBasicMaterial({
        color: 0x818cf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.14,
        depthWrite: false
      });
      const ring2 = new THREE.Mesh(ring2Geom, ring2Mat);
      ring2.rotation.x = Math.PI * 0.57;
      ring2.rotation.z = -0.35;
      this.orbitalGroup.add(ring2);
      this.orbitalRing2 = ring2;

      this.scene.add(this.orbitalGroup);
    }

    _buildCities() {
      const cities = this.simulator.getCities();
      const coreGeom = new THREE.SphereGeometry(1.75, 20, 20);
      const haloGeom = new THREE.RingGeometry(2.3, 3.2, 32);
      const pillarGeom = new THREE.CylinderGeometry(0.45, 0.85, 1, 12);
      pillarGeom.translate(0, 0.5, 0); // 底部固定在原點，沿 +Y 伸展
      const hitGeom = new THREE.SphereGeometry(7.2, 16, 16);

      for (const city of cities) {
        const pos = latLonToVector3(city.lat, city.lon, GLOBE_RADIUS + 0.4);
        const normal = pos.clone().normalize();
        const group = new THREE.Group();
        group.position.copy(pos);
        group.quaternion.setFromUnitVectors(UP_VEC, normal);

        const coreMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const core = new THREE.Mesh(coreGeom, coreMat);
        group.add(core);

        const haloMat = new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
          depthWrite: false
        });
        const halo = new THREE.Mesh(haloGeom, haloMat);
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = 0.25;
        group.add(halo);

        const pillarMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const pillar = new THREE.Mesh(pillarGeom, pillarMat);
        pillar.scale.set(1, 8, 1);
        group.add(pillar);

        const hitMat = new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
          colorWrite: false
        });
        const hitMesh = new THREE.Mesh(hitGeom, hitMat);
        hitMesh.userData.cityId = city.id;
        group.add(hitMesh);
        this.hitTargets.push(hitMesh);

        this.globeGroup.add(group);
        this.cityObjects[city.id] = {
          city,
          pos,
          normal,
          group,
          core,
          halo,
          pillar,
          hitMesh
        };
      }
    }

    _buildShockwaves() {
      // 焦點城市三層擴散衝擊波環（常態微光雷達，風暴高能衝擊波）
      this.shockwaveGroup = new THREE.Group();
      this.shockwaveRings = [];
      const ringGeom = new THREE.RingGeometry(2.6, 3.55, 48);

      for (let i = 0; i < 3; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const mesh = new THREE.Mesh(ringGeom, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.55 + i * 0.08;
        this.shockwaveGroup.add(mesh);
        this.shockwaveRings.push({ mesh, mat, phaseOffset: i / 3 });
      }

      // 焦點城市垂直能量光束（風暴模式下明顯升高）
      const beamGeom = new THREE.CylinderGeometry(0.18, 1.4, 46, 16, 1, true);
      beamGeom.translate(0, 23, 0);
      this.focusBeamMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.25,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      this.focusBeam = new THREE.Mesh(beamGeom, this.focusBeamMat);
      this.shockwaveGroup.add(this.focusBeam);

      this.globeGroup.add(this.shockwaveGroup);
    }

    _buildRoutesAndParticles() {
      const routes = this.simulator.getRoutes();
      const particleTex = createGlowParticleTexture();

      this.particlesPerRoute = 12; // 常態啟用前 3 顆，風暴強化路徑全開 12 顆高能脈衝
      const totalParticles = routes.length * this.particlesPerRoute;
      const pPositions = new Float32Array(totalParticles * 3);
      const pColors = new Float32Array(totalParticles * 3);

      for (let rIdx = 0; rIdx < routes.length; rIdx++) {
        const route = routes[rIdx];
        const fromCity = this.simulator.getCity(route.from);
        const toCity = this.simulator.getCity(route.to);
        const pFrom = latLonToVector3(fromCity.lat, fromCity.lon, GLOBE_RADIUS + 0.6);
        const pTo = latLonToVector3(toCity.lat, toCity.lon, GLOBE_RADIUS + 0.6);
        const dist = pFrom.distanceTo(pTo);
        const mid = pFrom.clone().add(pTo).multiplyScalar(0.5);
        const arcAltitude = GLOBE_RADIUS + Math.min(72, 16 + dist * 0.27);
        mid.normalize().multiplyScalar(arcAltitude);

        const curve = new THREE.QuadraticBezierCurve3(pFrom, mid, pTo);
        const linePoints = curve.getPoints(56);
        const lineGeom = new THREE.BufferGeometry().setFromPoints(linePoints);
        const lineMat = new THREE.LineBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const line = new THREE.Line(lineGeom, lineMat);
        this.globeGroup.add(line);

        // 高亮與風暴模式用的發光能量管
        const tubeGeom = new THREE.TubeGeometry(curve, 48, 0.52, 8, false);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const tube = new THREE.Mesh(tubeGeom, tubeMat);
        this.globeGroup.add(tube);

        const particles = [];
        for (let i = 0; i < this.particlesPerRoute; i++) {
          particles.push({
            t: i / this.particlesPerRoute,
            speed: 0.14 + (i % 4) * 0.025
          });
        }

        this.routeObjects.push({
          route,
          curve,
          line,
          lineMat,
          tube,
          tubeMat,
          particles,
          baseParticleIndex: rIdx * this.particlesPerRoute
        });
      }

      this.particleGeom = new THREE.BufferGeometry();
      this.particleGeom.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
      this.particleGeom.setAttribute('color', new THREE.BufferAttribute(pColors, 3));

      this.particleMat = new THREE.PointsMaterial({
        size: 5.2,
        map: particleTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });

      this.particlePoints = new THREE.Points(this.particleGeom, this.particleMat);
      this.globeGroup.add(this.particlePoints);
    }

    _buildLabels() {
      const cities = this.simulator.getCities();
      this.labelsContainer.innerHTML = '';

      for (const city of cities) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'globe-city-tag';
        el.dataset.cityId = city.id;
        el.innerHTML =
          '<span class="tag-dot"></span>' +
          '<span class="tag-name">' + city.name + '</span>' +
          '<span class="tag-metric" data-role="metric">--</span>';
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          this.onSelectCity(city.id, { fromGlobe: true });
        });
        this.labelsContainer.appendChild(el);
        this.labelEls[city.id] = el;
      }
    }

    _computeBaseDistance(w, h) {
      const aspect = Math.max(0.55, (w || 1) / Math.max(1, h || 1));
      if (aspect >= 1) return 328;
      return Math.min(470, Math.round(338 / aspect));
    }

    _getZoomBounds() {
      const base = this.baseCameraDistance || 328;
      return {
        min: Math.max(215, Math.round(base * 0.68)),
        max: Math.max(430, Math.round(base * 1.38))
      };
    }

    _bindEvents() {
      const dom = this.renderer.domElement;

      const getPinchDistance = () => {
        const pts = Array.from(this.activePointers.values());
        if (pts.length < 2) return 0;
        return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      };

      dom.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (dom.setPointerCapture) {
          try { dom.setPointerCapture(e.pointerId); } catch (_) {}
        }

        this.focusTarget = null;
        if (this.activePointers.size >= 2) {
          this.isPinching = true;
          this.isDragging = false;
          this.pointerMoved = true;
          this.lastPinchDist = getPinchDistance();
          dom.classList.add('is-dragging');
          return;
        }

        this.isDragging = true;
        this.isPinching = false;
        this.pointerMoved = false;
        this.pointerDownPos = { x: e.clientX, y: e.clientY };
        this.lastPointerPos = { x: e.clientX, y: e.clientY };
        dom.classList.add('is-dragging');
      });

      dom.addEventListener('pointermove', (e) => {
        const rect = dom.getBoundingClientRect();
        this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        if (this.activePointers.has(e.pointerId)) {
          this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }

        if (this.isPinching && this.activePointers.size >= 2) {
          const dist = getPinchDistance();
          if (this.lastPinchDist > 0 && dist > 0) {
            const delta = dist - this.lastPinchDist;
            const bounds = this._getZoomBounds();
            this.targetCameraDistance = Math.max(
              bounds.min,
              Math.min(bounds.max, this.targetCameraDistance - delta * 0.9)
            );
          }
          this.lastPinchDist = dist;
          return;
        }

        if (this.isDragging && this.activePointers.size === 1) {
          const dx = e.clientX - this.lastPointerPos.x;
          const dy = e.clientY - this.lastPointerPos.y;
          const totalDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
          if (totalDist > (e.pointerType === 'touch' ? 8 : 5)) {
            this.pointerMoved = true;
          }

          const rotFactor = e.pointerType === 'touch' ? 0.0068 : 0.0055;
          this.globeGroup.rotation.y += dx * rotFactor;
          this.globeGroup.rotation.x = Math.max(-1.05, Math.min(1.05, this.globeGroup.rotation.x + dy * rotFactor));
          this.velocity.y = dx * 0.0014;
          this.velocity.x = dy * 0.0014;
          this.lastPointerPos = { x: e.clientX, y: e.clientY };
          return;
        }

        if (e.pointerType === 'mouse') {
          const hitCityId = this._pickCityFromNdc(this.pointerNdc, false);
          if (hitCityId !== this.hoveredCityId) {
            this.hoveredCityId = hitCityId;
            dom.style.cursor = hitCityId ? 'pointer' : 'grab';
            this.onHoverCity(hitCityId);
          }
        }
      });

      const endPointer = (e, isCancel) => {
        const wasTracking = this.activePointers.has(e.pointerId);
        this.activePointers.delete(e.pointerId);
        if (!wasTracking && !this.isDragging && !this.isPinching) return;

        if (this.isPinching) {
          if (this.activePointers.size < 2) {
            this.isPinching = false;
            this.lastPinchDist = 0;
            if (this.activePointers.size === 1) {
              const remaining = Array.from(this.activePointers.values())[0];
              this.lastPointerPos = { x: remaining.x, y: remaining.y };
              this.isDragging = true;
            } else {
              this.isDragging = false;
              dom.classList.remove('is-dragging');
            }
          }
          return;
        }

        const shouldPick = this.isDragging && !this.pointerMoved && !isCancel;
        this.isDragging = false;
        dom.classList.remove('is-dragging');

        if (shouldPick) {
          const rect = dom.getBoundingClientRect();
          const clickNdc = new THREE.Vector2(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1
          );
          const hitCityId = this._pickCityFromNdc(clickNdc, e.pointerType === 'touch');
          if (hitCityId) {
            this.onSelectCity(hitCityId, { fromGlobe: true });
          }
        }
      };

      dom.addEventListener('pointerup', (e) => endPointer(e, false));
      dom.addEventListener('pointercancel', (e) => endPointer(e, true));

      dom.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const bounds = this._getZoomBounds();
          this.targetCameraDistance = Math.max(
            bounds.min,
            Math.min(bounds.max, this.targetCameraDistance + e.deltaY * 0.16)
          );
        },
        { passive: false }
      );

      window.addEventListener('resize', () => this.resize());
      if (typeof ResizeObserver !== 'undefined') {
        this._resizeObserver = new ResizeObserver(() => this.resize());
        this._resizeObserver.observe(this.container);
      }
    }

    _pickCityFromNdc(ndc, isTouch) {
      this.globeGroup.updateMatrixWorld(true);
      this.raycaster.setFromCamera(ndc, this.camera);
      const intersects = this.raycaster.intersectObjects(this.hitTargets, false);

      // 1. 優先使用 3D Raycaster 精準命中面向鏡頭的城市
      for (const hit of intersects) {
        const cityId = hit.object.userData.cityId;
        const obj = this.cityObjects[cityId];
        if (!obj) continue;
        const worldPos = obj.pos.clone().applyMatrix4(this.globeGroup.matrixWorld);
        const worldNormal = worldPos.clone().normalize();
        const camDir = this.camera.position.clone().sub(worldPos).normalize();
        if (worldNormal.dot(camDir) > 0.05) {
          return cityId;
        }
      }

      // 2. 輔以 2D 螢幕距離容錯（觸控 34px／滑鼠 26px），讓旋轉後點選地球光點更順手
      const clickX = (ndc.x * 0.5 + 0.5) * this.width;
      const clickY = (-ndc.y * 0.5 + 0.5) * this.height;
      let bestId = null;
      let bestDist = isTouch ? 34 : 26;
      for (const city of this.simulator.getCities()) {
        const obj = this.cityObjects[city.id];
        const worldPos = obj.pos.clone().applyMatrix4(this.globeGroup.matrixWorld);
        const worldNormal = worldPos.clone().normalize();
        const camDir = this.camera.position.clone().sub(worldPos).normalize();
        if (worldNormal.dot(camDir) <= 0.08) continue;
        const proj = worldPos.project(this.camera);
        const px = (proj.x * 0.5 + 0.5) * this.width;
        const py = (-proj.y * 0.5 + 0.5) * this.height;
        const d = Math.hypot(px - clickX, py - clickY);
        if (d < bestDist) {
          bestDist = d;
          bestId = city.id;
        }
      }
      return bestId;
    }

    resize() {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      if (!w || !h) return;
      const prevBase = this.baseCameraDistance || 328;
      this.width = w;
      this.height = h;
      this.baseCameraDistance = this._computeBaseDistance(w, h);
      const bounds = this._getZoomBounds();
      if (Math.abs(this.targetCameraDistance - prevBase) < 12) {
        this.targetCameraDistance = this.baseCameraDistance;
      } else {
        this.targetCameraDistance = Math.max(bounds.min, Math.min(bounds.max, this.targetCameraDistance));
      }
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    zoomBy(delta) {
      const bounds = this._getZoomBounds();
      this.targetCameraDistance = Math.max(
        bounds.min,
        Math.min(bounds.max, this.targetCameraDistance + delta)
      );
    }

    setAutoRotate(enabled) {
      this.autoRotate = Boolean(enabled);
    }

    resetView() {
      this.baseCameraDistance = this._computeBaseDistance(this.width, this.height);
      this.targetCameraDistance = this.baseCameraDistance;
      this.velocity.x = 0;
      this.velocity.y = 0;
      this.focusCity(this.simulator.selectedCityId, false);
    }

    focusCity(cityId, immediate) {
      const obj = this.cityObjects[cityId];
      if (!obj) return;
      const v = obj.pos;
      const targetRy = Math.atan2(-v.x, v.z);
      const horiz = Math.sqrt(v.x * v.x + v.z * v.z);
      const targetRx = Math.max(-0.95, Math.min(0.95, Math.atan2(v.y, horiz) * 0.82));

      if (immediate) {
        this.globeGroup.rotation.y = targetRy;
        this.globeGroup.rotation.x = targetRx;
        this.focusTarget = null;
      } else {
        this.focusTarget = { rx: targetRx, ry: targetRy };
        this.velocity.x = 0;
        this.velocity.y = 0;
      }
    }

    syncVisualState() {
      const selectedId = this.simulator.selectedCityId;
      const isStorm = this.simulator.mode === 'storm';

      // 更新焦點城市衝擊波位置
      const selectedObj = this.cityObjects[selectedId];
      if (selectedObj) {
        this.shockwaveGroup.position.copy(selectedObj.pos);
        this.shockwaveGroup.quaternion.setFromUnitVectors(UP_VEC, selectedObj.normal);
      }

      // 更新城市光標顏色、高度與 2D 標籤
      for (const city of this.simulator.getCities()) {
        const obj = this.cityObjects[city.id];
        const st = this.simulator.getCityState(city.id);
        const isSelected = city.id === selectedId;
        const isHovered = city.id === this.hoveredCityId;

        const baseColor = isSelected
          ? isStorm
            ? 0xff3b5c
            : 0x67e8f9
          : isStorm && st.loadPct > 70
          ? 0xfb923c
          : 0x38bdf8;

        obj.core.material.color.setHex(baseColor);
        const coreScale = isSelected ? (isStorm ? 1.65 : 1.38) : isHovered ? 1.25 : 1.0;
        obj.core.scale.setScalar(coreScale);

        obj.halo.material.color.setHex(isSelected ? (isStorm ? 0xff6b6b : 0xa5f3fc) : 0x38bdf8);
        obj.halo.scale.setScalar(isSelected ? 1.45 : 1.0);

        const heightScale = isSelected
          ? isStorm
            ? 24 + (st.totalGbps / 120) * 3.5
            : 12 + (st.totalGbps / 140) * 2.5
          : 5 + (st.totalGbps / 150) * 2.2;
        obj.pillar.scale.set(isSelected ? (isStorm ? 1.7 : 1.35) : 0.9, Math.min(44, heightScale), isSelected ? (isStorm ? 1.7 : 1.35) : 0.9);
        obj.pillar.material.color.setHex(isSelected && isStorm ? 0xff4d6d : isSelected ? 0x67e8f9 : 0x22d3ee);
        obj.pillar.material.opacity = isSelected ? 0.95 : 0.55;

        const tagEl = this.labelEls[city.id];
        if (tagEl) {
          tagEl.classList.toggle('is-selected', isSelected);
          tagEl.classList.toggle('is-storm', isSelected && isStorm);
          const metricEl = tagEl.querySelector('[data-role="metric"]');
          if (metricEl) {
            metricEl.textContent = st.totalGbps.toFixed(0) + ' Gbps';
          }
        }
      }

      // 更新路線視覺層級（常態高亮 vs 風暴強化路徑，跟隨選取城市）
      for (const ro of this.routeObjects) {
        const touchesSelected = ro.route.from === selectedId || ro.route.to === selectedId;
        const isOutgoing = ro.route.from === selectedId;

        if (touchesSelected && isStorm) {
          ro.lineMat.color.setHex(isOutgoing ? 0xff9f1c : 0xff3b5c);
          ro.lineMat.opacity = 0.95;
          ro.tubeMat.color.setHex(isOutgoing ? 0xff7b00 : 0xff2a55);
          ro.tubeMat.opacity = 0.68;
          ro.tube.visible = true;
        } else if (touchesSelected) {
          ro.lineMat.color.setHex(isOutgoing ? 0x818cf8 : 0x22d3ee);
          ro.lineMat.opacity = 0.88;
          ro.tubeMat.color.setHex(isOutgoing ? 0x818cf8 : 0x38bdf8);
          ro.tubeMat.opacity = 0.34;
          ro.tube.visible = true;
        } else {
          ro.lineMat.color.setHex(isStorm ? 0x475569 : 0x1e40af);
          ro.lineMat.opacity = isStorm ? 0.14 : 0.24;
          ro.tube.visible = false;
        }
      }
    }

    // 供互動與自動化測試查詢可見城市螢幕座標（回傳視窗 CSS 像素座標）
    getVisibleCityScreenPositions() {
      this.globeGroup.updateMatrixWorld(true);
      const rect = this.renderer.domElement.getBoundingClientRect();
      const out = {};
      for (const city of this.simulator.getCities()) {
        const obj = this.cityObjects[city.id];
        const worldPos = obj.pos.clone().applyMatrix4(this.globeGroup.matrixWorld);
        const worldNormal = worldPos.clone().normalize();
        const camDir = this.camera.position.clone().sub(worldPos).normalize();
        const facing = worldNormal.dot(camDir);
        const proj = worldPos.clone().project(this.camera);
        out[city.id] = {
          id: city.id,
          name: city.name,
          visible: facing > 0.12 && proj.z < 1,
          facing: Number(facing.toFixed(3)),
          x: Math.round(rect.left + ((proj.x + 1) * 0.5) * rect.width),
          y: Math.round(rect.top + ((-proj.y + 1) * 0.5) * rect.height)
        };
      }
      return out;
    }

    _updateLabels() {
      this.globeGroup.updateMatrixWorld(true);
      const selectedId = this.simulator.selectedCityId;

      for (const city of this.simulator.getCities()) {
        const obj = this.cityObjects[city.id];
        const el = this.labelEls[city.id];
        if (!el) continue;

        const tipOffset = obj.normal.clone().multiplyScalar(city.id === selectedId ? 6.5 : 4.2);
        const worldPos = obj.pos.clone().add(tipOffset).applyMatrix4(this.globeGroup.matrixWorld);
        const worldNormal = obj.pos.clone().applyMatrix4(this.globeGroup.matrixWorld).normalize();
        const camDir = this.camera.position.clone().sub(worldPos).normalize();
        const facing = worldNormal.dot(camDir);

        if (facing <= 0.08) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const projected = worldPos.project(this.camera);
        const x = (projected.x * 0.5 + 0.5) * this.width;
        const y = (-projected.y * 0.5 + 0.5) * this.height;
        const alpha = Math.min(1, (facing - 0.08) * 3.0);

        el.style.transform = 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0) translate(-50%, -115%)';
        el.style.opacity = alpha.toFixed(2);
        el.style.pointerEvents = facing > 0.18 ? 'auto' : 'none';
        el.style.zIndex = city.id === selectedId ? '20' : String(Math.round(5 + facing * 10));
      }
    }

    _animate() {
      this._rafId = requestAnimationFrame(() => this._animate());

      const dt = Math.min(0.05, this.clock.getDelta());
      const elapsed = this.clock.elapsedTime;
      const isStorm = this.simulator.mode === 'storm';
      const selectedId = this.simulator.selectedCityId;

      // 平滑切換常態／風暴大氣配色
      const targetBlend = isStorm ? 1 : 0;
      this.stormBlend += (targetBlend - this.stormBlend) * Math.min(1, dt * 4.5);

      const normalInner = new THREE.Color(0x22d3ee);
      const stormInner = new THREE.Color(0xff3b5c);
      const normalOuter = new THREE.Color(0x0ea5e9);
      const stormOuter = new THREE.Color(0xff5e3a);

      this.innerAtmoUniforms.uColor.value.copy(normalInner).lerp(stormInner, this.stormBlend);
      this.innerAtmoUniforms.uIntensity.value = 0.86 + this.stormBlend * 0.45 + (isStorm ? Math.sin(elapsed * 6) * 0.12 : 0);
      this.outerAtmoUniforms.uColor.value.copy(normalOuter).lerp(stormOuter, this.stormBlend);
      this.outerAtmoUniforms.uIntensity.value = 1.05 + this.stormBlend * 0.35;
      this.rimLight.color.copy(normalOuter).lerp(stormInner, this.stormBlend);
      this.orbitalRing1.material.color.copy(normalInner).lerp(stormOuter, this.stormBlend);

      // 地球旋轉控制（聚焦動畫 / 慣性 / 自動緩慢旋轉）
      if (this.focusTarget) {
        const deltaY = ((this.focusTarget.ry - this.globeGroup.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        const deltaX = this.focusTarget.rx - this.globeGroup.rotation.x;
        this.globeGroup.rotation.y += deltaY * Math.min(1, dt * 5.2);
        this.globeGroup.rotation.x += deltaX * Math.min(1, dt * 5.2);
        if (Math.abs(deltaY) < 0.004 && Math.abs(deltaX) < 0.004) {
          this.focusTarget = null;
        }
      } else if (!this.isDragging) {
        if (Math.abs(this.velocity.x) > 0.0001 || Math.abs(this.velocity.y) > 0.0001) {
          this.globeGroup.rotation.y += this.velocity.y;
          this.globeGroup.rotation.x = Math.max(-1.05, Math.min(1.05, this.globeGroup.rotation.x + this.velocity.x));
          this.velocity.x *= 0.85;
          this.velocity.y *= 0.85;
        } else if (this.autoRotate) {
          this.globeGroup.rotation.y += dt * (isStorm ? 0.095 : 0.055);
        }
      }

      // 攝影機平滑縮放
      this.cameraDistance += (this.targetCameraDistance - this.cameraDistance) * Math.min(1, dt * 8);
      this.camera.position.z = this.cameraDistance;

      // 軌道環與星空微幅自轉
      this.orbitalRing1.rotation.z += dt * (isStorm ? 0.16 : 0.05);
      this.orbitalRing2.rotation.z -= dt * (isStorm ? 0.11 : 0.035);
      this.starfield.rotation.y += dt * 0.006;

      // 焦點城市三層衝擊波環動畫
      const waveSpeed = isStorm ? 1.25 : 0.45;
      const maxWaveScale = isStorm ? 6.8 : 2.8;
      for (const ring of this.shockwaveRings) {
        const p = (elapsed * waveSpeed + ring.phaseOffset) % 1;
        const sc = 1 + p * maxWaveScale;
        ring.mesh.scale.setScalar(sc);
        ring.mat.opacity = Math.pow(1 - p, 1.5) * (isStorm ? 0.92 : 0.55);
        ring.mat.color.setHex(isStorm ? (p < 0.4 ? 0xffbe0b : 0xff2a55) : 0x22d3ee);
      }

      // 焦點光束脈動
      this.focusBeamMat.color.setHex(isStorm ? 0xff4d6d : 0x38bdf8);
      this.focusBeamMat.opacity = isStorm ? 0.38 + Math.sin(elapsed * 8) * 0.14 : 0.14;
      this.focusBeam.scale.set(isStorm ? 1.35 : 0.7, isStorm ? 1.25 + Math.sin(elapsed * 7) * 0.15 : 0.52, isStorm ? 1.35 : 0.7);

      // 動態更新所有弧線粒子流
      const posAttr = this.particleGeom.getAttribute('position');
      const colAttr = this.particleGeom.getAttribute('color');
      const tmpPoint = new THREE.Vector3();

      this.particleMat.size = isStorm ? 6.4 : 4.8;

      for (const ro of this.routeObjects) {
        const touchesSelected = ro.route.from === selectedId || ro.route.to === selectedId;
        const isOutgoing = ro.route.from === selectedId;
        const activeCount = touchesSelected ? (isStorm ? 12 : 5) : 2;
        const speedMult = touchesSelected ? (isStorm ? 2.85 : 1.35) : 0.65;

        // 顏色設定
        let rCol = 0.22, gCol = 0.74, bCol = 0.97;
        if (touchesSelected && isStorm) {
          if (isOutgoing) {
            rCol = 1.0; gCol = 0.68; bCol = 0.12;
          } else {
            rCol = 1.0; gCol = 0.22; bCol = 0.38;
          }
        } else if (touchesSelected) {
          if (isOutgoing) {
            rCol = 0.62; gCol = 0.66; bCol = 1.0;
          } else {
            rCol = 0.25; gCol = 0.96; bCol = 0.98;
          }
        } else {
          rCol = 0.18; gCol = 0.45; bCol = 0.72;
        }

        // 風暴強化路徑閃爍呼吸效果
        if (touchesSelected && isStorm) {
          ro.tubeMat.opacity = 0.54 + Math.sin(elapsed * 9 + ro.baseParticleIndex) * 0.22;
        }

        for (let i = 0; i < ro.particles.length; i++) {
          const p = ro.particles[i];
          const idx = ro.baseParticleIndex + i;
          if (i < activeCount) {
            p.t = (p.t + dt * p.speed * speedMult) % 1;
            ro.curve.getPoint(p.t, tmpPoint);
            posAttr.setXYZ(idx, tmpPoint.x, tmpPoint.y, tmpPoint.z);
            const bright = touchesSelected && isStorm && i % 3 === 0 ? 1.25 : 1.0;
            colAttr.setXYZ(idx, Math.min(1, rCol * bright), Math.min(1, gCol * bright), Math.min(1, bCol * bright));
          } else {
            // 隱藏未啟用粒子（放於地球核心內）
            posAttr.setXYZ(idx, 0, 0, 0);
            colAttr.setXYZ(idx, 0, 0, 0);
          }
        }
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      this.renderer.render(this.scene, this.camera);
      this._updateLabels();
    }
  }

  global.GlowingEarthEngine = GlowingEarthEngine;
})(window);
