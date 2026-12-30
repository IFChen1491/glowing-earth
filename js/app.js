/**
 * app.js
 * 發光地球大屏主控制器：綁定左側城市節點清單、頂部戰情 KPI、模式切換（常態／流量風暴）、
 * 右側城市詳情與趨勢圖、城市間流向列表，並與 3D Three.js 地球雙向同步。
 */
(function (global) {
  'use strict';

  function initApp() {
    const canvasHost = document.getElementById('globe-canvas-host');
    const labelsHost = document.getElementById('globe-labels');
    const webglFallback = document.getElementById('webgl-fallback');

    const simulator = new global.TrafficData.TrafficSimulator();
    const chart = new global.TrafficTrendChart(document.getElementById('trend-chart'));

    let globe = null;
    try {
      globe = new global.GlowingEarthEngine({
        container: canvasHost,
        labelsContainer: labelsHost,
        simulator,
        onSelectCity: (cityId, meta) => selectCity(cityId, meta),
        onHoverCity: () => {}
      });
    } catch (err) {
      if (webglFallback) {
        webglFallback.hidden = false;
        webglFallback.querySelector('[data-role="error"]').textContent = String(err && err.message ? err.message : err);
      }
      console.error('[GlowingEarth] WebGL 初始化失敗：', err);
    }

    // DOM 參照
    const els = {
      root: document.body,
      kpiTotalTbps: document.getElementById('kpi-total-tbps'),
      kpiActiveRoutes: document.getElementById('kpi-active-routes'),
      kpiFocusCity: document.getElementById('kpi-focus-city'),
      kpiStatusText: document.getElementById('kpi-status-text'),
      kpiStatusDot: document.getElementById('kpi-status-dot'),
      clockText: document.getElementById('header-clock'),

      mobileKpiTbps: document.getElementById('mobile-kpi-tbps'),
      mobileKpiRoutes: document.getElementById('mobile-kpi-routes'),
      mobileKpiFocus: document.getElementById('mobile-kpi-focus'),
      mobileKpiDot: document.getElementById('mobile-kpi-dot'),
      mobileKpiStatus: document.getElementById('mobile-kpi-status'),
      mobileClock: document.getElementById('mobile-clock'),

      btnNormal: document.getElementById('btn-mode-normal'),
      btnStorm: document.getElementById('btn-mode-storm'),
      btnAutoRotate: document.getElementById('btn-auto-rotate'),
      btnResetView: document.getElementById('btn-reset-view'),
      btnMobileRotate: document.getElementById('btn-mobile-rotate'),
      btnMobileReset: document.getElementById('btn-mobile-reset'),
      btnZoomIn: document.getElementById('btn-zoom-in'),
      btnZoomOut: document.getElementById('btn-zoom-out'),

      stormBanner: document.getElementById('storm-banner'),
      stormBannerCity: document.getElementById('storm-banner-city'),
      stormBannerSpike: document.getElementById('storm-banner-spike'),

      cityList: document.getElementById('city-list'),

      detailCityName: document.getElementById('detail-city-name'),
      detailCitySub: document.getElementById('detail-city-sub'),
      detailCityBadge: document.getElementById('detail-city-badge'),
      detailCoords: document.getElementById('detail-coords'),

      metricIn: document.getElementById('metric-in-gbps'),
      metricOut: document.getElementById('metric-out-gbps'),
      metricTotal: document.getElementById('metric-total-gbps'),
      metricLatency: document.getElementById('metric-latency-ms'),
      metricLoad: document.getElementById('metric-load-pct'),
      metricPackets: document.getElementById('metric-packets-mpps'),
      metricSpikeTag: document.getElementById('metric-spike-tag'),

      chartSubtitle: document.getElementById('chart-subtitle'),
      routesList: document.getElementById('routes-list'),
      routesCount: document.getElementById('routes-count')
    };

    function formatCoord(lat, lon) {
      const ns = lat >= 0 ? 'N' : 'S';
      const ew = lon >= 0 ? 'E' : 'W';
      return Math.abs(lat).toFixed(2) + '°' + ns + ' / ' + Math.abs(lon).toFixed(2) + '°' + ew;
    }

    let cityCardsBuilt = false;
    const cityCardEls = {};

    function renderCityList() {
      const cities = simulator.getCities();
      const selectedId = simulator.selectedCityId;
      const isStorm = simulator.mode === 'storm';

      if (!cityCardsBuilt) {
        const frag = document.createDocumentFragment();
        for (const city of cities) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'city-card';
          btn.dataset.cityId = city.id;
          btn.innerHTML =
            '<div class="city-card-top">' +
              '<div class="city-card-title">' +
                '<span class="city-dot"></span>' +
                '<span class="city-zh">' + city.name + '</span>' +
                '<span class="city-code">' + city.code + '</span>' +
              '</div>' +
              '<span class="city-total"><span data-role="total">--</span> <small>Gbps</small></span>' +
            '</div>' +
            '<div class="city-card-meta">' +
              '<span>' + city.region + '</span>' +
              '<span class="city-load" data-role="load">--</span>' +
            '</div>' +
            '<div class="city-load-track"><div class="city-load-fill" data-role="bar" style="width:20%"></div></div>';
          btn.addEventListener('click', () => selectCity(city.id, { fromSidebar: true }));
          frag.appendChild(btn);
          cityCardEls[city.id] = {
            btn,
            total: btn.querySelector('[data-role="total"]'),
            load: btn.querySelector('[data-role="load"]'),
            bar: btn.querySelector('[data-role="bar"]')
          };
        }
        els.cityList.innerHTML = '';
        els.cityList.appendChild(frag);
        cityCardsBuilt = true;
      }

      for (const city of cities) {
        const st = simulator.getCityState(city.id);
        const isSelected = city.id === selectedId;
        const isStormFocus = isSelected && isStorm;
        const refs = cityCardEls[city.id];
        if (!refs) continue;

        refs.btn.classList.toggle('is-selected', isSelected);
        refs.btn.classList.toggle('is-storm', isStormFocus);
        refs.btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        refs.total.textContent = st.totalGbps.toFixed(1);
        refs.load.textContent = (isStormFocus ? '風暴尖峰 ' : '負載 ') + st.loadPct + '%';
        refs.bar.style.width = Math.min(100, Math.max(12, st.loadPct)) + '%';
      }
    }

    let renderedRoutesCityId = null;
    let routeRowEls = {};

    function renderSelectedCityDetail() {
      const city = simulator.getSelectedCity();
      const st = simulator.getCityState(city.id);
      const isStorm = simulator.mode === 'storm';

      els.detailCityName.textContent = city.name + ' ' + city.code;
      els.detailCitySub.textContent = city.enName + '・' + city.region;
      els.detailCoords.textContent = formatCoord(city.lat, city.lon);

      els.detailCityBadge.textContent = isStorm ? '⚡ 流量風暴焦點' : '常態運作中';
      els.detailCityBadge.className = 'status-pill ' + (isStorm ? 'is-storm' : 'is-normal');

      els.metricIn.textContent = st.inGbps.toFixed(1);
      els.metricOut.textContent = st.outGbps.toFixed(1);
      els.metricTotal.textContent = st.totalGbps.toFixed(1);
      els.metricLatency.textContent = st.latencyMs.toFixed(1) + ' ms';
      els.metricLoad.textContent = st.loadPct + '%';
      els.metricPackets.textContent = st.packetMpps.toFixed(1) + ' Mpps';

      const spikeSign = st.peakSpikePct >= 0 ? '+' : '';
      els.metricSpikeTag.textContent = isStorm
        ? '飆升 ' + spikeSign + st.peakSpikePct + '%'
        : '浮動 ' + spikeSign + st.peakSpikePct + '%';
      els.metricSpikeTag.className = 'spike-tag ' + (isStorm ? 'is-storm' : '');

      els.chartSubtitle.textContent = city.name + '（' + city.code + '）即時進出趨勢・模擬資料';
      chart.render(city, st, simulator.mode);

      // 城市間流向清單（僅於切換城市時重建 DOM，定時刷新只就地更新數值，避免手機點擊中斷）
      const routes = simulator.getRoutesForCity(city.id);
      els.routesCount.textContent = routes.length + ' 條聯通路徑';
      const maxRouteGbps = Math.max(1, ...routes.map((r) => r.currentGbps));

      if (renderedRoutesCityId !== city.id) {
        const frag = document.createDocumentFragment();
        routeRowEls = {};
        for (const route of routes) {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = 'route-row ' + (route.direction === 'in' ? 'dir-in' : 'dir-out');
          row.dataset.peerId = route.peerId;
          row.title = '點擊切換檢視 ' + route.peerName;

          const arrow = route.direction === 'out' ? city.name + ' → ' + route.peerName : route.peerName + ' → ' + city.name;
          row.innerHTML =
            '<div class="route-row-top">' +
              '<span class="route-dir-badge">' + route.directionLabel + '</span>' +
              '<span class="route-pair">' + arrow + '</span>' +
              '<span class="route-gbps" data-role="gbps">-- Gbps</span>' +
            '</div>' +
            '<div class="route-row-sub">' +
              '<span class="route-cable">' + route.cable + '</span>' +
              '<span class="route-state" data-role="state">常態傳輸</span>' +
            '</div>' +
            '<div class="route-bar-track"><div class="route-bar-fill" data-role="bar" style="width:20%"></div></div>';

          row.addEventListener('click', () => selectCity(route.peerId, { fromRoute: true }));
          frag.appendChild(row);
          routeRowEls[route.id] = {
            row,
            gbps: row.querySelector('[data-role="gbps"]'),
            state: row.querySelector('[data-role="state"]'),
            bar: row.querySelector('[data-role="bar"]')
          };
        }
        els.routesList.innerHTML = '';
        els.routesList.appendChild(frag);
        renderedRoutesCityId = city.id;
      }

      for (const route of routes) {
        const refs = routeRowEls[route.id];
        if (!refs) continue;
        const pct = Math.min(100, Math.round((route.currentGbps / maxRouteGbps) * 100));
        refs.row.classList.toggle('is-storm', isStorm);
        refs.gbps.textContent = route.currentGbps.toFixed(1) + ' Gbps';
        refs.state.textContent = isStorm ? '風暴強化路徑' : '常態傳輸';
        refs.bar.style.width = pct + '%';
      }
    }

    function renderHeaderAndMode() {
      const summary = simulator.getGlobalSummary();
      const isStorm = summary.mode === 'storm';
      const city = summary.selectedCity;
      const st = simulator.getCityState(city.id);

      els.root.classList.toggle('mode-storm', isStorm);
      els.kpiTotalTbps.textContent = summary.totalTbps + ' Tbps';
      els.kpiActiveRoutes.textContent = summary.activeRoutes + ' 條';
      els.kpiFocusCity.textContent = city.name + '（' + city.code + '）';
      els.kpiStatusText.textContent = isStorm ? '流量風暴警戒' : '全球常態監控';
      els.kpiStatusDot.className = 'kpi-dot ' + (isStorm ? 'is-storm' : 'is-normal');

      if (els.mobileKpiTbps) els.mobileKpiTbps.textContent = summary.totalTbps + ' Tbps';
      if (els.mobileKpiRoutes) els.mobileKpiRoutes.textContent = summary.activeRoutes + ' 條';
      if (els.mobileKpiFocus) els.mobileKpiFocus.textContent = city.name + '（' + city.code + '）';
      if (els.mobileKpiStatus) els.mobileKpiStatus.textContent = isStorm ? '流量風暴警戒' : '全球常態監控';
      if (els.mobileKpiDot) els.mobileKpiDot.className = 'kpi-dot ' + (isStorm ? 'is-storm' : 'is-normal');

      els.btnNormal.classList.toggle('is-active', !isStorm);
      els.btnNormal.setAttribute('aria-pressed', String(!isStorm));
      els.btnStorm.classList.toggle('is-active', isStorm);
      els.btnStorm.setAttribute('aria-pressed', String(isStorm));

      els.stormBanner.hidden = !isStorm;
      if (isStorm) {
        els.stormBannerCity.textContent = city.name + '（' + city.code + '）';
        els.stormBannerSpike.textContent = '+' + Math.max(0, st.peakSpikePct) + '%（' + st.totalGbps.toFixed(1) + ' Gbps）';
      }
    }

    function renderAll() {
      renderHeaderAndMode();
      renderCityList();
      renderSelectedCityDetail();
      if (globe) globe.syncVisualState();
    }

    function selectCity(cityId, opts) {
      simulator.setSelectedCity(cityId);
      if (globe && (!opts || !opts.fromGlobe)) {
        globe.focusCity(cityId, false);
      }
      renderAll();
    }

    function setMode(mode) {
      simulator.setMode(mode);
      renderAll();
    }

    function updateClock() {
      const now = new Date();
      const str =
        now.getFullYear() +
        '-' +
        String(now.getMonth() + 1).padStart(2, '0') +
        '-' +
        String(now.getDate()).padStart(2, '0') +
        ' ' +
        String(now.getHours()).padStart(2, '0') +
        ':' +
        String(now.getMinutes()).padStart(2, '0') +
        ':' +
        String(now.getSeconds()).padStart(2, '0');
      els.clockText.textContent = str;
      if (els.mobileClock) els.mobileClock.textContent = str;
    }

    function syncAutoRotateButtons(enabled) {
      const label = enabled ? '自動旋轉：開' : '自動旋轉：關';
      for (const btn of [els.btnAutoRotate, els.btnMobileRotate]) {
        if (!btn) continue;
        btn.classList.toggle('is-active', Boolean(enabled));
        btn.setAttribute('aria-pressed', String(Boolean(enabled)));
        btn.textContent = label;
      }
    }

    // 綁定控制項事件
    els.btnNormal.addEventListener('click', () => setMode('normal'));
    els.btnStorm.addEventListener('click', () => setMode('storm'));

    const toggleRotate = () => {
      if (!globe) return;
      const next = !globe.autoRotate;
      globe.setAutoRotate(next);
      syncAutoRotateButtons(next);
    };
    els.btnAutoRotate.addEventListener('click', toggleRotate);
    if (els.btnMobileRotate) els.btnMobileRotate.addEventListener('click', toggleRotate);

    const doResetView = () => {
      if (globe) globe.resetView();
    };
    els.btnResetView.addEventListener('click', doResetView);
    if (els.btnMobileReset) els.btnMobileReset.addEventListener('click', doResetView);

    if (els.btnZoomIn) els.btnZoomIn.addEventListener('click', () => globe && globe.zoomBy(-38));
    if (els.btnZoomOut) els.btnZoomOut.addEventListener('click', () => globe && globe.zoomBy(38));

    window.addEventListener('resize', () => chart.resize());
    if (typeof ResizeObserver !== 'undefined') {
      const chartWrap = document.querySelector('.chart-wrap');
      if (chartWrap) {
        new ResizeObserver(() => chart.resize()).observe(chartWrap);
      }
    }

    // 初始繪製與即時模擬循環（每 1.5 秒更新一次模擬資料）
    updateClock();
    renderAll();
    setInterval(() => {
      updateClock();
      simulator.tick();
      renderAll();
    }, 1500);

    // 暴露乾淨的除錯與驗證介面（不影響一般操作）
    global.GlobeApp = {
      getState: () => ({
        mode: simulator.mode,
        selectedCityId: simulator.selectedCityId,
        selectedCityName: simulator.getSelectedCity().name,
        selectedCityState: simulator.getCityState(simulator.selectedCityId),
        routes: simulator.getRoutesForCity(simulator.selectedCityId),
        summary: simulator.getGlobalSummary(),
        rotation: globe
          ? {
              x: Number(globe.globeGroup.rotation.x.toFixed(4)),
              y: Number(globe.globeGroup.rotation.y.toFixed(4))
            }
          : null,
        visibleCities: globe ? globe.getVisibleCityScreenPositions() : {}
      }),
      selectCity,
      setMode,
      focusCity: (id, immediate) => globe && globe.focusCity(id, immediate),
      setAutoRotate: (on) => {
        if (!globe) return;
        globe.setAutoRotate(on);
        syncAutoRotateButtons(on);
      },
      getCameraDistance: () => (globe ? Number(globe.targetCameraDistance.toFixed(1)) : null)
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(window);
