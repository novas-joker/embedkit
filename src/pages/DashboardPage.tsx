import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Button,
  PageHeader,
  Select,
  StatusText,
  formatDuration,
  formatRelativeDate,
} from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { AnalyticsOverview, OnboardingSession, ProjectItem } from '../types';

export function DashboardPage() {
  const { selectedProjectId, environment, projects } = useAppStore();
  const [days, setDays] = useState(30);
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [recentSessions, setRecentSessions] = useState<OnboardingSession[]>([]);
  const [health, setHealth] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({
          days: String(days),
          environment,
          project_id: selectedProjectId || 'all',
        });
        const [ov, ses, hApi, hDb, hStorage] = await Promise.all([
          apiRequest<AnalyticsOverview>(`/analytics/overview?${params}`),
          apiRequest<{ items: OnboardingSession[] }>(`/sessions?environment=${environment}`),
          apiRequest<{ status: string }>('/health'),
          apiRequest<{ status: string }>('/health/database'),
          apiRequest<{ status: string }>('/health/storage'),
        ]);
        if (!active) return;
        setOverview(ov);
        setRecentSessions(ses.items.slice(0, 6));
        setHealth({
          api: hApi.status,
          database: hDb.status,
          storage: hStorage.status,
        });
      } catch (err: any) {
        if (active) setError(err.message || 'Unable to load dashboard metrics.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [days, environment, selectedProjectId]);

  const pid = selectedProjectId || projects[0]?.id || 'prj_retail_kyc';

  return (
    <div className="space-y-8">
      <PageHeader
        title="Overview"
        description={`Operational summary across ${environment} environment.`}
        actions={
          <>
            <Select
              aria-label="Date range"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="h-9 text-[12px]"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </Select>
            <Link to={`/projects/${pid}/integrations`}>
              <Button variant="primary" size="sm" className="h-9">
                Open Sandbox
              </Button>
            </Link>
          </>
        }
      />

      {error && (
        <div className="p-4 text-[13px] text-[#DC2626] border border-[#DC2626] rounded-[6px]">
          {error}
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E5E7EB] rounded-[6px] divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB] bg-white">
        {[
          { label: 'Projects', value: overview ? String(overview.projects_count) : '—', meta: 'Active workspaces' },
          { label: 'Active sessions', value: overview ? String(overview.active_sessions) : '—', meta: `${overview?.total_sessions ?? 0} total in window` },
          { label: 'Completion rate', value: overview ? `${overview.completion_rate}%` : '—', meta: `${overview?.completed_sessions ?? 0} completed` },
          { label: 'Avg. duration', value: overview ? formatDuration(overview.avg_duration_seconds * 1000) : '—', meta: `Webhook ok: ${overview?.webhook_success_rate ?? 0}%` },
        ].map((kpi) => (
          <div key={kpi.label} className="p-5">
            <p className="text-[12px] text-[#6B7280]">{kpi.label}</p>
            <p className="mt-2 text-[28px] font-semibold tracking-tight text-[#111827] tabular-nums leading-none">
              {loading ? '—' : kpi.value}
            </p>
            <p className="mt-2 text-[11px] text-[#6B7280] tabular-nums">{kpi.meta}</p>
          </div>
        ))}
      </div>

      {/* Chart + Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 border border-[#E5E7EB] rounded-[6px] p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-[14px] font-semibold text-[#111827]">Session volume</h2>
              <p className="text-[12px] text-[#6B7280]">Daily onboarding outcomes over the past 7 days</p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-[#6B7280]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#2563EB] inline-block rounded-[2px]" />
                Completed
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#9CA3AF] inline-block rounded-[2px]" />
                Active
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#DC2626] inline-block rounded-[2px]" />
                Failed
              </span>
            </div>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview?.daily_trend || []} barGap={2}>
                <CartesianGrid stroke="#E5E7EB" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={{ stroke: '#E5E7EB' }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    border: '1px solid #E5E7EB',
                    borderRadius: '6px',
                    boxShadow: 'none',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="completed" fill="#2563EB" radius={[2, 2, 0, 0]} />
                <Bar dataKey="active" fill="#9CA3AF" radius={[2, 2, 0, 0]} />
                <Bar dataKey="failed" fill="#DC2626" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 border border-[#E5E7EB] rounded-[6px] p-5 flex flex-col justify-between space-y-6">
          <div>
            <h2 className="text-[14px] font-semibold text-[#111827]">Service status</h2>
            <p className="text-[12px] text-[#6B7280] mt-0.5">Live control-plane dependency checks</p>
            <div className="mt-4 divide-y divide-[#E5E7EB] border-t border-b border-[#E5E7EB]">
              {[
                { name: 'REST API (/api/v1)', status: health.api || 'ok' },
                { name: 'Repository Store', status: health.database || 'ok' },
                { name: 'Document Storage (R2)', status: health.storage || 'ok' },
                { name: 'Verification Adapter', status: 'active' },
              ].map((svc) => (
                <div key={svc.name} className="flex items-center justify-between h-10 text-[13px]">
                  <span className="text-[#111827]">{svc.name}</span>
                  <StatusText status={svc.status} />
                </div>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 text-[12px] pt-2">
            <div>
              <p className="text-[#6B7280]">Verify P50</p>
              <p className="font-mono font-semibold text-[#111827] tabular-nums mt-0.5">
                {overview?.latency_ms.p50 ?? 0}ms
              </p>
            </div>
            <div>
              <p className="text-[#6B7280]">Verify P95</p>
              <p className="font-mono font-semibold text-[#111827] tabular-nums mt-0.5">
                {overview?.latency_ms.p95 ?? 0}ms
              </p>
            </div>
            <div>
              <p className="text-[#6B7280]">Fail rate</p>
              <p className="font-mono font-semibold text-[#111827] tabular-nums mt-0.5">
                {overview?.verification_failure_rate ?? 0}%
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Projects & Recent Sessions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#111827]">Recent projects</h2>
            <Link to="/projects" className="text-[12px] text-[#2563EB] hover:underline">
              View all
            </Link>
          </div>
          <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Project</th>
                  <th className="py-2.5 px-4 font-medium text-right">Sessions</th>
                  <th className="py-2.5 px-4 font-medium text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {projects.map((p: ProjectItem) => (
                  <tr key={p.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-2.5 px-4">
                      <Link to={`/projects/${p.id}`} className="font-medium text-[#111827] hover:text-[#2563EB]">
                        {p.name}
                      </Link>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#6B7280]">
                      {p.sessions_count ?? 0}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#111827]">
                      {p.completion_rate ?? 0}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#111827]">Recent sessions</h2>
            <Link to={`/projects/${pid}/sessions`} className="text-[12px] text-[#2563EB] hover:underline">
              Monitor all
            </Link>
          </div>
          <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Session</th>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {recentSessions.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 px-4 text-center text-[#6B7280]">
                      No sessions in the {environment} environment yet.
                    </td>
                  </tr>
                ) : (
                  recentSessions.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F7F8FA]">
                      <td className="py-2.5 px-4 font-mono text-[12px] text-[#111827]">{s.id}</td>
                      <td className="py-2.5 px-4 text-[#6B7280]">{s.customer_name || s.external_reference}</td>
                      <td className="py-2.5 px-4">
                        <StatusText status={s.status} />
                      </td>
                      <td className="py-2.5 px-4 text-right text-[12px] text-[#6B7280] tabular-nums">
                        {formatRelativeDate(s.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
