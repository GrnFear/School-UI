export type IncidentCategory =
  | '火焰火情'
  | '疑似打架斗殴'
  | '疑似道路违停'
  | '疑似乱扔垃圾'
  | '夜间人员异常出现'
  | '校园纠纷求助'
  | '设施安全隐患'
  | '其他校园事件';

export type IncidentSource = 'camera_alarm' | 'camera_situation' | 'demo';

export type WorkflowStage = '登记建档' | '核实研判' | '现场处置' | '已处理办结';

export type RiskLevel = 'high' | 'medium' | 'low';

export interface TimelineEntry {
  id: string;
  timestamp: string;
  stage: WorkflowStage;
  operator: string;
  action: string;
  note?: string;
}

export interface IncidentDisposition {
  operator: string;
  casualtyStatus: string;
  damageStatus: string;
  involvedInfo: string;
  result: string;
  note: string;
  updatedAt: string;
}

export interface CampusAiReport {
  eventType: IncidentCategory;
  occurredTimeText: string;
  locationText: string;
  description: string;
  urgency: '高' | '中' | '低';
  suggestedAction: string;
  riskScore: number;
  evidenceSnippets: Array<{
    field: string;
    value: string;
    evidence: string;
    confidence: number;
  }>;
  engineLabel: string;
  isFallbackRule: boolean;
}

export type VisionCategoryKey =
  | 'fire_flame'
  | 'suspected_fight'
  | 'suspected_illegal_parking'
  | 'suspected_littering'
  | 'night_person_anomaly';

export interface DetectionMetadata {
  categoryKey: VisionCategoryKey;
  categoryLabel: string;
  detected: boolean;
  confidence: number | null;
  statusLabel: string;
  engineUsed: 'local_vision' | 'gemini_multimodal' | 'fireguard_edge' | 'unconfigured' | 'demo_sample';
  modelSummary: string;
  caveat: string;
  deviceId?: string;
  deviceName?: string;
  boundingBoxes?: Array<{
    label: string;
    confidence?: number;
    box2d?: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0-1000
  }>;
  detectedAt: string;
}

export interface CampusIncident {
  id: string;
  code: string;
  title: string;
  category: IncidentCategory;
  source: IncidentSource;
  isDemo: boolean;
  handled: boolean;
  workflowStage: WorkflowStage;
  occurredAt: string;
  occurredTimeReliable: boolean;
  createdAt: string;
  locationName: string;
  zoneId: string;
  coordinates: [number, number]; // [lng, lat] GCJ-02 for Amap
  riskScore: number;
  riskLevel: RiskLevel;
  urgency: '高' | '中' | '低';
  summary: string;
  suggestedAction: string;
  evidenceImageUrl?: string;
  cameraDeviceId?: string;
  cameraDeviceName?: string;
  rawTriggerNote?: string;
  aiReport?: CampusAiReport;
  detectionMeta?: DetectionMetadata;
  timeline: TimelineEntry[];
  disposition?: IncidentDisposition;
}

export interface VisionCategorySpec {
  key: VisionCategoryKey;
  label: string;
  incidentCategory: IncidentCategory;
  priority: '重点' | '次重点';
  integrationState: 'ready_multimodal' | 'pending_model';
  caveat: string;
  description: string;
}

export interface CampusZone {
  id: string;
  name: string;
  shortName: string;
  category: string;
  riskScore: number;
  riskLevel: RiskLevel;
  eventCount: number;
  center: [number, number]; // [lng, lat] GCJ-02
  mapPos: { x: number; y: number }; // fallback schematic percentage
  polygon: Array<{ x: number; y: number }>;
  isDemo: boolean;
  alertNote: string;
}

export type ResourceType = 'staff' | 'patrol_vehicle' | 'facility';

export interface CampusResource {
  id: string;
  name: string;
  type: ResourceType;
  roleOrModel: string;
  status: '在岗' | '待命' | '巡逻中' | '正常在线';
  zoneId: string;
  locationName: string;
  coordinates: [number, number]; // [lng, lat] GCJ-02
  mapPos: { x: number; y: number };
  contact?: string;
  capabilities: string[];
  isDemo: boolean;
}

export interface CameraDevice {
  id: string;
  name: string;
  kind: 'vehicle_edge' | 'campus_fixed' | 'browser_local';
  protocol: string;
  locationName: string;
  zoneId: string;
  coordinates: [number, number];
  status: '在线待命' | '实时采集' | '等待车端推流';
  supportedTargets: VisionCategoryKey[];
}

export interface ParkingEvidence {
  trackId: number;
  stationarySeconds: number;
  requiredSeconds: number;
  regionName: string;
  regionPolygon: number[][];
}

export interface FightTiming {
  firstHitAt: number;
  confirmedAt: number;
  enqueueStartedAt: number;
  sampleToConfirmationMs: number;
  firstHitToConfirmationMs: number;
  confirmationInferenceMs: number;
  platformReceivedAtMs: number;
}

export interface CameraAlertEvent {
  id: string;
  deviceId: string;
  deviceName: string;
  deviceKind: CameraDevice['kind'];
  categoryKey: VisionCategoryKey;
  triggerLabel: string;
  confidence: number | null;
  capturedAt: string;
  locationName: string;
  zoneId: string;
  coordinates: [number, number];
  frameImageUrl: string;
  rawSummary: string;
  boundingBoxes?: DetectionMetadata['boundingBoxes'];
  aiReport?: CampusAiReport;
  isDemo: boolean;
  linkedIncidentId?: string;
  externalEventId?: string;
  parkingEvidence?: ParkingEvidence;
  fightTiming?: FightTiming;
}

export interface SystemCapabilities {
  campus: {
    name: string;
    campusLabel: string;
    address: string;
    coordinates: [number, number];
    secondaryCampus: string;
    coordinateNote: string;
  };
  llm: {
    localQwenConfigured: boolean;
    localQwenUrl: string;
    geminiFallbackAvailable: boolean;
    activeEngineLabel: string;
  };
  vision: {
    localRuntimeConfigured: boolean;
    localRuntimeUrl: string;
    geminiMultimodalAvailable: boolean;
    activeEngineLabel: string;
    fireguardIntegrationReady: boolean;
    notes: string;
  };
  map: {
    amapConfigured: boolean;
    amapSecurityConfigured: boolean;
    activeMode: 'amap_js_2' | 'offline_schematic';
    notice: string;
  };
}

export interface FireguardBridgeConfig {
  cameraSource: string;
  pollingEnabled: boolean;
  deviceId: string;
  deviceName: string;
  zoneId: string;
  locationName: string;
  cooldownSeconds: number;
}

export interface FireguardBridgeStatus {
  config: FireguardBridgeConfig;
  connected: boolean;
  cameraFresh: boolean;
  cameraError: string;
  cameraSource?: string;
  vision: {
    detected: boolean;
    confidence: number;
    processing_ms?: number;
  } | null;
  cameraConfidence: number | null;
  recentRawEvents: Array<{ ts: number; level: string }>;
  lastPolledAt: string | null;
  lastTriggeredAt: string | null;
  lastAlertId?: string;
  streamProxyUrl: string;
}

