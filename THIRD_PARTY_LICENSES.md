# 第三方程式庫與授權紀錄（Third-Party Licenses）

本專案將所有執行所需之第三方程式庫本地打包交付，無須連網或安裝套件。

## 1. Three.js
- **套件名稱**：`three`
- **版本**：`0.149.0`
- **來源**：https://github.com/mrdoob/three.js / https://www.npmjs.com/package/three
- **本機檔案**：`vendor/three.min.js`
- **授權條款**：MIT License（完整授權全文已隨附於 `vendor/LICENSE-three.txt`）
- **版權聲明**：Copyright © 2010-2023 three.js authors

## 2. 本專案原創資源（無額外第三方授權依賴）
- **地球貼圖與大陸輪廓繪製**：`js/world-map.js` 以本地 Canvas 2D 程序化繪製，不含外部影像檔。
- **粒子光暈貼圖與趨勢圖**：分別由 `js/globe.js` 與 `js/charts.js` 即時於瀏覽器本地 Canvas 產生。
- **字型**：使用 Windows / 系統內建繁體中文字型堆疊（`Microsoft JhengHei` / `PingFang TC` / `Noto Sans TC` / `Segoe UI`），無外部字型 CDN 請求。
