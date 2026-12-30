# Workflow Engine

`server/workflowEngine.ts` implements validation and execution for versioned JSON DAGs.

## Algorithms & Complexity

| Algorithm | Purpose | Time Complexity |
| --- | --- | --- |
| DFS 3-Color Coloring | Detects invalid cycles before publishing | O(V + E) |
| Kahn's Topological Sort | Produces deterministic execution dependency order | O(V + E) |
| BFS Reachability | Flags unreachable nodes and ensures an End node is reachable | O(V + E) |
| Allowlisted Expression Tree | Evaluates edge conditions (`==`, `!=`, `>`, `<`, `>=`, `<=`, `contains`, `&&`, `||`) without `eval` | O(L) |
| Session State Machine | Enforces valid transitions between `created`, `in_progress`, `manual_review`, `completed`, `failed`, `expired`, `abandoned` | O(1) |

## Immutability

Publishing creates an immutable snapshot in `flow_versions` with a SHA-256 checksum. Runtime SDK sessions always bind to a published `flow_version_id` and never execute unpublished drafts.
