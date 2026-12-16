import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  Image as ImageIcon,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CampusIncident,
  IncidentCategory,
  WorkflowStage,
} from '../types/campus';
import { filterIncidents } from '../utils/campusLogic';

interface IncidentsPageProps {
  incidents: CampusIncident[];
  onIncidentUpdated: (updated: CampusIncident) => void;
  onIncidentDeleted: (deletedId: string) => void;
}

const WORKFLOW_STAGES: WorkflowStage[] = ['登记建档', '核实研判', '现场处置', '已处理办结'];

export function IncidentsPage({
  incidents,
  onIncidentUpdated,
  onIncidentDeleted,
}: IncidentsPageProps) {
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'camera_alarm' | 'camera_situation' | 'demo'>('all');
  const [handledFilter, setHandledFilter] = useState<'all' | 'unhandled' | 'handled'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | IncidentCategory>('all');
  const [yearMonthFilter, setYearMonthFilter] = useState<string>('all');

  const [selectedId, setSelectedId] = useState<string>(incidents[0]?.id ?? '');
  const [credentialModalIncident, setCredentialModalIncident] = useState<CampusIncident | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CampusIncident | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [operatorName, setOperatorName] = useState('工作人员 · 值班员');
  const [casualtyStatus, setCasualtyStatus] = useState('无人员伤亡');
  const [damageStatus, setDamageStatus] = useState('无明显财产/设施损失');
  const [involvedInfo, setInvolvedInfo] = useState('');
  const [resultText, setResultText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [formFeedback, setFormFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isSavingAction, setIsSavingAction] = useState(false);

  const monthOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of incidents) {
      const ym = item.createdAt.slice(0, 7);
      map.set(ym, (map.get(ym) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [incidents]);

  const filteredList = useMemo(
    () =>
      filterIncidents(incidents, {
        query,
        source: sourceFilter,
        handled: handledFilter,
        category: categoryFilter,
        yearMonth: yearMonthFilter,
      }),
    [incidents, query, sourceFilter, handledFilter, categoryFilter, yearMonthFilter]
  );

  const selectedIncident = useMemo(
    () =>
      filteredList.find((i) => i.id === selectedId) ??
      incidents.find((i) => i.id === selectedId) ??
      filteredList[0] ??
      null,
    [filteredList, incidents, selectedId]
  );

  useEffect(() => {
    if (!selectedIncident) return;
    setOperatorName(selectedIncident.disposition?.operator || '工作人员 · 值班员');
    setCasualtyStatus(selectedIncident.disposition?.casualtyStatus || '无人员伤亡');
    setDamageStatus(selectedIncident.disposition?.damageStatus || '待核实/无明显损失');
    setInvolvedInfo(selectedIncident.disposition?.involvedInfo || '');
    setResultText(selectedIncident.disposition?.result || '');
    setNoteText(selectedIncident.disposition?.note || '');
    setFormFeedback(null);
  }, [selectedIncident?.id]);

  const totalCount = incidents.length;
  const unhandledCount = incidents.filter((i) => !i.handled).length;
  const handledCount = incidents.filter((i) => i.handled).length;
  const realCount = incidents.filter((i) => !i.isDemo).length;

  const submitDisposition = async (mode: 'confirm_handled' | 'save_draft' | 'advance_stage') => {
    if (!selectedIncident) return;
    setIsSavingAction(true);
    setFormFeedback(null);

    try {
      const resp = await fetch(`/api/v1/incidents/${selectedIncident.id}/handle`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          operator: operatorName,
          casualtyStatus,
          damageStatus,
          involvedInfo,
          result: resultText,
          note: noteText,
        }),
      });
      const data = (await resp.json()) as { incident?: CampusIncident; error?: string };
      if (!resp.ok || !data.incident) {
        setFormFeedback({ type: 'err', text: data.error || '操作失败，请检查必填字段' });
        return;
      }
      onIncidentUpdated(data.incident);
      setFormFeedback({
        type: 'ok',
        text:
          mode === 'confirm_handled'
            ? '已确认处理完成，事件状态更新为「已处理」'
            : mode === 'advance_stage'
              ? `已推进至「${data.incident.workflowStage}」`
              : '已暂存工作人员反馈记录',
      });
    } catch (err) {
      setFormFeedback({
        type: 'err',
        text: `请求失败：${err instanceof Error ? err.message : '网络异常'}`,
      });
    } finally {
      setIsSavingAction(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const resp = await fetch(`/api/v1/incidents/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      if (resp.ok) {
        onIncidentDeleted(deleteTarget.id);
        if (selectedId === deleteTarget.id) {
          setSelectedId('');
        }
        setDeleteTarget(null);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const currentStageIndex = selectedIncident
    ? WORKFLOW_STAGES.indexOf(selectedIncident.workflowStage)
    : 0;

  return (
    <div className="space-y-3.5">
      {/* Top Overview Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <SummaryTile label="全部事件台账" value={totalCount} tone="cyan" sub={`实测建档 ${realCount} 起`} />
        <SummaryTile label="未处理事件" value={unhandledCount} tone="rose" sub="待工作人员核实处理" />
        <SummaryTile label="已处理办结" value={handledCount} tone="emerald" sub="已留存处置结果与记录" />
        <SummaryTile label="演示样例数据" value={totalCount - realCount} tone="amber" sub="明确区分演示与实测" />
      </div>

      {/* Filter & Archive Toolbar */}
      <section className="rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索事件编号、摄像头设备、校园地点或摘要关键词..."
              aria-label="搜索校园安全事件"
              className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs lg:text-sm">
            <select
              aria-label="按年月归档筛选"
              value={yearMonthFilter}
              onChange={(e) => setYearMonthFilter(e.target.value)}
              className="rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-2 text-slate-100"
            >
              <option value="all">全部时间归档 ({totalCount})</option>
              {monthOptions.map(([ym, cnt]) => (
                <option key={ym} value={ym}>
                  {ym} ({cnt} 起)
                </option>
              ))}
            </select>

            <select
              aria-label="按事件来源筛选"
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as 'all' | 'camera_alarm' | 'camera_situation' | 'demo')
              }
              className="rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-2 text-slate-100"
            >
              <option value="all">全部来源</option>
              <option value="camera_alarm">摄像头智能报警</option>
              <option value="camera_situation">态势摄像头抓拍</option>
              <option value="demo">演示样例数据</option>
            </select>

            <select
              aria-label="按事件类型筛选"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | IncidentCategory)}
              className="rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-2 text-slate-100"
            >
              <option value="all">全部事件类型</option>
              <option value="火焰火情">火焰火情</option>
              <option value="疑似打架斗殴">疑似打架斗殴</option>
              <option value="疑似道路违停">疑似道路违停</option>
              <option value="疑似乱扔垃圾">疑似乱扔垃圾</option>
              <option value="夜间人员异常出现">夜间人员异常出现</option>
              <option value="校园纠纷求助">校园纠纷求助</option>
              <option value="设施安全隐患">设施安全隐患</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-cyan-500/15">
          <div className="flex items-center gap-1.5">
            {[
              { key: 'all' as const, label: `全部 (${totalCount})` },
              { key: 'unhandled' as const, label: `未处理 (${unhandledCount})` },
              { key: 'handled' as const, label: `已处理 (${handledCount})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setHandledFilter(tab.key)}
                className={`px-3 py-1 rounded-md text-xs lg:text-sm font-medium transition-colors cursor-pointer ${
                  handledFilter === tab.key
                    ? 'bg-cyan-500/20 border border-cyan-400/60 text-cyan-100'
                    : 'bg-[#081324] border border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-xs lg:text-sm text-slate-300 font-mono-tabular">
            当前匹配 {filteredList.length} 条记录
          </span>
        </div>
      </section>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Unified Incident Table */}
        <section className="xl:col-span-7 rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 overflow-hidden">
          <div className="px-4 py-3 border-b border-cyan-500/15 flex items-center justify-between bg-[#0d1f37]/70">
            <h2 className="text-xl font-bold text-slate-50">事件备案台账列表</h2>
            <span className="text-xs lg:text-sm font-mono-tabular font-semibold text-cyan-300">
              共 {filteredList.length} 条记录
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-cyan-500/20 bg-[#081324] text-xs lg:text-sm font-semibold text-slate-200">
                  <th className="py-3 px-3.5 whitespace-nowrap">事件编号</th>
                  <th className="py-3 px-3 whitespace-nowrap">事件类型</th>
                  <th className="py-3 px-3 whitespace-nowrap">是否处理</th>
                  <th className="py-3 px-3 whitespace-nowrap">抓拍 / 发生时间</th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/10 text-xs lg:text-sm">
                {filteredList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400">
                      暂无符合当前筛选条件的校园安全事件记录
                    </td>
                  </tr>
                ) : (
                  filteredList.map((item) => {
                    const isSelected = selectedIncident?.id === item.id;
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedId(item.id)}
                        className={`transition-colors cursor-pointer ${
                          isSelected ? 'bg-cyan-500/12' : 'hover:bg-slate-800/35'
                        }`}
                      >
                        <td className="py-3 px-3.5 align-top">
                          <div className="font-mono-tabular font-semibold text-slate-100 whitespace-nowrap">
                            {item.code}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                            <span>
                              {item.source === 'camera_alarm'
                                ? '智能报警'
                                : item.source === 'camera_situation'
                                  ? '摄像头态势'
                                  : '演示数据'}
                            </span>
                            <span>·</span>
                            <span className="truncate max-w-[130px]">{item.locationName}</span>
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top">
                          <div className="font-medium text-slate-100 whitespace-nowrap">
                            {item.category}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            紧急度：{item.urgency}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          {item.handled ? (
                            <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>已处理</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                              <Clock className="w-3.5 h-3.5" />
                              <span>未处理</span>
                            </span>
                          )}
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {item.workflowStage}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <div className="font-mono-tabular text-slate-200">{item.occurredAt}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {item.occurredTimeReliable ? '触发时间' : '抓拍/建档时间'}
                          </div>
                        </td>

                        <td
                          className="py-3 px-3.5 align-top text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedId(item.id)}
                              className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                                item.handled
                                  ? 'bg-[#081324] border-slate-700 text-slate-300 hover:text-white'
                                  : 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100 hover:bg-cyan-500/30'
                              }`}
                            >
                              {item.handled ? '查看处置' : '确认处理'}
                            </button>

                            <button
                              type="button"
                              aria-label={`查看凭证 ${item.code}`}
                              onClick={() => setCredentialModalIncident(item)}
                              className="px-2 py-1 rounded text-[11px] bg-[#081324] border border-cyan-500/25 text-slate-200 hover:border-cyan-400 cursor-pointer"
                            >
                              查看凭证
                            </button>

                            <button
                              type="button"
                              aria-label={`删除 ${item.code}`}
                              onClick={() => setDeleteTarget(item)}
                              className="px-2 py-1 rounded text-[11px] bg-rose-500/10 border border-rose-500/35 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                            >
                              删除
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: Event Detail + Staff Disposition Workflow */}
        <section className="xl:col-span-5 rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 p-4 space-y-4">
          {!selectedIncident ? (
            <div className="py-16 text-center text-xs text-slate-400">
              请在左侧事件列表中选择一条记录查看详情、凭证与处置流转
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-cyan-500/15">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-cyan-400 font-semibold font-mono-tabular">
                    <span>{selectedIncident.code}</span>
                    <span>·</span>
                    <span>{selectedIncident.isDemo ? '演示数据' : '实测建档'}</span>
                  </div>
                  <h2 className="text-xl font-bold text-slate-50 mt-0.5 leading-snug">
                    {selectedIncident.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setCredentialModalIncident(selectedIncident)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#081324] border border-cyan-500/35 text-cyan-200 hover:bg-[#112644] text-xs lg:text-sm cursor-pointer shrink-0"
                >
                  <Eye className="w-4 h-4" />
                  <span>查看凭证</span>
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-center">
                {WORKFLOW_STAGES.map((stage, idx) => {
                  const done = idx <= currentStageIndex;
                  return (
                    <div key={stage} className="space-y-1">
                      <div className={`h-1.5 rounded-full ${done ? 'bg-cyan-400' : 'bg-slate-800'}`} />
                      <div className={`text-xs ${done ? 'text-cyan-200 font-semibold' : 'text-slate-500'}`}>
                        {idx + 1}. {stage}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-lg bg-[#081324] border border-cyan-500/15 p-3.5 space-y-1.5 text-sm">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>地点：{selectedIncident.locationName}</span>
                  <span className="font-mono-tabular text-cyan-300">风险指数：{selectedIncident.riskScore}</span>
                </div>
                {selectedIncident.cameraDeviceName && (
                  <div className="text-xs text-cyan-300">
                    接入摄像头：{selectedIncident.cameraDeviceName}
                  </div>
                )}
                <p className="text-slate-100 leading-relaxed">{selectedIncident.summary}</p>
                <div className="text-emerald-300 pt-1 text-xs lg:text-sm">
                  建议处置：{selectedIncident.suggestedAction}
                </div>
              </div>

              <div className="space-y-2.5 text-xs lg:text-sm">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-50">工作人员现场核实与处置反馈</h3>
                  <span className="text-xs text-slate-400">角色：工作人员</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="disp-operator" className="block text-slate-400 mb-1">
                      操作工作人员
                    </label>
                    <input
                      id="disp-operator"
                      type="text"
                      value={operatorName}
                      onChange={(e) => setOperatorName(e.target.value)}
                      className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="disp-casualty" className="block text-slate-400 mb-1">
                      伤亡与安全状况
                    </label>
                    <input
                      id="disp-casualty"
                      type="text"
                      value={casualtyStatus}
                      onChange={(e) => setCasualtyStatus(e.target.value)}
                      className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="disp-damage" className="block text-slate-400 mb-1">
                      财产/设施影响
                    </label>
                    <input
                      id="disp-damage"
                      type="text"
                      value={damageStatus}
                      onChange={(e) => setDamageStatus(e.target.value)}
                      className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="disp-involved" className="block text-slate-400 mb-1">
                      涉事人员/现场对象
                    </label>
                    <input
                      id="disp-involved"
                      type="text"
                      value={involvedInfo}
                      onChange={(e) => setInvolvedInfo(e.target.value)}
                      placeholder="例如：涉事学生/车辆/配电设施说明"
                      className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-1.5 text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="disp-result" className="block text-slate-400 mb-1">
                    核实与处置结果（确认处理时必填）
                  </label>
                  <textarea
                    id="disp-result"
                    rows={2}
                    value={resultText}
                    onChange={(e) => setResultText(e.target.value)}
                    placeholder="填写工作人员到场核实情况、采取措施及结果..."
                    className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <label htmlFor="disp-note" className="block text-slate-400 mb-1">
                    流转备注（可选）
                  </label>
                  <input
                    id="disp-note"
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="补充后续关注或整改建议..."
                    className="w-full rounded-lg bg-[#081324] border border-cyan-500/25 px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                {formFeedback && (
                  <div
                    className={`rounded-lg px-3 py-2 text-xs ${
                      formFeedback.type === 'ok'
                        ? 'bg-emerald-500/15 border border-emerald-400/40 text-emerald-200'
                        : 'bg-rose-500/15 border border-rose-400/40 text-rose-200'
                    }`}
                  >
                    {formFeedback.text}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isSavingAction}
                    onClick={() => submitDisposition('save_draft')}
                    className="px-3 py-2 rounded-lg bg-[#081324] border border-cyan-500/30 text-slate-200 hover:border-cyan-400 text-xs cursor-pointer"
                  >
                    暂存反馈
                  </button>

                  {!selectedIncident.handled && (
                    <button
                      type="button"
                      disabled={isSavingAction}
                      onClick={() => submitDisposition('advance_stage')}
                      className="flex items-center gap-1 px-3 py-2 rounded-lg bg-[#0f2440] border border-cyan-400/40 text-cyan-200 hover:bg-[#143054] text-xs cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>推进环节</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isSavingAction}
                    onClick={() => submitDisposition('confirm_handled')}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 hover:bg-cyan-400 font-semibold text-xs ml-auto cursor-pointer"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    <span>{selectedIncident.handled ? '更新已处理记录' : '确认处理'}</span>
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-cyan-500/15 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <h3 className="text-base font-bold text-slate-50">处置流转时间线</h3>
                  <span className="text-xs text-slate-400">全程留痕</span>
                </div>
                <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                  {selectedIncident.timeline.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-lg bg-[#081324] border border-cyan-500/15 p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-cyan-300 font-medium">{entry.stage}</span>
                        <span className="font-mono-tabular text-slate-400">{entry.timestamp}</span>
                      </div>
                      <div className="text-slate-200">{entry.action}</div>
                      <div className="text-[11px] text-slate-400">操作人：{entry.operator}</div>
                      {entry.note && <div className="text-[11px] text-slate-400">备注：{entry.note}</div>}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Credential Inspection Modal (摄像头抓拍凭证 + 千问报告) */}
      {credentialModalIncident && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="credential-modal-title"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl rounded-xl bg-[#0b192c] border border-cyan-500/35 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-cyan-500/20 bg-[#0d1f37] flex items-center justify-between">
              <div>
                <h2 id="credential-modal-title" className="text-base font-semibold text-slate-100">
                  摄像头告警凭证与千问报告查看
                </h2>
                <p className="text-xs text-slate-400 font-mono-tabular">
                  {credentialModalIncident.code} · {credentialModalIncident.category}
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭凭证弹窗"
                onClick={() => setCredentialModalIncident(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              {credentialModalIncident.cameraDeviceName && (
                <div className="rounded-lg bg-[#081324] border border-cyan-500/20 p-3 flex items-center gap-2 text-cyan-200">
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>
                    触发摄像头：{credentialModalIncident.cameraDeviceName}
                    {credentialModalIncident.cameraDeviceId
                      ? ` (${credentialModalIncident.cameraDeviceId})`
                      : ''}
                  </span>
                </div>
              )}

              {credentialModalIncident.evidenceImageUrl && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-cyan-300 font-medium">
                    <ImageIcon className="w-4 h-4" />
                    <span>摄像头抓拍关键帧凭证</span>
                  </div>
                  <div className="relative rounded-lg overflow-hidden bg-slate-950 border border-slate-800 max-h-72 flex items-center justify-center">
                    <img
                      src={credentialModalIncident.evidenceImageUrl}
                      alt={`事件 ${credentialModalIncident.code} 摄像头抓拍凭证`}
                      className="max-h-72 w-auto object-contain"
                    />
                  </div>
                  {credentialModalIncident.detectionMeta && (
                    <div className="rounded-lg bg-[#081324] border border-cyan-500/20 p-3 space-y-1">
                      <div className="text-slate-200 font-medium">
                        识别类别：{credentialModalIncident.detectionMeta.categoryLabel} ·{' '}
                        {credentialModalIncident.detectionMeta.statusLabel}
                      </div>
                      <div className="text-slate-300">
                        {credentialModalIncident.detectionMeta.modelSummary}
                      </div>
                      <div className="text-amber-300/90">
                        {credentialModalIncident.detectionMeta.caveat}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {credentialModalIncident.rawTriggerNote && (
                <div className="rounded-lg bg-[#081324] border border-cyan-500/20 p-3 space-y-1">
                  <div className="text-slate-400">原始摄像头触发事件描述：</div>
                  <p className="text-slate-100 leading-relaxed">
                    {credentialModalIncident.rawTriggerNote}
                  </p>
                </div>
              )}

              {credentialModalIncident.aiReport && (
                <div className="rounded-lg bg-[#081324] border border-cyan-500/20 p-3 space-y-1.5">
                  <div className="text-cyan-300 font-medium">
                    千问研判报告（{credentialModalIncident.aiReport.engineLabel}）
                  </div>
                  <div className="text-slate-200 leading-relaxed">
                    {credentialModalIncident.aiReport.description}
                  </div>
                  <div className="text-emerald-300">
                    处置建议：{credentialModalIncident.aiReport.suggestedAction}
                  </div>
                </div>
              )}

              <div className="rounded-lg bg-[#081324] border border-cyan-500/15 p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 text-slate-300 font-medium">
                  <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                  <span>时间与地点核实信息</span>
                </div>
                <div className="text-slate-300">
                  {credentialModalIncident.occurredTimeReliable ? '触发时间：' : '抓拍/建档时间：'}
                  <span className="font-mono-tabular text-slate-100">
                    {credentialModalIncident.occurredAt}
                  </span>
                  <span className="text-slate-400 ml-3">
                    建档时间：{credentialModalIncident.createdAt}
                  </span>
                </div>
                <div className="text-slate-300">校园地点：{credentialModalIncident.locationName}</div>
                <div className="text-slate-300">事件摘要：{credentialModalIncident.summary}</div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-cyan-500/20 bg-[#081324] flex justify-end">
              <button
                type="button"
                onClick={() => setCredentialModalIncident(null)}
                className="px-4 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-100 text-xs font-medium cursor-pointer"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-[#0b192c] border border-rose-500/45 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-rose-500/20 bg-rose-950/25 flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
              <h2 id="delete-modal-title" className="text-base font-semibold text-slate-100">
                确认删除事件记录
              </h2>
            </div>

            <div className="p-5 text-xs text-slate-200 space-y-2 leading-relaxed">
              <p>
                确定要永久删除事件{' '}
                <span className="font-mono-tabular font-semibold text-rose-300">
                  {deleteTarget.code}
                </span>
                （{deleteTarget.title}）吗？
              </p>
              <p className="text-slate-400">
                该操作将同步从后端持久化存储中删除事件台账及关联抓拍凭证，不可撤销。
              </p>
            </div>

            <div className="px-5 py-3 border-t border-cyan-500/15 bg-[#081324] flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-xs cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="flex items-center gap-1 px-4 py-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeleting ? '正在删除...' : '确认删除'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryTile({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: number;
  sub: string;
  tone: 'cyan' | 'rose' | 'emerald' | 'amber';
}) {
  const colors = {
    cyan: 'text-cyan-300',
    rose: 'text-rose-400',
    emerald: 'text-emerald-300',
    amber: 'text-amber-300',
  };
  return (
    <div className="rounded-xl bg-[#0b192c]/95 border border-cyan-500/20 px-4 py-3 flex items-center justify-between gap-2">
      <div>
        <div className="text-sm font-semibold text-slate-200">{label}</div>
        <div className="text-xs text-slate-400 mt-0.5">{sub}</div>
      </div>
      <div className={`text-3xl font-bold font-mono-tabular ${colors[tone]}`}>{value}</div>
    </div>
  );
}
