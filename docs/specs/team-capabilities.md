# Spec: Team core and capability-gated modules (P0 slice)

- `Member`: human or agent. Every agent has a named accountable human and status (active / paused).
- `Capability`: `research.read`, `content.draft`, `media.generate`, held per member per client.
- **A module is available for a client only if at least one active member holds its capability for that client.** No holder -> empty state ("Add a content agent to enable drafting"); manual editing still works.
- P0 members: Dorgham (human, approvals) and one configured text agent. A media agent slot exists but is off; generation stays disabled.
- Checks are server-side, per client, on every command; UI visibility derives from the same data.
- Not in P0: hierarchy drag-and-drop, Role Library, capacity forecasting, managers and contributors (all P3).
- Guardrail: capabilities must not grow into a permission matrix. Three capabilities, one rule.
