import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AccentButton,
  Button,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  StatusText,
  formatRelativeDate,
} from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { FlowItem, ProjectItem } from '../types';

export function ProjectsPage() {
  const { projects, loadProjects, setSelectedProjectId, notify } = useAppStore();
  const [openCreate, setOpenCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [domains, setDomains] = useState('localhost:3000');
  const [submitting, setSubmitting] = useState(false);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await apiRequest<ProjectItem>('/projects', {
        method: 'POST',
        body: JSON.stringify({
          name,
          description,
          allowed_domains: domains
            .split(',')
            .map((d) => d.trim())
            .filter(Boolean),
        }),
      });
      await loadProjects();
      setSelectedProjectId(created.id);
      setOpenCreate(false);
      setName('');
      setDescription('');
      notify(`Created project "${created.name}".`, 'success');
    } catch (err: any) {
      notify(err.message || 'Failed to create project.', 'danger');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Isolated onboarding applications with independent workflows, themes, domains, and API keys."
        actions={<AccentButton onClick={() => setOpenCreate(true)}>New project</AccentButton>}
      />

      {projects.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="Create your first project to design workflows and generate SDK credentials."
          action={<AccentButton onClick={() => setOpenCreate(true)}>Create project</AccentButton>}
        />
      ) : (
        <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto bg-white">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
              <tr>
                <th className="py-3 px-4 font-medium">Name</th>
                <th className="py-3 px-4 font-medium">Allowed domains</th>
                <th className="py-3 px-4 font-medium text-right">Flows</th>
                <th className="py-3 px-4 font-medium text-right">Sessions</th>
                <th className="py-3 px-4 font-medium text-right">Completion</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-[#F7F8FA]">
                  <td className="py-3 px-4">
                    <Link
                      to={`/projects/${p.id}`}
                      onClick={() => setSelectedProjectId(p.id)}
                      className="font-medium text-[#111827] hover:text-[#2563EB]"
                    >
                      {p.name}
                    </Link>
                    <p className="text-[12px] text-[#6B7280] mt-0.5 truncate max-w-xs">{p.description || '—'}</p>
                  </td>
                  <td className="py-3 px-4 font-mono text-[12px] text-[#6B7280]">
                    {p.allowed_domains.join(', ')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{p.flows_count ?? 0}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{p.sessions_count ?? 0}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{p.completion_rate ?? 0}%</td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-3 text-[12px]">
                      <Link
                        to={`/projects/${p.id}/flows`}
                        onClick={() => setSelectedProjectId(p.id)}
                        className="text-[#2563EB] hover:underline"
                      >
                        Flows
                      </Link>
                      <Link
                        to={`/projects/${p.id}/sdk`}
                        onClick={() => setSelectedProjectId(p.id)}
                        className="text-[#6B7280] hover:text-[#111827]"
                      >
                        SDK
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={openCreate} title="Create onboarding project" onClose={() => setOpenCreate(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Project name">
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Enterprise KYB" />
          </Field>
          <Field label="Description">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Business entity verification flow" />
          </Field>
          <Field label="Allowed domains" hint="Comma-separated list of authorized SDK origins">
            <Input value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="app.company.com, localhost:3000" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" onClick={() => setOpenCreate(false)}>Cancel</Button>
            <AccentButton type="submit" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create project'}
            </AccentButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function ProjectDetailPage() {
  const { projectId } = useParams();
  const { notify, loadProjects } = useAppStore();
  const [project, setProject] = useState<(ProjectItem & { flows: FlowItem[] }) | null>(null);
  const [domainsInput, setDomainsInput] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    apiRequest<ProjectItem & { flows: FlowItem[] }>(`/projects/${projectId}`)
      .then((res) => {
        setProject(res);
        setDomainsInput(res.allowed_domains.join(', '));
      })
      .catch((err) => notify(err.message, 'danger'));
  }, [projectId]);

  async function saveDomains() {
    if (!project) return;
    setSaving(true);
    try {
      const updated = await apiRequest<ProjectItem>(`/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          allowed_domains: domainsInput.split(',').map((d) => d.trim()).filter(Boolean),
        }),
      });
      setProject((prev) => (prev ? { ...prev, allowed_domains: updated.allowed_domains } : prev));
      await loadProjects();
      notify('Allowed domains updated.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  }

  if (!project) {
    return <div className="text-[13px] text-[#6B7280] py-8">Loading project...</div>;
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title={project.name}
        description={project.description || 'Configure environments, workflows, and domain allowlists.'}
        actions={
          <div className="flex items-center gap-2">
            <Link to={`/projects/${project.id}/themes`}><Button size="sm">Theme Studio</Button></Link>
            <Link to={`/projects/${project.id}/flows`}><AccentButton className="h-8 text-[12px] px-3">Open flows</AccentButton></Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: 'Flows', value: project.flows.length, href: `/projects/${project.id}/flows` },
          { label: 'SDK & API Keys', value: 'Manage', href: `/projects/${project.id}/sdk` },
          { label: 'Sandbox Runner', value: 'Launch', href: `/projects/${project.id}/integrations` },
        ].map((item) => (
          <Link
            key={item.label}
            to={item.href}
            className="p-5 border border-[#E5E7EB] rounded-[6px] hover:border-[#2563EB] transition-colors"
          >
            <p className="text-[12px] text-[#6B7280]">{item.label}</p>
            <p className="mt-1.5 text-[18px] font-semibold text-[#111827] tabular-nums">{item.value}</p>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-3">
          <h2 className="text-[14px] font-semibold text-[#111827]">Workflows</h2>
          <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Flow</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {project.flows.map((f) => (
                  <tr key={f.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-2.5 px-4">
                      <Link
                        to={`/projects/${project.id}/flows/${f.id}/builder`}
                        className="font-medium text-[#111827] hover:text-[#2563EB]"
                      >
                        {f.name}
                      </Link>
                    </td>
                    <td className="py-2.5 px-4"><StatusText status={f.status} /></td>
                    <td className="py-2.5 px-4 text-right text-[12px] text-[#6B7280] tabular-nums">
                      {formatRelativeDate(f.updated_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 border border-[#E5E7EB] rounded-[6px] p-5 space-y-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[#111827]">Domain allowlist</h2>
            <p className="text-[12px] text-[#6B7280] mt-0.5">
              Only authorized origins may initialize embedded sessions.
            </p>
          </div>
          <Field label="Authorized origins">
            <Input value={domainsInput} onChange={(e) => setDomainsInput(e.target.value)} />
          </Field>
          <Button variant="primary" size="sm" onClick={saveDomains} disabled={saving}>
            {saving ? 'Saving...' : 'Save allowlist'}
          </Button>
        </div>
      </div>
    </div>
  );
}
