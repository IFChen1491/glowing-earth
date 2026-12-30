/**
 * charts.js
 * 即時流量趨勢圖（Canvas 2D，HiDPI 支援）
 * 顯示當前選取城市的流入／流出 Gbps 曲線、風暴警戒閾值線與尖峰高亮點。
 */
(function (global) {
  'use strict';

  class TrafficTrendChart {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.lastRenderArgs = null;
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
      if (this.lastRenderArgs) {
        this.render(this.lastRenderArgs.city, this.lastRenderArgs.cityState, this.lastRenderArgs.mode);
      }
    }

    render(city, cityState, mode) {
      this.lastRenderArgs = { city, cityState, mode };
      const ctx = this.ctx;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const w = rect.width;
      const h = rect.height;
      if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const inArr = cityState.inHistory;
      const outArr = cityState.outHistory;
      const labels = cityState.labels;
      const isStorm = mode === 'storm';

      const pad = { top: 24, right: 12, bottom: 24, left: 46 };
      const plotW = Math.max(40, w - pad.left - pad.right);
      const plotH = Math.max(40, h - pad.top - pad.bottom);

      const maxData = Math.max(...inArr, ...outArr, city.baseIn * 1.4);
      const yMax = Math.ceil((maxData * 1.16) / 50) * 50;
      const thresholdYVal = city.baseIn * 1.85;

      // 背景格線與 Y 軸刻度
      ctx.font = '11px "Microsoft JhengHei", "Segoe UI", sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const gridLines = 4;
      for (let i = 0; i <= gridLines; i++) {
        const ratio = i / gridLines;
        const y = pad.top + plotH * (1 - ratio);
        const val = Math.round(yMax * ratio);

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(w - pad.right, y);
        ctx.stroke();

        ctx.fillStyle = 'rgba(148, 163, 184, 0.78)';
        ctx.fillText(String(val), pad.left - 8, y);
      }

      // 單位標記（獨立位於左上空白處，不與刻度重疊）
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.fillText('單位：Gbps', pad.left, 4);

      // 風暴警戒閾值線
      if (thresholdYVal < yMax) {
        const ty = pad.top + plotH * (1 - thresholdYVal / yMax);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = isStorm ? 'rgba(251, 113, 133, 0.85)' : 'rgba(251, 191, 36, 0.42)';
        ctx.lineWidth = isStorm ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, ty);
        ctx.lineTo(w - pad.right, ty);
        ctx.stroke();
        ctx.restore();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = isStorm ? '#fda4af' : 'rgba(251, 191, 36, 0.78)';
        ctx.fillText('風暴警戒線', pad.left + 4, Math.max(pad.top + 12, ty - 3));
      }

      const drawSeries = (arr, strokeColor, fillTop, fillBottom, lineWidth) => {
        if (arr.length < 2) return;
        const pts = arr.map((v, idx) => ({
          x: pad.left + (idx / (arr.length - 1)) * plotW,
          y: pad.top + plotH * (1 - Math.min(v, yMax) / yMax)
        }));

        // 漸層面積
        const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
        grad.addColorStop(0, fillTop);
        grad.addColorStop(1, fillBottom);

        ctx.beginPath();
        ctx.moveTo(pts[0].x, pad.top + plotH);
        for (const p of pts) ctx.lineTo(p.x, p.y);
        ctx.lineTo(pts[pts.length - 1].x, pad.top + plotH);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        // 折線本體
        ctx.save();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = lineWidth;
        ctx.lineJoin = 'round';
        ctx.shadowColor = strokeColor;
        ctx.shadowBlur = isStorm ? 10 : 5;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();
        ctx.restore();

        // 最新數據光點
        const last = pts[pts.length - 1];
        ctx.fillStyle = strokeColor;
        ctx.beginPath();
        ctx.arc(last.x, last.y, isStorm ? 4.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      };

      // 先畫流出，再畫流入（風暴模式轉為赤紅與琥珀橘）
      if (isStorm) {
        drawSeries(outArr, '#fb923c', 'rgba(251, 146, 60, 0.25)', 'rgba(251, 146, 60, 0.01)', 2.0);
        drawSeries(inArr, '#ff3b5c', 'rgba(255, 59, 92, 0.42)', 'rgba(255, 59, 92, 0.02)', 2.5);
      } else {
        drawSeries(outArr, '#818cf8', 'rgba(129, 140, 248, 0.22)', 'rgba(129, 140, 248, 0.01)', 1.8);
        drawSeries(inArr, '#22d3ee', 'rgba(34, 211, 238, 0.34)', 'rgba(34, 211, 238, 0.02)', 2.3);
      }

      // X 軸時間標記（起點、中點、最新）
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.textBaseline = 'top';
      const yLabel = pad.top + plotH + 7;
      if (labels.length >= 3) {
        ctx.textAlign = 'left';
        ctx.fillText(labels[0], pad.left, yLabel);
        ctx.textAlign = 'center';
        ctx.fillText(labels[Math.floor(labels.length / 2)], pad.left + plotW / 2, yLabel);
        ctx.textAlign = 'right';
        ctx.fillText(labels[labels.length - 1], w - pad.right, yLabel);
      }

      ctx.restore();
    }
  }

  global.TrafficTrendChart = TrafficTrendChart;
})(window);
