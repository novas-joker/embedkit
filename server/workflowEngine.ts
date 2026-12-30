import type { FlowDefinition, FlowEdge, FlowNode, NodeType, SessionStatus } from './types';

export const ALLOWED_NODE_TYPES = new Set<NodeType>([
  'start',
  'end',
  'redirect',
  'retry',
  'text_input',
  'email_input',
  'phone_input',
  'date_input',
  'address_input',
  'document_upload',
  'document_capture',
  'selfie_capture',
  'liveness_verification',
  'terms_acceptance',
  'privacy_consent',
  'declaration',
  'document_ocr',
  'document_verification',
  'identity_verification',
  'manual_review',
  'condition',
  'branch',
  'merge',
]);

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  topologicalOrder: string[];
  hasCycle: boolean;
  cycleNodes: string[];
  unreachableNodes: string[];
  stats: {
    nodeCount: number;
    edgeCount: number;
    startNodes: number;
    endNodes: number;
    branchNodes: number;
  };
}

/**
 * Validates a workflow graph using:
 * 1. Schema & unique ID validation
 * 2. DFS 3-color cycle detection — O(V + E)
 * 3. Kahn's topological sorting — O(V + E)
 * 4. BFS reachability from Start node — O(V + E)
 */
export function validateWorkflowDefinition(definition: FlowDefinition): WorkflowValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const nodes = Array.isArray(definition?.nodes) ? definition.nodes : [];
  const edges = Array.isArray(definition?.edges) ? definition.edges : [];

  const nodeMap = new Map<string, FlowNode>();
  const duplicateIds = new Set<string>();

  for (const node of nodes) {
    if (!node.id || typeof node.id !== 'string') {
      errors.push({ severity: 'error', code: 'INVALID_NODE_ID', message: 'Every node must have a non-empty string ID.' });
      continue;
    }
    if (nodeMap.has(node.id)) {
      duplicateIds.add(node.id);
      errors.push({
        severity: 'error',
        code: 'DUPLICATE_NODE_ID',
        nodeId: node.id,
        message: `Duplicate node ID "${node.id}". Every node must be unique.`,
      });
    } else {
      nodeMap.set(node.id, node);
    }

    if (!ALLOWED_NODE_TYPES.has(node.type)) {
      errors.push({
        severity: 'error',
        code: 'UNKNOWN_NODE_TYPE',
        nodeId: node.id,
        message: `Node "${node.label || node.id}" has unsupported type "${node.type}".`,
      });
    }

    if (!node.label || !node.label.trim()) {
      warnings.push({
        severity: 'warning',
        code: 'EMPTY_LABEL',
        nodeId: node.id,
        message: `Node "${node.id}" has an empty label.`,
      });
    }
  }

  const startNodes = nodes.filter((n) => n.type === 'start');
  const endNodes = nodes.filter((n) => n.type === 'end' || n.type === 'redirect');
  const branchNodes = nodes.filter((n) => n.type === 'condition' || n.type === 'branch');

  if (startNodes.length === 0) {
    errors.push({
      severity: 'error',
      code: 'MISSING_START',
      message: 'Workflow must include exactly one Start node.',
    });
  } else if (startNodes.length > 1) {
    errors.push({
      severity: 'error',
      code: 'MULTIPLE_START',
      message: `Workflow has ${startNodes.length} Start nodes; only one is allowed.`,
    });
  }

  if (endNodes.length === 0) {
    errors.push({
      severity: 'error',
      code: 'MISSING_END',
      message: 'Workflow must include at least one End or Redirect node.',
    });
  }

  // Adjacency & edge validation
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  const edgeIds = new Set<string>();

  for (const node of nodeMap.values()) {
    adj.set(node.id, []);
    inDegree.set(node.id, 0);
  }

  for (const edge of edges) {
    if (!edge.id || edgeIds.has(edge.id)) {
      errors.push({
        severity: 'error',
        code: 'INVALID_EDGE_ID',
        edgeId: edge.id,
        message: `Invalid or duplicate edge ID "${edge.id}".`,
      });
    }
    edgeIds.add(edge.id);

    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) {
      errors.push({
        severity: 'error',
        code: 'DANGLING_EDGE',
        edgeId: edge.id,
        message: `Edge "${edge.id}" references a missing source ("${edge.source}") or target ("${edge.target}").`,
      });
      continue;
    }

    if (edge.source === edge.target) {
      errors.push({
        severity: 'error',
        code: 'SELF_LOOP',
        edgeId: edge.id,
        nodeId: edge.source,
        message: `Self-loop detected on node "${nodeMap.get(edge.source)?.label || edge.source}".`,
      });
    }

    adj.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) || 0) + 1);
  }

  // Validate condition expressions syntax
  for (const edge of edges) {
    if (edge.condition && edge.condition.trim() !== '') {
      const check = validateExpressionSyntax(edge.condition);
      if (!check.valid) {
        errors.push({
          severity: 'error',
          code: 'INVALID_CONDITION',
          edgeId: edge.id,
          message: `Invalid condition on edge "${edge.id}": ${check.error}`,
        });
      }
    }
  }

  // Validate branching nodes have outgoing edges
  for (const bn of branchNodes) {
    const outEdges = edges.filter((e) => e.source === bn.id);
    if (outEdges.length < 2) {
      warnings.push({
        severity: 'warning',
        code: 'SINGLE_BRANCH_PATH',
        nodeId: bn.id,
        message: `Branch/Condition node "${bn.label}" has ${outEdges.length} outgoing path(s). Consider adding conditional paths.`,
      });
    }
  }

  // DFS 3-color cycle detection: 0 = unvisited, 1 = visiting, 2 = visited
  const color = new Map<string, 0 | 1 | 2>();
  const cycleNodeSet = new Set<string>();
  let hasCycle = false;

  const dfs = (u: string, stack: string[]) => {
    color.set(u, 1);
    stack.push(u);
    for (const v of adj.get(u) || []) {
      const state = color.get(v) || 0;
      if (state === 1) {
        hasCycle = true;
        const idx = stack.indexOf(v);
        if (idx >= 0) {
          for (let i = idx; i < stack.length; i++) cycleNodeSet.add(stack[i]);
        }
        cycleNodeSet.add(v);
      } else if (state === 0) {
        dfs(v, stack);
      }
    }
    stack.pop();
    color.set(u, 2);
  };

  for (const nodeId of nodeMap.keys()) {
    if ((color.get(nodeId) || 0) === 0) {
      dfs(nodeId, []);
    }
  }

  if (hasCycle) {
    errors.push({
      severity: 'error',
      code: 'CYCLE_DETECTED',
      message: `Invalid cycle detected involving node(s): ${Array.from(cycleNodeSet)
        .map((id) => nodeMap.get(id)?.label || id)
        .join(' → ')}. Workflows must be acyclic (DAG).`,
    });
  }

  // Kahn's topological sort
  const queue: string[] = [];
  const tempIn = new Map(inDegree);
  for (const [id, deg] of tempIn.entries()) {
    if (deg === 0) queue.push(id);
  }
  const topologicalOrder: string[] = [];
  while (queue.length > 0) {
    const u = queue.shift()!;
    topologicalOrder.push(u);
    for (const v of adj.get(u) || []) {
      const nextDeg = (tempIn.get(v) || 0) - 1;
      tempIn.set(v, nextDeg);
      if (nextDeg === 0) queue.push(v);
    }
  }

  // BFS Reachability from Start node
  const unreachableNodes: string[] = [];
  if (startNodes.length === 1) {
    const visited = new Set<string>();
    const bfsQueue = [startNodes[0].id];
    visited.add(startNodes[0].id);
    while (bfsQueue.length > 0) {
      const u = bfsQueue.shift()!;
      for (const v of adj.get(u) || []) {
        if (!visited.has(v)) {
          visited.add(v);
          bfsQueue.push(v);
        }
      }
    }
    for (const node of nodeMap.values()) {
      if (!visited.has(node.id)) {
        unreachableNodes.push(node.id);
        warnings.push({
          severity: 'warning',
          code: 'UNREACHABLE_NODE',
          nodeId: node.id,
          message: `Node "${node.label}" is not reachable from the Start node.`,
        });
      }
    }
    // Check if any End node is reachable
    const reachableEnd = endNodes.some((e) => visited.has(e.id));
    if (endNodes.length > 0 && !reachableEnd) {
      errors.push({
        severity: 'error',
        code: 'UNREACHABLE_END',
        message: 'No End or Redirect node is reachable from the Start node.',
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    topologicalOrder: hasCycle ? [] : topologicalOrder,
    hasCycle,
    cycleNodes: Array.from(cycleNodeSet),
    unreachableNodes,
    stats: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      startNodes: startNodes.length,
      endNodes: endNodes.length,
      branchNodes: branchNodes.length,
    },
  };
}

/**
 * Safe allowlisted expression evaluator (no eval / no Function constructor).
 * Supports clauses joined by AND/OR (&& / ||) with operators:
 * ==, !=, >=, <=, >, <, contains
 * Example: `country == "US" && risk_score < 50` or `entity_type == "company"`
 */
const CLAUSE_RE = /^\s*([a-zA-Z_][a-zA-Z0-9_.]*)\s*(==|!=|>=|<=|>|<|contains)\s*("[^"]*"|'[^']*'|true|false|null|-?\d+(?:\.\d+)?)\s*$/;

export function validateExpressionSyntax(expression: string): { valid: boolean; error?: string } {
  if (!expression || expression.trim().length > 300) {
    return { valid: false, error: 'Expression must be between 1 and 300 characters.' };
  }
  const orParts = expression.split('||');
  for (const orPart of orParts) {
    const andParts = orPart.split('&&');
    for (const clause of andParts) {
      if (!CLAUSE_RE.test(clause)) {
        return {
          valid: false,
          error: `Unsupported clause "${clause.trim()}". Use field == "value", !=, >, <, >=, <=, or contains.`,
        };
      }
    }
  }
  return { valid: true };
}

function getPathValue(obj: Record<string, unknown>, dottedPath: string): unknown {
  const parts = dottedPath.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function parseLiteral(raw: string): unknown {
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1);
  }
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  return Number(raw);
}

export function evaluateCondition(expression: string | null | undefined, context: Record<string, unknown>): boolean {
  if (!expression || expression.trim() === '' || expression.trim().toLowerCase() === 'default') {
    return true;
  }
  const orParts = expression.split('||');
  for (const orPart of orParts) {
    const andParts = orPart.split('&&');
    let allTrue = true;
    for (const clause of andParts) {
      const match = clause.match(CLAUSE_RE);
      if (!match) {
        allTrue = false;
        break;
      }
      const [, field, op, rawLiteral] = match;
      const actual = getPathValue(context, field);
      const expected = parseLiteral(rawLiteral);
      let passed = false;
      switch (op) {
        case '==':
          passed = String(actual ?? '').toLowerCase() === String(expected ?? '').toLowerCase() || actual === expected;
          break;
        case '!=':
          passed = actual !== expected && String(actual ?? '').toLowerCase() !== String(expected ?? '').toLowerCase();
          break;
        case '>':
          passed = Number(actual) > Number(expected);
          break;
        case '<':
          passed = Number(actual) < Number(expected);
          break;
        case '>=':
          passed = Number(actual) >= Number(expected);
          break;
        case '<=':
          passed = Number(actual) <= Number(expected);
          break;
        case 'contains':
          passed = typeof actual === 'string' && typeof expected === 'string'
            ? actual.toLowerCase().includes(expected.toLowerCase())
            : false;
          break;
      }
      if (!passed) {
        allTrue = false;
        break;
      }
    }
    if (allTrue) return true;
  }
  return false;
}

/**
 * Resolves the next node from the current node given outgoing edges and session context.
 * Prefers matching conditional edges over unconditional fallback edges.
 */
export function resolveNextNode(
  definition: FlowDefinition,
  currentNodeId: string,
  context: Record<string, unknown>,
): { nextNode: FlowNode | null; matchedEdge: FlowEdge | null } {
  const outgoing = definition.edges.filter((e) => e.source === currentNodeId);
  if (outgoing.length === 0) return { nextNode: null, matchedEdge: null };

  const conditionalEdges = outgoing.filter(
    (e) => e.condition && e.condition.trim() !== '' && e.condition.trim().toLowerCase() !== 'default',
  );
  const fallbackEdges = outgoing.filter(
    (e) => !e.condition || e.condition.trim() === '' || e.condition.trim().toLowerCase() === 'default',
  );

  for (const edge of conditionalEdges) {
    if (evaluateCondition(edge.condition, context)) {
      const target = definition.nodes.find((n) => n.id === edge.target) || null;
      return { nextNode: target, matchedEdge: edge };
    }
  }

  if (fallbackEdges.length > 0) {
    const edge = fallbackEdges[0];
    const target = definition.nodes.find((n) => n.id === edge.target) || null;
    return { nextNode: target, matchedEdge: edge };
  }

  // Fallback to first outgoing edge if none matched
  const first = outgoing[0];
  return {
    nextNode: definition.nodes.find((n) => n.id === first.target) || null,
    matchedEdge: first,
  };
}

/**
 * Strict session state transition machine
 */
const VALID_SESSION_TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  created: ['in_progress', 'expired', 'abandoned'],
  in_progress: ['in_progress', 'completed', 'failed', 'manual_review', 'expired', 'abandoned'],
  manual_review: ['completed', 'failed', 'in_progress'],
  completed: [],
  failed: ['in_progress'],
  expired: [],
  abandoned: ['in_progress'],
};

export function canTransitionSession(from: SessionStatus, to: SessionStatus): boolean {
  return VALID_SESSION_TRANSITIONS[from]?.includes(to) ?? false;
}

export function getStartNode(definition: FlowDefinition): FlowNode | null {
  return definition.nodes.find((n) => n.type === 'start') || definition.nodes[0] || null;
}
