import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  Layers,
  MapPin,
  RotateCcw,
  Satellite,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CameraDevice,
  CampusIncident,
  CampusResource,
  CampusZone,
} from '../types/campus';

export type SelectedMapTarget =
  | { kind: 'incident'; data: CampusIncident }
  | { kind: 'zone'; data: CampusZone }
  | { kind: 'resource'; data: CampusResource }
  | { kind: 'camera'; data: CameraDevice };

export interface MapLayerVisibility {
  incidents: boolean;
  heatmap: boolean;
  staff: boolean;
  vehicles: boolean;
  facilities: boolean;
}

interface AmapCampusViewProps {
  zones: CampusZone[];
  incidents: CampusIncident[];
  resources: CampusResource[];
  cameraDevices?: CameraDevice[];
  layers?: MapLayerVisibility;
  selectedTarget?: SelectedMapTarget | null;
  onSelectTarget?: (target: SelectedMapTarget) => void;
  campusCenter?: [number, number];
  compactHeader?: boolean;
  className?: string;
}

declare global {
  interface Window {
    _AMapSecurityConfig?: { securityJsCode: string };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    AMap?: any;
  }
}

// 重庆航天职业技术学院（江北主校区 · 红石路255号）实测高德坐标 + 校内边界 + 周边 80m 范围
const DEFAULT_CENTER: [number, number] = [106.50565, 29.57565];
const CAMPUS_SW_BOUND: [number, number] = [106.4985, 29.5705];
const CAMPUS_NE_BOUND: [number, number] = [106.5128, 29.5808];

// 按学校实际轮廓绘制校界多边形（对应江北校区教学楼、田径场、3/4/5号公寓、西南实训区）
const CAMPUS_OUTLINE_POLYGON: [number, number][] = [
  [106.50455, 29.57620],
  [106.50545, 29.57650],
  [106.50665, 29.57685],
  [106.50715, 29.57540],
  [106.50705, 29.57460],
  [106.50625, 29.57455],
  [106.50480, 29.57465],
  [106.50385, 29.57560],
  [106.50405, 29.57605],
];

// 校内可行驶巡逻车大概路线（红石路校门 -> 教学区/广场 -> 体育运动区 -> 学生公寓区 -> 实训区闭环）
const CAMPUS_PATROL_ROUTES: [number, number][][] = [
  [
    [106.50425, 29.57595],
    [106.50505, 29.57630],
    [106.50605, 29.57635],
    [106.50655, 29.57610],
    [106.50650, 29.57515],
    [106.50560, 29.57480],
    [106.50465, 29.57500],
    [106.50410, 29.57565],
  ],
  [
    [106.50505, 29.57630],
    [106.50545, 29.57570],
    [106.50575, 29.57565],
    [106.50650, 29.57555],
  ],
  [
    [106.50575, 29.57565],
    [106.50560, 29.57480],
  ],
];

// 将校界多边形沿中心向外扩展指定米数（用于严格锁定校内 + 80m 范围）
function expandPolygonMeters(
  polygon: [number, number][],
  center: [number, number],
  expandMeters: number
): [number, number][] {
  const [cLng, cLat] = center;
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * Math.cos((cLat * Math.PI) / 180);

  return polygon.map(([lng, lat]) => {
    const dxMeters = (lng - cLng) * metersPerDegLng;
    const dyMeters = (lat - cLat) * metersPerDegLat;
    const dist = Math.hypot(dxMeters, dyMeters) || 1;
    const scale = (dist + expandMeters) / dist;
    return [
      Number((cLng + (dxMeters * scale) / metersPerDegLng).toFixed(6)),
      Number((cLat + (dyMeters * scale) / metersPerDegLat).toFixed(6)),
    ];
  });
}

let amapLoaderPromise: Promise<boolean> | null = null;

function loadAmapScript(): Promise<boolean> {
  const key = (import.meta.env.VITE_AMAP_KEY as string | undefined)?.trim();
  const securityCode = (import.meta.env.VITE_AMAP_SECURITY_CODE as string | undefined)?.trim();

  if (!key) {
    return Promise.resolve(false);
  }
  if (window.AMap) {
    return Promise.resolve(true);
  }
  if (amapLoaderPromise) {
    return amapLoaderPromise;
  }

  amapLoaderPromise = new Promise<boolean>((resolve) => {
    if (securityCode) {
      window._AMapSecurityConfig = { securityJsCode: securityCode };
    }

    const script = document.createElement('script');
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}&plugin=AMap.Scale`;
    script.async = true;

    const timer = window.setTimeout(() => {
      resolve(Boolean(window.AMap));
    }, 5500);

    script.onload = () => {
      window.clearTimeout(timer);
      resolve(Boolean(window.AMap));
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      resolve(false);
    };

    document.head.appendChild(script);
  });

  return amapLoaderPromise;
}

export function AmapCampusView({
  zones,
  incidents,
  resources,
  cameraDevices = [],
  layers = {
    incidents: true,
    heatmap: true,
    staff: false,
    vehicles: false,
    facilities: false,
  },
  selectedTarget,
  onSelectTarget,
  campusCenter = DEFAULT_CENTER,
  compactHeader = false,
  className = '',
}: AmapCampusViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapInstanceRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const overlaysRef = useRef<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const baseLayersRef = useRef<any[]>([]);
  const onSelectRef = useRef(onSelectTarget);
  onSelectRef.current = onSelectTarget;

  const [mapState, setMapState] = useState<'loading' | 'amap' | 'fallback'>('loading');
  // 默认“暗夜态势模式”：屏蔽卫星及无关地物，仅保留校园轮廓区域、可行驶巡逻路线与安全点位；支持一键切换高德实景影像
  const [isSatellite, setIsSatellite] = useState(false);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [isRotating, setIsRotating] = useState(false);
  const [isAmapPanning, setIsAmapPanning] = useState(false);
  const rotateDragRef = useRef<{ startX: number; startRot: number }>({ startX: 0, startRot: 0 });
  const amapPanRef = useRef<{ lastX: number; lastY: number }>({ lastX: 0, lastY: 0 });
  const rotationRef = useRef(0);
  rotationRef.current = rotationDeg;

  // Fallback schematic zoom / pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  // Initialize Amap JS API 2.0 strictly scoped to campus + 80m perimeter
  // Custom left-drag panning is used (dragEnable: false) so mouse direction stays natural at 0° and any rotation angle.
  useEffect(() => {
    let cancelled = false;

    loadAmapScript().then((loaded) => {
      if (cancelled) return;
      if (!loaded || !window.AMap || !mapContainerRef.current) {
        setMapState('fallback');
        return;
      }

      try {
        const AMap = window.AMap;
        const satLayer = new AMap.TileLayer.Satellite({
          opacity: 0,
        });

        const map = new AMap.Map(mapContainerRef.current, {
          viewMode: '2D',
          zoom: 17.3,
          zooms: [16.6, 19.5],
          center: DEFAULT_CENTER,
          features: [],
          showLabel: false,
          layers: [satLayer],
          dragEnable: false,
          zoomEnable: true,
          doubleClickZoom: true,
        });

        // Lock viewport to school vicinity while preserving comfortable 4-way pan margin
        const limitBounds = new AMap.Bounds(CAMPUS_SW_BOUND, CAMPUS_NE_BOUND);
        map.setLimitBounds(limitBounds);
        map.addControl(new AMap.Scale());

        baseLayersRef.current = [satLayer];
        mapInstanceRef.current = map;
        setMapState('amap');
      } catch {
        setMapState('fallback');
      }
    });

    return () => {
      cancelled = true;
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.destroy();
        } catch {
          // ignore destroy error
        }
        mapInstanceRef.current = null;
      }
    };
  }, [campusCenter]);

  // Toggle Satellite Imagery vs Clean Dark Vector Mode
  useEffect(() => {
    const satLayer = baseLayersRef.current[0];
    if (!satLayer || mapState !== 'amap') return;
    satLayer.setOpacity(isSatellite ? 1 : 0);
  }, [isSatellite, mapState]);

  // Sync overlays on Amap (80m perimeter + campus polygon + drivable routes + campus zone labels + incidents + staff/vehicles)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const AMap = window.AMap;
    if (!map || !AMap || mapState !== 'amap') return;

    if (overlaysRef.current.length > 0) {
      map.remove(overlaysRef.current);
      overlaysRef.current = [];
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nextOverlays: any[] = [];

    const scope80Polygon = expandPolygonMeters(CAMPUS_OUTLINE_POLYGON, DEFAULT_CENTER, 80);

    // 0. Outer dimming polygon outside school + 80m perimeter (clockwise outerBox + counter-clockwise inner hole)
    const outerBox: [number, number][] = [
      [106.45, 29.63],
      [106.57, 29.63],
      [106.57, 29.52],
      [106.45, 29.52],
    ];
    const innerHole = [...scope80Polygon].reverse();
    const outerMask = new AMap.Polygon({
      path: [outerBox, innerHole],
      fillColor: '#050e1c',
      fillOpacity: isSatellite ? 0.92 : 0.72,
      strokeColor: '#050e1c',
      strokeOpacity: 0,
      strokeWeight: 0,
      zIndex: 4,
      bubble: true,
    });
    nextOverlays.push(outerMask);

    // 80m 周边警戒虚线边界
    const perimeter80Ring = new AMap.Polygon({
      path: scope80Polygon,
      strokeColor: '#22d3ee',
      strokeOpacity: isSatellite ? 0.55 : 0.28,
      strokeWeight: 1.2,
      strokeStyle: 'dashed',
      fillColor: '#0ea5e9',
      fillOpacity: 0.01,
      zIndex: 5,
      bubble: true,
    });
    nextOverlays.push(perimeter80Ring);

    // 校园主轮廓边框高亮（暗夜模式呈现前模板样式青色透明多边形区域）
    const campusPolygon = new AMap.Polygon({
      path: CAMPUS_OUTLINE_POLYGON,
      strokeColor: '#38bdf8',
      strokeOpacity: isSatellite ? 0.85 : 0.9,
      strokeWeight: 2,
      fillColor: '#0ea5e9',
      fillOpacity: isSatellite ? 0.08 : 0.16,
      zIndex: 6,
      bubble: true,
    });
    nextOverlays.push(campusPolygon);

    // 暗夜模式下的校园内部片区虚线分割线（还原前模板内部分区纹理）
    if (!isSatellite) {
      const hub: [number, number] = [106.50565, 29.57565];
      [
        CAMPUS_OUTLINE_POLYGON[0],
        CAMPUS_OUTLINE_POLYGON[2],
        CAMPUS_OUTLINE_POLYGON[4],
        CAMPUS_OUTLINE_POLYGON[6],
      ].forEach((vertex) => {
        const divider = new AMap.Polyline({
          path: [hub, vertex],
          strokeColor: '#38bdf8',
          strokeOpacity: 0.22,
          strokeWeight: 1,
          strokeStyle: 'dashed',
          zIndex: 7,
          bubble: true,
        });
        nextOverlays.push(divider);
      });
    }

    // 校内巡逻可行驶主要路线（青色发光线段，暗夜模式与实景模式均清晰可辨）
    CAMPUS_PATROL_ROUTES.forEach((routePath, rIdx) => {
      const glowLine = new AMap.Polyline({
        path: routePath,
        strokeColor: '#22d3ee',
        strokeOpacity: isSatellite ? 0.28 : 0.3,
        strokeWeight: rIdx === 0 ? 8 : 6,
        lineJoin: 'round',
        lineCap: 'round',
        zIndex: 8,
        bubble: true,
      });
      const coreLine = new AMap.Polyline({
        path: routePath,
        strokeColor: '#38bdf8',
        strokeOpacity: isSatellite ? 0.85 : 0.92,
        strokeWeight: rIdx === 0 ? 2.8 : 2,
        lineJoin: 'round',
        lineCap: 'round',
        zIndex: 9,
        bubble: true,
      });
      nextOverlays.push(glowLine, coreLine);
    });

    // 1. Campus Zones & Risk Heat Circles
    zones.forEach((zone) => {
      if (layers.heatmap) {
        const fillColor =
          zone.riskLevel === 'high'
            ? '#f43f5e'
            : zone.riskLevel === 'medium'
              ? '#f59e0b'
              : '#22d3ee';
        const circle = new AMap.Circle({
          center: zone.center,
          radius: zone.riskLevel === 'high' ? 75 : 55,
          strokeColor: fillColor,
          strokeOpacity: 0.45,
          strokeWeight: 1,
          fillColor,
          fillOpacity: 0.14,
          zIndex: 10,
        });
        circle.on('click', () => onSelectRef.current?.({ kind: 'zone', data: zone }));
        nextOverlays.push(circle);
      }

      const isSel = selectedTarget?.kind === 'zone' && selectedTarget.data.id === zone.id;
      const dotColor =
        zone.riskLevel === 'high'
          ? '#f43f5e'
          : zone.riskLevel === 'medium'
            ? '#fbbf24'
            : '#22d3ee';
      const el = document.createElement('button');
      el.type = 'button';
      el.style.cssText = `
        display:flex;align-items:center;gap:5px;padding:3px 7px;border-radius:6px;
        background:${isSel ? '#0f2644' : 'rgba(8,21,38,0.92)'};
        border:1px solid ${isSel ? '#22d3ee' : 'rgba(56,189,248,0.45)'};
        color:#f1f5f9;font-size:10px;font-weight:600;white-space:nowrap;cursor:pointer;
        box-shadow:0 4px 12px rgba(0,0,0,0.45);
        transform:translate(-50%,-135%) rotate(var(--map-counter-rot, 0deg));
      `;
      el.innerHTML = `<span style="width:7px;height:7px;border-radius:9999px;background:${dotColor};display:inline-block;"></span><span>${zone.shortName}</span>`;
      el.onclick = () => onSelectRef.current?.({ kind: 'zone', data: zone });

      const marker = new AMap.Marker({
        position: zone.center,
        content: el,
        zIndex: isSel ? 80 : 30,
      });
      nextOverlays.push(marker);
    });

    // 2. Resources (Staff, Patrol Vehicles, Facilities) - shifted away from zone pills
    resources.forEach((res, idx) => {
      if (res.type === 'staff' && !layers.staff) return;
      if (res.type === 'patrol_vehicle' && !layers.vehicles) return;
      if (res.type === 'facility' && !layers.facilities) return;

      const bg =
        res.type === 'staff'
          ? '#10b981'
          : res.type === 'patrol_vehicle'
            ? '#f59e0b'
            : '#38bdf8';
      const labelChar =
        res.type === 'staff' ? '人' : res.type === 'patrol_vehicle' ? '车' : '摄';
      const angle = idx * 2.25 + 1.1;
      const offsetLng = res.coordinates[0] + Math.cos(angle) * 0.00042;
      const offsetLat = res.coordinates[1] - 0.00022 + Math.sin(angle) * 0.00016;

      const el = document.createElement('button');
      el.type = 'button';
      el.title = res.name;
      el.style.cssText = `
        width:20px;height:20px;border-radius:5px;background:${bg};color:#061221;
        font-size:10px;font-weight:700;border:1.5px solid #ffffff;cursor:pointer;
        display:flex;align-items:center;justify-content:center;
        box-shadow:0 2px 8px rgba(0,0,0,0.5);
        transform:translate(-50%,-50%) rotate(var(--map-counter-rot, 0deg));
      `;
      el.textContent = labelChar;
      el.onclick = () => onSelectRef.current?.({ kind: 'resource', data: res });

      const marker = new AMap.Marker({
        position: [offsetLng, offsetLat],
        content: el,
        zIndex: 45,
      });
      nextOverlays.push(marker);
    });

    // 3. Camera Devices (only when facility/camera layer enabled)
    if (layers.facilities) {
      cameraDevices.forEach((cam, idx) => {
        const offsetLng = cam.coordinates[0] + Math.sin(idx * 1.9) * 0.00026;
        const offsetLat = cam.coordinates[1] - 0.00018;
        const el = document.createElement('button');
        el.type = 'button';
        el.title = cam.name;
        el.style.cssText = `
          padding:2px 5px;border-radius:4px;background:rgba(14,165,233,0.95);color:#04111f;
          font-size:10px;font-weight:700;border:1px solid #bae6fd;cursor:pointer;white-space:nowrap;
          box-shadow:0 2px 8px rgba(0,0,0,0.45);
          transform:translate(-50%, 8px) rotate(var(--map-counter-rot, 0deg));
        `;
        el.textContent = '车端摄';
        el.onclick = () => onSelectRef.current?.({ kind: 'camera', data: cam });

        const marker = new AMap.Marker({
          position: [offsetLng, offsetLat],
          content: el,
          zIndex: 48,
        });
        nextOverlays.push(marker);
      });
    }

    // 4. Incidents (offset cleanly below zone pill so zone labels stay 100% unobstructed)
    if (layers.incidents) {
      incidents.forEach((inc, idx) => {
        const side = idx % 2 === 0 ? -1 : 1;
        const jitterLng = inc.coordinates[0] + side * (0.00018 + (idx % 3) * 0.00008);
        const jitterLat = inc.coordinates[1] - 0.00022 - (idx % 2) * 0.00009;
        const isReal = !inc.isDemo;

        const el = document.createElement('button');
        el.type = 'button';
        el.title = inc.title;
        el.style.cssText = `
          padding:2px 6px;border-radius:9999px;font-size:10px;font-weight:700;white-space:nowrap;
          border:1.5px solid ${isReal ? '#ffffff' : '#fecdd3'};cursor:pointer;
          background:${isReal ? '#22d3ee' : inc.handled ? '#475569' : '#f43f5e'};
          color:${isReal ? '#041221' : '#ffffff'};
          box-shadow:0 4px 12px rgba(0,0,0,0.5);
          transform:translate(-50%, 2px) rotate(var(--map-counter-rot, 0deg));
        `;
        el.textContent = inc.category.slice(0, 5);
        el.onclick = () => onSelectRef.current?.({ kind: 'incident', data: inc });

        const marker = new AMap.Marker({
          position: [jitterLng, jitterLat],
          content: el,
          zIndex: isReal ? 70 : 55,
        });
        nextOverlays.push(marker);
      });
    }

    map.add(nextOverlays);
    overlaysRef.current = nextOverlays;
  }, [zones, incidents, resources, cameraDevices, layers, selectedTarget, mapState, campusCenter, isSatellite]);

  const handleZoomIn = () => {
    if (mapState === 'amap' && mapInstanceRef.current) {
      mapInstanceRef.current.zoomIn();
    } else {
      setZoom((z) => Math.min(2.4, Number((z + 0.18).toFixed(2))));
    }
  };

  const handleZoomOut = () => {
    if (mapState === 'amap' && mapInstanceRef.current) {
      mapInstanceRef.current.zoomOut();
    } else {
      setZoom((z) => Math.max(0.8, Number((z - 0.18).toFixed(2))));
    }
  };

  const handleResetView = () => {
    setRotationDeg(0);
    if (mapState === 'amap' && mapInstanceRef.current) {
      mapInstanceRef.current.setZoomAndCenter(17.3, DEFAULT_CENTER);
    } else {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  };

  // Mouse handling on the map wrapper:
  // - Right-click (button === 2) drags to rotate the map freely 360°
  // - Left-click (button === 0) drags to pan naturally in screen coordinates (drag down = map moves down) even when rotated
  const handleMapMouseDownCapture = (e: React.MouseEvent) => {
    if (e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      setIsRotating(true);
      rotateDragRef.current = { startX: e.clientX, startRot: rotationDeg };
      return;
    }

    if (e.button === 0 && mapState === 'amap' && !(e.target as HTMLElement).closest('button')) {
      setIsAmapPanning(true);
      amapPanRef.current = { lastX: e.clientX, lastY: e.clientY };
    }
  };

  useEffect(() => {
    if (!isRotating) return;
    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - rotateDragRef.current.startX;
      const next = ((rotateDragRef.current.startRot + dx * 0.45) % 360 + 360) % 360;
      setRotationDeg(Math.round(next));
    };
    const onUp = () => setIsRotating(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isRotating]);

  useEffect(() => {
    if (!isAmapPanning) return;
    const onMove = (e: MouseEvent) => {
      const map = mapInstanceRef.current;
      const AMap = window.AMap;
      if (!map || !AMap) return;

      const dx = e.clientX - amapPanRef.current.lastX;
      const dy = e.clientY - amapPanRef.current.lastY;
      amapPanRef.current = { lastX: e.clientX, lastY: e.clientY };
      if (dx === 0 && dy === 0) return;

      // Project screen drag (dx, dy) into map pixel space accounting for CSS rotationDeg:
      // Dragging mouse DOWN (dy > 0) shifts center NORTH (pixel y decreases), so map visibly moves DOWN with cursor.
      const rad = (rotationRef.current * Math.PI) / 180;
      const localDx = dx * Math.cos(rad) + dy * Math.sin(rad);
      const localDy = -dx * Math.sin(rad) + dy * Math.cos(rad);

      const z = map.getZoom();
      const centerPixel = map.lngLatToPixel(map.getCenter(), z);
      const nextLngLat = map.pixelToLngLat(
        new AMap.Pixel(centerPixel.x - localDx, centerPixel.y - localDy),
        z
      );
      map.setCenter(nextLngLat, true);
    };
    const onUp = () => setIsAmapPanning(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isAmapPanning]);

  const handleWheel = (e: React.WheelEvent) => {
    if (mapState === 'amap') return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    setZoom((z) => Math.max(0.8, Math.min(2.4, Number((z + delta).toFixed(2)))));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button === 2 || mapState === 'amap') return;
    if ((e.target as HTMLElement).closest('button')) return;
    setIsDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || mapState === 'amap') return;
    const rawX = dragStart.current.panX + (e.clientX - dragStart.current.x);
    const rawY = dragStart.current.panY + (e.clientY - dragStart.current.y);
    setPan({
      x: Math.max(-240, Math.min(240, rawX)),
      y: Math.max(-200, Math.min(200, rawY)),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const getIncidentMapPos = (inc: CampusIncident, index: number) => {
    const z = zones.find((zone) => zone.id === inc.zoneId);
    const base = z ? z.mapPos : { x: 50, y: 50 };
    const offsetAngle = (index * 73 + 35) % 360;
    const rad = (offsetAngle * Math.PI) / 180;
    return {
      x: Math.max(8, Math.min(92, base.x + Math.cos(rad) * 6.5)),
      y: Math.max(12, Math.min(88, base.y + Math.sin(rad) * 6.5 + 3.5)),
    };
  };

  return (
    <div
      data-testid="amap-campus-view"
      onContextMenu={(e) => e.preventDefault()}
      onMouseDownCapture={handleMapMouseDownCapture}
      style={{ '--map-counter-rot': `${-rotationDeg}deg` } as React.CSSProperties}
      className={`relative rounded-xl bg-[#071221] border border-cyan-500/20 overflow-hidden flex flex-col ${className}`}
    >
      {/* Floating Top Bar */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-2 bg-[#081426]/92 border border-cyan-500/30 px-2.5 py-1 rounded-lg backdrop-blur-md text-[11px] pointer-events-auto">
          <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="font-medium text-slate-100 whitespace-nowrap sm:hidden">
            重庆航天职院 · 80m
          </span>
          <span className="font-medium text-slate-100 whitespace-nowrap hidden sm:inline">
            重庆航天职业技术学院（校内及周边80m）
          </span>
          <span
            className={`hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap ${
              mapState === 'amap'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                : mapState === 'loading'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                  : 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
            }`}
          >
            {mapState === 'amap'
              ? isSatellite
                ? '高德卫星影像 · 80m锁定'
                : '暗夜态势矢量底图'
              : mapState === 'loading'
                ? '正在加载高德地图...'
                : '高德底图加载受限 · 离线交互示意'}
          </span>
          {!compactHeader && (
            <span className="hidden lg:inline text-slate-400 font-mono-tabular">
              106.5057°E, 29.5757°N
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 pointer-events-auto">
          {mapState === 'amap' && (
            <button
              type="button"
              onClick={() => setIsSatellite((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap cursor-pointer backdrop-blur-md ${
                isSatellite
                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                  : 'bg-[#081426]/90 border-cyan-500/30 text-slate-200 hover:text-white'
              }`}
            >
              {isSatellite ? <Layers className="w-3.5 h-3.5" /> : <Satellite className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isSatellite ? '暗夜态势模式' : '实景卫星影像'}</span>
              <span className="sm:hidden">{isSatellite ? '暗夜' : '卫星'}</span>
            </button>
          )}
          <button
            type="button"
            title="按住鼠标右键左右拖动可旋转地图 · 点击归正北"
            onClick={() => setRotationDeg(0)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#081426]/90 border border-cyan-500/30 text-slate-200 hover:text-white hover:border-cyan-400 backdrop-blur-md text-[11px] font-mono-tabular cursor-pointer"
          >
            <Compass
              className="w-3.5 h-3.5 text-cyan-300 transition-transform"
              style={{ transform: `rotate(${rotationDeg}deg)` }}
            />
            <span>{rotationDeg}°</span>
          </button>
          <button
            type="button"
            aria-label="放大地图"
            onClick={handleZoomIn}
            className="p-1.5 rounded-lg bg-[#081426]/90 border border-cyan-500/30 text-slate-200 hover:text-white hover:border-cyan-400 backdrop-blur-md cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="缩小地图"
            onClick={handleZoomOut}
            className="p-1.5 rounded-lg bg-[#081426]/90 border border-cyan-500/30 text-slate-200 hover:text-white hover:border-cyan-400 backdrop-blur-md cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="重置地图视角"
            onClick={handleResetView}
            className="p-1.5 rounded-lg bg-[#081426]/90 border border-cyan-500/30 text-slate-200 hover:text-white hover:border-cyan-400 backdrop-blur-md cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Real Amap Container (Dark Blueprint Mode by default, toggleable to Satellite + 80m mask + screen-aligned pan + 360° right-click rotation) */}
      <div
        className={`relative flex-1 min-h-0 overflow-hidden bg-[#061325] ${
          mapState === 'amap' ? 'block' : 'hidden'
        } ${isAmapPanning ? 'cursor-grabbing' : 'cursor-grab'}`}
      >
        {/* Subtle cyber blueprint grid visible in dark mode */}
        {!isSatellite && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 opacity-35"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(34,211,238,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.12) 1px, transparent 1px)',
              backgroundSize: '36px 36px',
            }}
          />
        )}
        <div
          className="absolute origin-center transition-transform duration-75 z-[1]"
          style={{
            inset: rotationDeg === 0 ? '0px' : '-24%',
            transform: `rotate(${rotationDeg}deg)`,
          }}
        >
          <div
            ref={mapContainerRef}
            className={`w-full h-full ${isSatellite ? 'amap-campus-sat' : 'amap-campus-blueprint'}`}
          />
        </div>
      </div>

      {/* Interactive Fallback Campus Map if external webapi.amap.com is unreachable */}
      {mapState !== 'amap' && (
        <div
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className={`relative flex-1 w-full h-full bg-[#071221] overflow-hidden select-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div
            className="absolute inset-0 origin-center transition-transform duration-75"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) rotate(${rotationDeg}deg) scale(${zoom})`,
            }}
          >
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="w-full h-full"
              aria-label="重庆航天职业技术学院江北校区交互平面图"
            >
              <defs>
                <radialGradient id="cqhtHeatHigh" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.44" />
                  <stop offset="65%" stopColor="#f97316" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#f43f5e" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="cqhtHeatMed" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                </radialGradient>
              </defs>

              {Array.from({ length: 11 }).map((_, idx) => (
                <g key={idx}>
                  <line x1={idx * 10} y1="0" x2={idx * 10} y2="100" stroke="#122744" strokeWidth="0.25" />
                  <line x1="0" y1={idx * 10} x2="100" y2={idx * 10} stroke="#122744" strokeWidth="0.25" />
                </g>
              ))}

              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                stroke="#22d3ee"
                strokeWidth="0.35"
                strokeDasharray="1.5 1.5"
                strokeOpacity="0.4"
              />

              <polygon
                points="9,15 44,10 85,15 92,38 90,82 65,90 12,87 7,52"
                fill="#0b1d36"
                fillOpacity="0.6"
                stroke="#22d3ee"
                strokeWidth="0.55"
                strokeOpacity="0.6"
              />

              <line x1="5" y1="88" x2="95" y2="85" stroke="#334155" strokeWidth="2.2" />
              <text x="50" y="93" fill="#94a3b8" fontSize="2.3" textAnchor="middle">
                红石路255号（学校及周边80m范围）
              </text>

              <path d="M 24 84 L 28 56 L 50 56 L 72 56 L 76 78" fill="none" stroke="#22d3ee" strokeOpacity="0.65" strokeWidth="1.2" />
              <path d="M 28 56 L 28 30 L 68 32 L 72 56" fill="none" stroke="#22d3ee" strokeOpacity="0.65" strokeWidth="1.0" />

              {zones.map((zone) => (
                <g key={zone.id}>
                  {layers.heatmap && (
                    <circle
                      cx={zone.mapPos.x}
                      cy={zone.mapPos.y}
                      r={zone.riskLevel === 'high' ? 14 : 10}
                      fill={zone.riskLevel === 'high' ? 'url(#cqhtHeatHigh)' : 'url(#cqhtHeatMed)'}
                    />
                  )}
                  <polygon
                    points={zone.polygon.map((p) => `${p.x},${p.y}`).join(' ')}
                    fill="#122846"
                    fillOpacity="0.55"
                    stroke={zone.riskLevel === 'high' ? '#fb7185' : '#38bdf8'}
                    strokeOpacity="0.45"
                    strokeWidth="0.35"
                  />
                </g>
              ))}
            </svg>

            {zones.map((zone) => {
              const isSelected =
                selectedTarget?.kind === 'zone' && selectedTarget.data.id === zone.id;
              const dotColor =
                zone.riskLevel === 'high'
                  ? 'bg-rose-500'
                  : zone.riskLevel === 'medium'
                    ? 'bg-amber-400'
                    : 'bg-cyan-400';

              return (
                <button
                  key={zone.id}
                  type="button"
                  onClick={() => onSelectTarget?.({ kind: 'zone', data: zone })}
                  style={{ left: `${zone.mapPos.x}%`, top: `${zone.mapPos.y}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-[135%] flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap cursor-pointer z-[5] ${
                    isSelected
                      ? 'bg-[#0f2644] border-cyan-300 text-white scale-105'
                      : 'bg-[#071324]/90 border-cyan-500/30 text-slate-100 hover:border-cyan-300'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                  <span>{zone.shortName}</span>
                </button>
              );
            })}

            {resources.map((res) => {
              if (res.type === 'staff' && !layers.staff) return null;
              if (res.type === 'patrol_vehicle' && !layers.vehicles) return null;
              if (res.type === 'facility' && !layers.facilities) return null;

              const badgeStyle =
                res.type === 'staff'
                  ? 'bg-emerald-400 text-slate-950 border-white'
                  : res.type === 'patrol_vehicle'
                    ? 'bg-amber-400 text-slate-950 border-white'
                    : 'bg-sky-400 text-slate-950 border-white';
              const text = res.type === 'staff' ? '人' : res.type === 'patrol_vehicle' ? '车' : '摄';

              return (
                <button
                  key={res.id}
                  type="button"
                  aria-label={`查看资源 ${res.name}`}
                  onClick={() => onSelectTarget?.({ kind: 'resource', data: res })}
                  style={{ left: `${res.mapPos.x}%`, top: `${res.mapPos.y}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded border text-[10px] font-bold flex items-center justify-center shadow cursor-pointer ${badgeStyle}`}
                >
                  {text}
                </button>
              );
            })}

            {layers.incidents &&
              incidents.map((inc, idx) => {
                const pos = getIncidentMapPos(inc, idx);
                const isReal = !inc.isDemo;
                return (
                  <button
                    key={inc.id}
                    type="button"
                    aria-label={`查看事件 ${inc.code} ${inc.category}`}
                    onClick={() => onSelectTarget?.({ kind: 'incident', data: inc })}
                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-full border text-[10px] font-medium whitespace-nowrap shadow cursor-pointer ${
                      isReal
                        ? 'bg-cyan-400 border-white text-slate-950 z-10'
                        : inc.handled
                          ? 'bg-slate-700/90 border-slate-400 text-slate-200'
                          : 'bg-rose-500/90 border-rose-200 text-white'
                    }`}
                  >
                    {inc.category.slice(0, 5)}
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Dedicated Bottom Legend Strip (never overlaps Amap scale bar or logo) */}
      <div className="shrink-0 border-t border-cyan-500/15 bg-[#081324] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-500" /> 高风险未处理事件
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-cyan-400" /> 实时告警事件
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm bg-emerald-400" /> 工作人员
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm bg-amber-400" /> 巡逻车端
          </span>
        </div>
        <span className="text-slate-400">
          仅校内及周边80m · 暗夜矢量模式仅显示区域与巡逻路线 · 左键拖动/滚轮缩放/鼠标右键拖动旋转
        </span>
      </div>
    </div>
  );
}
