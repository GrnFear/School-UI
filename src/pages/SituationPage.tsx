import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardPlus,
  Layers,
  Radio,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  AmapCampusView,
  type MapLayerVisibility,
  type SelectedMapTarget,
} from '../components/AmapCampusView';
import type { PageRoute } from '../components/LayoutShell';
import type {
  CameraDevice,
  CampusIncident,
  CampusResource,
  CampusZone,
  IncidentCategory,
  SystemCapabilities,
} from '../types/campus';
import { VISION_CATEGORY_SPECS } from '../utils/campusLogic';

interface SituationPageProps {
  incidents: CampusIncident[];
  zones: CampusZone[];
  resources: CampusResource[];
  cameraDevices: CameraDevice[];
  capabilities: SystemCapabilities | null;
  onIncidentCreated: (incident: CampusIncident) => void;
  onNavigate: (route: PageRoute) => void;
}

type LayerKey = keyof MapLayerVisibility;

export function SituationPage({
  incidents,
  zones,
  resources,
  cameraDevices,
  capabilities,
  onIncidentCreated,
  onNavigate,
}: SituationPageProps) {
  const [layers, setLayers] = useState<MapLayerVisibility>({
    incidents: true,
    heatmap: true,
    staff: true,
    vehicles: true,
    facilities: true,
  });
  const [categoryFilter, setCategoryFilter] = useState<'全部' | IncidentCategory>('全部');
  const [timeRange, setTimeRange] = useState<'24h' | '7d' | 'all'>('24h');
  const [rightTab, setRightTab] = useState<'alerts' | 'camera'>('alerts');
  const [selectedItem, setSelectedItem] = useState<SelectedMapTarget | null>(null);
  const [timelineHour, setTimelineHour] = useState(24);

  // Manual filing modal state
  const [showFilingModal, setShowFilingModal] = useState(false);
  const [filingCategory, setFilingCategory] = useState<IncidentCategory>('火焰火情');
  const [filingZoneId, setFilingZoneId] = useState<string>(zones[0]?.id ?? 'zone-dorm');
  const [filingLocationDetail, setFilingLocationDetail] = useState('');
  const [filingOccurredAt, setFilingOccurredAt] = useState('');
  const [filingUrgency, setFilingUrgency] = useState<'高' | '中' | '低'>('高');
  const [filingSummary, setFilingSummary] = useState('');
  const [filingSuggestedAction, setFilingSuggestedAction] = useState('');
  const [isSubmittingFile, setIsSubmittingFile] = useState(false);
  const [filingSuccessCode, setFilingSuccessCode] = useState<string | null>(null);

  const activeLayerCount = Object.values(layers).filter(Boolean).length;

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (categoryFilter !== '全部' && inc.category !== categoryFilter) return false;
      const hrMatch = /\b(\d{2}):\d{2}/.exec(inc.occurredAt || inc.createdAt);
      if (hrMatch && Number(hrMatch[1]) > timelineHour) return false;
      return true;
    });
  }, [incidents, categoryFilter, timelineHour]);

  const selectedDevice = cameraDevices[0];
  const staffCount = resources.filter((r) => r.type === 'staff').length;
  const vehicleCount = resources.filter((r) => r.type === 'patrol_vehicle').length;
  const highRiskZoneCount = zones.filter((z) => z.riskLevel === 'high').length;

  const openManualFilingModal = () => {
    const defaultZone = zones.find((z) => z.id === selectedDevice?.zoneId) ?? zones[0];
    setFilingCategory('火焰火情');
    setFilingZoneId(defaultZone?.id ?? 'zone-dorm');
    setFilingLocationDetail(selectedDevice?.locationName || defaultZone?.name || '学生公寓生活区');
    setFilingOccurredAt('');
    setFilingUrgency('高');
    setFilingSummary(
      `巡逻摄像头在${selectedDevice?.locationName || defaultZone?.name || '校园重点区域'}巡查发现安全隐患线索，由工作人员核实登记。`
    );
    setFilingSuggestedAction('安排值班工作人员前往现场核实并妥善处置。');
    setShowFilingModal(true);
  };

  const handleConfirmManualFiling = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingFile(true);

    const zone = zones.find((z) => z.id === filingZoneId) ?? zones[0];
    const riskScore = filingUrgency === '高' ? 86 : filingUrgency === '中' ? 64 : 42;
    const payload = {
      title: `${filingCategory} · ${filingLocationDetail || zone.name}`,
      category: filingCategory,
      source: 'camera_situation' as const,
      isDemo: false,
      occurredAt: filingOccurredAt.trim() || undefined,
      occurredTimeReliable: Boolean(filingOccurredAt.trim()),
      locationName: filingLocationDetail.trim() || zone.name,
      zoneId: zone.id,
      coordinates: zone.center,
      riskScore,
      urgency: filingUrgency,
      summary: filingSummary.trim() || '摄像头抓拍线索经工作人员现场核实登记建档。',
      suggestedAction: filingSuggestedAction.trim() || '指派值班工作人员前往现场核实并处置。',
      cameraDeviceId: selectedDevice?.id,
      cameraDeviceName: selectedDevice?.name,
    };

    try {
      const resp = await fetch('/api/v1/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as { incident?: CampusIncident; error?: string };
      if (resp.ok && data.incident) {
        onIncidentCreated(data.incident);
        setShowFilingModal(false);
        setFilingSuccessCode(data.incident.code);
        setSelectedItem({ kind: 'incident', data: data.incident });
      }
    } finally {
      setIsSubmittingFile(false);
    }
  };

  return (
    <div className="lg:h-full flex flex-col gap-3 min-h-0">
      {/* Top 5 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 shrink-0">
        <MiniStat label="当前事件" value={incidents.length} unit="起" hint="校园安全事件台账" />
        <MiniStat label="高风险区域" value={highRiskZoneCount} unit="处" hint="校内重点关注区" />
        <MiniStat label="在岗工作人员" value={staffCount} unit="人" hint="校内统一处置力量" />
        <MiniStat label="保卫巡逻车" value={vehicleCount} unit="辆" hint="校内保卫巡逻车辆" />
        <MiniStat label="巡逻摄像头" value={cameraDevices.length} unit="路" hint="车端单路视觉终端" />
      </div>

      {/* Main 3-Column GIS / Campus Situation Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-stretch">
        {/* Left Control Column */}
        <aside className="xl:col-span-3 rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-3 flex flex-col justify-between gap-2.5 overflow-y-auto">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-cyan-400" />
                <h2 className="text-xl font-bold text-slate-50">高德态势图层</h2>
              </div>
              <span className="text-xs font-mono-tabular font-semibold text-cyan-300">
                {activeLayerCount}/5 已开启
              </span>
            </div>

            <div className="space-y-1">
              {[
                { key: 'incidents' as LayerKey, label: '校园安全事件', count: filteredIncidents.length, desc: '实时告警与事件点位' },
                { key: 'heatmap' as LayerKey, label: '区域风险热区', count: zones.length, desc: '校内功能区风险面' },
                { key: 'staff' as LayerKey, label: '工作人员点位', count: staffCount, desc: '保卫处巡防值守力量' },
                { key: 'vehicles' as LayerKey, label: '校园巡逻车辆', count: vehicleCount, desc: '校内保卫巡逻执勤车辆' },
                { key: 'facilities' as LayerKey, label: '车端摄像头', count: cameraDevices.length, desc: '巡逻摄像头实时点位' },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    layers[item.key]
                      ? 'bg-cyan-500/12 border-cyan-400/45 text-slate-100'
                      : 'bg-[#081324] border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold leading-tight">{item.label}</div>
                    <div className="text-xs text-slate-400 truncate leading-tight mt-0.5">{item.desc}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-mono-tabular font-semibold text-slate-200">
                      {item.count}
                    </span>
                    <span
                      className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                        layers[item.key] ? 'bg-cyan-400 justify-end' : 'bg-slate-700 justify-start'
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full bg-slate-950" />
                    </span>
                  </div>
                </button>
              ))}
            </div>

            <div className="space-y-1.5 pt-2 border-t border-cyan-500/15">
              <div className="flex items-center justify-between text-xs">
                <h3 className="text-base font-bold text-slate-50">事件类型筛选</h3>
                <button
                  type="button"
                  onClick={() => setCategoryFilter('全部')}
                  className="text-xs font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  重置
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    '全部',
                    '火焰火情',
                    '疑似打架斗殴',
                    '疑似道路违停',
                    '疑似乱扔垃圾',
                    '夜间人员异常出现',
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2 py-1 rounded text-xs truncate border text-center transition-colors cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100 font-semibold'
                        : 'bg-[#081324] border-slate-800 text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-1.5 pt-2 border-t border-cyan-500/15 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="time-range-select" className="text-slate-300 font-medium whitespace-nowrap">
                  时间范围
                </label>
                <select
                  id="time-range-select"
                  value={timeRange}
                  onChange={(e) => setTimeRange(e.target.value as '24h' | '7d' | 'all')}
                  className="flex-1 rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-1 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                >
                  <option value="24h">近 24 小时</option>
                  <option value="7d">近 7 天</option>
                  <option value="all">全部历史档案</option>
                </select>
              </div>

              <div className="rounded-lg bg-[#081324] border border-cyan-500/20 px-2.5 py-1.5">
                <div className="text-xs text-slate-400">地图锁定范围（含周边 80m）</div>
                <div className="text-xs font-semibold text-cyan-200 mt-0.5">
                  {capabilities?.campus.name ?? '重庆航天职业技术学院'} · 江北主校区
                </div>
                <div className="text-xs text-slate-400 font-mono-tabular">
                  重庆市江北区红石路255号
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRightTab('camera')}
            className="w-full shrink-0 flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-teal-400 text-slate-950 font-bold text-sm hover:brightness-110 transition-all cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>查看车端摄像头点位</span>
          </button>
        </aside>

        {/* Center Interactive Amap Campus Map (School + 80m only) */}
        <section className="xl:col-span-6 rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 flex flex-col overflow-hidden min-h-[500px]">
          <div className="relative flex-1 min-h-[450px]">
            <AmapCampusView
              zones={zones}
              incidents={filteredIncidents}
              resources={resources}
              cameraDevices={cameraDevices}
              layers={layers}
              selectedTarget={selectedItem}
              onSelectTarget={(target) => setSelectedItem(target)}
              className="w-full h-full min-h-[450px] rounded-none border-0"
            />

            {selectedItem && (
              <div className="absolute bottom-11 left-3 right-3 sm:right-auto sm:w-80 z-30 rounded-xl bg-[#081527]/95 border border-cyan-400/50 p-3.5 shadow-2xl backdrop-blur-md text-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-cyan-300 font-medium">
                      {selectedItem.kind === 'incident'
                        ? '校园安全事件点位'
                        : selectedItem.kind === 'zone'
                          ? '校园功能区'
                          : selectedItem.kind === 'camera'
                            ? '车端摄像头终端'
                            : '校园处置力量'}
                    </div>
                    <div className="text-sm font-semibold text-slate-100 mt-0.5">
                      {selectedItem.kind === 'incident'
                        ? selectedItem.data.title
                        : selectedItem.data.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="关闭地图详情弹窗"
                    onClick={() => setSelectedItem(null)}
                    className="p-1 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {selectedItem.kind === 'incident' && (
                  <>
                    <div className="text-slate-300 leading-relaxed">{selectedItem.data.summary}</div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-tabular">
                      <span>编号：{selectedItem.data.code}</span>
                      <span>{selectedItem.data.handled ? '已处理' : '未处理'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('/incidents')}
                      className="w-full py-1.5 rounded bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/30 font-medium cursor-pointer"
                    >
                      前往事件备案与处置处理
                    </button>
                  </>
                )}

                {selectedItem.kind === 'zone' && (
                  <>
                    <div className="text-slate-300">{selectedItem.data.alertNote}</div>
                    <div className="flex justify-between text-slate-400 font-mono-tabular">
                      <span>风险指数：{selectedItem.data.riskScore}</span>
                      <span>关联事件：{selectedItem.data.eventCount} 起</span>
                    </div>
                  </>
                )}

                {selectedItem.kind === 'resource' && (
                  <>
                    <div className="text-slate-300">
                      {selectedItem.data.roleOrModel} · {selectedItem.data.locationName}
                    </div>
                    <div className="text-emerald-300">当前状态：{selectedItem.data.status}</div>
                    <div className="text-[11px] text-slate-400">
                      能力：{selectedItem.data.capabilities.join('、')}
                    </div>
                  </>
                )}

                {selectedItem.kind === 'camera' && (
                  <>
                    <div className="text-slate-300">{selectedItem.data.locationName}</div>
                    <div className="text-cyan-300">状态：{selectedItem.data.status}</div>
                    <button
                      type="button"
                      onClick={() => setRightTab('camera')}
                      className="w-full py-1.5 rounded bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 hover:bg-cyan-500/30 font-medium cursor-pointer"
                    >
                      在右侧摄像头面板查看
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="px-4 py-2 border-t border-cyan-500/15 bg-[#081324] flex flex-wrap items-center gap-3 text-xs shrink-0">
            <span className="text-slate-400 whitespace-nowrap">态势时间轴：</span>
            <input
              type="range"
              min={0}
              max={24}
              value={timelineHour}
              onChange={(e) => setTimelineHour(Number(e.target.value))}
              aria-label="态势时间轴筛选"
              className="flex-1 accent-cyan-400 cursor-pointer"
            />
            <span className="font-mono-tabular text-cyan-300 whitespace-nowrap">
              00:00 — {String(timelineHour).padStart(2, '0')}:00
            </span>
          </div>
        </section>

        {/* Right Panel: Alerts Overview OR Vehicle Camera Detail */}
        <aside className="xl:col-span-3 rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 flex flex-col overflow-hidden">
          <div className="grid grid-cols-2 border-b border-cyan-500/20 bg-[#081324] p-1 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setRightTab('alerts')}
              className={`py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                rightTab === 'alerts'
                  ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              重点预警与力量
            </button>
            <button
              type="button"
              onClick={() => setRightTab('camera')}
              className={`py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                rightTab === 'camera'
                  ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              车端摄像头点位
            </button>
          </div>

          {rightTab === 'alerts' ? (
            <div className="p-3.5 space-y-3.5 overflow-y-auto flex-1">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <ShieldAlert className="w-5 h-5 text-rose-400" />
                    <h2 className="text-xl font-bold text-slate-50">重点预警区域</h2>
                  </div>
                  <span className="text-xs text-slate-400">高德联动</span>
                </div>

                <div className="space-y-2">
                  {zones.slice(0, 4).map((z, idx) => (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => setSelectedItem({ kind: 'zone', data: z })}
                      className="w-full text-left rounded-lg bg-[#081324] border border-cyan-500/20 hover:border-cyan-400/45 p-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono-tabular px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                            0{idx + 1}
                          </span>
                          <span className="text-sm font-bold text-slate-50 truncate">
                            {z.name}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">{z.alertNote}</p>
                      </div>
                      <span
                        className={`text-2xl font-bold font-mono-tabular shrink-0 ${
                          z.riskScore >= 75 ? 'text-rose-400' : 'text-amber-300'
                        }`}
                      >
                        {z.riskScore}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-cyan-500/15">
                <h3 className="text-base font-bold text-slate-50 mb-2">安保力量与终端概览</h3>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-[#081324] border border-cyan-500/15 p-2.5">
                    <div className="text-slate-400 text-xs">值班人员</div>
                    <div className="text-lg font-bold font-mono-tabular text-slate-50 mt-0.5">
                      {staffCount} 人
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#081324] border border-cyan-500/15 p-2.5">
                    <div className="text-slate-400 text-xs">保卫巡逻车</div>
                    <div className="text-lg font-bold font-mono-tabular text-slate-50 mt-0.5">
                      {vehicleCount} 辆
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#081324] border border-cyan-500/15 p-2.5">
                    <div className="text-slate-400 text-xs">巡逻摄像头</div>
                    <div className="text-lg font-bold font-mono-tabular text-cyan-300 mt-0.5">
                      {cameraDevices.length} 路
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Single Vehicle Camera Detail & Manual Filing Panel */
            <div className="p-3.5 space-y-3 overflow-y-auto flex-1 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="space-y-1.5 text-sm">
                  <h2 className="text-xl font-bold text-slate-50">巡逻摄像头终端</h2>
                  <div className="rounded-lg bg-[#081324] border border-cyan-500/25 px-3 py-2 flex items-center justify-between text-slate-100 font-semibold">
                    <span>{selectedDevice?.name ?? '巡逻摄像头'}</span>
                    <span className="text-xs font-mono-tabular text-cyan-300">
                      {selectedDevice?.id ?? 'CAR-CAM-01'}
                    </span>
                  </div>
                  {selectedDevice && (
                    <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                      <span>状态：{selectedDevice.status}</span>
                      <span className="text-emerald-300 flex items-center gap-1">
                        <Radio className="w-3.5 h-3.5" /> 单路统一捕获
                      </span>
                    </div>
                  )}
                </div>

                {/* Aspect-Matched 16:9 Black Camera Feed Box */}
                <div className="w-full aspect-video rounded-lg bg-black border border-slate-800 flex items-center justify-center text-sm text-slate-500">
                  {selectedDevice?.locationName ?? '巡逻摄像头画面窗口'}
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-slate-50">统一捕获安全事件范围</h3>
                  <div className="space-y-1.5">
                    {VISION_CATEGORY_SPECS.map((spec) => (
                      <div
                        key={spec.key}
                        className="px-2.5 py-1.5 rounded-lg border bg-[#081324] border-slate-800 text-xs text-slate-200 flex items-center justify-between gap-2"
                      >
                        <span className="font-medium truncate">{spec.label}</span>
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-500/30 whitespace-nowrap shrink-0">
                          {spec.priority}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-cyan-500/15">
                <button
                  type="button"
                  onClick={() => onNavigate('/alarm')}
                  className="w-full py-2 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-100 hover:bg-cyan-500/30 text-sm font-semibold cursor-pointer"
                >
                  前往智能报警中心查看实时抓拍
                </button>
                <button
                  type="button"
                  onClick={openManualFilingModal}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#081324] border border-cyan-500/30 text-slate-200 hover:border-cyan-400/50 text-sm font-medium cursor-pointer"
                >
                  <ClipboardPlus className="w-4 h-4 text-cyan-300" />
                  <span>人工登记校园安全事件</span>
                </button>

                {filingSuccessCode && (
                  <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/40 p-2 text-xs text-emerald-200 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>已建档：{filingSuccessCode}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('/incidents')}
                      className="text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
                    >
                      查看
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Manual Incident Filing Modal */}
      {showFilingModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-filing-title"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmManualFiling}
            className="w-full max-w-lg rounded-xl bg-[#0b192c] border border-cyan-500/35 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-cyan-500/20 bg-[#0d1f37] flex items-center justify-between">
              <div>
                <h2 id="manual-filing-title" className="text-lg font-bold text-slate-50">
                  校园安全事件登记确认
                </h2>
                <p className="text-xs text-slate-400">
                  请核对类型、区域、地点与情况描述后写入处置台账
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭手动建档弹窗"
                onClick={() => setShowFilingModal(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-sm max-h-[75vh] overflow-y-auto">
              <div>
                <label htmlFor="filing-category" className="block text-slate-300 mb-1 text-xs">
                  事件类型
                </label>
                <select
                  id="filing-category"
                  value={filingCategory}
                  onChange={(e) => setFilingCategory(e.target.value as IncidentCategory)}
                  className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-3 py-2 text-slate-100"
                >
                  <option value="火焰火情">火焰火情</option>
                  <option value="疑似打架斗殴">疑似打架斗殴</option>
                  <option value="疑似道路违停">疑似道路违停</option>
                  <option value="疑似乱扔垃圾">疑似乱扔垃圾</option>
                  <option value="夜间人员异常出现">夜间人员异常出现</option>
                  <option value="校园纠纷求助">校园纠纷求助</option>
                  <option value="设施安全隐患">设施安全隐患</option>
                  <option value="其他校园事件">其他校园事件</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="filing-zone" className="block text-slate-300 mb-1">
                    所属校园区域
                  </label>
                  <select
                    id="filing-zone"
                    value={filingZoneId}
                    onChange={(e) => {
                      setFilingZoneId(e.target.value);
                      const z = zones.find((item) => item.id === e.target.value);
                      if (z) setFilingLocationDetail(z.name);
                    }}
                    className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-3 py-2 text-slate-100"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="filing-urgency" className="block text-slate-300 mb-1">
                    紧急程度
                  </label>
                  <select
                    id="filing-urgency"
                    value={filingUrgency}
                    onChange={(e) => setFilingUrgency(e.target.value as '高' | '中' | '低')}
                    className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-3 py-2 text-slate-100"
                  >
                    <option value="高">高（需立即核实处置）</option>
                    <option value="中">中（常规核查处理）</option>
                    <option value="低">低（登记备查）</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="filing-location" className="block text-slate-300 mb-1">
                  具体校园地点
                </label>
                <input
                  id="filing-location"
                  type="text"
                  required
                  value={filingLocationDetail}
                  onChange={(e) => setFilingLocationDetail(e.target.value)}
                  placeholder="例如：学生公寓3号楼东侧楼梯口"
                  className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-3 py-2 text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="filing-occurred-at" className="block text-slate-300 mb-1">
                  发生时间（选填）
                </label>
                <input
                  id="filing-occurred-at"
                  type="text"
                  value={filingOccurredAt}
                  onChange={(e) => setFilingOccurredAt(e.target.value)}
                  placeholder="例如：2026-12-10 15:40"
                  className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-3 py-2 text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="filing-summary" className="block text-slate-300 mb-1">
                  事件情况摘要
                </label>
                <textarea
                  id="filing-summary"
                  rows={3}
                  value={filingSummary}
                  onChange={(e) => setFilingSummary(e.target.value)}
                  className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-3 py-2 text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="filing-action" className="block text-slate-300 mb-1">
                  建议处理方式
                </label>
                <input
                  id="filing-action"
                  type="text"
                  value={filingSuggestedAction}
                  onChange={(e) => setFilingSuggestedAction(e.target.value)}
                  className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-3 py-2 text-slate-100"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-cyan-500/20 bg-[#081324] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowFilingModal(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-xs cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={isSubmittingFile}
                className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
              >
                {isSubmittingFile ? '正在写入台账...' : '确认建档'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function MiniStat({
  label,
  value,
  unit,
  hint,
}: {
  label: string;
  value: number;
  unit: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 px-3.5 py-2.5 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-300 truncate">{label}</div>
        <div className="flex items-baseline gap-1 mt-0.5">
          <span className="text-2xl font-bold font-mono-tabular text-slate-50">{value}</span>
          <span className="text-xs text-slate-400">{unit}</span>
        </div>
      </div>
      <span className="text-xs text-cyan-300/85 text-right truncate">{hint}</span>
    </div>
  );
}
