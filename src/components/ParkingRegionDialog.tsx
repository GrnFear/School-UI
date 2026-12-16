import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw, Save, Trash2, Undo2, X } from 'lucide-react';

interface RegionConfig {
  enabled: boolean;
  region_name: string;
  region_polygon: number[][];
  illegal_parking_seconds: number;
  confidence_threshold: number;
}

export function ParkingRegionDialog({ onClose }: { onClose: () => void }) {
  const [config, setConfig] = useState<RegionConfig>({ enabled: true, region_name: '校园道路禁停区',
    region_polygon: [], illegal_parking_seconds: 5, confidence_threshold: .5 });
  const [image, setImage] = useState('');
  const [dimensions, setDimensions] = useState({ width: 16, height: 9 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const imageUrl = useRef('');
  const imageRef = useRef<HTMLImageElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);

  const refresh = async () => {
    setError('');
    try {
      const response = await fetch('/api/v1/parking/frame.jpg?t=' + Date.now());
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error || '无法读取当前摄像头画面');
      }
      const next = URL.createObjectURL(await response.blob());
      if (imageUrl.current) URL.revokeObjectURL(imageUrl.current);
      imageUrl.current = next;
      setImage(next);
    } catch (problem) { setError(problem instanceof Error ? problem.message : '读取画面失败'); }
  };

  useEffect(() => {
    let active = true;
    void fetch('/api/v1/parking/config').then(async response => {
      if (!response.ok) throw new Error('违停配置读取失败');
      const body = await response.json();
      if (active) setConfig(body);
    }).catch(problem => { if (active) setError(problem.message); }).finally(() => { if (active) setLoading(false); });
    void refresh();
    const originalFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)');
        if (!focusable?.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      active = false;
      if (imageUrl.current) URL.revokeObjectURL(imageUrl.current);
      document.removeEventListener('keydown', keydown);
      originalFocus?.focus();
    };
  }, [onClose]);

  const save = async () => {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/v1/parking/config', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || '保存失败');
      onClose();
    } catch (problem) { setError(problem instanceof Error ? problem.message : '保存失败'); }
    finally { setBusy(false); }
  };
  const iconClass = 'p-2 rounded border border-slate-600 hover:border-cyan-400 disabled:opacity-40 cursor-pointer';
  const inputClass = 'w-full rounded border border-slate-600 bg-[#060f1d] px-2 py-1.5 text-sm text-slate-100';
  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-3">
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="parking-region-title"
        className="w-full max-w-4xl max-h-[94dvh] overflow-y-auto rounded-lg border border-cyan-500/40 bg-[#0b192c] text-slate-100 p-4 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <h2 id="parking-region-title" className="text-lg font-semibold">道路禁停区域</h2>
          <button ref={closeRef} type="button" title="关闭" aria-label="关闭违停区域设置" className={iconClass} onClick={onClose}><X size={18} /></button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={config.enabled}
            onChange={event => setConfig({ ...config, enabled: event.target.checked })} className="accent-cyan-400" />车辆违停识别</label>
          <span className="text-slate-400">固定镜头 · 已选 {config.region_polygon.length} 个点</span>
          <div className="flex gap-2">
            <button type="button" className={iconClass} title="更新画面" aria-label="更新道路画面" onClick={() => void refresh()}><RefreshCw size={16} /></button>
            <button type="button" className={iconClass} title="撤销最后一点" aria-label="撤销最后一点" disabled={!config.region_polygon.length}
              onClick={() => setConfig({ ...config, region_polygon: config.region_polygon.slice(0, -1) })}><Undo2 size={16} /></button>
            <button type="button" className={iconClass} title="清空区域" aria-label="清空区域" disabled={!config.region_polygon.length}
              onClick={() => setConfig({ ...config, region_polygon: [] })}><Trash2 size={16} /></button>
          </div>
        </div>
        <div className="relative w-full overflow-hidden bg-black rounded border border-slate-700"
          style={{ aspectRatio: dimensions.width + '/' + dimensions.height }}
          onPointerDown={event => {
            if (!image || loading || config.region_polygon.length >= 20 || !imageRef.current) return;
            const rect = imageRef.current.getBoundingClientRect();
            const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
            const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
            setConfig({ ...config, region_polygon: [...config.region_polygon, [Number(x.toFixed(5)), Number(y.toFixed(5))]] });
          }}>
          {image ? <>
            <img ref={imageRef} src={image} alt="当前道路禁停区域标定画面" className="block w-full h-full object-fill select-none pointer-events-none"
              onLoad={event => setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
            <svg className="absolute inset-0 w-full h-full cursor-crosshair" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="道路禁停多边形">
              {config.region_polygon.length >= 3 && <polygon points={config.region_polygon.map(([x, y]) => `${x * 1000},${y * 1000}`).join(' ')}
                fill="rgba(34,211,238,.18)" stroke="#22d3ee" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
              {config.region_polygon.length === 2 && <polyline points={config.region_polygon.map(([x, y]) => `${x * 1000},${y * 1000}`).join(' ')}
                fill="none" stroke="#22d3ee" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
              {config.region_polygon.map(([x, y], i) => <g key={i}>
                <circle cx={x * 1000} cy={y * 1000} r="6" fill="#facc15" />
                <text x={x * 1000 + 10} y={y * 1000 - 8} fill="#fef08a" fontSize="21">{i + 1}</text>
              </g>)}
            </svg>
          </> : <div className="absolute inset-0 flex items-center justify-center text-slate-400 text-sm">等待摄像头画面</div>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 text-xs text-slate-300">区域名称
            <input aria-label="违停区域名称" className={inputClass} maxLength={60} value={config.region_name}
              onChange={event => setConfig({ ...config, region_name: event.target.value })} /></label>
          <label className="space-y-1 text-xs text-slate-300">连续静止时长（秒）
            <input aria-label="违停静止时长秒数" className={inputClass} type="number" min={5} max={3600} value={config.illegal_parking_seconds}
              onChange={event => setConfig({ ...config, illegal_parking_seconds: Number(event.target.value) })} /></label>
          <label className="space-y-1 text-xs text-slate-300">车辆检测阈值（%）
            <input aria-label="车辆检测置信度百分比" className={inputClass} type="number" min={10} max={99}
              value={Math.round(config.confidence_threshold * 100)}
              onChange={event => setConfig({ ...config, confidence_threshold: Number(event.target.value) / 100 })} /></label>
        </div>
        {error && <p role="alert" className="text-sm text-amber-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy || loading || (config.enabled && (!image || config.region_polygon.length < 3))}
            onClick={() => void save()} className="inline-flex items-center gap-2 px-4 py-2 rounded bg-cyan-500 text-slate-950 font-semibold text-sm disabled:opacity-40 cursor-pointer">
            <Save size={16} />{busy ? '保存中' : '保存区域'}
          </button>
        </div>
      </section>
    </div>, document.body);
}
