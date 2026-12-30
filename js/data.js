/**
 * data.js
 * 全球關鍵城市節點、跨洲骨幹路由與即時流量模擬引擎（標示為模擬資料）
 * 支援常態監控 / 流量風暴雙模式；風暴焦點、尖峰與強化路徑會即時跟隨當前選取城市。
 */
(function (global) {
  'use strict';

  const CITIES = [
    {
      id: 'taipei',
      name: '台北',
      enName: 'Taipei',
      code: 'TPE',
      region: '亞太核心樞紐',
      lat: 25.033,
      lon: 121.5654,
      baseIn: 148.5,
      baseOut: 132.4,
      baseLatency: 14.2,
      baseLoad: 54,
      tier: '核心骨幹'
    },
    {
      id: 'tokyo',
      name: '東京',
      enName: 'Tokyo',
      code: 'TYO',
      region: '東亞骨幹節點',
      lat: 35.6762,
      lon: 139.6503,
      baseIn: 214.0,
      baseOut: 196.8,
      baseLatency: 11.8,
      baseLoad: 61,
      tier: '超大型樞紐'
    },
    {
      id: 'singapore',
      name: '新加坡',
      enName: 'Singapore',
      code: 'SIN',
      region: '東南亞海纜交換中心',
      lat: 1.3521,
      lon: 103.8198,
      baseIn: 182.6,
      baseOut: 171.2,
      baseLatency: 16.5,
      baseLoad: 58,
      tier: '核心骨幹'
    },
    {
      id: 'newyork',
      name: '紐約',
      enName: 'New York',
      code: 'NYC',
      region: '北美跨大西洋門戶',
      lat: 40.7128,
      lon: -74.006,
      baseIn: 268.4,
      baseOut: 245.1,
      baseLatency: 13.4,
      baseLoad: 66,
      tier: '超大型樞紐'
    },
    {
      id: 'london',
      name: '倫敦',
      enName: 'London',
      code: 'LON',
      region: '歐洲金融骨幹節點',
      lat: 51.5074,
      lon: -0.1278,
      baseIn: 229.3,
      baseOut: 212.7,
      baseLatency: 12.6,
      baseLoad: 62,
      tier: '超大型樞紐'
    },
    {
      id: 'frankfurt',
      name: '法蘭克福',
      enName: 'Frankfurt',
      code: 'FRA',
      region: '歐洲中樞交換節點',
      lat: 50.1109,
      lon: 8.6821,
      baseIn: 205.8,
      baseOut: 194.0,
      baseLatency: 10.9,
      baseLoad: 59,
      tier: '核心骨幹'
    },
    {
      id: 'sanfrancisco',
      name: '舊金山',
      enName: 'San Francisco',
      code: 'SFO',
      region: '跨太平洋西岸門戶',
      lat: 37.7749,
      lon: -122.4194,
      baseIn: 192.0,
      baseOut: 178.5,
      baseLatency: 15.1,
      baseLoad: 56,
      tier: '骨幹節點'
    },
    {
      id: 'sydney',
      name: '雪梨',
      enName: 'Sydney',
      code: 'SYD',
      region: '南太平洋海纜節點',
      lat: -33.8688,
      lon: 151.2093,
      baseIn: 118.4,
      baseOut: 106.9,
      baseLatency: 19.4,
      baseLoad: 47,
      tier: '區域樞紐'
    }
  ];

  // 跨城市流向骨幹路徑（from -> to 為主導方向，同時帶有雙向即時吞吐）
  const ROUTES = [
    { id: 'r-tpe-tyo', from: 'taipei', to: 'tokyo', baseGbps: 64.2, cable: 'APG / NCP 海纜' },
    { id: 'r-tpe-sin', from: 'taipei', to: 'singapore', baseGbps: 56.8, cable: 'SJC2 亞太海纜' },
    { id: 'r-tpe-sfo', from: 'taipei', to: 'sanfrancisco', baseGbps: 49.5, cable: 'PLCN 跨太平洋' },
    { id: 'r-tpe-fra', from: 'frankfurt', to: 'taipei', baseGbps: 38.4, cable: '歐亞陸海聯運' },
    { id: 'r-tpe-syd', from: 'sydney', to: 'taipei', baseGbps: 31.6, cable: '南太直連骨幹' },
    { id: 'r-tyo-sfo', from: 'tokyo', to: 'sanfrancisco', baseGbps: 82.4, cable: 'FASTER 跨太平洋' },
    { id: 'r-tyo-sin', from: 'tokyo', to: 'singapore', baseGbps: 61.0, cable: 'SJC 東亞骨幹' },
    { id: 'r-tyo-lon', from: 'london', to: 'tokyo', baseGbps: 46.2, cable: '極地歐亞專線' },
    { id: 'r-tyo-syd', from: 'tokyo', to: 'sydney', baseGbps: 42.5, cable: 'JGA-S 南向海纜' },
    { id: 'r-sin-lon', from: 'singapore', to: 'london', baseGbps: 68.5, cable: 'SEA-ME-WE 6' },
    { id: 'r-sin-fra', from: 'singapore', to: 'frankfurt', baseGbps: 63.4, cable: '歐亞光纖骨幹' },
    { id: 'r-sin-syd', from: 'singapore', to: 'sydney', baseGbps: 48.2, cable: 'INDIGO 跨印太' },
    { id: 'r-nyc-lon', from: 'newyork', to: 'london', baseGbps: 112.6, cable: 'Grace Hopper' },
    { id: 'r-nyc-fra', from: 'newyork', to: 'frankfurt', baseGbps: 94.8, cable: 'MAREA 跨大西洋' },
    { id: 'r-nyc-sfo', from: 'sanfrancisco', to: 'newyork', baseGbps: 98.4, cable: '北美橫貫骨幹' },
    { id: 'r-nyc-tyo', from: 'newyork', to: 'tokyo', baseGbps: 52.3, cable: '美東-東亞路由' },
    { id: 'r-lon-fra', from: 'london', to: 'frankfurt', baseGbps: 104.5, cable: '英歐超低延遲專線' },
    { id: 'r-sfo-syd', from: 'sanfrancisco', to: 'sydney', baseGbps: 44.1, cable: 'Southern Cross' }
  ];

  const HISTORY_LENGTH = 28;

  class TrafficSimulator {
    constructor() {
      this.mode = 'normal'; // 'normal' | 'storm'
      this.selectedCityId = 'taipei';
      this.tickCount = 0;
      this.cityMap = {};
      this.state = {};
      this.routeState = {};

      for (const city of CITIES) {
        this.cityMap[city.id] = city;
        this.state[city.id] = this._createInitialCityState(city);
      }
      for (const route of ROUTES) {
        this.routeState[route.id] = {
          ...route,
          currentGbps: route.baseGbps,
          stormIntensity: 0
        };
      }
      this._recomputeAll(true);
    }

    _createInitialCityState(city) {
      const inHistory = [];
      const outHistory = [];
      const labels = [];
      const now = Date.now();

      for (let i = HISTORY_LENGTH - 1; i >= 0; i--) {
        const phase = i * 0.45 + city.lon * 0.03;
        const wave = Math.sin(phase) * 0.07 + Math.cos(phase * 0.5) * 0.04;
        inHistory.push(Number((city.baseIn * (1 + wave)).toFixed(1)));
        outHistory.push(Number((city.baseOut * (1 + wave * 0.85)).toFixed(1)));
        const t = new Date(now - i * 2000);
        labels.push(this._formatTime(t));
      }

      return {
        inGbps: inHistory[inHistory.length - 1],
        outGbps: outHistory[outHistory.length - 1],
        totalGbps: Number((inHistory[inHistory.length - 1] + outHistory[outHistory.length - 1]).toFixed(1)),
        latencyMs: city.baseLatency,
        loadPct: city.baseLoad,
        packetMpps: Number(((city.baseIn + city.baseOut) * 0.145).toFixed(1)),
        peakSpikePct: 0,
        isStormTarget: false,
        inHistory,
        outHistory,
        labels
      };
    }

    _formatTime(date) {
      const hh = String(date.getHours()).padStart(2, '0');
      const mm = String(date.getMinutes()).padStart(2, '0');
      const ss = String(date.getSeconds()).padStart(2, '0');
      return hh + ':' + mm + ':' + ss;
    }

    getCities() {
      return CITIES;
    }

    getCity(cityId) {
      return this.cityMap[cityId] || CITIES[0];
    }

    getCityState(cityId) {
      return this.state[cityId] || this.state[CITIES[0].id];
    }

    getSelectedCity() {
      return this.getCity(this.selectedCityId);
    }

    getRoutes() {
      return ROUTES.map((r) => this.routeState[r.id]);
    }

    getRoutesForCity(cityId) {
      const targetId = cityId || this.selectedCityId;
      return ROUTES.filter((r) => r.from === targetId || r.to === targetId)
        .map((r) => {
          const rs = this.routeState[r.id];
          const isOutgoing = r.from === targetId;
          const peerId = isOutgoing ? r.to : r.from;
          const peer = this.getCity(peerId);
          return {
            ...rs,
            direction: isOutgoing ? 'out' : 'in',
            directionLabel: isOutgoing ? '流出' : '流入',
            peerId,
            peerName: peer.name,
            peerCode: peer.code
          };
        })
        .sort((a, b) => b.baseGbps - a.baseGbps);
    }

    setSelectedCity(cityId) {
      if (!this.cityMap[cityId]) return false;
      const changed = this.selectedCityId !== cityId;
      this.selectedCityId = cityId;
      if (this.mode === 'storm') {
        this._injectStormBurstForSelected();
      }
      this._recomputeAll(false);
      return changed;
    }

    setMode(mode) {
      const next = mode === 'storm' ? 'storm' : 'normal';
      const changed = this.mode !== next;
      this.mode = next;
      if (next === 'storm') {
        this._injectStormBurstForSelected();
      } else {
        this._settleToNormalForSelected();
      }
      this._recomputeAll(false);
      return changed;
    }

    // 切換到流量風暴或更換焦點城市時，在趨勢圖尾端即時呈現明顯尖峰脈衝
    _injectStormBurstForSelected() {
      const city = this.getCity(this.selectedCityId);
      const st = this.state[city.id];
      const now = Date.now();
      const burstMultipliers = [1.45, 2.25, 3.18, 2.85, 3.42];
      for (let i = 0; i < burstMultipliers.length; i++) {
        const mult = burstMultipliers[i];
        const inVal = Number((city.baseIn * mult * (0.96 + (i % 2) * 0.08)).toFixed(1));
        const outVal = Number((city.baseOut * (mult * 0.88)).toFixed(1));
        st.inHistory.push(inVal);
        st.outHistory.push(outVal);
        st.labels.push(this._formatTime(new Date(now - (burstMultipliers.length - 1 - i) * 1000)));
        if (st.inHistory.length > HISTORY_LENGTH) st.inHistory.shift();
        if (st.outHistory.length > HISTORY_LENGTH) st.outHistory.shift();
        if (st.labels.length > HISTORY_LENGTH) st.labels.shift();
      }
    }

    _settleToNormalForSelected() {
      const city = this.getCity(this.selectedCityId);
      const st = this.state[city.id];
      const now = Date.now();
      const settleMultipliers = [1.55, 1.18, 1.02];
      for (let i = 0; i < settleMultipliers.length; i++) {
        const mult = settleMultipliers[i];
        st.inHistory.push(Number((city.baseIn * mult).toFixed(1)));
        st.outHistory.push(Number((city.baseOut * mult).toFixed(1)));
        st.labels.push(this._formatTime(new Date(now - (settleMultipliers.length - 1 - i) * 1000)));
        if (st.inHistory.length > HISTORY_LENGTH) st.inHistory.shift();
        if (st.outHistory.length > HISTORY_LENGTH) st.outHistory.shift();
        if (st.labels.length > HISTORY_LENGTH) st.labels.shift();
      }
    }

    tick() {
      this.tickCount += 1;
      this._recomputeAll(true);
    }

    _recomputeAll(appendHistory) {
      const isStorm = this.mode === 'storm';
      const nowLabel = this._formatTime(new Date());
      const t = this.tickCount;

      for (const city of CITIES) {
        const st = this.state[city.id];
        const isTarget = isStorm && city.id === this.selectedCityId;
        const connectedToTarget =
          isStorm &&
          ROUTES.some(
            (r) =>
              (r.from === this.selectedCityId && r.to === city.id) ||
              (r.to === this.selectedCityId && r.from === city.id)
          );

        const osc = Math.sin(t * 0.72 + city.lat * 0.12) * 0.065 + Math.cos(t * 0.37 + city.lon * 0.05) * 0.045;
        let inMult = 1 + osc;
        let outMult = 1 + osc * 0.85;
        let latencyMult = 1 + Math.abs(osc) * 0.6;
        let loadDelta = osc * 45;

        if (isTarget) {
          // 焦點城市產生強烈流量風暴尖峰
          const spikePulse = Math.abs(Math.sin(t * 1.15)) * 0.92 + (t % 3 === 0 ? 0.42 : 0.08);
          inMult = 2.65 + spikePulse;
          outMult = 2.25 + spikePulse * 0.78;
          latencyMult = 2.4 + spikePulse * 0.9;
          loadDelta = 34 + spikePulse * 8;
        } else if (connectedToTarget) {
          // 與風暴焦點相連的鄰接城市同步升載
          inMult = 1.42 + Math.abs(osc) * 1.2;
          outMult = 1.54 + Math.abs(osc) * 1.3;
          latencyMult = 1.35;
          loadDelta = 16;
        }

        const inGbps = Number((city.baseIn * inMult).toFixed(1));
        const outGbps = Number((city.baseOut * outMult).toFixed(1));
        const totalGbps = Number((inGbps + outGbps).toFixed(1));
        const baseTotal = city.baseIn + city.baseOut;

        st.inGbps = inGbps;
        st.outGbps = outGbps;
        st.totalGbps = totalGbps;
        st.latencyMs = Number((city.baseLatency * latencyMult).toFixed(1));
        st.loadPct = Math.min(99, Math.max(22, Math.round(city.baseLoad + loadDelta)));
        st.packetMpps = Number((totalGbps * (isTarget ? 0.21 : 0.145)).toFixed(1));
        st.peakSpikePct = Math.round(((totalGbps - baseTotal) / baseTotal) * 100);
        st.isStormTarget = isTarget;

        if (appendHistory) {
          st.inHistory.push(inGbps);
          st.outHistory.push(outGbps);
          st.labels.push(nowLabel);
          if (st.inHistory.length > HISTORY_LENGTH) st.inHistory.shift();
          if (st.outHistory.length > HISTORY_LENGTH) st.outHistory.shift();
          if (st.labels.length > HISTORY_LENGTH) st.labels.shift();
        }
      }

      for (const route of ROUTES) {
        const rs = this.routeState[route.id];
        const touchesSelected = route.from === this.selectedCityId || route.to === this.selectedCityId;
        const jitter = 1 + Math.sin(t * 0.8 + route.baseGbps * 0.13) * 0.08;
        if (isStorm && touchesSelected) {
          const surge = 2.6 + Math.abs(Math.cos(t * 1.1 + route.baseGbps)) * 1.15;
          rs.currentGbps = Number((route.baseGbps * surge).toFixed(1));
          rs.stormIntensity = 1.0;
        } else if (isStorm) {
          rs.currentGbps = Number((route.baseGbps * 1.12 * jitter).toFixed(1));
          rs.stormIntensity = 0.2;
        } else {
          rs.currentGbps = Number((route.baseGbps * jitter).toFixed(1));
          rs.stormIntensity = 0;
        }
      }
    }

    getGlobalSummary() {
      let totalGbps = 0;
      let maxLoad = 0;
      let avgLatency = 0;
      for (const city of CITIES) {
        const st = this.state[city.id];
        totalGbps += st.totalGbps;
        if (st.loadPct > maxLoad) maxLoad = st.loadPct;
        avgLatency += st.latencyMs;
      }
      return {
        totalTbps: (totalGbps / 1000).toFixed(2),
        totalGbps: totalGbps.toFixed(1),
        activeRoutes: ROUTES.length,
        cityCount: CITIES.length,
        maxLoad,
        avgLatency: (avgLatency / CITIES.length).toFixed(1),
        mode: this.mode,
        selectedCity: this.getSelectedCity()
      };
    }
  }

  global.TrafficData = {
    CITIES,
    ROUTES,
    TrafficSimulator
  };
})(window);
