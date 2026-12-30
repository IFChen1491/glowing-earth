/**
 * world-map.js
 * 程序化生成 2048x1024 發光地球貼圖（陸地輪廓、海岸發光邊線、經緯網格、夜間城市燈群）
 * 完全本地繪製於 Offscreen Canvas，無外部圖片依賴，確保 file:// 直接開啟零 CORS 問題。
 */
(function (global) {
  'use strict';

  // 主要大陸與島嶼簡化多邊形 [lon, lat]（涵蓋七大洲與台灣、日本、英國、東南亞、紐澳）
  const CONTINENTS = [
    // 北美洲主體
    [
      [-168, 66], [-162, 70], [-140, 70], [-125, 70], [-110, 68], [-95, 68],
      [-82, 64], [-78, 54], [-65, 58], [-55, 52], [-60, 45], [-70, 42],
      [-74, 40.5], [-76, 35], [-81, 31], [-80, 25], [-83, 29], [-90, 29],
      [-97, 26], [-97, 20], [-90, 21], [-87, 21], [-88, 16], [-83, 15],
      [-83, 10], [-78, 8], [-82, 8], [-87, 13], [-93, 15], [-105, 19],
      [-110, 24], [-114, 31], [-118, 33], [-122.5, 38], [-124, 42], [-125, 49],
      [-132, 54], [-140, 60], [-152, 60], [-162, 56], [-166, 60], [-168, 66]
    ],
    // 格陵蘭
    [
      [-52, 60], [-42, 60], [-32, 68], [-20, 74], [-18, 81], [-36, 83],
      [-55, 81], [-68, 76], [-56, 70], [-52, 60]
    ],
    // 南美洲
    [
      [-78, 9], [-72, 12], [-62, 10], [-52, 5], [-49, 0], [-35, -6],
      [-38, -14], [-41, -22], [-48, -26], [-53, -34], [-62, -39], [-66, -46],
      [-68, -54], [-74, -52], [-73, -40], [-71, -30], [-70, -18], [-77, -12],
      [-81, -5], [-79, 2], [-78, 9]
    ],
    // 歐亞大陸主體（西歐→北歐→俄羅斯→東亞→東南亞→印度→中東→地中海）
    [
      [-9, 37], [-9, 43], [-2, 43.5], [-4, 48], [2, 51], [6, 53], [8.5, 54],
      [10, 57], [12, 55], [15, 55], [20, 55], [24, 57], [28, 60], [22, 60],
      [19, 65], [11, 59], [5, 61], [10, 64], [18, 69], [28, 71], [40, 67],
      [50, 68], [60, 70], [72, 72], [88, 74], [105, 76], [125, 73], [145, 71],
      [168, 68], [178, 65], [162, 60], [156, 52], [142, 54], [136, 45],
      [130, 42], [129, 35], [126, 35], [124, 40], [118, 39], [122, 37],
      [120, 34], [122, 31], [120, 26], [116, 23], [110, 20], [108, 16],
      [109, 12], [105, 9], [101, 13], [100, 8], [103.8, 1.3], [101, 4],
      [98, 9], [96, 16], [91, 22], [85, 20], [80, 14], [77, 8], [73, 19],
      [68, 23], [61, 25], [56, 26], [49, 30], [51, 24], [59, 22], [53, 16],
      [44, 13], [40, 20], [35, 28], [33, 31], [36, 36], [27, 37], [26, 41],
      [23, 38], [20, 40], [14, 45], [16, 41], [12, 42], [8, 44], [3, 42],
      [-1, 37], [-6, 36], [-9, 37]
    ],
    // 英國與愛爾蘭
    [
      [-5.5, 50], [1.5, 51], [1.8, 52.8], [-1, 55.5], [-3, 58.5], [-6, 57],
      [-5, 53], [-5.5, 50]
    ],
    [
      [-10, 51.5], [-6, 52], [-6, 55], [-9.5, 54.5], [-10, 51.5]
    ],
    // 冰島
    [
      [-24, 64], [-14, 64], [-14, 66.5], [-23, 66], [-24, 64]
    ],
    // 非洲
    [
      [-17, 15], [-15, 24], [-6, 35], [10, 37], [15, 32], [25, 32], [32.5, 31],
      [35, 24], [43, 12], [51, 12], [47, 5], [41, -2], [40, -12], [35, -24],
      [28, -33], [18, -34], [14, -22], [12, -12], [9, -2], [9, 4], [2, 6],
      [-8, 5], [-15, 11], [-17, 15]
    ],
    // 馬達加斯加
    [
      [44, -25], [47, -25], [50, -13], [48, -13], [44, -20], [44, -25]
    ],
    // 日本本州/北海道/九州簡化
    [
      [130, 31], [132, 33], [136, 34], [140.5, 35.5], [141.5, 38.5],
      [141, 41], [145, 43.5], [142, 45], [139.5, 42], [139, 38],
      [136, 36.5], [131, 34], [130, 31]
    ],
    // 台灣
    [
      [120.2, 22.0], [121.0, 22.0], [121.9, 25.1], [121.3, 25.2], [120.1, 23.2], [120.2, 22.0]
    ],
    // 菲律賓
    [
      [120, 14], [122.5, 18.2], [124, 13], [126, 7], [122, 6.5], [120, 14]
    ],
    // 印尼蘇門答臘/爪哇/婆羅洲
    [
      [95.5, 5.5], [100, 2], [105.5, -5.8], [103.5, -5.5], [97, 1], [95.5, 5.5]
    ],
    [
      [106, -6.2], [114.5, -8.2], [114, -7], [106, -6.2]
    ],
    [
      [109, 1], [117, 6.5], [118.5, 1], [116, -3.5], [111, -3], [109, 1]
    ],
    // 巴布亞紐幾內亞
    [
      [131, -1], [141, -2.5], [150, -10], [146, -9], [138, -6], [131, -1]
    ],
    // 澳洲
    [
      [114, -22], [122, -18], [130, -12], [136, -12], [142, -11], [146, -18],
      [153, -27], [151.5, -34], [149, -37.5], [141, -38.5], [136, -35],
      [128, -32], [115, -34], [113.5, -26], [114, -22]
    ],
    // 紐西蘭
    [
      [167, -46], [172, -43], [178, -37.5], [174, -35], [173, -40], [167, -46]
    ],
    // 南極洲邊緣
    [
      [-180, -72], [-120, -73], [-60, -66], [0, -70], [60, -68], [120, -67],
      [180, -72], [180, -89.5], [-180, -89.5], [-180, -72]
    ]
  ];

  // 夜間發光城市帶聚集中心 [lon, lat, 密度權重, 擴散半徑(度)]
  const LIGHT_CLUSTERS = [
    // 東亞 & 台灣 & 日本
    [121.5, 25.0, 42, 2.2], [120.6, 23.0, 22, 1.8],
    [139.7, 35.7, 55, 3.0], [135.5, 34.7, 35, 2.5], [127.0, 37.5, 36, 2.4],
    [121.5, 31.2, 50, 4.0], [116.4, 39.9, 45, 4.0], [113.3, 23.1, 46, 3.5],
    [114.2, 22.3, 30, 1.6], [104.1, 30.7, 28, 3.5], [114.3, 30.6, 26, 3.2],
    // 東南亞 & 印度
    [103.8, 1.35, 44, 2.0], [100.5, 13.7, 32, 2.6], [106.8, -6.2, 34, 3.2],
    [121.0, 14.6, 28, 2.2], [106.7, 10.8, 24, 2.0],
    [77.2, 28.6, 48, 4.5], [72.9, 19.1, 42, 3.5], [77.6, 13.0, 34, 3.0], [88.4, 22.6, 30, 3.0],
    // 歐洲
    [-0.1, 51.5, 52, 3.0], [2.3, 48.9, 46, 3.2], [8.7, 50.1, 50, 3.5],
    [4.9, 52.4, 38, 2.2], [13.4, 52.5, 34, 2.8], [9.2, 45.5, 38, 3.0],
    [-3.7, 40.4, 32, 2.8], [21.0, 52.2, 26, 2.8], [37.6, 55.8, 42, 3.5], [29.0, 41.0, 34, 2.5],
    // 中東 & 非洲
    [55.3, 25.2, 34, 2.2], [46.7, 24.7, 24, 2.5], [31.2, 30.0, 38, 2.5],
    [3.4, 6.5, 22, 2.5], [28.0, -26.2, 24, 2.5],
    // 北美洲
    [-74.0, 40.7, 60, 3.8], [-71.1, 42.4, 34, 2.5], [-77.0, 38.9, 36, 2.8],
    [-87.6, 41.9, 44, 3.5], [-79.4, 43.7, 34, 2.8], [-80.2, 25.8, 32, 2.5],
    [-95.4, 29.8, 36, 3.2], [-96.8, 32.8, 34, 3.0], [-99.1, 19.4, 36, 2.8],
    [-122.4, 37.8, 46, 3.0], [-118.2, 34.1, 48, 3.2], [-122.3, 47.6, 30, 2.5],
    // 南美洲 & 澳洲
    [-46.6, -23.5, 40, 3.2], [-43.2, -22.9, 28, 2.2], [-58.4, -34.6, 34, 2.8],
    [-74.1, 4.7, 22, 2.2], [-70.7, -33.4, 22, 2.2],
    [151.2, -33.9, 38, 2.5], [144.9, -37.8, 30, 2.2], [153.0, -27.5, 22, 2.0]
  ];

  // 確定性偽亂數（確保每次開啟貼圖一致、高質感）
  function createRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function lonToX(lon, width) {
    return ((lon + 180) / 360) * width;
  }

  function latToY(lat, height) {
    return ((90 - lat) / 180) * height;
  }

  function tracePolygon(ctx, coords, width, height) {
    ctx.beginPath();
    for (let i = 0; i < coords.length; i++) {
      const x = lonToX(coords[i][0], width);
      const y = latToY(coords[i][1], height);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function createEarthTextures() {
    const width = 2048;
    const height = 1024;
    const rng = createRng(20261230);

    // 1. 彩色發光地球貼圖（深海背景 + 經緯格線 + 發光陸地 + 海岸線霓虹 + 夜間城市燈點）
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = width;
    colorCanvas.height = height;
    const ctx = colorCanvas.getContext('2d');

    // 深邃戰情海洋漸層
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0, '#040b18');
    oceanGrad.addColorStop(0.25, '#071428');
    oceanGrad.addColorStop(0.5, '#091b34');
    oceanGrad.addColorStop(0.75, '#071428');
    oceanGrad.addColorStop(1, '#040a15');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, width, height);

    // 海洋微光雜訊紋理（提升大屏質感）
    for (let i = 0; i < 650; i++) {
      const x = rng() * width;
      const y = rng() * height;
      const r = 18 + rng() * 65;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(20, 95, 160, 0.045)');
      g.addColorStop(1, 'rgba(20, 95, 160, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 精細經緯度網格
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.11)';
    ctx.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += 15) {
      const x = lonToX(lon, width);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      const y = latToY(lat, height);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    // 赤道與回歸線微強化
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, latToY(0, height));
    ctx.lineTo(width, latToY(0, height));
    ctx.stroke();

    // 繪製陸地底層微發光外暈
    ctx.save();
    ctx.shadowColor = 'rgba(34, 211, 238, 0.42)';
    ctx.shadowBlur = 14;
    const landGrad = ctx.createLinearGradient(0, 0, 0, height);
    landGrad.addColorStop(0, '#13314d');
    landGrad.addColorStop(0.5, '#173d5e');
    landGrad.addColorStop(1, '#102840');
    ctx.fillStyle = landGrad;
    for (const poly of CONTINENTS) {
      tracePolygon(ctx, poly, width, height);
      ctx.fill();
    }
    ctx.restore();

    // 陸地內部科技點陣紋理（使用 clip 限制於大陸內部）
    ctx.save();
    ctx.beginPath();
    for (const poly of CONTINENTS) {
      for (let i = 0; i < poly.length; i++) {
        const x = lonToX(poly[i][0], width);
        const y = latToY(poly[i][1], height);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    ctx.clip();

    ctx.fillStyle = 'rgba(125, 211, 252, 0.22)';
    const step = 8;
    for (let y = 4; y < height; y += step) {
      for (let x = 4; x < width; x += step) {
        ctx.fillRect(x, y, 2, 2);
      }
    }

    // 夜間城市發光燈群（只落在陸地範圍內）
    for (const [clon, clat, count, spread] of LIGHT_CLUSTERS) {
      // 核心柔光暈
      const cx = lonToX(clon, width);
      const cy = latToY(clat, height);
      const haloR = (spread / 360) * width * 1.4;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, haloR);
      glow.addColorStop(0, 'rgba(125, 249, 255, 0.45)');
      glow.addColorStop(0.45, 'rgba(56, 189, 248, 0.16)');
      glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
      ctx.fill();

      // 細緻城市光點
      for (let i = 0; i < count; i++) {
        const angle = rng() * Math.PI * 2;
        const dist = Math.pow(rng(), 1.65) * spread;
        const px = lonToX(clon + Math.cos(angle) * dist * 1.25, width);
        const py = latToY(clat + Math.sin(angle) * dist * 0.85, height);
        const bright = rng();
        ctx.fillStyle =
          bright > 0.72
            ? 'rgba(254, 240, 138, 0.92)'
            : bright > 0.35
            ? 'rgba(186, 230, 253, 0.85)'
            : 'rgba(56, 189, 248, 0.7)';
        const size = bright > 0.8 ? 2.4 : 1.5;
        ctx.beginPath();
        ctx.arc(px, py, size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 清晰發光海岸輪廓線
    ctx.save();
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.82)';
    ctx.lineWidth = 2.0;
    ctx.shadowColor = 'rgba(34, 211, 238, 0.9)';
    ctx.shadowBlur = 7;
    for (const poly of CONTINENTS) {
      tracePolygon(ctx, poly, width, height);
      ctx.stroke();
    }
    ctx.restore();

    // 2. 高光遮罩貼圖（海洋反光、陸地霧面）
    const specCanvas = document.createElement('canvas');
    specCanvas.width = 1024;
    specCanvas.height = 512;
    const sctx = specCanvas.getContext('2d');
    sctx.fillStyle = '#334c66';
    sctx.fillRect(0, 0, 1024, 512);
    sctx.fillStyle = '#080e16';
    for (const poly of CONTINENTS) {
      tracePolygon(sctx, poly, 1024, 512);
      sctx.fill();
    }

    return { colorCanvas, specCanvas };
  }

  global.EarthMapFactory = {
    createEarthTextures
  };
})(window);
