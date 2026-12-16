import React, { useEffect, useState } from 'react';
import {
  Activity,
  Camera,
  ClipboardList,
  Cpu,
  Info,
  MapPin,
  Maximize2,
  Minimize2,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { SystemCapabilities } from '../types/campus';

export type PageRoute = '/' | '/alarm' | '/situation' | '/incidents';

interface LayoutShellProps {
  currentRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  capabilities: SystemCapabilities | null;
  children: React.ReactNode;
}

const ROUTE_SUBTITLES: Record<PageRoute, string> = {
  '/': '重庆航天职业技术学院 · 校园安全感知 · 千问研判 · 高德态势 · 处置留痕',
  '/alarm': '摄像头触发采集 · FireGuard 车端接入 · 千问告警生成 · 台账建档',
  '/situation': '重庆航天职业技术学院高德实景态势 · 风险点位 · 摄像头实时巡检',
  '/incidents': '统一事件台账 · 抓拍凭证查看 · 工作人员核实处置 · 流转留痕',
};

const ROUTE_TITLES: Record<PageRoute, { en: string; zh: string }> = {
  '/': { en: 'AEROSPACE CAMPUS SAFETY COCKPIT', zh: '校园安全智能驾驶舱' },
  '/alarm': { en: 'CAMERA SMART ALARM CENTER', zh: '摄像头智能报警' },
  '/situation': { en: 'AMAP CAMPUS SITUATIONAL AWARENESS', zh: '校园安全态势' },
  '/incidents': { en: 'INCIDENT ARCHIVE & DISPOSITION', zh: '事件备案与处置' },
};

export function LayoutShell({
  currentRoute,
  onNavigate,
  capabilities,
  children,
}: LayoutShellProps) {
  const [clock, setClock] = useState(() => new Date());
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const timeText = clock.toLocaleTimeString('zh-CN', { hour12: false });
  const dateText = clock.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  });

  const meta = ROUTE_TITLES[currentRoute];

  return (
    <div className="min-h-screen lg:h-screen bg-[#060f1d] text-slate-100 flex flex-col command-grid-bg overflow-x-hidden lg:overflow-hidden">
      {/* Top Header Bar */}
      <header className="h-16 shrink-0 border-b border-cyan-500/20 bg-[#081325]/95 backdrop-blur-md px-4 lg:px-5 flex items-center justify-between gap-4 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] tracking-[0.16em] text-cyan-400/85 font-mono-tabular uppercase truncate leading-none">
              {meta.en}
            </div>
            <h1 className="text-xl lg:text-2xl font-bold text-slate-50 tracking-wide truncate leading-tight mt-0.5">
              {meta.zh}
            </h1>
          </div>
        </div>

        <div className="hidden xl:flex items-center gap-2.5 text-xs lg:text-sm text-cyan-200/90 bg-[#0c1d35]/80 border border-cyan-500/20 px-4 py-1.5 rounded-full whitespace-nowrap">
          <span className="w-1.5 h-1.5 rotate-45 bg-cyan-400" aria-hidden="true" />
          <span>{ROUTE_SUBTITLES[currentRoute]}</span>
          <span className="w-1.5 h-1.5 rotate-45 bg-cyan-400" aria-hidden="true" />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowStatusModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 text-xs lg:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Info className="w-4 h-4 text-cyan-300" />
            <span>系统接入状态</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="切换全屏模式"
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded border border-cyan-500/25 bg-[#0c1b30] hover:bg-[#122642] text-slate-200 text-xs lg:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? '退出' : '全屏'}</span>
          </button>

          <div className="hidden md:flex items-center gap-2 pl-2 border-l border-cyan-500/20">
            <span className="text-lg font-bold font-mono-tabular text-slate-100 tracking-wider">
              {timeText}
            </span>
            <span className="text-xs text-slate-400 leading-tight max-w-[100px]">
              {dateText}
            </span>
          </div>
        </div>
      </header>

      {/* Main Body with Left Navigation Rail */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Left Navigation Sidebar: 3 Core Modules, 4 Pages */}
        <nav
          aria-label="主业务模块导航"
          className="md:w-[122px] shrink-0 border-b md:border-b-0 md:border-r border-cyan-500/20 bg-[#071121]/95 flex md:flex-col justify-between p-2 md:py-3 gap-2 overflow-x-auto"
        >
          <div className="flex md:flex-col gap-1.5 w-full">
            {/* Module 1: 智能驾驶舱 */}
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className={`flex md:flex-col items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs lg:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentRoute === '/'
                  ? 'bg-cyan-500/18 border-cyan-400/60 text-cyan-200 shadow-[inset_0_0_16px_rgba(34,211,238,0.14)]'
                  : 'bg-transparent border-transparent text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
              }`}
            >
              <Activity className="w-5 h-5" />
              <span>智能驾驶舱</span>
            </button>

            {/* Module 2: 智能报警 */}
            <button
              type="button"
              onClick={() => onNavigate('/alarm')}
              className={`flex md:flex-col items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs lg:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                currentRoute === '/alarm'
                  ? 'bg-cyan-500/18 border-cyan-400/60 text-cyan-200 shadow-[inset_0_0_16px_rgba(34,211,238,0.14)]'
                  : 'bg-transparent border-transparent text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
              }`}
            >
              <Camera className="w-5 h-5" />
              <span>智能报警</span>
            </button>

            {/* Module 3: 态势分析和处置 (2 Pages) */}
            <div className="flex md:flex-col gap-1.5 md:mt-2 md:pt-2 md:border-t md:border-cyan-500/15">
              <div className="hidden md:block text-[11px] text-center text-cyan-400/80 font-medium px-1">
                态势与处置
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/situation')}
                className={`flex md:flex-col items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs lg:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currentRoute === '/situation'
                    ? 'bg-cyan-500/18 border-cyan-400/60 text-cyan-200 shadow-[inset_0_0_16px_rgba(34,211,238,0.14)]'
                    : 'bg-transparent border-transparent text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
                }`}
              >
                <MapPin className="w-5 h-5" />
                <span>校园安全态势</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/incidents')}
                className={`flex md:flex-col items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs lg:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currentRoute === '/incidents'
                    ? 'bg-cyan-500/18 border-cyan-400/60 text-cyan-200 shadow-[inset_0_0_16px_rgba(34,211,238,0.14)]'
                    : 'bg-transparent border-transparent text-slate-400 hover:text-slate-100 hover:bg-slate-800/40'
                }`}
              >
                <ClipboardList className="w-5 h-5" />
                <span>事件备案与处置</span>
              </button>
            </div>
          </div>

          <div className="hidden md:flex flex-col items-center gap-1 pt-2 border-t border-cyan-500/15 text-center">
            <button
              type="button"
              onClick={() => setShowStatusModal(true)}
              className="w-full py-2 px-1.5 rounded bg-[#0c1d35] border border-cyan-500/20 hover:border-cyan-400/40 text-xs text-slate-300 transition-colors cursor-pointer"
            >
              <Cpu className="w-4 h-4 mx-auto mb-1 text-cyan-400" />
              <span className="block">车端与模型</span>
              <span className="text-[11px] text-cyan-300 font-mono-tabular">接入状态</span>
            </button>
          </div>
        </nav>

        {/* Active Page Viewport */}
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto p-3 lg:p-4">
          {children}
        </main>
      </div>

      {/* Honest Capabilities & Demo Data Boundary Modal */}
      {showStatusModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="capabilities-modal-title"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl rounded-xl bg-[#0b192c] border border-cyan-500/35 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-cyan-500/20 bg-[#0d1f37]">
              <div>
                <h2 id="capabilities-modal-title" className="text-base font-semibold text-slate-100">
                  平台接入状态与高德地图说明
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  校园定位、千问大模型与车端摄像头实时接入状态
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                aria-label="关闭接入状态说明弹窗"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-sm">
              {capabilities ? (
                <>
                  <div className="rounded-lg bg-[#081324] border border-cyan-500/20 p-3.5">
                    <div className="text-xs font-medium text-cyan-300 mb-1">目标高校坐标核实</div>
                    <div className="text-slate-200 font-medium">
                      {capabilities.campus.name} · {capabilities.campus.campusLabel}（{capabilities.campus.address}）
                    </div>
                    <div className="text-xs text-slate-400 mt-1 font-mono-tabular">
                      GCJ-02 主定位：{capabilities.campus.coordinates[0]}°E, {capabilities.campus.coordinates[1]}°N · 分校区：{capabilities.campus.secondaryCampus}
                    </div>
                    <div className="text-xs text-amber-300/90 mt-1">{capabilities.campus.coordinateNote}</div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-lg bg-[#081324] border border-cyan-500/20 p-3.5">
                      <div className="text-xs text-slate-400">高德地图 JS API 2.0</div>
                      <div className="text-slate-100 font-medium mt-1">
                        {capabilities.map.amapConfigured
                          ? '已配置 Key 与安全密钥'
                          : '未配置高德地图密钥'}
                      </div>
                      <div className="text-xs text-slate-400 mt-1">{capabilities.map.notice}</div>
                    </div>

                    <div className="rounded-lg bg-[#081324] border border-cyan-500/20 p-3.5">
                      <div className="text-xs text-slate-400">千问大模型研判（Qwen）</div>
                      <div className="text-slate-100 font-medium mt-1">
                        {capabilities.llm.activeEngineLabel}
                      </div>
                      <div className="text-xs text-slate-400 mt-1">
                        通过 AI_ANALYSIS_ENDPOINT 连接本地千问，接收摄像头触发事件并生成平台告警报告。
                      </div>
                    </div>

                    <div className="rounded-lg bg-[#081324] border border-cyan-500/20 p-3.5">
                      <div className="text-xs text-slate-400">摄像头与车端接入（FireGuard_camera）</div>
                      <div className="text-slate-100 font-medium mt-1">
                        {capabilities.vision.activeEngineLabel}
                      </div>
                      <div className="text-xs text-slate-400 mt-1">{capabilities.vision.notes}</div>
                    </div>

                    <div className="rounded-lg bg-[#081324] border border-cyan-500/20 p-3.5">
                      <div className="text-xs text-slate-400">车端统一告警上传接口</div>
                      <div className="text-cyan-300 font-mono-tabular text-xs mt-1">
                        POST /api/v1/camera/ingest
                      </div>
                      <div className="text-xs text-slate-400 mt-1">
                        支持 JSON（含 frameBase64）或 multipart/form-data，触发后自动送交千问输出平台告警报告。
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="text-slate-400 text-sm">正在读取后端能力配置...</div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-cyan-500/20 bg-[#081324] flex justify-end">
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                className="px-4 py-1.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-cyan-100 text-xs font-medium hover:bg-cyan-500/30 cursor-pointer"
              >
                我知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
