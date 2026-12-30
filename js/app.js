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

      btnNormal: document.getElementById('btn-mode-normal'),
      btnStorm: document.getElementById('btn-mode-storm'),
      btnAutoRotate: document.getElementById('btn-auto-rotate'),
      btnResetView: document.getElementById('btn-reset-view'),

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

    function renderCityList() {
      const cities = simulator.getCities();
      const selectedId = simulator.selectedCityId;
      const isStorm = simulator.mode === 'storm';

      const frag = document.createDocumentFragment();
      for (const city of cities) {
        const st = simulator.getCityState(city.id);
        const isSelected = city.id === selectedId;
        const isStormFocus = isSelected && isStorm;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'city-card' + (isSelected ? ' is-selected' : '') + (isStormFocus ? ' is-storm' : '');
        btn.dataset.cityId = city.id;
        btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

        const barWidth = Math.min(100, Math.max(12, st.loadPct));
        btn.innerHTML =
          '<div class="city-card-top">' +
            '<div class="city-card-title">' +
              '<span class="city-dot"></span>' +
              '<span class="city-zh">' + city.name + '</span>' +
              '<span class="city-code">' + city.code + '</span>' +
            '</div>' +
            '<span class="city-total">' + st.totalGbps.toFixed(1) + ' <small>Gbps</small></span>' +
          '</div>' +
          '<div class="city-card-meta">' +
            '<span>' + city.region + '</span>' +
            '<span class="city-load">' + (isStormFocus ? '風暴尖峰 ' : '負載 ') + st.loadPct + '%</span>' +
          '</div>' +
          '<div class="city-load-track"><div class="city-load-fill" style="width:' + barWidth + '%"></div></div>';

        btn.addEventListener('click', () => selectCity(city.id, { fromSidebar: true }));
        frag.appendChild(btn);
      }
      els.cityList.innerHTML = '';
      els.cityList.appendChild(frag);
    }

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

      // 城市間流向清單
      const routes = simulator.getRoutesForCity(city.id);
      els.routesCount.textContent = routes.length + ' 條聯通路徑';
      const maxRouteGbps = Math.max(1, ...routes.map((r) => r.currentGbps));

      const frag = document.createDocumentFragment();
      for (const route of routes) {
        const pct = Math.min(100, Math.round((route.currentGbps / maxRouteGbps) * 100));
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'route-row ' + (route.direction === 'in' ? 'dir-in' : 'dir-out') + (isStorm ? ' is-storm' : '');
        row.dataset.peerId = route.peerId;
        row.title = '點擊切換檢視 ' + route.peerName;

        const arrow = route.direction === 'out' ? city.name + ' → ' + route.peerName : route.peerName + ' → ' + city.name;
        row.innerHTML =
          '<div class="route-row-top">' +
            '<span class="route-dir-badge">' + route.directionLabel + '</span>' +
            '<span class="route-pair">' + arrow + '</span>' +
            '<span class="route-gbps">' + route.currentGbps.toFixed(1) + ' Gbps</span>' +
          '</div>' +
          '<div class="route-row-sub">' +
            '<span class="route-cable">' + route.cable + '</span>' +
            '<span class="route-state">' + (isStorm ? '風暴強化路徑' : '常態傳輸') + '</span>' +
          '</div>' +
          '<div class="route-bar-track"><div class="route-bar-fill" style="width:' + pct + '%"></div></div>';

        row.addEventListener('click', () => selectCity(route.peerId, { fromRoute: true }));
        frag.appendChild(row);
      }
      els.routesList.innerHTML = '';
      els.routesList.appendChild(frag);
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
    }

    // 綁定控制項事件
    els.btnNormal.addEventListener('click', () => setMode('normal'));
    els.btnStorm.addEventListener('click', () => setMode('storm'));

    els.btnAutoRotate.addEventListener('click', () => {
      if (!globe) return;
      const next = !globe.autoRotate;
      globe.setAutoRotate(next);
      els.btnAutoRotate.classList.toggle('is-active', next);
      els.btnAutoRotate.setAttribute('aria-pressed', String(next));
      els.btnAutoRotate.textContent = next ? '自動旋轉：開' : '自動旋轉：關';
    });

    els.btnResetView.addEventListener('click', () => {
      if (globe) globe.resetView();
    });

    window.addEventListener('resize', () => chart.resize());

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
        els.btnAutoRotate.classList.toggle('is-active', Boolean(on));
        els.btnAutoRotate.textContent = on ? '自動旋轉：開' : '自動旋轉：關';
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(window);
