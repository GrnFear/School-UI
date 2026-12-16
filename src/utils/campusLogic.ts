import type {
  CampusIncident,
  CampusResource,
  CampusZone,
  DetectionMetadata,
  IncidentCategory,
  IncidentDisposition,
  VisionCategoryKey,
  VisionCategorySpec,
} from '../types/campus';

export const VISION_CATEGORY_SPECS: VisionCategorySpec[] = [
  {
    key: 'fire_flame',
    label: '火焰识别',
    incidentCategory: '火焰火情',
    priority: '重点',
    integrationState: 'ready_multimodal',
    caveat: '重点优先接入类别：直接沿用已有 FireGuard_camera 单帧火焰识别算法，输入对象为抓拍图片，命中后送交千问生成告警并由工作人员核实。',
    description: '对车端或固定摄像头抓拍的单帧图片执行已有火焰识别算法，定位画面火焰目标区域。',
  },
  {
    key: 'suspected_fight',
    label: '打架斗殴识别（疑似）',
    incidentCategory: '疑似打架斗殴',
    priority: '重点',
    integrationState: 'ready_multimodal',
    caveat: '单帧画面仅呈现瞬时肢体接触或推搡线索，系统统一标注为“疑似打架斗殴”，须由工作人员核实动作过程。',
    description: '识别操场、食堂周边、宿舍楼下人员聚集冲突、推搡或挥拳等疑似剧烈对抗姿态。',
  },
  {
    key: 'suspected_illegal_parking',
    label: '道路违停（疑似）',
    incidentCategory: '疑似道路违停',
    priority: '次重点',
    integrationState: 'pending_model',
    caveat: '待接入专用规则/检测模型：需结合禁停标线与停留时长规则判定，单帧抓拍仅作“疑似道路违停”提示。',
    description: '校园消防通道、教学楼前主干道机动车/电动车违章停放线索检测（待接入专属区域规则）。',
  },
  {
    key: 'suspected_littering',
    label: '乱扔垃圾（疑似）',
    incidentCategory: '疑似乱扔垃圾',
    priority: '次重点',
    integrationState: 'pending_model',
    caveat: '待接入专用检测模型：单帧难以区分遗落物与主动抛洒行为，结果仅作“疑似乱扔垃圾”参考。',
    description: '校园公共广场、宿舍楼下垃圾散落及疑似乱扔杂物线索监测（待接入专用模型）。',
  },
  {
    key: 'night_person_anomaly',
    label: '夜间人员异常出现（待确认）',
    incidentCategory: '夜间人员异常出现',
    priority: '次重点',
    integrationState: 'pending_model',
    caveat: '重要边界：单帧画面中的夜间人员不能直接判定为“夜不归寝”学生；持续滞留需跨时间帧判断，夜不归寝须结合门禁与宿管归寝数据核实。',
    description: '深夜时段重点教学区、实训室或围墙周边人员异常出现提示（待接入跨帧与归寝核验链路）。',
  },
];

export function getVisionCategorySpec(key: VisionCategoryKey): VisionCategorySpec {
  return VISION_CATEGORY_SPECS.find((item) => item.key === key) ?? VISION_CATEGORY_SPECS[0];
}

export function mapIncidentCategoryToVisionKey(category: IncidentCategory): VisionCategoryKey {
  if (category === '火焰火情') return 'fire_flame';
  if (category === '疑似打架斗殴') return 'suspected_fight';
  if (category === '疑似道路违停') return 'suspected_illegal_parking';
  if (category === '疑似乱扔垃圾') return 'suspected_littering';
  if (category === '夜间人员异常出现') return 'night_person_anomaly';
  return 'fire_flame';
}

export interface IncidentFilterOptions {
  query?: string;
  source?: 'all' | 'camera_alarm' | 'camera_situation' | 'demo';
  handled?: 'all' | 'unhandled' | 'handled';
  category?: 'all' | IncidentCategory;
  yearMonth?: string;
}

export function filterIncidents(
  incidents: CampusIncident[],
  filters: IncidentFilterOptions
): CampusIncident[] {
  const q = (filters.query ?? '').trim().toLowerCase();

  return incidents.filter((item) => {
    if (filters.source && filters.source !== 'all') {
      if (filters.source === 'demo') {
        if (!item.isDemo) return false;
      } else if (item.source !== filters.source) {
        return false;
      }
    }

    if (filters.handled === 'unhandled' && item.handled) return false;
    if (filters.handled === 'handled' && !item.handled) return false;

    if (filters.category && filters.category !== 'all' && item.category !== filters.category) {
      return false;
    }

    if (filters.yearMonth && filters.yearMonth !== 'all') {
      const ym = item.createdAt.slice(0, 7);
      if (ym !== filters.yearMonth) return false;
    }

    if (q) {
      const haystack = [
        item.code,
        item.title,
        item.category,
        item.locationName,
        item.summary,
        item.cameraDeviceName ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export interface DashboardSummary {
  totalIncidents: number;
  unhandledCount: number;
  handledCount: number;
  handledRate: number;
  highRiskCount: number;
  activeStaffCount: number;
  totalStaffCount: number;
  patrolVehicleCount: number;
  facilityOnlineCount: number;
  focusZoneCount: number;
  realRecordCount: number;
  demoRecordCount: number;
  categoryBreakdown: Array<{ category: string; count: number; percentage: number }>;
  zoneRanking: Array<{ zoneId: string; name: string; count: number; riskScore: number }>;
  hourlyTrend: Array<{ hour: string; count: number }>;
}

export function computeDashboardMetrics(
  incidents: CampusIncident[],
  zones: CampusZone[],
  resources: CampusResource[]
): DashboardSummary {
  const totalIncidents = incidents.length;
  const handledCount = incidents.filter((i) => i.handled).length;
  const unhandledCount = totalIncidents - handledCount;
  const handledRate = totalIncidents > 0 ? Math.round((handledCount / totalIncidents) * 100) : 0;
  const highRiskCount = incidents.filter((i) => i.riskLevel === 'high' && !i.handled).length;

  const staff = resources.filter((r) => r.type === 'staff');
  const activeStaffCount = staff.filter((r) => r.status === '在岗' || r.status === '巡逻中').length;
  const patrolVehicleCount = resources.filter((r) => r.type === 'patrol_vehicle').length;
  const facilityOnlineCount = resources.filter((r) => r.type === 'facility').length;
  const focusZoneCount = zones.filter((z) => z.riskLevel === 'high').length;

  const realRecordCount = incidents.filter((i) => !i.isDemo).length;
  const demoRecordCount = incidents.filter((i) => i.isDemo).length;

  const catCounts = new Map<string, number>();
  for (const inc of incidents) {
    catCounts.set(inc.category, (catCounts.get(inc.category) ?? 0) + 1);
  }
  const categoryBreakdown = Array.from(catCounts.entries())
    .map(([category, count]) => ({
      category,
      count,
      percentage: totalIncidents > 0 ? Number(((count / totalIncidents) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const zoneCounts = new Map<string, number>();
  for (const inc of incidents) {
    zoneCounts.set(inc.zoneId, (zoneCounts.get(inc.zoneId) ?? 0) + 1);
  }
  const zoneRanking = zones
    .map((z) => ({
      zoneId: z.id,
      name: z.shortName,
      count: (zoneCounts.get(z.id) ?? 0) + z.eventCount,
      riskScore: z.riskScore,
    }))
    .sort((a, b) => b.count - a.count);

  const buckets = ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '24:00'];
  const baseDistribution = [2, 1, 5, 8, 12, 9, 4];
  const hourlyCounts = [...baseDistribution];
  for (const inc of incidents) {
    const match = /\b(\d{2}):\d{2}/.exec(inc.occurredAt || inc.createdAt);
    if (match) {
      const h = Number(match[1]);
      const idx = Math.min(6, Math.floor(h / 4));
      hourlyCounts[idx] += 1;
    }
  }
  const hourlyTrend = buckets.map((hour, i) => ({
    hour,
    count: hourlyCounts[i],
  }));

  return {
    totalIncidents,
    unhandledCount,
    handledCount,
    handledRate,
    highRiskCount,
    activeStaffCount,
    totalStaffCount: staff.length,
    patrolVehicleCount,
    facilityOnlineCount,
    focusZoneCount,
    realRecordCount,
    demoRecordCount,
    categoryBreakdown,
    zoneRanking,
    hourlyTrend,
  };
}

export function formatIncidentCode(
  source: 'camera_alarm' | 'camera_situation' | 'demo',
  now: Date,
  sequence: number
): string {
  const prefix =
    source === 'camera_situation'
      ? 'HT-CAM'
      : source === 'camera_alarm'
        ? 'HT-ALM'
        : 'HT-DEMO';
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const seq = String(sequence).padStart(3, '0');
  return `${prefix}-${y}${m}${d}-${seq}`;
}

export function buildManualIncidentFromDetection(params: {
  detection: DetectionMetadata;
  imageUrl: string;
  zone: CampusZone;
  locationDetail: string;
  occurredAtInput?: string;
  summaryInput: string;
  urgency: '高' | '中' | '低';
  suggestedAction: string;
  isDemoSample?: boolean;
}): {
  title: string;
  category: IncidentCategory;
  source: 'camera_situation' | 'demo';
  isDemo: boolean;
  occurredAt: string;
  occurredTimeReliable: boolean;
  locationName: string;
  zoneId: string;
  coordinates: [number, number];
  riskScore: number;
  riskLevel: 'high' | 'medium' | 'low';
  urgency: '高' | '中' | '低';
  summary: string;
  suggestedAction: string;
  evidenceImageUrl: string;
  cameraDeviceId?: string;
  cameraDeviceName?: string;
  detectionMeta: DetectionMetadata;
} {
  const spec = getVisionCategorySpec(params.detection.categoryKey);
  const reliable = Boolean(params.occurredAtInput && params.occurredAtInput.trim().length > 0);
  const occurredAt = reliable ? params.occurredAtInput!.trim() : params.detection.detectedAt;

  const riskScore =
    params.urgency === '高' ? 86 : params.urgency === '中' ? 64 : 42;
  const riskLevel =
    riskScore >= 75 ? 'high' : riskScore >= 55 ? 'medium' : 'low';

  return {
    title: `${spec.incidentCategory} · ${params.locationDetail || params.zone.name}`,
    category: spec.incidentCategory,
    source: params.isDemoSample ? 'demo' : 'camera_situation',
    isDemo: Boolean(params.isDemoSample),
    occurredAt,
    occurredTimeReliable: reliable,
    locationName: params.locationDetail || params.zone.name,
    zoneId: params.zone.id,
    coordinates: params.zone.center,
    riskScore,
    riskLevel,
    urgency: params.urgency,
    summary:
      params.summaryInput.trim() ||
      `${spec.incidentCategory}摄像头抓拍人工复核建档。${params.detection.caveat}`,
    suggestedAction:
      params.suggestedAction.trim() || '指派值班工作人员前往现场核实并处置。',
    evidenceImageUrl: params.imageUrl,
    cameraDeviceId: params.detection.deviceId,
    cameraDeviceName: params.detection.deviceName,
    detectionMeta: params.detection,
  };
}

export function validateDispositionInput(
  input: Partial<IncidentDisposition>
): { valid: boolean; error?: string } {
  if (!input.operator || !input.operator.trim()) {
    return { valid: false, error: '请填写处置工作人员姓名或岗位编号' };
  }
  if (!input.result || !input.result.trim()) {
    return { valid: false, error: '请填写现场核实与处置结果' };
  }
  return { valid: true };
}

export function normalizeCameraStreamSource(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^\d+$/.test(trimmed) || trimmed.startsWith('/dev/video')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const allowed = ['rtsp:', 'rtsps:', 'http:', 'https:'];
    if (!allowed.includes(parsed.protocol)) {
      return '';
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.pathname === '/' ? parsed.origin : parsed.toString();
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function normalizeFireguardUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export interface ParsedFireguardState {
  cameraFresh: boolean;
  cameraError: string;
  cameraSource?: string;
  vision: {
    detected: boolean;
    confidence: number;
    processing_ms?: number;
  } | null;
  cameraConfidence: number | null;
}

export function parseFireguardState(raw: unknown): ParsedFireguardState {
  if (!raw || typeof raw !== 'object') {
    return {
      cameraFresh: false,
      cameraError: '无效的 FireGuard_camera 状态响应',
      cameraSource: undefined,
      vision: null,
      cameraConfidence: null,
    };
  }
  const obj = raw as Record<string, unknown>;
  const cameraFresh = Boolean(obj.camera_fresh);
  const cameraError = typeof obj.camera_error === 'string' ? obj.camera_error : '';
  const cameraSource =
    typeof obj.camera_source === 'string' ? obj.camera_source.trim() : undefined;
  const cameraConfidence =
    typeof obj.camera_confidence === 'number' && Number.isFinite(obj.camera_confidence)
      ? obj.camera_confidence
      : null;

  let vision: ParsedFireguardState['vision'] = null;
  if (obj.vision && typeof obj.vision === 'object') {
    const v = obj.vision as Record<string, unknown>;
    const confidence =
      typeof v.confidence === 'number' && Number.isFinite(v.confidence) ? v.confidence : 0;
    vision = {
      detected: Boolean(v.detected),
      confidence,
      processing_ms:
        typeof v.processing_ms === 'number' && Number.isFinite(v.processing_ms)
          ? v.processing_ms
          : undefined,
    };
  }

  return {
    cameraFresh,
    cameraError,
    cameraSource,
    vision,
    cameraConfidence,
  };
}

export function shouldTriggerFireguardEdgeAlert(params: {
  cameraFresh: boolean;
  detected: boolean;
  wasDetected: boolean;
  nowMs: number;
  lastTriggeredMs: number;
  cooldownSeconds: number;
}): boolean {
  if (!params.cameraFresh || !params.detected) return false;
  if (params.wasDetected) return false;
  const elapsedMs = params.nowMs - params.lastTriggeredMs;
  return elapsedMs >= Math.max(1, params.cooldownSeconds) * 1000;
}

export function extractJpegFromMjpegChunk(chunk: Uint8Array): Uint8Array | null {
  let start = -1;
  for (let i = 0; i < chunk.length - 1; i++) {
    if (chunk[i] === 0xff && chunk[i + 1] === 0xd8) {
      start = i;
      break;
    }
  }
  if (start === -1) return null;

  for (let i = start + 2; i < chunk.length - 1; i++) {
    if (chunk[i] === 0xff && chunk[i + 1] === 0xd9) {
      return chunk.slice(start, i + 2);
    }
  }
  return null;
}

