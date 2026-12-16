import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildManualIncidentFromDetection,
  computeDashboardMetrics,
  extractJpegFromMjpegChunk,
  filterIncidents,
  formatIncidentCode,
  getVisionCategorySpec,
  mapIncidentCategoryToVisionKey,
  normalizeCameraStreamSource,
  normalizeFireguardUrl,
  parseFireguardState,
  shouldTriggerFireguardEdgeAlert,
  validateDispositionInput,
} from './campusLogic';
import type { CampusIncident, CampusResource, CampusZone } from '../types/campus';

const sampleZone: CampusZone = {
  id: 'zone-aerospace-train',
  name: '航天智能制造实训区',
  shortName: '实训中心',
  category: '教学实训',
  riskScore: 78,
  riskLevel: 'high',
  eventCount: 2,
  center: [106.5073, 29.5767],
  mapPos: { x: 65, y: 38 },
  polygon: [],
  isDemo: true,
  alertNote: '实训设备与用电集中区域',
};

const sampleResources: CampusResource[] = [
  {
    id: 'res-1',
    name: '张安全（值班班长）',
    type: 'staff',
    roleOrModel: '工作人员 · 保卫处巡防组',
    status: '在岗',
    zoneId: 'zone-aerospace-train',
    locationName: '实训中心',
    coordinates: [106.5073, 29.5767],
    mapPos: { x: 64, y: 40 },
    capabilities: ['火情初查', '秩序维护'],
    isDemo: true,
  },
  {
    id: 'res-2',
    name: '校园巡逻车 01（搭载车端摄像头）',
    type: 'patrol_vehicle',
    roleOrModel: '电动巡逻车 · FireGuard 车载终端',
    status: '巡逻中',
    zoneId: 'zone-aerospace-train',
    locationName: '主干道',
    coordinates: [106.5060, 29.5757],
    mapPos: { x: 50, y: 50 },
    capabilities: ['车端实时回传', '快速响应'],
    isDemo: true,
  },
];

const sampleIncidents: CampusIncident[] = [
  {
    id: 'inc-1',
    code: 'HT-DEMO-20261210-001',
    title: '火焰火情 · 实训楼东侧配电箱',
    category: '火焰火情',
    source: 'demo',
    isDemo: true,
    handled: false,
    workflowStage: '核实研判',
    occurredAt: '2026-12-10 09:15',
    occurredTimeReliable: true,
    createdAt: '2026-12-10 09:16',
    locationName: '实训楼东侧',
    zoneId: 'zone-aerospace-train',
    coordinates: [106.5073, 29.5767],
    riskScore: 87,
    riskLevel: 'high',
    urgency: '高',
    summary: '演示火情事件',
    suggestedAction: '工作人员携带灭火器材现场核查',
    timeline: [],
  },
  {
    id: 'inc-2',
    code: 'HT-CAM-20261210-002',
    title: '疑似打架斗殴 · 田径场看台东侧',
    category: '疑似打架斗殴',
    source: 'camera_situation',
    isDemo: false,
    handled: true,
    workflowStage: '已处理办结',
    occurredAt: '2026-12-10 14:20',
    occurredTimeReliable: false,
    createdAt: '2026-12-10 14:22',
    locationName: '田径场东侧',
    zoneId: 'zone-aerospace-train',
    coordinates: [106.5076, 29.5751],
    riskScore: 65,
    riskLevel: 'medium',
    urgency: '中',
    summary: '摄像头抓拍线索经工作人员核实系球赛口角，已劝离。',
    suggestedAction: '调解并留存记录',
    timeline: [],
  },
];

test('computeDashboardMetrics distinguishes demo vs real records and handled counts', () => {
  const summary = computeDashboardMetrics(sampleIncidents, [sampleZone], sampleResources);
  assert.equal(summary.totalIncidents, 2);
  assert.equal(summary.unhandledCount, 1);
  assert.equal(summary.handledCount, 1);
  assert.equal(summary.handledRate, 50);
  assert.equal(summary.highRiskCount, 1);
  assert.equal(summary.realRecordCount, 1);
  assert.equal(summary.demoRecordCount, 1);
  assert.equal(summary.activeStaffCount, 1);
  assert.equal(summary.patrolVehicleCount, 1);
});

test('filterIncidents filters accurately by camera source, handled status, and query', () => {
  assert.equal(filterIncidents(sampleIncidents, { handled: 'unhandled' }).length, 1);
  assert.equal(filterIncidents(sampleIncidents, { handled: 'handled' }).length, 1);
  assert.equal(filterIncidents(sampleIncidents, { source: 'camera_situation' }).length, 1);
  assert.equal(filterIncidents(sampleIncidents, { query: '田径场' }).length, 1);
  assert.equal(filterIncidents(sampleIncidents, { query: 'HT-DEMO' }).length, 1);
});

test('formatIncidentCode produces HT-ALM / HT-CAM / HT-DEMO codes', () => {
  const dt = new Date('2026-12-10T09:30:00Z');
  assert.equal(formatIncidentCode('camera_situation', dt, 7), 'HT-CAM-20261210-007');
  assert.equal(formatIncidentCode('camera_alarm', dt, 12), 'HT-ALM-20261210-012');
  assert.equal(formatIncidentCode('demo', dt, 3), 'HT-DEMO-20261210-003');
});

test('buildManualIncidentFromDetection attaches camera device metadata and suspected caveat', () => {
  const spec = getVisionCategorySpec('suspected_fight');
  assert.equal(spec.incidentCategory, '疑似打架斗殴');
  assert.match(spec.caveat, /疑似/);

  const nightSpec = getVisionCategorySpec('night_person_anomaly');
  assert.match(nightSpec.caveat, /不能直接判定为“夜不归寝”/);

  const built = buildManualIncidentFromDetection({
    detection: {
      categoryKey: 'suspected_fight',
      categoryLabel: '打架斗殴识别（疑似）',
      detected: true,
      confidence: 0.78,
      statusLabel: '摄像头捕捉疑似冲突线索（需核实）',
      engineUsed: 'fireguard_edge',
      modelSummary: '车端摄像头画面显示两人肢体拉扯',
      caveat: spec.caveat,
      deviceId: 'CAR-CAM-01',
      deviceName: '巡逻车端摄像头 01',
      detectedAt: '2026-12-10 16:05',
    },
    imageUrl: '/uploads/frame.jpg',
    zone: sampleZone,
    locationDetail: '实训楼北侧连廊',
    summaryInput: '车端摄像头巡查抓拍两人疑似发生拉扯',
    urgency: '中',
    suggestedAction: '安排工作人员到场核实',
  });

  assert.equal(built.occurredTimeReliable, false);
  assert.equal(built.occurredAt, '2026-12-10 16:05');
  assert.equal(built.category, '疑似打架斗殴');
  assert.equal(built.source, 'camera_situation');
  assert.equal(built.cameraDeviceId, 'CAR-CAM-01');
});

test('validateDispositionInput requires operator and result text', () => {
  assert.equal(validateDispositionInput({ operator: '', result: '已处理' }).valid, false);
  assert.equal(validateDispositionInput({ operator: '工作人员李明', result: '' }).valid, false);
  assert.equal(validateDispositionInput({ operator: '工作人员李明', result: '已到场消除隐患' }).valid, true);
});

test('normalizeFireguardUrl trims trailing slash and rejects invalid protocols', () => {
  assert.equal(normalizeFireguardUrl('http://192.168.10.101:8000/'), 'http://192.168.10.101:8000');
  assert.equal(normalizeFireguardUrl('  https://cam.campus.local:8443/fg/// '), 'https://cam.campus.local:8443/fg');
  assert.equal(normalizeFireguardUrl('ftp://192.168.10.101:8000'), '');
  assert.equal(normalizeFireguardUrl('not-a-url'), '');
});

test('parseFireguardState parses /api/state payload safely', () => {
  const parsed = parseFireguardState({
    camera_fresh: true,
    camera_error: '',
    camera_source: 'rtsp://admin:123456@192.168.3.2/video1',
    vision: { detected: true, confidence: 0.913, processing_ms: 28 },
    camera_confidence: 0.45,
  });
  assert.equal(parsed.cameraFresh, true);
  assert.equal(parsed.cameraError, '');
  assert.equal(parsed.cameraSource, 'rtsp://admin:123456@192.168.3.2/video1');
  assert.equal(parsed.vision?.detected, true);
  assert.equal(parsed.vision?.confidence, 0.913);
  assert.equal(parsed.vision?.processing_ms, 28);
  assert.equal(parsed.cameraConfidence, 0.45);

  const invalid = parseFireguardState(null);
  assert.equal(invalid.cameraFresh, false);
  assert.equal(invalid.cameraSource, undefined);
  assert.equal(invalid.vision, null);
});

test('shouldTriggerFireguardEdgeAlert triggers only on rising edge outside cooldown', () => {
  assert.equal(
    shouldTriggerFireguardEdgeAlert({
      cameraFresh: true,
      detected: true,
      wasDetected: false,
      nowMs: 20_000,
      lastTriggeredMs: 0,
      cooldownSeconds: 12,
    }),
    true
  );
  assert.equal(
    shouldTriggerFireguardEdgeAlert({
      cameraFresh: true,
      detected: true,
      wasDetected: true,
      nowMs: 25_000,
      lastTriggeredMs: 0,
      cooldownSeconds: 12,
    }),
    false
  );
  assert.equal(
    shouldTriggerFireguardEdgeAlert({
      cameraFresh: true,
      detected: true,
      wasDetected: false,
      nowMs: 15_000,
      lastTriggeredMs: 10_000,
      cooldownSeconds: 12,
    }),
    false
  );
  assert.equal(
    shouldTriggerFireguardEdgeAlert({
      cameraFresh: false,
      detected: true,
      wasDetected: false,
      nowMs: 30_000,
      lastTriggeredMs: 0,
      cooldownSeconds: 12,
    }),
    false
  );
});

test('extractJpegFromMjpegChunk extracts complete SOI..EOI JPEG frame from multipart chunk', () => {
  const header = Buffer.from('--frame\r\nContent-Type: image/jpeg\r\n\r\n');
  const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0xff, 0xd9]);
  const tail = Buffer.from('\r\n--frame\r\n');
  const combined = Uint8Array.from(Buffer.concat([header, fakeJpeg, tail]));

  const extracted = extractJpegFromMjpegChunk(combined);
  assert.ok(extracted);
  assert.equal(extracted[0], 0xff);
  assert.equal(extracted[1], 0xd8);
  assert.equal(extracted[extracted.length - 2], 0xff);
  assert.equal(extracted[extracted.length - 1], 0xd9);
  assert.equal(extracted.length, fakeJpeg.length);

  assert.equal(extractJpegFromMjpegChunk(Uint8Array.from([0x00, 0xff, 0xd8, 0x11])), null);
});

test('mapIncidentCategoryToVisionKey maps incident categories cleanly without manual selection', () => {
  assert.equal(mapIncidentCategoryToVisionKey('火焰火情'), 'fire_flame');
  assert.equal(mapIncidentCategoryToVisionKey('疑似打架斗殴'), 'suspected_fight');
  assert.equal(mapIncidentCategoryToVisionKey('疑似道路违停'), 'suspected_illegal_parking');
  assert.equal(mapIncidentCategoryToVisionKey('疑似乱扔垃圾'), 'suspected_littering');
  assert.equal(mapIncidentCategoryToVisionKey('夜间人员异常出现'), 'night_person_anomaly');
});

test('normalizeCameraStreamSource validates RTSP/HTTP stream URLs cleanly', () => {
  assert.equal(
    normalizeCameraStreamSource('  rtsp://admin:123456@192.168.3.2/video1  '),
    'rtsp://admin:123456@192.168.3.2/video1'
  );
  assert.equal(
    normalizeCameraStreamSource('http://192.168.3.2:8080/video.mjpg'),
    'http://192.168.3.2:8080/video.mjpg'
  );
  assert.equal(normalizeCameraStreamSource('ftp://192.168.3.2/stream'), '');
});

