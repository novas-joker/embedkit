import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AccentButton, Button, Field, Input, Modal, StatusText, formatRelativeDate } from '../components/ui';
import { apiRequest } from '../lib/api';
import { EmbedKit } from '../sdk/EmbedKit';
import { useAppStore } from '../store/useAppStore';
import type {
  FlowDefinition,
  FlowItem,
  FlowNode,
  FlowVersion,
  NodeCategory,
  NodeType,
  WorkflowValidationResult,
} from '../types';

const NODE_LIBRARY: Array<{ category: NodeCategory; title: string; items: Array<{ type: NodeType; label: string }> }> = [
  {
    category: 'input',
    title: 'Input',
    items: [
      { type: 'text_input', label: 'Text Input' },
      { type: 'email_input', label: 'Email Input' },
      { type: 'phone_input', label: 'Phone Input' },
      { type: 'date_input', label: 'Date Input' },
      { type: 'address_input', label: 'Address Input' },
    ],
  },
  {
    category: 'identity',
    title: 'Identity',
    items: [
      { type: 'document_upload', label: 'Document Upload' },
      { type: 'document_capture', label: 'Document Capture' },
      { type: 'selfie_capture', label: 'Selfie Capture' },
      { type: 'liveness_verification', label: 'Liveness Verification' },
    ],
  },
  {
    category: 'consent',
    title: 'Consent',
    items: [
      { type: 'terms_acceptance', label: 'Terms Acceptance' },
      { type: 'privacy_consent', label: 'Privacy Consent' },
      { type: 'declaration', label: 'Declaration' },
    ],
  },
  {
    category: 'verification',
    title: 'Verification',
    items: [
      { type: 'document_ocr', label: 'Document OCR' },
      { type: 'document_verification', label: 'Document Verification' },
      { type: 'identity_verification', label: 'Identity Verification' },
      { type: 'manual_review', label: 'Manual Review' },
    ],
  },
  {
    category: 'logic',
    title: 'Logic',
    items: [
      { type: 'condition', label: 'Condition' },
      { type: 'branch', label: 'Branch' },
      { type: 'merge', label: 'Merge' },
    ],
  },
  {
    category: 'control',
    title: 'Control',
    items: [
      { type: 'start', label: 'Start' },
      { type: 'end', label: 'End' },
      { type: 'redirect', label: 'Redirect' },
      { type: 'retry', label: 'Retry' },
    ],
  },
];

const CATEGORY_ACCENT: Record<NodeCategory, string> = {
  control: '#111827',
  input: '#2563EB',
  identity: '#0369A1',
  consent: '#15803D',
  verification: '#D97706',
  logic: '#6B7280',
};

interface SwissNodeData extends Record<string, unknown> {
  label: string;
  nodeType: NodeType;
  category: NodeCategory;
  required?: boolean;
  hasError?: boolean;
  configSummary?: string;
}

function SwissWorkflowNode({ data, selected }: NodeProps<Node<SwissNodeData>>) {
  const accent = CATEGORY_ACCENT[data.category] || '#111827';
  const showTarget = data.nodeType !== 'start';
  const showSource = data.nodeType !== 'end' && data.nodeType !== 'redirect';

  return (
    <div
      className={`w-[200px] bg-white rounded-[6px] border px-3.5 py-2.5 transition-colors ${
        data.hasError
          ? 'border-[#DC2626]'
          : selected
          ? 'border-[#2563EB]'
          : 'border-[#E5E7EB]'
      }`}
    >
      {showTarget && (
        <Handle
          type="target"
          position={Position.Left}
          style={{ width: 8, height: 8, background: '#111827', border: '1.5px solid #fff' }}
        />
      )}
      <div className="flex items-center justify-between gap-2 text-[10px] font-medium uppercase tracking-wide">
        <span style={{ color: accent }}>{data.category}</span>
        {data.required && <span className="text-[#6B7280]">Required</span>}
      </div>
      <p className="mt-1 text-[13px] font-semibold text-[#111827] truncate">{data.label}</p>
      <p className="mt-0.5 text-[11px] font-mono text-[#6B7280] truncate">{data.nodeType}</p>
      {showSource && (
        <Handle
          type="source"
          position={Position.Right}
          style={{ width: 8, height: 8, background: '#2563EB', border: '1.5px solid #fff' }}
        />
      )}
    </div>
  );
}

const nodeTypes = { swissNode: SwissWorkflowNode };

function toFlowElements(def: FlowDefinition, errorIds: Set<string>): { nodes: Node<SwissNodeData>[]; edges: Edge[] } {
  const nodes: Node<SwissNodeData>[] = def.nodes.map((n) => ({
    id: n.id,
    type: 'swissNode',
    position: n.position,
    data: {
      label: n.label,
      nodeType: n.type,
      category: n.category,
      required: Boolean(n.validation?.required),
      hasError: errorIds.has(n.id),
      raw: n,
    },
  }));
  const edges: Edge[] = def.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: e.label || (e.condition ? e.condition : undefined),
    labelStyle: { fontSize: 10, fill: '#111827', fontFamily: 'JetBrains Mono, monospace' },
    labelBgStyle: { fill: '#FFFFFF', stroke: '#E5E7EB' },
    data: { condition: e.condition || '' },
  }));
  return { nodes, edges };
}

function toFlowDefinition(nodes: Node<SwissNodeData>[], edges: Edge[]): FlowDefinition {
  return {
    nodes: nodes.map((n) => {
      const existing = (n.data.raw as FlowNode) || {};
      return {
        id: n.id,
        type: n.data.nodeType,
        label: n.data.label,
        category: n.data.category,
        configuration: existing.configuration || {},
        validation: { ...(existing.validation || {}), required: Boolean(n.data.required) },
        position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      };
    }),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: typeof e.label === 'string' ? e.label : undefined,
      condition: (e.data?.condition as string) || null,
    })),
  };
}

export function FlowBuilderPage() {
  const { projectId, flowId } = useParams();
  const { notify } = useAppStore();

  const [flow, setFlow] = useState<FlowItem | null>(null);
  const [flowName, setFlowName] = useState('');
  const [versions, setVersions] = useState<FlowVersion[]>([]);
  const [validation, setValidation] = useState<WorkflowValidationResult | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<SwissNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const [history, setHistory] = useState<FlowDefinition[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const skipHistoryRef = useRef(false);

  const pushHistory = useCallback(
    (def: FlowDefinition) => {
      if (skipHistoryRef.current) {
        skipHistoryRef.current = false;
        return;
      }
      setHistory((prev) => {
        const next = prev.slice(0, historyIdx + 1);
        next.push(JSON.parse(JSON.stringify(def)));
        return next.slice(-25);
      });
      setHistoryIdx((idx) => Math.min(24, idx + 1));
    },
    [historyIdx],
  );

  useEffect(() => {
    if (!flowId) return;
    apiRequest<FlowItem>(`/flows/${flowId}`)
      .then((res) => {
        setFlow(res);
        setFlowName(res.name);
        setVersions(res.versions || []);
        setValidation(res.validation || null);
        const errorSet = new Set<string>(res.validation?.cycleNodes || []);
        const elements = toFlowElements(res.draft_definition, errorSet);
        setNodes(elements.nodes);
        setEdges(elements.edges);
        setHistory([JSON.parse(JSON.stringify(res.draft_definition))]);
        setHistoryIdx(0);
      })
      .catch((err) => notify(err.message, 'danger'));
  }, [flowId]);

  const currentDefinition = useMemo(() => toFlowDefinition(nodes, edges), [nodes, edges]);
  const selectedNode = useMemo(() => nodes.find((n) => n.id === selectedNodeId) || null, [nodes, selectedNodeId]);
  const selectedEdge = useMemo(() => edges.find((e) => e.id === selectedEdgeId) || null, [edges, selectedEdgeId]);

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) => {
        const next = addEdge(
          {
            ...connection,
            id: `e_${Date.now()}`,
            data: { condition: '' },
          },
          eds,
        );
        pushHistory(toFlowDefinition(nodes, next));
        return next;
      });
    },
    [nodes, pushHistory, setEdges],
  );

  function handleAddNode(type: NodeType, category: NodeCategory, label: string) {
    const id = `n_${type}_${Math.random().toString(36).slice(2, 6)}`;
    const newNode: Node<SwissNodeData> = {
      id,
      type: 'swissNode',
      position: { x: 240 + (nodes.length % 4) * 230, y: 120 + Math.floor(nodes.length / 4) * 140 },
      data: {
        label,
        nodeType: type,
        category,
        required: category === 'input' || category === 'consent',
        raw: {
          id,
          type,
          label,
          category,
          configuration:
            category === 'input'
              ? { fieldKey: `${type}_value`, placeholder: `Enter ${label.toLowerCase()}` }
              : category === 'consent'
              ? { fieldKey: `${type}_accepted`, checkboxLabel: `I agree to ${label.toLowerCase()}.` }
              : category === 'verification'
              ? { provider: 'MockVerificationProvider' }
              : {},
          validation: { required: category === 'input' || category === 'consent' },
          position: { x: 240, y: 120 },
        },
      },
    };
    const nextNodes = [...nodes, newNode];
    setNodes(nextNodes);
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
    pushHistory(toFlowDefinition(nextNodes, edges));
  }

  function updateSelectedNode(patch: { label?: string; required?: boolean; config?: Record<string, unknown> }) {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((n) => {
        if (n.id !== selectedNodeId) return n;
        const raw = (n.data.raw as FlowNode) || {};
        return {
          ...n,
          data: {
            ...n.data,
            label: patch.label !== undefined ? patch.label : n.data.label,
            required: patch.required !== undefined ? patch.required : n.data.required,
            raw: {
              ...raw,
              label: patch.label !== undefined ? patch.label : raw.label,
              configuration: patch.config ? { ...(raw.configuration || {}), ...patch.config } : raw.configuration,
            },
          },
        };
      }),
    );
  }

  function deleteSelectedNode() {
    if (!selectedNodeId) return;
    const nextNodes = nodes.filter((n) => n.id !== selectedNodeId);
    const nextEdges = edges.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId);
    setNodes(nextNodes);
    setEdges(nextEdges);
    setSelectedNodeId(null);
    pushHistory(toFlowDefinition(nextNodes, nextEdges));
  }

  function updateSelectedEdge(patch: { label?: string; condition?: string }) {
    if (!selectedEdgeId) return;
    setEdges((eds) =>
      eds.map((e) => {
        if (e.id !== selectedEdgeId) return e;
        const nextCond = patch.condition !== undefined ? patch.condition : String(e.data?.condition || '');
        const nextLabel = patch.label !== undefined ? patch.label : typeof e.label === 'string' ? e.label : '';
        return {
          ...e,
          label: nextLabel || nextCond || undefined,
          data: { ...e.data, condition: nextCond },
        };
      }),
    );
  }

  function deleteSelectedEdge() {
    if (!selectedEdgeId) return;
    const nextEdges = edges.filter((e) => e.id !== selectedEdgeId);
    setEdges(nextEdges);
    setSelectedEdgeId(null);
    pushHistory(toFlowDefinition(nodes, nextEdges));
  }

  function handleUndo() {
    if (historyIdx <= 0) return;
    const prevIdx = historyIdx - 1;
    const def = history[prevIdx];
    skipHistoryRef.current = true;
    const elements = toFlowElements(def, new Set());
    setNodes(elements.nodes);
    setEdges(elements.edges);
    setHistoryIdx(prevIdx);
  }

  function handleRedo() {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    const def = history[nextIdx];
    skipHistoryRef.current = true;
    const elements = toFlowElements(def, new Set());
    setNodes(elements.nodes);
    setEdges(elements.edges);
    setHistoryIdx(nextIdx);
  }

  async function handleSave() {
    if (!flowId) return;
    setSaving(true);
    try {
      const res = await apiRequest<FlowItem>(`/flows/${flowId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: flowName, draft_definition: currentDefinition }),
      });
      setFlow(res);
      setValidation(res.validation || null);
      notify('Draft saved.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  }

  async function handleValidate() {
    if (!flowId) return;
    try {
      const res = await apiRequest<WorkflowValidationResult>(`/flows/${flowId}/validate`, {
        method: 'POST',
        body: JSON.stringify({ definition: currentDefinition }),
      });
      setValidation(res);
      const errSet = new Set<string>([
        ...res.cycleNodes,
        ...res.errors.map((e) => e.nodeId || '').filter(Boolean),
      ]);
      setNodes((nds) => nds.map((n) => ({ ...n, data: { ...n.data, hasError: errSet.has(n.id) } })));
      notify(
        res.valid ? 'Workflow passed DAG validation.' : `Validation found ${res.errors.length} error(s).`,
        res.valid ? 'success' : 'danger',
      );
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  async function handlePublish() {
    if (!flowId) return;
    setPublishing(true);
    try {
      await apiRequest(`/flows/${flowId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: flowName, draft_definition: currentDefinition }),
      });
      const res = await apiRequest<{ flow: FlowItem; version: FlowVersion; validation: WorkflowValidationResult }>(
        `/flows/${flowId}/publish`,
        { method: 'POST' },
      );
      setFlow(res.flow);
      setValidation(res.validation);
      setVersions((prev) => [res.version, ...prev.map((v) => ({ ...v, status: 'archived' as const }))]);
      notify(`Published immutable version v${res.version.version_number}.`, 'success');
    } catch (err: any) {
      notify(err.message || 'Publish failed — check validation errors.', 'danger');
      if (err.details) setValidation(err.details as WorkflowValidationResult);
    } finally {
      setPublishing(false);
    }
  }

  async function handleRollback(versionId: string) {
    if (!flowId) return;
    try {
      const res = await apiRequest<{ flow: FlowItem; active_version: FlowVersion }>(
        `/flows/${flowId}/rollback`,
        { method: 'POST', body: JSON.stringify({ version_id: versionId }) },
      );
      setFlow(res.flow);
      const elements = toFlowElements(res.flow.draft_definition, new Set());
      setNodes(elements.nodes);
      setEdges(elements.edges);
      setVersions((prev) =>
        prev.map((v) => ({ ...v, status: v.id === versionId ? 'published' : 'archived' })),
      );
      setVersionsOpen(false);
      notify(`Rolled back to version v${res.active_version.version_number}.`, 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  const rawSelected = (selectedNode?.data.raw as FlowNode) || null;

  return (
    <div className="flex flex-col h-[calc(100vh-112px)] min-h-[600px] border border-[#E5E7EB] rounded-[6px] overflow-hidden bg-white">
      {/* Top Toolbar */}
      <div className="h-14 px-4 border-b border-[#E5E7EB] flex items-center justify-between gap-3 bg-[#F7F8FA] shrink-0 overflow-x-auto">
        <div className="flex items-center gap-3 min-w-0">
          <Link to={`/projects/${projectId}/flows`} className="text-[12px] text-[#6B7280] hover:text-[#111827] whitespace-nowrap">
            Flows
          </Link>
          <span className="text-[#E5E7EB]">/</span>
          <input
            value={flowName}
            onChange={(e) => setFlowName(e.target.value)}
            className="h-8 px-2 text-[13px] font-semibold bg-white border border-[#E5E7EB] rounded-[4px] w-[190px] focus:outline-none focus:border-[#2563EB]"
          />
          {flow && <StatusText status={flow.status} />}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button size="sm" onClick={handleUndo} disabled={historyIdx <= 0}>Undo</Button>
          <Button size="sm" onClick={handleRedo} disabled={historyIdx >= history.length - 1}>Redo</Button>
          <Button size="sm" onClick={() => setVersionsOpen(true)}>Versions ({versions.length})</Button>
          <Button size="sm" onClick={handleValidate}>Validate</Button>
          <Button size="sm" onClick={() => setPreviewOpen(true)}>Preview</Button>
          <Button size="sm" onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save'}</Button>
          <AccentButton onClick={handlePublish} disabled={publishing} className="h-8 px-3 text-[12px]">
            {publishing ? 'Publishing...' : 'Publish'}
          </AccentButton>
        </div>
      </div>

      {/* Main 3-Pane Studio */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Panel: Node Library */}
        <div className="w-[210px] shrink-0 border-r border-[#E5E7EB] overflow-y-auto bg-white p-3 space-y-4 hidden md:block">
          <p className="text-[11px] font-semibold text-[#6B7280] px-1">Node Library</p>
          {NODE_LIBRARY.map((group) => (
            <div key={group.category} className="space-y-1">
              <p className="text-[11px] font-medium px-1" style={{ color: CATEGORY_ACCENT[group.category] }}>
                {group.title}
              </p>
              {group.items.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => handleAddNode(item.type, group.category, item.label)}
                  className="w-full text-left h-8 px-2.5 text-[12px] text-[#111827] border border-[#E5E7EB] rounded-[4px] bg-white hover:bg-[#F7F8FA] hover:border-[#2563EB] cursor-pointer truncate transition-colors"
                >
                  + {item.label}
                </button>
              ))}
            </div>
          ))}
        </div>

        {/* Center Canvas */}
        <div className="flex-1 min-w-0 relative bg-[#FFFFFF]">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            onNodeClick={(_, n) => {
              setSelectedNodeId(n.id);
              setSelectedEdgeId(null);
            }}
            onEdgeClick={(_, e) => {
              setSelectedEdgeId(e.id);
              setSelectedNodeId(null);
            }}
            onPaneClick={() => {
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
            }}
            fitView
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#E5E7EB" />
            <Controls />
          </ReactFlow>
        </div>

        {/* Right Panel: Inspector */}
        <div className="w-[260px] shrink-0 border-l border-[#E5E7EB] bg-white overflow-y-auto p-4 space-y-4">
          <p className="text-[12px] font-semibold text-[#111827]">Inspector</p>

          {selectedNode && rawSelected ? (
            <div className="space-y-4">
              <div className="text-[11px] font-mono text-[#6B7280] pb-2 border-b border-[#E5E7EB]">
                {selectedNode.id} · {selectedNode.data.nodeType}
              </div>
              <Field label="Label">
                <Input
                  value={selectedNode.data.label}
                  onChange={(e) => updateSelectedNode({ label: e.target.value })}
                  className="h-9"
                />
              </Field>
              {['input', 'identity', 'consent'].includes(selectedNode.data.category) && (
                <Field label="Field key">
                  <Input
                    value={String(rawSelected.configuration?.fieldKey || '')}
                    onChange={(e) => updateSelectedNode({ config: { fieldKey: e.target.value } })}
                    className="h-9 font-mono text-[12px]"
                  />
                </Field>
              )}
              {selectedNode.data.category === 'input' && (
                <Field label="Placeholder">
                  <Input
                    value={String(rawSelected.configuration?.placeholder || '')}
                    onChange={(e) => updateSelectedNode({ config: { placeholder: e.target.value } })}
                    className="h-9"
                  />
                </Field>
              )}
              {selectedNode.data.category === 'consent' && (
                <Field label="Checkbox label">
                  <Input
                    value={String(rawSelected.configuration?.checkboxLabel || '')}
                    onChange={(e) => updateSelectedNode({ config: { checkboxLabel: e.target.value } })}
                    className="h-9"
                  />
                </Field>
              )}
              {selectedNode.data.category === 'verification' && (
                <Field label="Verification provider">
                  <Input
                    value={String(rawSelected.configuration?.provider || 'MockVerificationProvider')}
                    onChange={(e) => updateSelectedNode({ config: { provider: e.target.value } })}
                    className="h-9 font-mono text-[12px]"
                  />
                </Field>
              )}
              {selectedNode.data.category !== 'control' && (
                <label className="flex items-center gap-2 text-[12px] text-[#111827] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedNode.data.required)}
                    onChange={(e) => updateSelectedNode({ required: e.target.checked })}
                  />
                  Required step
                </label>
              )}
              <Button variant="danger" size="sm" onClick={deleteSelectedNode} className="w-full">
                Delete node
              </Button>
            </div>
          ) : selectedEdge ? (
            <div className="space-y-4">
              <div className="text-[11px] font-mono text-[#6B7280] pb-2 border-b border-[#E5E7EB]">
                Edge: {selectedEdge.source} → {selectedEdge.target}
              </div>
              <Field label="Edge label">
                <Input
                  value={typeof selectedEdge.label === 'string' ? selectedEdge.label : ''}
                  onChange={(e) => updateSelectedEdge({ label: e.target.value })}
                  className="h-9"
                />
              </Field>
              <Field label="Condition expression" hint='Example: verification_status == "passed"'>
                <Input
                  value={String(selectedEdge.data?.condition || '')}
                  onChange={(e) => updateSelectedEdge({ condition: e.target.value })}
                  className="h-9 font-mono text-[12px]"
                  placeholder='field == "value"'
                />
              </Field>
              <Button variant="danger" size="sm" onClick={deleteSelectedEdge} className="w-full">
                Delete edge
              </Button>
            </div>
          ) : (
            <p className="text-[12px] text-[#6B7280] leading-relaxed">
              Select a node or edge to edit its configuration, validation rules, or conditional routing expression.
            </p>
          )}
        </div>
      </div>

      {/* Bottom Validation Bar */}
      <div className="border-t border-[#E5E7EB] bg-[#F7F8FA] px-4 py-2.5 shrink-0 flex flex-wrap items-center justify-between gap-3 text-[12px]">
        <div className="flex items-center gap-4 flex-wrap">
          <span className={`font-medium ${validation?.valid !== false ? 'text-[#15803D]' : 'text-[#DC2626]'}`}>
            {validation?.valid !== false ? 'Valid DAG' : `${validation?.errors.length || 0} validation error(s)`}
          </span>
          <span className="text-[#6B7280] tabular-nums">
            {nodes.length} nodes · {edges.length} edges
          </span>
          {validation?.errors?.[0] && (
            <span className="text-[#DC2626]">{validation.errors[0].message}</span>
          )}
          {!validation?.errors?.length && validation?.warnings?.[0] && (
            <span className="text-[#D97706]">{validation.warnings[0].message}</span>
          )}
        </div>
        {validation?.topologicalOrder?.length ? (
          <span className="font-mono text-[11px] text-[#6B7280] truncate max-w-[420px]">
            Order: {validation.topologicalOrder.join(' → ')}
          </span>
        ) : null}
      </div>

      {/* Live Preview Modal */}
      <Modal open={previewOpen} title="Workflow preview" onClose={() => setPreviewOpen(false)} widthClass="max-w-2xl">
        <div className="py-2 bg-[#F7F8FA] rounded-[6px] p-6">
          <EmbedKit previewDefinition={currentDefinition} environment="sandbox" />
        </div>
      </Modal>

      {/* Immutable Version History Modal */}
      <Modal open={versionsOpen} title="Version history" onClose={() => setVersionsOpen(false)}>
        {versions.length === 0 ? (
          <p className="text-[13px] text-[#6B7280]">No published versions yet. Publish to create v1.</p>
        ) : (
          <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-[6px]">
            {versions.map((v) => (
              <div key={v.id} className="p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold font-mono text-[#111827]">
                    v{v.version_number} <span className="ml-2 font-sans font-normal"><StatusText status={v.status} /></span>
                  </p>
                  <p className="text-[11px] text-[#6B7280] mt-0.5">
                    Published by {v.published_by} · {formatRelativeDate(v.published_at)}
                  </p>
                </div>
                {v.status !== 'published' && (
                  <Button size="sm" onClick={() => handleRollback(v.id)}>
                    Rollback
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
