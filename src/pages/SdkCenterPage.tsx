import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { IconCheck, IconCopy } from '../components/Icons';
import {
  AccentButton,
  Button,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusText,
  formatRelativeDate,
} from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { ApiKeyItem, EnvironmentName } from '../types';

export function SdkCenterPage() {
  const { projectId } = useParams();
  const { selectedProjectId, environment, notify } = useAppStore();
  const pid = projectId || selectedProjectId || 'prj_retail_kyc';

  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [tab, setTab] = useState<'react' | 'js' | 'iframe' | 'curl'>('react');
  const [copiedKey, setCopiedKey] = useState(false);
  const [openCreate, setOpenCreate] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyEnv, setNewKeyEnv] = useState<EnvironmentName>(environment);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  async function loadKeys() {
    try {
      const res = await apiRequest<{ items: ApiKeyItem[] }>(`/projects/${pid}/api-keys`);
      setKeys(res.items);
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  useEffect(() => {
    loadKeys();
  }, [pid]);

  const snippets: Record<string, string> = {
    react: `import { EmbedKit } from '@embedkit/react';

export function Onboarding({ sessionToken }: { sessionToken: string }) {
  return (
    <EmbedKit
      clientToken={sessionToken}
      environment="${environment}"
      onReady={(info) => console.log('Ready', info)}
      onStepChange={(node) => console.log('Step', node.id)}
      onComplete={(result) => console.log('Done', result.status)}
      onError={(error) => console.error(error)}
    />
  );
}`,
    js: `import { createEmbedKit } from '@embedkit/js';

const instance = createEmbedKit({
  target: '#onboarding-root',
  clientToken: window.__EMBEDKIT_SESSION_TOKEN__,
  environment: '${environment}',
  onComplete: (result) => {
    window.location.href = '/verified?status=' + result.status;
  },
});

instance.mount();`,
    iframe: `<iframe
  src="https://sdk.embedkit.dev/v1/embed?token=YOUR_CLIENT_TOKEN&env=${environment}"
  title="EmbedKit Onboarding"
  allow="camera; microphone"
  style="width: 100%; max-width: 520px; height: 640px; border: 1px solid #E5E7EB; border-radius: 6px;"
></iframe>`,
    curl: `curl -X POST ${window.location.origin}/api/v1/sdk/sessions \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ek_${environment === 'production' ? 'live' : 'test'}_YOUR_SECRET_KEY" \\
  -d '{
    "environment": "${environment}",
    "external_reference": "customer_88412"
  }'`,
  };

  function copyCode() {
    navigator.clipboard?.writeText(snippets[tab]);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1800);
    notify('Snippet copied to clipboard.', 'success');
  }

  async function handleCreateKey(e: FormEvent) {
    e.preventDefault();
    try {
      const created = await apiRequest<ApiKeyItem>(`/projects/${pid}/api-keys`, {
        method: 'POST',
        body: JSON.stringify({ name: newKeyName, environment: newKeyEnv }),
      });
      setKeys((prev) => [created, ...prev]);
      setRevealedSecret(created.secret_key || null);
      setNewKeyName('');
      setOpenCreate(false);
      notify('API key created. Copy the secret now — it will not be shown again.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  async function handleRevoke(keyId: string) {
    try {
      const updated = await apiRequest<ApiKeyItem>(`/projects/${pid}/api-keys/${keyId}/revoke`, { method: 'POST' });
      setKeys((prev) => prev.map((k) => (k.id === keyId ? updated : k)));
      notify('API key revoked.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  async function handleTestConnection() {
    try {
      const res = await apiRequest<{ status: string; version: string }>('/health');
      setTestResult(`Connected · ${res.status.toUpperCase()} · v${res.version}`);
    } catch (err: any) {
      setTestResult(`Failed: ${err.message}`);
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Developers & SDK"
        description="Install @embedkit/react or @embedkit/js, manage secret API keys, and test session initialization."
        actions={
          <>
            <Button size="sm" onClick={handleTestConnection}>Test SDK connection</Button>
            <AccentButton onClick={() => setOpenCreate(true)} className="h-8 px-3 text-[12px]">
              Create API key
            </AccentButton>
          </>
        }
      />

      {testResult && (
        <div className="p-3 border border-[#15803D] rounded-[6px] text-[12px] font-mono text-[#15803D]">
          {testResult}
        </div>
      )}

      {revealedSecret && (
        <div className="p-4 border border-[#2563EB] bg-[#F7F8FA] rounded-[6px] space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold text-[#111827]">New secret API key (shown once)</p>
            <button onClick={() => setRevealedSecret(null)} className="text-[11px] text-[#6B7280] hover:text-[#111827] cursor-pointer">
              Dismiss
            </button>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 p-2.5 bg-white border border-[#E5E7EB] rounded-[4px] font-mono text-[12px] break-all">
              {revealedSecret}
            </code>
            <Button
              size="sm"
              onClick={() => {
                navigator.clipboard?.writeText(revealedSecret);
                notify('Secret key copied.', 'success');
              }}
            >
              Copy
            </Button>
          </div>
        </div>
      )}

      {/* Integration Snippets */}
      <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden bg-white">
        <div className="px-4 py-3 bg-[#F7F8FA] border-b border-[#E5E7EB] flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-1">
            {(
              [
                ['react', 'React'],
                ['js', 'Vanilla JS'],
                ['iframe', 'Iframe'],
                ['curl', 'Create Session'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`h-7 px-3 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                  tab === key
                    ? 'bg-white text-[#111827] border border-[#E5E7EB]'
                    : 'text-[#6B7280] hover:text-[#111827] border border-transparent'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Button size="sm" onClick={copyCode}>
            {copiedKey ? <IconCheck /> : <IconCopy />}
            {copiedKey ? 'Copied' : 'Copy snippet'}
          </Button>
        </div>
        <pre className="p-5 overflow-x-auto text-[12px] leading-relaxed font-mono text-[#111827] bg-white m-0">
          {snippets[tab]}
        </pre>
      </div>

      {/* API Keys */}
      <div className="space-y-3">
        <h2 className="text-[14px] font-semibold text-[#111827]">Project API keys</h2>
        <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto bg-white">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
              <tr>
                <th className="py-3 px-4 font-medium">Label</th>
                <th className="py-3 px-4 font-medium">Prefix</th>
                <th className="py-3 px-4 font-medium">Environment</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Last used</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {keys.map((k) => (
                <tr key={k.id}>
                  <td className="py-2.5 px-4 font-medium text-[#111827]">{k.name}</td>
                  <td className="py-2.5 px-4 font-mono text-[12px] text-[#6B7280]">{k.key_prefix}••••</td>
                  <td className="py-2.5 px-4 text-[12px] capitalize text-[#6B7280]">{k.environment}</td>
                  <td className="py-2.5 px-4"><StatusText status={k.revoked_at ? 'revoked' : 'active'} /></td>
                  <td className="py-2.5 px-4 text-[12px] text-[#6B7280] tabular-nums">{formatRelativeDate(k.last_used_at)}</td>
                  <td className="py-2.5 px-4 text-right">
                    {!k.revoked_at && (
                      <button
                        onClick={() => handleRevoke(k.id)}
                        className="text-[12px] text-[#DC2626] hover:underline cursor-pointer"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* API Reference summary */}
      <div className="space-y-3">
        <h2 className="text-[14px] font-semibold text-[#111827]">Core API reference</h2>
        <div className="border border-[#E5E7EB] rounded-[6px] divide-y divide-[#E5E7EB] bg-white text-[12px]">
          {[
            ['POST', '/api/v1/sdk/sessions', 'Create short-lived signed onboarding session token'],
            ['GET', '/api/v1/sdk/sessions/:id', 'Fetch session state, active flow definition, and theme'],
            ['POST', '/api/v1/sdk/sessions/:id/steps/:nodeId/complete', 'Complete step idempotently and advance DAG'],
            ['POST', '/api/v1/storage/presigned-upload', 'Issue scoped Cloudflare R2 presigned upload URL'],
            ['POST', '/api/v1/flows/:id/publish', 'Validate DAG and publish immutable flow version'],
          ].map(([method, path, desc]) => (
            <div key={path} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <span className="font-mono font-semibold text-[#2563EB] w-12 shrink-0">{method}</span>
              <span className="font-mono text-[#111827] sm:w-[360px] shrink-0">{path}</span>
              <span className="text-[#6B7280]">{desc}</span>
            </div>
          ))}
        </div>
      </div>

      <Modal open={openCreate} title="Create secret API key" onClose={() => setOpenCreate(false)}>
        <form onSubmit={handleCreateKey} className="space-y-4">
          <Field label="Key name">
            <Input required value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} placeholder="Merchant Backend Key" />
          </Field>
          <Field label="Environment">
            <Select value={newKeyEnv} onChange={(e) => setNewKeyEnv(e.target.value as EnvironmentName)} className="w-full">
              <option value="development">Development</option>
              <option value="sandbox">Sandbox</option>
              <option value="production">Production</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" onClick={() => setOpenCreate(false)}>Cancel</Button>
            <AccentButton type="submit">Generate key</AccentButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
