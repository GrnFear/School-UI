import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutShell, type PageRoute } from './components/LayoutShell';
import { AlarmPage } from './pages/AlarmPage';
import { CockpitPage } from './pages/CockpitPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { SituationPage } from './pages/SituationPage';
import type {
  CameraAlertEvent,
  CameraDevice,
  CampusIncident,
  CampusResource,
  CampusZone,
  SystemCapabilities,
} from './types/campus';
import { computeDashboardMetrics } from './utils/campusLogic';

function parseRouteFromPath(pathname: string): PageRoute {
  if (pathname === '/alarm' || pathname === '/dispatch') return '/alarm';
  if (pathname === '/situation') return '/situation';
  if (pathname === '/incidents') return '/incidents';
  return '/';
}

export default function App() {
  const [currentRoute, setCurrentRoute] = useState<PageRoute>(() =>
    parseRouteFromPath(window.location.pathname)
  );
  const [incidents, setIncidents] = useState<CampusIncident[]>([]);
  const [zones, setZones] = useState<CampusZone[]>([]);
  const [resources, setResources] = useState<CampusResource[]>([]);
  const [cameraDevices, setCameraDevices] = useState<CameraDevice[]>([]);
  const [cameraAlerts, setCameraAlerts] = useState<CameraAlertEvent[]>([]);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [loading, setLoading] = useState(true);
  const localRevision = useRef(0);

  const navigate = useCallback((route: PageRoute) => {
    setCurrentRoute(route);
    if (window.location.pathname !== route) {
      window.history.pushState({}, '', route);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setCurrentRoute(parseRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      const [overviewResp, capResp] = await Promise.all([
        fetch('/api/v1/dashboard/overview'),
        fetch('/api/v1/system/capabilities'),
      ]);
      if (overviewResp.ok) {
        const overview = (await overviewResp.json()) as {
          incidents: CampusIncident[];
          zones: CampusZone[];
          resources: CampusResource[];
          cameraDevices?: CameraDevice[];
          cameraAlerts?: CameraAlertEvent[];
        };
        setIncidents(overview.incidents);
        setZones(overview.zones);
        setResources(overview.resources);
        setCameraDevices(overview.cameraDevices ?? []);
        setCameraAlerts(overview.cameraAlerts ?? []);
      }
      if (capResp.ok) {
        const cap = (await capResp.json()) as SystemCapabilities;
        setCapabilities(cap);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (currentRoute !== '/alarm' && currentRoute !== '/') return;

    let cancelled = false;
    let inFlight = false;
    let lastCapabilitiesPoll = 0;
    const syncLiveAlerts = async () => {
      if (document.visibilityState !== 'visible' || inFlight) return;
      inFlight = true;
      const revision = localRevision.current;
      try {
        const overviewResp = await fetch('/api/v1/dashboard/overview');
        if (overviewResp.ok) {
          const data = await overviewResp.json();
          if (!cancelled && revision === localRevision.current) {
            if (Array.isArray(data.cameraAlerts)) setCameraAlerts(data.cameraAlerts);
            if (Array.isArray(data.cameraDevices)) setCameraDevices(data.cameraDevices);
            if (Array.isArray(data.incidents)) setIncidents(data.incidents);
          }
        }
        if (Date.now() - lastCapabilitiesPoll >= 3000) {
          lastCapabilitiesPoll = Date.now();
          // Capability checks do not block the next alert refresh.
          void fetch('/api/v1/system/capabilities').then(async response => {
            if (response.ok) {
              const data = await response.json();
              if (!cancelled) setCapabilities(data);
            }
          }).catch(() => {});
        }
      } catch {
        // Silent background sync retry on next interval
      } finally { inFlight = false; }
    };

    const timer = window.setInterval(syncLiveAlerts, currentRoute === '/alarm' ? 1000 : 3000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [currentRoute]);

  const metrics = useMemo(
    () => computeDashboardMetrics(incidents, zones, resources),
    [incidents, zones, resources]
  );

  const handleAlertReceived = useCallback((alert: CameraAlertEvent) => {
    localRevision.current++;
    setCameraAlerts((prev) => [alert, ...prev.filter((item) => item.id !== alert.id)]);
  }, []);

  const handleDeviceCreated = useCallback((device: CameraDevice) => {
    localRevision.current++;
    setCameraDevices((prev) => [...prev, device]);
  }, []);

  const handleIncidentCreated = useCallback((incident: CampusIncident) => {
    localRevision.current++;
    setIncidents((prev) => [incident, ...prev.filter(item => item.id !== incident.id)]);
  }, []);

  const handleIncidentUpdated = useCallback((updated: CampusIncident) => {
    localRevision.current++;
    setIncidents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }, []);

  const handleIncidentDeleted = useCallback((deletedId: string) => {
    localRevision.current++;
    setIncidents((prev) => prev.filter((item) => item.id !== deletedId));
    setCameraAlerts(prev => prev.map(alert => alert.linkedIncidentId === deletedId ? { ...alert, linkedIncidentId: undefined } : alert));
  }, []);

  return (
    <LayoutShell
      currentRoute={currentRoute}
      onNavigate={navigate}
      capabilities={capabilities}
    >
      {loading ? (
        <div className="h-[70vh] flex flex-col items-center justify-center gap-3 text-xs text-slate-400">
          <div className="w-10 h-10 rounded-full border-2 border-cyan-500/30 border-t-cyan-400 animate-spin" />
          <span>正在加载重庆航天职业技术学院校园安全态势...</span>
        </div>
      ) : currentRoute === '/' ? (
        <CockpitPage
          metrics={metrics}
          zones={zones}
          resources={resources}
          incidents={incidents}
          cameraDevices={cameraDevices}
          cameraAlerts={cameraAlerts}
          onNavigate={navigate}
        />
      ) : currentRoute === '/alarm' ? (
        <AlarmPage
          capabilities={capabilities}
          cameraDevices={cameraDevices}
          cameraAlerts={cameraAlerts}
          onAlertReceived={handleAlertReceived}
          onDeviceCreated={handleDeviceCreated}
          onIncidentCreated={handleIncidentCreated}
          onNavigate={navigate}
        />
      ) : currentRoute === '/situation' ? (
        <SituationPage
          incidents={incidents}
          zones={zones}
          resources={resources}
          cameraDevices={cameraDevices}
          capabilities={capabilities}
          onIncidentCreated={handleIncidentCreated}
          onNavigate={navigate}
        />
      ) : (
        <IncidentsPage
          incidents={incidents}
          onIncidentUpdated={handleIncidentUpdated}
          onIncidentDeleted={handleIncidentDeleted}
        />
      )}
    </LayoutShell>
  );
}
