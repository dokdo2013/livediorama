import { pickLocale } from "../i18n/index.js";

/**
 * Compiles OSM lon/lat layers into pre-projected meter-space arrays once at startup,
 * then renders a crisp, miniature-illustrated Busan North Port onto Canvas 2D.
 */
export class HarborMapLayer {
  constructor(mapData, projection) {
    this.projection = projection;
    this.landmarks = (mapData.landmarks || []).map((lm) => ({
      ...lm,
      ...projection.lonLatToWorld(lm.lon, lm.lat),
    }));

    const projPts = (pts) =>
      pts.map(([lon, lat]) => {
        const p = projection.lonLatToWorld(lon, lat);
        return [p.x, p.y];
      });

    const L = mapData.layers || {};
    this.landPolygons = (L.landPolygons || []).map((g) => ({
      ...g,
      pts: projPts(g.pts),
    }));
    this.coastlines = (L.coastlines || []).map((g) => ({
      ...g,
      pts: projPts(g.pts),
    }));
    this.landuse = (L.landuse || []).map((g) => ({
      ...g,
      pts: projPts(g.pts),
    }));
    this.piers = (L.piers || []).map((g) => ({
      ...g,
      pts: projPts(g.pts),
    }));
    this.breakwaters = (L.breakwaters || []).map((g) => ({
      ...g,
      pts: projPts(g.pts),
    }));
    this.roads = (L.roads || []).map((g) => ({
      ...g,
      pts: projPts(g.pts),
    }));
    this.bridges = (L.bridges || []).map((g) => ({
      ...g,
      pts: projPts(g.pts),
    }));
    this.railways = (L.railways || []).map((g) => ({
      ...g,
      pts: projPts(g.pts),
    }));
    this.buildings = (L.buildings || []).map((g) => ({
      ...g,
      pts: projPts(g.pts),
    }));
    this.cranes = (L.cranes || []).map((c) => {
      const p = projection.lonLatToWorld(c.pt[0], c.pt[1]);
      return { x: p.x, y: p.y };
    });
    this.seamarks = (L.seamarks || []).map((s, i) => {
      const p = projection.lonLatToWorld(s.pt[0], s.pt[1]);
      return { ...s, x: p.x, y: p.y, phase: (i * 0.73) % 3.2 };
    });

    // Iconic Busan Harbor Bridge cable-stayed towers (exact points on OSM span 44/45: SW Yeongdo <-> NE Gamman)
    this.busanBridgeSpan = {
      approachSW: projection.lonLatToWorld(129.06142, 35.10265),
      p1: projection.lonLatToWorld(129.06348, 35.10446),
      p2: projection.lonLatToWorld(129.06699, 35.10754),
      approachNE: projection.lonLatToWorld(129.06905, 35.10935),
    };

    // Container terminal yard decorative TEU blocks strictly inside Bukhang terminal concrete yards
    const yardSeeds = [
      { lon: 129.0815, lat: 35.1068, cols: 7, rows: 3, ang: 0.0 },    // Gamman Pier East
      { lon: 129.0745, lat: 35.1072, cols: 6, rows: 3, ang: 0.0 },    // Gamman Pier West
      { lon: 129.0978, lat: 35.0985, cols: 6, rows: 3, ang: 1.52 },   // Sinseondae Terminal inland
      { lon: 129.0772, lat: 35.1202, cols: 5, rows: 2, ang: 0.08 },   // Uam Pier inland
    ];
    const teuColors = ["#c84b3e", "#2d6a9f", "#d89228", "#357a5c", "#4b5a72", "#b75e3c"];
    this.containerStacks = [];
    yardSeeds.forEach((ys, si) => {
      const origin = projection.lonLatToWorld(ys.lon, ys.lat);
      for (let r = 0; r < ys.rows; r++) {
        for (let c = 0; c < ys.cols; c++) {
          if ((r + c + si) % 5 === 0) continue; // realistic gaps
          const lx = (c - ys.cols / 2) * 34;
          const ly = (r - ys.rows / 2) * 18;
          const cos = Math.cos(ys.ang);
          const sin = Math.sin(ys.ang);
          this.containerStacks.push({
            x: origin.x + lx * cos - ly * sin,
            y: origin.y + lx * sin + ly * cos,
            ang: ys.ang,
            color: teuColors[(r * 7 + c * 3 + si) % teuColors.length],
          });
        }
      }
    });

    // Main North Port maritime navigation channel polyline
    const channelCoords = [
      [129.118, 35.072],
      [129.101, 35.084],
      [129.084, 35.095],
      [129.064, 35.1055], // under Busan Harbor Bridge center span
      [129.054, 35.111],
      [129.048, 35.113],
    ];
    this.channelPts = projPts(channelCoords);
  }

  tracePath(ctx, pts, close = false) {
    if (!pts || pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    if (close) ctx.closePath();
  }

  drawSea(ctx, camera, palette, nowSec) {
    const { viewportW, viewportH } = camera;
    const grad = ctx.createLinearGradient(0, 0, viewportW * 0.4, viewportH);
    grad.addColorStop(0, palette.seaMid);
    grad.addColorStop(0.55, palette.seaDeep);
    grad.addColorStop(1, palette.seaDeep);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewportW, viewportH);

    // Subtle animated miniature water ripples in world space
    ctx.save();
    ctx.translate(viewportW / 2, viewportH / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    const step = 280;
    const halfW = viewportW / (2 * camera.zoom) + step;
    const halfH = viewportH / (2 * camera.zoom) + step;
    const x0 = Math.floor((camera.x - halfW) / step) * step;
    const y0 = Math.floor((camera.y - halfH) / step) * step;

    ctx.strokeStyle =
      palette.night > 0.5 ? "rgba(130, 185, 235, 0.08)" : "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = Math.max(1.2 / camera.zoom, 2);
    ctx.lineCap = "round";

    for (let y = y0; y <= camera.y + halfH; y += step) {
      for (let x = x0; x <= camera.x + halfW; x += step) {
        const shift = Math.sin(nowSec * 0.8 + x * 0.004 + y * 0.005) * 18;
        const rx = x + ((y / step) % 2) * (step * 0.5) + shift;
        ctx.beginPath();
        ctx.moveTo(rx - 22, y);
        ctx.quadraticCurveTo(rx, y - 6, rx + 22, y);
        ctx.stroke();
      }
    }

    // Subtle navigation channel centerline
    ctx.strokeStyle =
      palette.night > 0.5 ? "rgba(105, 195, 255, 0.16)" : "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = Math.max(2 / camera.zoom, 6);
    ctx.setLineDash([28 / Math.max(camera.zoom, 0.15), 24 / Math.max(camera.zoom, 0.15)]);
    this.tracePath(ctx, this.channelPts, false);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();
  }

  /**
   * Draw all land, piers, yards, buildings, cranes, roads, railways BELOW ships.
   */
  drawBaseTerrain(ctx, camera, palette) {
    ctx.save();
    ctx.translate(camera.viewportW / 2, camera.viewportH / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 1. Shallow coastal water halo around land polygons
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const poly of this.landPolygons) {
      this.tracePath(ctx, poly.pts, true);
      ctx.strokeStyle = palette.seaShallow;
      ctx.lineWidth = 46;
      ctx.stroke();
    }

    // 2. Landmass fill with subtle diorama drop shadow
    ctx.save();
    ctx.shadowColor = palette.night > 0.5 ? "rgba(0,0,0,0.55)" : "rgba(28,55,70,0.22)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = palette.land;
    for (const poly of this.landPolygons) {
      this.tracePath(ctx, poly.pts, true);
      ctx.fill();
    }
    ctx.restore();

    // 3. Landuse (parks, port yards, industrial zones)
    for (const lu of this.landuse) {
      this.tracePath(ctx, lu.pts, true);
      if (lu.kind === "park" || lu.kind === "grass" || lu.kind === "recreation_ground") {
        ctx.fillStyle = palette.park;
      } else if (lu.kind === "port" || lu.kind === "harbour") {
        ctx.fillStyle = palette.portYard;
      } else {
        ctx.fillStyle = palette.industrial;
      }
      ctx.fill();
    }

    // 4. Piers & breakwaters
    for (const bw of this.breakwaters) {
      this.tracePath(ctx, bw.pts, bw.closed);
      if (bw.closed) {
        ctx.fillStyle = palette.breakwater;
        ctx.fill();
      } else {
        ctx.strokeStyle = palette.breakwater;
        ctx.lineWidth = 18;
        ctx.stroke();
      }
    }

    for (const pier of this.piers) {
      this.tracePath(ctx, pier.pts, pier.closed);
      if (pier.closed) {
        ctx.fillStyle = palette.pier;
        ctx.fill();
        ctx.strokeStyle = palette.landStroke;
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.strokeStyle = palette.pier;
        ctx.lineWidth = 10;
        ctx.stroke();
      }
    }

    // 5. Crisp coastline edge
    ctx.strokeStyle = palette.landStroke;
    ctx.lineWidth = Math.max(2, 1.4 / camera.zoom);
    for (const c of this.coastlines) {
      this.tracePath(ctx, c.pts, c.closed);
      ctx.stroke();
    }

    // 6. Miniature container stacks in Bukhang terminals (visible when zoomed in)
    if (camera.zoom > 0.16) {
      for (const st of this.containerStacks) {
        ctx.save();
        ctx.translate(st.x, st.y);
        ctx.rotate(st.ang);
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.fillRect(-12, -4, 26, 11);
        ctx.fillStyle = palette.night > 0.6 ? "#36465c" : st.color;
        ctx.fillRect(-13, -5.5, 26, 11);
        ctx.fillStyle = "rgba(255,255,255,0.18)";
        ctx.fillRect(-13, -5.5, 26, 3);
        ctx.restore();
      }
    }

    // 7. Railways (Busan Station & port rail spurs)
    if (camera.zoom > 0.14) {
      ctx.strokeStyle = palette.rail;
      ctx.lineWidth = Math.max(2.2, 1.2 / camera.zoom);
      for (const r of this.railways) {
        this.tracePath(ctx, r.pts, false);
        ctx.stroke();
      }
    }

    // 8. Roads
    for (const rd of this.roads) {
      const major = rd.kind === "motorway" || rd.kind === "trunk";
      if (!major && camera.zoom < 0.14) continue;
      this.tracePath(ctx, rd.pts, false);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = major ? 15 : 9;
      ctx.stroke();
      ctx.strokeStyle = major ? palette.roadMajor : palette.roadMinor;
      ctx.lineWidth = major ? 10 : 6;
      ctx.stroke();
    }

    // 9. Port buildings with subtle 2.5D miniature elevation
    if (camera.zoom > 0.12) {
      for (const b of this.buildings) {
        // Shadow offset
        ctx.save();
        ctx.translate(6, 7);
        this.tracePath(ctx, b.pts, true);
        ctx.fillStyle = palette.buildingShadow;
        ctx.fill();
        ctx.restore();

        this.tracePath(ctx, b.pts, true);
        ctx.fillStyle = palette.building;
        ctx.fill();
        ctx.strokeStyle = palette.buildingRoof;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // 10. Quay gantry cranes (39 real OSM crane positions!)
    if (camera.zoom > 0.15) {
      for (const cr of this.cranes) {
        ctx.save();
        ctx.translate(cr.x, cr.y);
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.fillRect(-10, -2, 24, 9);
        ctx.fillStyle = palette.crane;
        ctx.fillRect(-12, -4, 24, 7);
        ctx.fillStyle = "#f5efe6";
        ctx.fillRect(-4, -5, 8, 9);
        // Night work floodlight under crane
        if (palette.night > 0.35) {
          const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 32);
          glow.addColorStop(0, `rgba(255, 224, 150, ${0.42 * palette.night})`);
          glow.addColorStop(1, "rgba(255, 224, 150, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, 32, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }

  /**
   * Draw overhead elements ABOVE ships (Busan Harbor Bridge deck & cables,
   * blinking harbor seamarks/lighthouses, bilingual landmark labels).
   */
  drawOverhead(ctx, camera, palette, nowSec) {
    ctx.save();
    ctx.translate(camera.viewportW / 2, camera.viewportH / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 1. OSM Bridges (including Yeongdo Bridge, Busan Bridge, Busan Harbor Bridge decks)
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const br of this.bridges) {
      const major = br.kind === "motorway" || br.kind === "trunk";
      // Water shadow under bridge
      ctx.save();
      ctx.translate(0, 12);
      this.tracePath(ctx, br.pts, false);
      ctx.strokeStyle = "rgba(8, 18, 28, 0.25)";
      ctx.lineWidth = major ? 20 : 12;
      ctx.stroke();
      ctx.restore();

      this.tracePath(ctx, br.pts, false);
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = major ? 20 : 12;
      ctx.stroke();
      ctx.strokeStyle = palette.bridgeDeck;
      ctx.lineWidth = major ? 14 : 8;
      ctx.stroke();
    }

    // 2. Iconic Busan Harbor Bridge cable-stayed pylons + night LED illumination!
    const { p1, p2, approachSW, approachNE } = this.busanBridgeSpan;
    const drawPylon = (pt, anchorA, anchorB) => {
      // Fan stay cables
      const cableColor =
        palette.night > 0.35
          ? `hsla(${(195 + Math.sin(nowSec * 0.35) * 35) % 360}, 90%, 70%, ${0.45 + palette.night * 0.4})`
          : "rgba(255, 255, 255, 0.72)";
      ctx.strokeStyle = cableColor;
      ctx.lineWidth = Math.max(1.5, 1.1 / camera.zoom);
      for (const frac of [0.18, 0.34, 0.5, 0.66, 0.82]) {
        const ax = pt.x + (anchorA.x - pt.x) * frac;
        const ay = pt.y + (anchorA.y - pt.y) * frac;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - 38);
        ctx.lineTo(ax, ay);
        ctx.stroke();

        const bx = pt.x + (anchorB.x - pt.x) * frac;
        const by = pt.y + (anchorB.y - pt.y) * frac;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - 38);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }

      // Diamond tower silhouette
      ctx.fillStyle = palette.bridgeTower;
      ctx.strokeStyle = palette.roadCasing;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - 44);
      ctx.lineTo(pt.x + 11, pt.y - 12);
      ctx.lineTo(pt.x + 7, pt.y + 8);
      ctx.lineTo(pt.x - 7, pt.y + 8);
      ctx.lineTo(pt.x - 11, pt.y - 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Night LED tower glow
      if (palette.night > 0.3) {
        const glow = ctx.createRadialGradient(pt.x, pt.y - 26, 4, pt.x, pt.y - 26, 95);
        glow.addColorStop(0, `rgba(110, 215, 255, ${0.55 * palette.night})`);
        glow.addColorStop(0.5, `rgba(130, 165, 255, ${0.22 * palette.night})`);
        glow.addColorStop(1, "rgba(110, 215, 255, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y - 26, 95, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    const midBridge = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    drawPylon(p1, approachSW, midBridge);
    drawPylon(p2, midBridge, approachNE);

    // 3. Blinking harbor seamarks & lighthouses (27 real OSM points)
    for (const sm of this.seamarks) {
      const blink = Math.sin(nowSec * 2.4 + sm.phase) > 0.25;
      const isRed = /red/i.test(sm.color);
      const isGreen = /green/i.test(sm.color);
      const col = isRed ? "#ff4d4f" : isGreen ? "#32d777" : "#ffe066";
      const r = Math.max(4, 3.2 / camera.zoom);

      ctx.fillStyle = blink ? col : "rgba(180,190,200,0.45)";
      ctx.beginPath();
      ctx.arc(sm.x, sm.y, r, 0, Math.PI * 2);
      ctx.fill();

      if (blink && (palette.night > 0.25 || camera.zoom > 0.22)) {
        const glowR = r * (palette.night > 0.4 ? 6.5 : 3.2);
        const g = ctx.createRadialGradient(sm.x, sm.y, 0, sm.x, sm.y, glowR);
        g.addColorStop(0, isRed ? "rgba(255,77,79,0.75)" : isGreen ? "rgba(50,215,119,0.75)" : "rgba(255,224,102,0.75)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sm.x, sm.y, glowR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // 4. Crisp screen-space bilingual landmark labels
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const lm of this.landmarks) {
      const minor = lm.kind === "park" || lm.kind === "station" || lm.kind === "channel";
      if (minor && camera.zoom < 0.2) continue;
      const { sx, sy } = camera.worldToScreen(lm.x, lm.y);
      if (sx < -120 || sx > camera.viewportW + 120 || sy < -40 || sy > camera.viewportH + 40) continue;

      const label = pickLocale(lm.en, lm.ko);
      const fontSize = lm.kind === "bridge" || lm.kind === "island" ? 12 : 11;
      ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Pretendard", "Segoe UI", sans-serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = palette.labelHalo;
      ctx.strokeText(label, sx, sy);
      ctx.fillStyle = palette.labelText;
      ctx.fillText(label, sx, sy);
    }
    ctx.restore();
  }
}
