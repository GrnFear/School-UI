import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardPlus,
  Radio,
  ShieldAlert,
  Video,
  ScanLine,
} from 'lucide-react';
import { ParkingRegionDialog } from '../components/ParkingRegionDialog';
import type { PageRoute } from '../components/LayoutShell';
import type {
  CameraAlertEvent,
  CameraDevice,
  CampusIncident,
  FireguardBridgeStatus,
  SystemCapabilities,
} from '../types/campus';

interface AlarmPageProps {
  capabilities: SystemCapabilities | null;
  cameraDevices: CameraDevice[];
  cameraAlerts: CameraAlertEvent[];
  onAlertReceived: (alert: CameraAlertEvent) => void;
  onIncidentCreated: (incident: CampusIncident) => void;
  onNavigate: (route: PageRoute) => void;
}

const ALARM_PIPELINE_STEPS = [
  '巡逻车端检测',
  '自动/人工抓拍',
  '告警上传平台',
  '千问事件研判',
  '告警报告输出',
  '值班核实建档',
];

export function AlarmPage({
  capabilities,
  cameraDevices,
  cameraAlerts,
  onAlertReceived,
  onIncidentCreated,
  onNavigate,
}: AlarmPageProps) {
  const [activeAlert, setActiveAlert] = useState<CameraAlertEvent | null>(
    cameraAlerts[0] ?? null
  );
  const [pipelineStep, setPipelineStep] = useState<number>(cameraAlerts[0] ? 5 : 0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filingNotice, setFilingNotice] = useState<string | null>(null);
  const [isFiling, setIsFiling] = useState(false);

  // FireGuard_camera Ubuntu Service Bridge state (single patrol camera, no category pre-selection)
  const [fgStatus, setFgStatus] = useState<FireguardBridgeStatus | null>(null);
  const [fgCameraSourceInput, setFgCameraSourceInput] = useState('');
  const [fgPollingEnabled, setFgPollingEnabled] = useState(false);
  const [fgConfidenceInput, setFgConfidenceInput] = useState(45);
  const [fgBusy, setFgBusy] = useState(false);
  const [fgNotice, setFgNotice] = useState<string | null>(null);
  const [streamNonce, setStreamNonce] = useState(0);
  const [parkingOpen, setParkingOpen] = useState(false);
  const [parkingStatus, setParkingStatus] = useState<{ ready?: boolean; phase?: string; configured?: boolean; error?: string; requiredSeconds?: number } | null>(null);
  const closeParking = useCallback(() => setParkingOpen(false), []);
  const prevTopAlertIdRef = useRef<string | undefined>(cameraAlerts[0]?.id);
  const sourceEditedRef = useRef(false);

  const primaryDevice = cameraDevices[0];
  const primaryDeviceId = primaryDevice?.id ?? 'CAR-CAM-01';

  const selectExistingAlert = useCallback((alert: CameraAlertEvent) => {
    setActiveAlert(alert);
    setPipelineStep(alert.linkedIncidentId ? 6 : (alert.externalEventId?.startsWith('pp-tsm-') || alert.externalEventId?.startsWith('pp-vehicle-parking-')) && alert.aiReport?.isFallbackRule ? 3 : 5);
    setErrorMsg(null);
    setFilingNotice(
      alert.linkedIncidentId ? '该条摄像头告警已确认建档并纳入处置台账' : null
    );
  }, []);

  useEffect(() => {
    const newest = cameraAlerts[0];
    if (newest && newest.id !== prevTopAlertIdRef.current) {
      if (newest.fightTiming) {
        console.info('[打架告警计时]', {
          eventId: newest.externalEventId,
          ...newest.fightTiming,
          browserObservedAtMs: Date.now(),
        });
      }
      prevTopAlertIdRef.current = newest.id;
      selectExistingAlert(newest);
    } else if (!activeAlert && newest) {
      selectExistingAlert(newest);
    } else if (activeAlert && (activeAlert.externalEventId?.startsWith('pp-tsm-') || activeAlert.externalEventId?.startsWith('pp-vehicle-parking-'))) {
      const updated = cameraAlerts.find(a => a.id === activeAlert.id);
      if (updated && JSON.stringify(updated) !== JSON.stringify(activeAlert)) {
        setActiveAlert(updated);
        setPipelineStep(updated.linkedIncidentId ? 6 : updated.aiReport?.isFallbackRule ? 3 : 5);
      }
    }
  }, [cameraAlerts, activeAlert, selectExistingAlert]);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch('/api/v1/parking/status');
        if (response.ok && active) setParkingStatus(await response.json());
      } catch {}
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [parkingOpen]);

  const fetchFireguardStatus = useCallback(async (probe = false) => {
    try {
      const resp = await fetch(`/api/v1/fireguard/status${probe ? '?probe=1' : ''}`);
      if (!resp.ok) return;
      const data = (await resp.json()) as FireguardBridgeStatus;
      setFgStatus(data);
      if (!sourceEditedRef.current) {
        const remoteSource = data.cameraSource || data.config.cameraSource || '';
        if (remoteSource) {
          setFgCameraSourceInput((prev) => prev || remoteSource);
        }
      }
      setFgPollingEnabled(data.config.pollingEnabled);
      if (typeof data.cameraConfidence === 'number') {
        setFgConfidenceInput(Math.round(data.cameraConfidence * 100));
      }
    } catch {
      // Ignore transient poll error
    }
  }, []);

  useEffect(() => {
    fetchFireguardStatus(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchFireguardStatus(false);
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [fetchFireguardStatus]);

  const handleSaveFireguardConfig = async (overridePolling?: boolean, syncConfidence?: boolean) => {
    setFgBusy(true);
    setFgNotice(null);
    try {
      const payload: Record<string, unknown> = {
        cameraSource: fgCameraSourceInput.trim(),
        pollingEnabled: typeof overridePolling === 'boolean' ? overridePolling : fgPollingEnabled,
        deviceId: primaryDeviceId,
        deviceName: primaryDevice?.name ?? '巡逻摄像头',
        zoneId: primaryDevice?.zoneId,
        locationName: primaryDevice?.locationName,
      };
      if (syncConfidence) {
        payload.cameraConfidence = Math.max(0.01, Math.min(1, fgConfidenceInput / 100));
      }
      const resp = await fetch('/api/v1/fireguard/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as {
        status?: FireguardBridgeStatus;
        settingsError?: string;
        error?: string;
      };
      if (!resp.ok || !data.status) {
        setFgNotice(data.error || '摄像头流配置保存失败');
        return;
      }
      setFgStatus(data.status);
      setFgPollingEnabled(data.status.config.pollingEnabled);
      sourceEditedRef.current = false;
      if (data.status.cameraSource) {
        setFgCameraSourceInput(data.status.cameraSource);
      }
      if (typeof data.status.cameraConfidence === 'number') {
        setFgConfidenceInput(Math.round(data.status.cameraConfidence * 100));
      }
      setStreamNonce((n) => n + 1);
      if (data.settingsError) {
        setFgNotice(data.settingsError);
      } else if (!data.status.config.cameraSource && !data.status.connected) {
        setFgNotice('已保存配置，请填写摄像头流地址或等待画面推送');
      } else if (data.status.connected) {
        setFgNotice(
          syncConfidence
            ? `已同步阈值 ${Math.round((data.status.cameraConfidence ?? fgConfidenceInput / 100) * 100)}%`
            : '摄像头视频流连接正常'
        );
      } else {
        setFgNotice(data.status.cameraError || '暂未接收到摄像头视频流');
      }
    } catch (err) {
      setFgNotice(`连接异常：${err instanceof Error ? err.message : '网络错误'}`);
    } finally {
      setFgBusy(false);
    }
  };

  const handleCaptureLiveFrame = async () => {
    setFgBusy(true);
    setFgNotice(null);
    setErrorMsg(null);
    setPipelineStep(3);
    try {
      const resp = await fetch('/api/v1/fireguard/capture-now', { method: 'POST' });
      const data = (await resp.json()) as { alert?: CameraAlertEvent; error?: string };
      if (!resp.ok || !data.alert) {
        setFgNotice(data.error || '未能抓取车端实时画面');
        setPipelineStep(2);
        return;
      }
      onAlertReceived(data.alert);
      selectExistingAlert(data.alert);
      setFgNotice('已截取当前实时画面并送交千问生成研判报告');
    } catch (err) {
      setFgNotice(`抓拍失败：${err instanceof Error ? err.message : '网络异常'}`);
    } finally {
      setFgBusy(false);
    }
  };

  const handleFileAlertIntoIncidents = async () => {
    if (!activeAlert?.aiReport) return;
    setIsFiling(true);
    setFilingNotice(null);
    try {
      const report = activeAlert.aiReport;
      const resp = await fetch('/api/v1/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `${report.eventType} · ${report.locationText}`,
          category: report.eventType,
          source: 'camera_alarm',
          isDemo: false,
          occurredAt: activeAlert.capturedAt,
          occurredTimeReliable: true,
          locationName: report.locationText,
          zoneId: activeAlert.zoneId,
          coordinates: activeAlert.coordinates,
          urgency: report.urgency,
          riskScore: report.riskScore,
          summary: report.description,
          suggestedAction: report.suggestedAction,
          evidenceImageUrl: activeAlert.frameImageUrl || undefined,
          cameraDeviceId: activeAlert.deviceId,
          cameraDeviceName: activeAlert.deviceName,
          rawTriggerNote: activeAlert.rawSummary,
          aiReport: report,
          linkedAlertId: activeAlert.id,
        }),
      });
      const data = (await resp.json()) as { incident?: CampusIncident; error?: string };
      if (!resp.ok || !data.incident) {
        setFilingNotice(`建档失败：${data.error || '请稍后重试'}`);
        return;
      }
      setActiveAlert({ ...activeAlert, linkedIncidentId: data.incident.id });
      setPipelineStep(6);
      onIncidentCreated(data.incident);
      setFilingNotice(`已确认并纳入台账（编号 ${data.incident.code}）`);
    } catch (err) {
      setFilingNotice(`建档请求失败：${err instanceof Error ? err.message : '网络错误'}`);
    } finally {
      setIsFiling(false);
    }
  };

  const stepPercent = Math.round((pipelineStep / 6) * 100);
  const streamReady = Boolean(fgStatus?.connected && fgStatus.cameraFresh);

  return (
      <div className="lg:h-full grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-stretch min-h-0">
      {parkingOpen && <ParkingRegionDialog onClose={closeParking} />}
      {/* Left Column: Vehicle Camera Connection + Workflow + Live Queue */}
      <div className="xl:col-span-5 lg:h-full flex flex-col gap-2.5 min-h-0">
        {/* 01 Single Patrol Camera Real-Time Access */}
        <section className="shrink-0 rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold tracking-wider text-cyan-400 font-mono-tabular">
                01 · 巡逻摄像头实时接入
              </div>
              <h2 className="text-xl font-bold text-slate-50 leading-tight mt-0.5">
                车端视觉终端与连接控制
              </h2>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-semibold shrink-0 ${
                fgStatus?.connected
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  : 'bg-[#081324] border-cyan-500/30 text-cyan-200'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>
                {fgStatus?.connected
                  ? fgStatus.cameraFresh
                    ? '车端在线'
                    : '服务在线·待帧'
                  : primaryDevice?.status ?? '等待车端推流'}
              </span>
            </span>
          </div>

          {/* Single Terminal Identity + Category-Free Unified Mode Indicator */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
            <div className="sm:col-span-5 rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-1.5 flex items-center justify-between gap-1.5">
              <span className="text-slate-400 whitespace-nowrap shrink-0">终端</span>
              <span className="text-sm font-semibold text-slate-50 truncate">
                {primaryDevice?.name ?? '巡逻摄像头'}
              </span>
              <span className="text-xs font-mono-tabular text-cyan-300 shrink-0">
                {primaryDeviceId}
              </span>
            </div>

            <div className="sm:col-span-7 rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-1.5 flex items-center justify-between gap-1.5">
              <span className="text-slate-400 whitespace-nowrap shrink-0">采集方式</span>
              <span className="text-xs lg:text-sm font-medium text-emerald-300 whitespace-nowrap">
                全类别统一捕获（免预选）
              </span>
            </div>
          </div>

          {/* Camera Stream URL + Controls */}
          <div className="rounded-lg bg-[#081324] border border-cyan-500/20 p-2.5 space-y-2 text-xs">
            <div className="space-y-1">
              <label htmlFor="fg-stream-source" className="block text-xs text-cyan-300/90 font-medium">
                摄像头流地址
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="fg-stream-source"
                  type="text"
                  value={fgCameraSourceInput}
                  onChange={(e) => {
                    sourceEditedRef.current = true;
                    setFgCameraSourceInput(e.target.value);
                  }}
                  placeholder="rtsp://admin:密码@192.168.3.2/video1"
                  aria-label="摄像头流地址"
                  className="flex-1 min-w-0 rounded bg-[#060f1d] border border-cyan-500/30 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 font-mono-tabular"
                />
                <button
                  type="button"
                  disabled={fgBusy}
                  onClick={() => handleSaveFireguardConfig()}
                  className="px-3 py-1.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-cyan-100 hover:bg-cyan-500/30 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  连接/保存
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs lg:text-sm">
              <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fgPollingEnabled}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setFgPollingEnabled(next);
                    if (fgCameraSourceInput.trim() || fgStatus?.connected) {
                      void handleSaveFireguardConfig(next, false);
                    }
                  }}
                  className="accent-cyan-400"
                />
                <span>异常自动抓拍告警</span>
              </label>

              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-400">识别阈值</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={fgConfidenceInput}
                  onChange={(e) =>
                    setFgConfidenceInput(
                      Math.max(1, Math.min(100, Number(e.target.value) || 45))
                    )
                  }
                  aria-label="火焰检测置信度百分比"
                  className="w-12 rounded bg-[#060f1d] border border-cyan-500/25 px-1.5 py-0.5 text-center font-mono-tabular text-sm text-slate-100"
                />
                <span className="text-slate-400">%</span>
                <button
                  type="button"
                  disabled={fgBusy || (!fgCameraSourceInput.trim() && !fgStatus?.connected)}
                  onClick={() => handleSaveFireguardConfig(undefined, true)}
                  className="px-2.5 py-1 rounded bg-[#0c1d35] border border-cyan-500/35 text-cyan-200 hover:bg-[#122847] disabled:opacity-40 text-xs font-medium cursor-pointer"
                >
                  同步阈值
                </button>
              </div>
            </div>

            {/* Aspect-Matched 16:9 Live Video Preview + Telemetry Side Panel */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1.5 border-t border-slate-800/90 items-stretch">
              <div className="sm:col-span-7 aspect-video rounded-lg overflow-hidden bg-black border border-slate-800 relative flex items-center justify-center">
                {streamReady ? (
                  <img
                    src={`${fgStatus?.streamProxyUrl}?t=${streamNonce}`}
                    alt="车端巡逻摄像头实时画面"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-1.5 text-xs text-slate-400 px-3 text-center">
                    <Camera className="w-5 h-5 text-slate-600" />
                    <span>
                      {fgStatus?.cameraError ? fgStatus.cameraError : '等待摄像头实时视频流'}
                    </span>
                  </div>
                )}
              </div>

              <div className="sm:col-span-5 flex flex-col justify-between gap-2 rounded-lg bg-[#060f1d] border border-slate-800/90 p-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1 text-sm font-bold">
                    <span
                      className={`flex items-center gap-1.5 ${
                        streamReady ? 'text-emerald-300' : 'text-slate-300'
                      }`}
                    >
                      <Video className="w-4 h-4" />
                      <span>实时监控画面</span>
                    </span>
                  </div>

                  <div className="text-xs font-mono-tabular text-slate-300">
                    {streamReady
                      ? fgStatus?.vision?.detected
                        ? `命中目标 ${Math.round((fgStatus.vision.confidence ?? 0) * 100)}%`
                        : `巡检中 (${fgStatus?.vision?.processing_ms ?? '-'} ms)`
                      : '当前未检测到有效视频帧'}
                  </div>

                  {fgStatus?.cameraSource && (
                    <div
                      className="text-xs font-mono-tabular text-slate-400 truncate"
                      title={fgStatus.cameraSource}
                    >
                      流源：{fgStatus.cameraSource}
                    </div>
                  )}
                  <button type="button" onClick={() => setParkingOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs text-cyan-300 hover:text-cyan-100 cursor-pointer py-1"
                    title={parkingStatus?.error || '道路禁停区域设置'}>
                    <ScanLine className="w-3.5 h-3.5" />
                    <span>违停区域</span>
                    <span className="text-slate-400">
                      {!parkingStatus?.ready ? '未就绪' : !parkingStatus.configured ? '待设置' :
                        parkingStatus.phase === 'disabled' ? '已关闭' : parkingStatus.phase === 'camera_moved' ? '需重设' : parkingStatus.phase === 'running' ? `${parkingStatus.requiredSeconds}秒` : '已设置'}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={fgBusy}
                    onClick={() => fetchFireguardStatus(true)}
                    className="px-2.5 py-1.5 rounded bg-[#0b192c] border border-slate-700 text-slate-200 hover:text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    探测
                  </button>
                  <button
                    type="button"
                    disabled={fgBusy || !streamReady}
                    onClick={handleCaptureLiveFrame}
                    className="flex-1 px-2.5 py-1.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40 text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    立即抓拍送交千问
                  </button>
                </div>
              </div>
            </div>

            {fgNotice && (
              <div className="text-xs text-cyan-200 bg-cyan-500/10 border border-cyan-500/25 rounded px-2.5 py-1.5">
                {fgNotice}
              </div>
            )}
          </div>
        </section>

        {/* 02 Smart Alarm Pipeline */}
        <section className="shrink-0 rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-cyan-400 font-mono-tabular">
                02 · 报警工作流
              </div>
              <h2 className="text-lg font-bold text-slate-50 leading-tight">告警与千问研判进度</h2>
            </div>
            <span className="text-base font-bold font-mono-tabular text-cyan-300">
              {stepPercent}%
            </span>
          </div>

          <div className="grid grid-cols-6 gap-1 text-center">
            {ALARM_PIPELINE_STEPS.map((label, idx) => {
              const stepNum = idx + 1;
              const active = pipelineStep >= stepNum;
              return (
                <div key={label} className="space-y-1">
                  <div
                    className={`w-5 h-5 mx-auto rounded-full flex items-center justify-center text-xs border ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-[#081324] border-slate-700 text-slate-500'
                    }`}
                  >
                    {active ? '✓' : stepNum}
                  </div>
                  <div
                    className={`text-[11px] leading-tight truncate ${
                      active ? 'text-slate-200 font-medium' : 'text-slate-500'
                    }`}
                  >
                    {label}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="h-1.5 rounded-full bg-[#081324] overflow-hidden">
            <div className="h-full bg-cyan-400 transition-all" style={{ width: `${stepPercent}%` }} />
          </div>
        </section>

        {/* 03 Live Alert Queue */}
        <section className="flex-1 min-h-[100px] rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-3 flex flex-col gap-2 overflow-hidden">
          <div className="flex items-center justify-between shrink-0">
            <h2 className="text-lg font-bold text-slate-50">实时告警队列</h2>
            <span className="text-sm font-mono-tabular font-bold text-cyan-300">
              {cameraAlerts.length} 条
            </span>
          </div>

          {cameraAlerts.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-lg bg-[#081324] border border-slate-800/80 text-sm text-slate-400">
              暂无实时告警，等待巡逻摄像头自动或手动抓拍上传
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
              {cameraAlerts.map((alert) => {
                const isActive = activeAlert?.id === alert.id;
                return (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => selectExistingAlert(alert)}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      isActive
                        ? 'bg-cyan-500/15 border-cyan-400/60 text-slate-100'
                        : 'bg-[#081324] border-slate-800 text-slate-300 hover:border-cyan-500/35'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{alert.triggerLabel}</div>
                      <div className="text-xs text-slate-400 truncate">
                        {alert.deviceName} · {alert.capturedAt}
                      </div>
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 shrink-0">
                      {alert.linkedIncidentId ? '已建档' : '待核实'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Right Column: Black Camera Frame Viewport + Qwen Generated Alarm Report */}
      <section className="xl:col-span-7 lg:h-full rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-4 flex flex-col justify-between gap-3 min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-cyan-500/15 shrink-0">
          <div>
            <div className="text-xs font-semibold text-cyan-400 font-mono-tabular tracking-wider">
              QWEN CAMERA ALARM REPORT
            </div>
            <h2 className="text-xl lg:text-2xl font-bold text-slate-50 tracking-tight mt-0.5">
              千问大模型 · 校园安全告警报告
            </h2>
          </div>

          <div className="flex items-center gap-2 text-xs lg:text-sm">
            <span className="text-slate-400 whitespace-nowrap">研判引擎：</span>
            <span className="px-3 py-1 rounded bg-[#081324] border border-cyan-500/30 text-cyan-200 whitespace-nowrap">
              {activeAlert?.aiReport?.engineLabel ??
                capabilities?.llm.activeEngineLabel ??
                '千问大模型研判通道'}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 p-3 flex items-start gap-2 text-sm text-rose-200 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>{errorMsg}</div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5">
          {/* Top Visual (16:9) + Summary Grid */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
            {/* Aspect-Matched 16:9 Capture Viewport */}
            <div className="md:col-span-6 aspect-video relative rounded-xl overflow-hidden bg-black border border-slate-800 flex items-center justify-center">
              {activeAlert?.frameImageUrl ? (
                <>
                  <img
                    src={activeAlert.frameImageUrl}
                    alt={`摄像头抓拍帧 ${activeAlert.deviceName}`}
                    className="w-full h-full object-contain"
                  />
                  {activeAlert.boundingBoxes?.map((box, idx) => {
                    if (!box.box2d || box.box2d.length !== 4) return null;
                    const [ymin, xmin, ymax, xmax] = box.box2d;
                    return (
                      <div
                        key={idx}
                        style={{
                          top: `${ymin / 10}%`,
                          left: `${xmin / 10}%`,
                          height: `${Math.max(8, (ymax - ymin) / 10)}%`,
                          width: `${Math.max(8, (xmax - xmin) / 10)}%`,
                        }}
                        className="absolute border-2 border-rose-400 bg-rose-500/10 pointer-events-none"
                      >
                        <span className="inline-block bg-rose-600 text-white text-xs px-1.5">
                          {box.label}
                        </span>
                      </div>
                    );
                  })}
                </>
              ) : (
                <div className="text-center text-slate-500 text-sm select-none">
                  暂无抓拍画面
                </div>
              )}

              <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/80 border border-slate-800 text-xs text-cyan-200 font-mono-tabular">
                {activeAlert?.deviceId ?? primaryDeviceId}
              </span>
            </div>

            {/* Event Header Card */}
            <div className="md:col-span-6 rounded-xl bg-[#081324] border border-cyan-500/25 p-4 flex flex-col justify-between gap-3">
              {activeAlert?.aiReport ? (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs lg:text-sm text-slate-300">
                        <ShieldAlert className="w-4 h-4 text-rose-400" />
                        <span>实时研判结果</span>
                        <span>·</span>
                        <span>紧急度：{activeAlert.aiReport.urgency}</span>
                      </div>
                      <div className="text-xl font-bold text-slate-50 leading-snug">
                        {activeAlert.aiReport.eventType} — {activeAlert.aiReport.locationText}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs text-slate-400">风险评分</div>
                      <div
                        className={`text-3xl font-bold font-mono-tabular ${
                          activeAlert.aiReport.riskScore >= 75
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {activeAlert.aiReport.riskScore}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs lg:text-sm pt-2 border-t border-slate-800">
                    <div>
                      <span className="text-slate-400">触发摄像头：</span>
                      <span className="text-slate-100">{activeAlert.deviceName}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">抓拍时间：</span>
                      <span className="text-slate-100 font-mono-tabular">
                        {activeAlert.capturedAt}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <div className="h-full flex flex-col justify-center space-y-2 py-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-cyan-300">
                    <ShieldAlert className="w-4 h-4" />
                    <span>智能研判就绪（免预选类别）</span>
                  </div>
                  <div className="text-xl font-bold text-slate-50 leading-snug">
                    等待巡逻摄像头自动或手动抓拍
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    单路摄像头统一监测，识别异常时自动截取当前画面一帧；也可点击「立即抓拍送交千问」保存当前画面，由千问根据采集信息生成文字报告；手动抓拍画面需人工查看。
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-lg bg-[#081324] border border-cyan-500/15 p-3.5 space-y-1.5">
            <h3 className="text-base font-bold text-cyan-300">千问告警情况描述</h3>
            <p className="text-sm text-slate-100 leading-relaxed">
              {activeAlert?.aiReport?.description ?? '当前暂无活跃告警事件。'}
            </p>
          </div>

          <div className="rounded-lg bg-[#081324] border border-cyan-500/15 p-3.5 space-y-1.5">
            <h3 className="text-base font-bold text-emerald-300">平台处置建议</h3>
            <p className="text-sm text-slate-100 leading-relaxed">
              {activeAlert?.aiReport?.suggestedAction ?? '收到抓拍帧后将自动识别事件类型并生成对应处置方案。'}
            </p>
          </div>

          {activeAlert?.aiReport && activeAlert.aiReport.evidenceSnippets.length > 0 && (
            <div className="rounded-lg bg-[#081324] border border-cyan-500/15 p-3.5 space-y-1.5 text-sm">
              <h3 className="text-base font-bold text-slate-100">触发依据与研判证据</h3>
              <div className="space-y-1">
                {activeAlert.aiReport.evidenceSnippets.map((ev, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-slate-800/70 last:border-none"
                  >
                    <div className="text-slate-200">
                      <span className="text-cyan-300">{ev.field}：</span>
                      <span>{ev.value}</span>
                      <span className="text-slate-400 ml-2">（依据：{ev.evidence}）</span>
                    </div>
                    <span className="font-mono-tabular text-slate-300 text-xs">
                      置信度 {Math.round((ev.confidence ?? 0.75) * 100)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Strip */}
        <div className="pt-2.5 border-t border-cyan-500/15 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-sm text-slate-300">
            {filingNotice ? (
              <span className="text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{filingNotice}</span>
              </span>
            ) : (
              <span>值班人员核实抓拍画面与千问报告后，可纳入事件备案与处置台账。</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeAlert?.linkedIncidentId ? (
              <button
                type="button"
                onClick={() => onNavigate('/incidents')}
                className="px-4 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 hover:bg-emerald-500/30 text-sm font-semibold cursor-pointer"
              >
                前往事件备案与处置查看
              </button>
            ) : activeAlert?.aiReport ? (
              <button
                type="button"
                onClick={handleFileAlertIntoIncidents}
                disabled={isFiling}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50 text-sm font-bold cursor-pointer"
              >
                <ClipboardPlus className="w-4 h-4" />
                <span>{isFiling ? '正在建档...' : '纳入事件备案与处置'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/incidents')}
                className="px-4 py-2 rounded-lg bg-[#081324] border border-cyan-500/30 text-cyan-200 hover:bg-[#112440] text-sm font-semibold cursor-pointer"
              >
                查看事件处置台账
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
