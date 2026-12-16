import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  MapPin,
  Radio,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  AmapCampusView,
  type SelectedMapTarget,
} from '../components/AmapCampusView';
import type { PageRoute } from '../components/LayoutShell';
import type {
  CameraAlertEvent,
  CameraDevice,
  CampusIncident,
  CampusResource,
  CampusZone,
} from '../types/campus';
import type { DashboardSummary } from '../utils/campusLogic';

interface CockpitPageProps {
  metrics: DashboardSummary;
  zones: CampusZone[];
  resources: CampusResource[];
  incidents: CampusIncident[];
  cameraDevices: CameraDevice[];
  cameraAlerts: CameraAlertEvent[];
  onNavigate: (route: PageRoute) => void;
}

const DONUT_COLORS = ['#22d3ee', '#818cf8', '#f59e0b', '#10b981', '#f43f5e', '#38bdf8', '#94a3b8'];

export function CockpitPage({
  metrics,
  zones,
  resources,
  incidents,
  cameraDevices,
  cameraAlerts,
  onNavigate,
}: CockpitPageProps) {
  const [selectedTarget, setSelectedTarget] = useState<SelectedMapTarget | null>(() =>
    zones[0] ? { kind: 'zone', data: zones[0] } : null
  );
  const [chartTab, setChartTab] = useState<'zones' | 'trend'>('zones');

  const donutSegments = useMemo(() => {
    const total = metrics.categoryBreakdown.reduce((acc, c) => acc + c.count, 0);
    if (total === 0) return [];
    let cumulative = 0;
    const radius = 44;
    const circumference = 2 * Math.PI * radius;
    return metrics.categoryBreakdown.map((item, idx) => {
      const fraction = item.count / total;
      const strokeLength = fraction * circumference;
      const offset = -cumulative * circumference;
      cumulative += fraction;
      return {
        ...item,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
        strokeLength,
        offset,
        circumference,
      };
    });
  }, [metrics.categoryBreakdown]);

  const trendPath = useMemo(() => {
    const data = metrics.hourlyTrend;
    if (data.length === 0) {
      return {
        line: '',
        area: '',
        points: [] as Array<{ x: number; y: number; hour: string; count: number }>,
      };
    }
    const w = 340;
    const h = 112;
    const padX = 22;
    const padY = 14;
    const maxVal = Math.max(10, ...data.map((d) => d.count));

    const points = data.map((d, idx) => {
      const x = padX + (idx / Math.max(1, data.length - 1)) * (w - padX * 2);
      const y = h - padY - (d.count / maxVal) * (h - padY * 2);
      return { x, y, hour: d.hour, count: d.count };
    });

    let line = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cx = (p0.x + p1.x) / 2;
      line += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }

    const area = `${line} L ${points[points.length - 1].x} ${h - padY} L ${points[0].x} ${h - padY} Z`;
    return { line, area, points };
  }, [metrics.hourlyTrend]);

  const maxZoneCount = Math.max(1, ...metrics.zoneRanking.map((z) => z.count));

  return (
    <div className="lg:h-full flex flex-col gap-3 min-h-0">
      {/* Top 5 Compact KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 shrink-0">
        <KpiCard
          title="校园事件总数"
          value={metrics.totalIncidents}
          unit="起"
          subtext={`待处理 ${metrics.unhandledCount} · 已处置 ${metrics.handledCount}`}
          accent="cyan"
          icon={<Radio className="w-4 h-4 text-cyan-300" />}
        />
        <KpiCard
          title="待处理事件"
          value={metrics.unhandledCount}
          unit="起"
          subtext={`已处置率 ${metrics.handledRate}%`}
          accent="emerald"
          icon={<CheckCircle2 className="w-4 h-4 text-emerald-300" />}
        />
        <KpiCard
          title="高风险待处理"
          value={metrics.highRiskCount}
          unit="起"
          subtext="需工作人员优先核实"
          accent="rose"
          icon={<AlertTriangle className="w-4 h-4 text-rose-300" />}
        />
        <KpiCard
          title="值班工作人员"
          value={metrics.activeStaffCount}
          unit="人"
          subtext={`在岗率 100% · 共 ${metrics.totalStaffCount} 人`}
          accent="indigo"
          icon={<Users className="w-4 h-4 text-indigo-300" />}
        />
        <KpiCard
          title="接入摄像头 / 关注区"
          value={cameraDevices.length}
          unit="路"
          subtext={`重点高风险区 ${metrics.focusZoneCount} 处 · 巡逻车 ${metrics.patrolVehicleCount} 辆`}
          accent="amber"
          icon={<Shield className="w-4 h-4 text-amber-300" />}
        />
      </div>

      {/* Main Full-Viewport Split Workspace (No empty space at bottom!) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Enlarged Interactive Amap Panel (Left 8 Columns, fills height) */}
        <section className="lg:col-span-8 rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-3 flex flex-col min-h-[420px] lg:min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shrink-0" />
              <h2 className="text-lg lg:text-xl font-bold text-slate-50 truncate tracking-tight">
                校园安全全域感知 · 重庆航天职业技术学院（高德交互地图）
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('/situation')}
                className="flex items-center gap-1.5 text-xs lg:text-sm font-semibold text-cyan-300 hover:text-cyan-200 px-3 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>进入全域态势</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Zoomable / Pannable / Clickable Map (school + 80m only, zero overlapping cards) */}
          <div className="flex-1 min-h-[320px] flex flex-col gap-2.5">
            <AmapCampusView
              zones={zones}
              incidents={incidents}
              resources={resources}
              cameraDevices={cameraDevices}
              layers={{
                incidents: true,
                heatmap: true,
                staff: false,
                vehicles: false,
                facilities: false,
              }}
              selectedTarget={selectedTarget}
              onSelectTarget={(target) => setSelectedTarget(target)}
              className="w-full flex-1 min-h-[260px]"
            />

            {/* Dedicated Bottom Inspector Bar (zero occlusion on map markers) */}
            {selectedTarget && (
              <div className="shrink-0 rounded-xl bg-[#081426] border border-cyan-400/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px] font-medium">
                      {selectedTarget.kind === 'zone'
                        ? '校园功能区'
                        : selectedTarget.kind === 'incident'
                          ? '安全事件'
                          : selectedTarget.kind === 'camera'
                            ? '车端摄像头'
                            : '安保力量'}
                    </span>
                    <span className="text-sm font-semibold text-slate-100 truncate">
                      {selectedTarget.kind === 'incident'
                        ? selectedTarget.data.title
                        : selectedTarget.data.name}
                    </span>
                    {selectedTarget.kind === 'zone' && (
                      <span
                        className={`font-mono-tabular font-bold ${
                          selectedTarget.data.riskLevel === 'high'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }`}
                      >
                        风险指数 {selectedTarget.data.riskScore}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 truncate">
                    {selectedTarget.kind === 'zone'
                      ? `${selectedTarget.data.alertNote}（${selectedTarget.data.center[0].toFixed(4)}°E, ${selectedTarget.data.center[1].toFixed(4)}°N）`
                      : selectedTarget.kind === 'incident'
                        ? `${selectedTarget.data.code} · ${selectedTarget.data.summary}`
                        : selectedTarget.kind === 'camera'
                          ? `${selectedTarget.data.locationName} · ${selectedTarget.data.protocol}`
                          : `${selectedTarget.data.roleOrModel} · ${selectedTarget.data.locationName}`}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {selectedTarget.kind === 'incident' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('/incidents')}
                      className="px-2.5 py-1 rounded bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/30 font-medium cursor-pointer whitespace-nowrap"
                    >
                      查看处置
                    </button>
                  )}
                  {selectedTarget.kind === 'camera' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('/alarm')}
                      className="px-2.5 py-1 rounded bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/30 font-medium cursor-pointer whitespace-nowrap"
                    >
                      智能报警
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="关闭地图点位详情"
                    onClick={() => setSelectedTarget(null)}
                    className="p-1 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Column (4 Columns): Camera AI Alarm CTA + Compact Analytics Filling Full Height */}
        <div className="lg:col-span-4 flex flex-col gap-3 min-h-0">
          {/* Card 1: Camera + Qwen Smart Alarm CTA */}
          <section className="rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-4 flex flex-col justify-between shrink-0">
            <div className="flex items-center gap-3.5">
              <div className="w-16 h-16 shrink-0 rounded-xl bg-gradient-to-br from-cyan-500/25 to-blue-600/25 border border-cyan-300/50 flex items-center justify-center shadow-[0_0_24px_rgba(34,211,238,0.18)]">
                <Camera className="w-7 h-7 text-cyan-200" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-semibold text-cyan-400">
                  摄像头唯一感知 · 千问告警闭环
                </div>
                <h2 className="text-xl font-bold text-slate-50 leading-snug">
                  巡逻摄像头触发即报
                </h2>
                <p className="text-xs lg:text-sm text-slate-300 leading-relaxed">
                  无需预设类别，识别异常自动抓拍或手动抓拍送交千问研判并联动处置。
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 mt-3 pt-3 border-t border-cyan-500/15">
              <button
                type="button"
                onClick={() => onNavigate('/alarm')}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-teal-400 text-slate-950 font-bold text-sm hover:brightness-110 transition-all whitespace-nowrap cursor-pointer"
              >
                <span>进入智能报警中心</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/incidents')}
                className="px-3.5 py-2 rounded-lg bg-[#081324] border border-cyan-500/30 text-cyan-200 hover:bg-[#112440] text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                台账 ({incidents.length})
              </button>
            </div>

            <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                <span>最近告警队列：{cameraAlerts.length} 条</span>
              </span>
              <span className="text-emerald-300 font-mono-tabular">FireGuard_camera 就绪</span>
            </div>
          </section>

          {/* Card 2: Incident Category Donut */}
          <section className="rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-3.5 shrink-0">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-base lg:text-lg font-bold text-slate-50">校园安全事件类型构成</h3>
              <span className="text-xs lg:text-sm text-slate-300 font-mono-tabular">
                共 {metrics.totalIncidents} 起
              </span>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90">
                  <circle cx="56" cy="56" r="44" fill="none" stroke="#132945" strokeWidth="11" />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.category}
                      cx="56"
                      cy="56"
                      r="44"
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="11"
                      strokeDasharray={`${seg.strokeLength} ${seg.circumference}`}
                      strokeDashoffset={seg.offset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-xl font-bold font-mono-tabular text-slate-50">
                    {metrics.totalIncidents}
                  </span>
                  <span className="text-xs text-slate-400">事件总计</span>
                </div>
              </div>

              <div className="flex-1 space-y-1.5 min-w-0">
                {donutSegments.slice(0, 5).map((seg) => (
                  <div key={seg.category} className="flex items-center justify-between text-xs lg:text-sm gap-2">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="text-slate-200 truncate">{seg.category}</span>
                    </span>
                    <span className="font-mono-tabular text-slate-300 shrink-0 text-xs">
                      {seg.count} ({seg.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Card 3: Top-Aligned Bottom Analytics (Zone Ranking / 24h Trend) */}
          <section className="flex-1 min-h-[170px] rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-3.5 flex flex-col justify-start gap-2.5 overflow-y-auto">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 bg-[#081324] p-0.5 rounded-lg border border-cyan-500/20">
                <button
                  type="button"
                  onClick={() => setChartTab('zones')}
                  className={`px-3 py-1 rounded text-xs lg:text-sm font-semibold cursor-pointer transition-colors ${
                    chartTab === 'zones'
                      ? 'bg-cyan-500/20 text-cyan-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  区域风险排行
                </button>
                <button
                  type="button"
                  onClick={() => setChartTab('trend')}
                  className={`px-3 py-1 rounded text-xs lg:text-sm font-semibold cursor-pointer transition-colors ${
                    chartTab === 'trend'
                      ? 'bg-cyan-500/20 text-cyan-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  24小时趋势
                </button>
              </div>
              <span className="text-xs text-slate-400">
                {chartTab === 'zones' ? '江北校区各片区' : '峰值 16:00'}
              </span>
            </div>

            {chartTab === 'zones' ? (
              <div className="space-y-2">
                {metrics.zoneRanking.slice(0, 6).map((zone) => {
                  const widthPct = Math.max(12, Math.round((zone.count / maxZoneCount) * 100));
                  return (
                    <button
                      key={zone.zoneId}
                      type="button"
                      onClick={() => {
                        const matched = zones.find((z) => z.id === zone.zoneId);
                        if (matched) setSelectedTarget({ kind: 'zone', data: matched });
                      }}
                      className="w-full text-left space-y-1 group cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-200 group-hover:text-cyan-200 transition-colors">
                          {zone.name}
                        </span>
                        <span className="font-mono-tabular text-cyan-300">
                          {zone.count} 起 · 指数 {zone.riskScore}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#081324] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-600 to-cyan-300"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="w-full flex-1 min-h-[112px] flex items-start pt-1">
                <svg viewBox="0 0 340 122" className="w-full max-h-40">
                  <defs>
                    <linearGradient id="cockpitTrendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {[20, 48, 76, 98].map((y) => (
                    <line
                      key={y}
                      x1="18"
                      y1={y}
                      x2="322"
                      y2={y}
                      stroke="#173252"
                      strokeWidth="0.8"
                      strokeDasharray="3 3"
                    />
                  ))}
                  {trendPath.area && <path d={trendPath.area} fill="url(#cockpitTrendGrad)" />}
                  {trendPath.line && (
                    <path d={trendPath.line} fill="none" stroke="#22d3ee" strokeWidth="2.2" />
                  )}
                  {trendPath.points.map((pt) => (
                    <g key={pt.hour}>
                      <circle cx={pt.x} cy={pt.y} r="3" fill="#060f1d" stroke="#22d3ee" strokeWidth="2" />
                      <text
                        x={pt.x}
                        y="116"
                        textAnchor="middle"
                        fill="#94a3b8"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {pt.hour.slice(0, 2)}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

interface KpiCardProps {
  title: string;
  value: number;
  unit: string;
  subtext: string;
  accent: 'cyan' | 'emerald' | 'rose' | 'indigo' | 'amber';
  icon: React.ReactNode;
}

function KpiCard({ title, value, unit, subtext, accent, icon }: KpiCardProps) {
  const barColors: Record<KpiCardProps['accent'], string> = {
    cyan: 'bg-cyan-400',
    emerald: 'bg-emerald-400',
    rose: 'bg-rose-400',
    indigo: 'bg-indigo-400',
    amber: 'bg-amber-400',
  };

  return (
    <div className="rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-[#081324] border border-cyan-500/20 flex items-center justify-center shrink-0">
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-300 truncate">{title}</div>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="text-2xl font-bold font-mono-tabular text-slate-50">{value}</span>
            <span className="text-xs text-slate-400">{unit}</span>
          </div>
          <div className="text-xs text-slate-400 truncate">{subtext}</div>
        </div>
      </div>

      <div className="hidden sm:flex items-end gap-0.5 h-6 shrink-0 opacity-75" aria-hidden="true">
        {[10, 14, 20, 13, 24].map((h, i) => (
          <span
            key={i}
            className={`w-1 rounded-t ${barColors[accent]}`}
            style={{ height: `${h}px`, opacity: 0.45 + i * 0.12 }}
          />
        ))}
      </div>
    </div>
  );
}
