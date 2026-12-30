import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PageHeader, Select, formatDuration } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { AnalyticsOverview } from '../types';

export function AnalyticsPage() {
  const { selectedProjectId, environment, notify } = useAppStore();
  const [days, setDays] = useState(30);
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [funnel, setFunnel] = useState<Array<{ step: string; count: number; conversion: number }>>([]);
  const [providers, setProviders] = useState<
    Array<{ type: string; passed: number; failed: number; manual_review: number; avg_latency_ms: number }>
  >([]);

  useEffect(() => {
    const q = new URLSearchParams({
      days: String(days),
      environment,
      project_id: selectedProjectId || 'all',
    });
    Promise.all([
      apiRequest<AnalyticsOverview>(`/analytics/overview?${q}`),
      apiRequest<{ items: typeof funnel }>(`/analytics/funnel?${q}`),
      apiRequest<{ items: typeof providers }>(`/analytics/providers?${q}`),
    ])
      .then(([ov, fn, pr]) => {
        setOverview(ov);
        setFunnel(fn.items);
        setProviders(pr.items);
      })
      .catch((err) => notify(err.message, 'danger'));
  }, [days, environment, selectedProjectId]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Analytics"
        description="Conversion funnel, provider latency, failure rates, and webhook delivery reliability."
        actions={
          <Select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-9 text-[12px]">
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </Select>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 border border-[#E5E7EB] rounded-[6px] divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB] bg-white">
        {[
          { label: 'Total sessions', value: overview?.total_sessions ?? 0 },
          { label: 'Completion rate', value: `${overview?.completion_rate ?? 0}%` },
          { label: 'Abandonment rate', value: `${overview?.abandonment_rate ?? 0}%` },
          { label: 'Avg. duration', value: formatDuration((overview?.avg_duration_seconds ?? 0) * 1000) },
          { label: 'Webhook success', value: `${overview?.webhook_success_rate ?? 0}%` },
        ].map((m) => (
          <div key={m.label} className="p-5">
            <p className="text-[12px] text-[#6B7280]">{m.label}</p>
            <p className="mt-2 text-[24px] font-semibold tabular-nums text-[#111827] leading-none">{m.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 border border-[#E5E7EB] rounded-[6px] p-5 bg-white">
          <h2 className="text-[14px] font-semibold text-[#111827]">Step-level conversion funnel</h2>
          <p className="text-[12px] text-[#6B7280] mb-4">Sessions reaching each onboarding milestone</p>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnel} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid stroke="#E5E7EB" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#6B7280' }} />
                <YAxis type="category" dataKey="step" width={110} tick={{ fontSize: 12, fill: '#111827' }} />
                <Tooltip contentStyle={{ border: '1px solid #E5E7EB', boxShadow: 'none', fontSize: '12px' }} />
                <Bar dataKey="count" fill="#2563EB" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 border border-[#E5E7EB] rounded-[6px] p-5 bg-white">
          <h2 className="text-[14px] font-semibold text-[#111827]">Daily session outcomes</h2>
          <p className="text-[12px] text-[#6B7280] mb-4">Completed, active, failed, and abandoned</p>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview?.daily_trend || []}>
                <CartesianGrid stroke="#E5E7EB" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#6B7280' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6B7280' }} />
                <Tooltip contentStyle={{ border: '1px solid #E5E7EB', boxShadow: 'none', fontSize: '12px' }} />
                <Bar dataKey="completed" fill="#15803D" stackId="a" />
                <Bar dataKey="active" fill="#9CA3AF" stackId="a" />
                <Bar dataKey="abandoned" fill="#D97706" stackId="a" />
                <Bar dataKey="failed" fill="#DC2626" stackId="a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Verification Provider Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[#111827]">Verification provider metrics</h2>
          <p className="text-[12px] font-mono text-[#6B7280] tabular-nums">
            P50 {overview?.latency_ms.p50 ?? 0}ms · P95 {overview?.latency_ms.p95 ?? 0}ms · P99 {overview?.latency_ms.p99 ?? 0}ms
          </p>
        </div>
        <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto bg-white">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
              <tr>
                <th className="py-3 px-4 font-medium">Verification type</th>
                <th className="py-3 px-4 font-medium text-right">Passed</th>
                <th className="py-3 px-4 font-medium text-right">Manual review</th>
                <th className="py-3 px-4 font-medium text-right">Failed</th>
                <th className="py-3 px-4 font-medium text-right">Avg. latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {providers.length === 0 ? (
                <tr><td colSpan={5} className="py-6 text-center text-[#6B7280]">No verification attempts in selected window.</td></tr>
              ) : (
                providers.map((p) => (
                  <tr key={p.type}>
                    <td className="py-2.5 px-4 font-mono text-[12px] text-[#111827]">{p.type}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#15803D]">{p.passed}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#D97706]">{p.manual_review}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#DC2626]">{p.failed}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#6B7280]">{p.avg_latency_ms}ms</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
