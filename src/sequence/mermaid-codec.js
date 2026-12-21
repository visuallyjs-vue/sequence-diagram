import {
    ACTIVATION_WIDTH,
    DEFAULT_LIFELINE_HEIGHT,
    EDGE_ASYNC,
    EDGE_CREATE,
    EDGE_REPLY,
    EDGE_SYNC,
    HEADER_HEIGHT,
    LANE_SPACING,
    LANE_START_X,
    LANE_START_Y,
    LANE_WIDTH,
    MESSAGE_MIN_Y,
    MESSAGE_STEP_Y,
    MIN_LIFELINE_HEIGHT,
    SELF_LOOP_GAP,
    TYPE_ACTIVATION,
    TYPE_FRAGMENT,
    TYPE_NOTE,
    TYPE_PARTICIPANT
} from "./constants.js";

function sanitizeMermaidId(rawId, usedIds) {
    let base = String(rawId || "p")
        .replace(/[^A-Za-z0-9_]/g, "_")
        .replace(/^(\d)/, "p_$1");
    if (!base) base = "p";
    let candidate = base;
    let suffix = 2;
    while (usedIds.has(candidate)) {
        candidate = `${base}_${suffix++}`;
    }
    usedIds.add(candidate);
    return candidate;
}

function escapeMermaidText(text) {
    return String(text ?? "")
        .replace(/;/g, "#59;")
        .replace(/\r?\n/g, "<br/>")
        .trim();
}

function unescapeMermaidText(text) {
    return String(text ?? "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/#59;/g, ";")
        .trim();
}

function stripSequencePrefix(label) {
    return String(label ?? "").replace(/^\d+\.\s+/, "");
}

function getParticipantCenterX(p) {
    return (p.x ?? 0) + (p.width ?? LANE_WIDTH) / 2;
}

function findCoveredParticipants(participants, left, right) {
    const overlapping = participants.filter((p) => {
        const cx = getParticipantCenterX(p);
        return cx >= left - 20 && cx <= right + 20;
    });
    if (overlapping.length > 0) {
        return overlapping;
    }
    // Fall back to nearest participant by horizontal center
    const mid = (left + right) / 2;
    let nearest = participants[0];
    let bestDist = Infinity;
    for (const p of participants) {
        const dist = Math.abs(getParticipantCenterX(p) - mid);
        if (dist < bestDist) {
            bestDist = dist;
            nearest = p;
        }
    }
    return nearest ? [nearest] : [];
}

/**
 * Exports a VisuallyJS sequence diagram JSON snapshot (`model.exportData()`)
 * to Mermaid `sequenceDiagram` syntax.
 */
export function exportMermaid(json, { autoNumber = true } = {}) {
    const groups = Array.isArray(json?.groups) ? json.groups : [];
    const nodes = Array.isArray(json?.nodes) ? json.nodes : [];
    const edges = Array.isArray(json?.edges) ? json.edges : [];

    const participants = groups
        .filter((g) => g.type === TYPE_PARTICIPANT)
        .sort((a, b) => (a.x ?? 0) - (b.x ?? 0) || (a.order ?? 0) - (b.order ?? 0));

    const usedIds = new Set();
    const idMap = new Map();
    const participantById = new Map();
    participants.forEach((p) => {
        const mid = sanitizeMermaidId(p.id, usedIds);
        idMap.set(p.id, mid);
        participantById.set(p.id, p);
    });

    const formatDecl = (p, prefix = "") => {
        const mid = idMap.get(p.id);
        const keyword = p.stereotype === "actor" ? "actor" : "participant";
        const name = escapeMermaidText(p.name || p.id);
        const alias = name && name !== mid ? ` as ${name}` : "";
        return `${prefix}${keyword} ${mid}${alias}`;
    };

    // Build flat timeline events
    // Priority at equal Y: activate (0) -> create+edge (1) -> note (2) -> deactivate (3) -> destroy (4)
    const events = [];

    const getEdgeType = (edge) => edge.type || edge.data?.type || EDGE_SYNC;

    // Identify create edges (first create edge per target participant)
    const createEdgeByTarget = new Map();
    const sortedEdges = [...edges].sort((a, b) => (a.data?.y ?? MESSAGE_MIN_Y) - (b.data?.y ?? MESSAGE_MIN_Y));
    for (const edge of sortedEdges) {
        if (getEdgeType(edge) === EDGE_CREATE && edge.target && participantById.has(edge.target) && !createEdgeByTarget.has(edge.target)) {
            createEdgeByTarget.set(edge.target, edge);
        }
    }

    // Identify last edge involving each destroyed participant so `destroy <id>` is
    // emitted immediately before that message (required by Mermaid SEQUENCE_DESTROY_MESSAGE).
    // Keyed by edge object reference because `model.exportData()` does not emit a top-level `edge.id`.
    const destroyBeforeEdge = new Map(); // edgeRef -> Array<participantId>
    const destroyEdgeYByParticipant = new Map(); // participantId -> number
    for (const p of participants) {
        if (typeof p.destroyedAtY !== "number") continue;
        let lastEdge = null;
        for (const edge of sortedEdges) {
            if (edge.source === p.id || edge.target === p.id) {
                if ((edge.data?.y ?? MESSAGE_MIN_Y) <= p.destroyedAtY + 20 || lastEdge == null) {
                    lastEdge = edge;
                }
            }
        }
        if (lastEdge) {
            if (!destroyBeforeEdge.has(lastEdge)) {
                destroyBeforeEdge.set(lastEdge, []);
            }
            destroyBeforeEdge.get(lastEdge).push(p.id);
            destroyEdgeYByParticipant.set(p.id, lastEdge.data?.y ?? MESSAGE_MIN_Y);
        }
    }

    // Add edges
    for (const edge of sortedEdges) {
        if (!idMap.has(edge.source) || !idMap.has(edge.target)) continue;
        const y = edge.data?.y ?? MESSAGE_MIN_Y;
        const label = escapeMermaidText(stripSequencePrefix(edge.data?.label || ""));
        events.push({
            kind: "edge",
            y,
            priority: 1,
            edge,
            edgeType: getEdgeType(edge),
            sourceId: edge.source,
            targetId: edge.target,
            label,
            destroyTargets: destroyBeforeEdge.get(edge) || [],
            refs: [edge.source, edge.target]
        });
    }

    // Add activations
    for (const node of nodes) {
        if (node.type !== TYPE_ACTIVATION || !node.group || !participantById.has(node.group)) continue;
        const parent = participantById.get(node.group);
        const groupY = parent.y ?? 0;
        const topY = groupY + (node.y ?? 0);
        let bottomY = topY + (node.height ?? 60);
        if (destroyEdgeYByParticipant.has(node.group)) {
            bottomY = Math.min(bottomY, destroyEdgeYByParticipant.get(node.group));
        } else if (typeof parent.destroyedAtY === "number") {
            bottomY = Math.min(bottomY, parent.destroyedAtY - 1);
        }
        events.push({
            kind: "activate",
            y: topY,
            priority: 0,
            participantId: node.group,
            refs: [node.group]
        });
        events.push({
            kind: "deactivate",
            y: Math.max(topY + 1, bottomY),
            priority: 3,
            participantId: node.group,
            refs: [node.group]
        });
    }

    // Add notes
    for (const node of nodes) {
        if (node.type !== TYPE_NOTE || participants.length === 0) continue;
        const left = node.x ?? 0;
        const width = node.width ?? 160;
        const right = left + width;
        const y = node.y ?? MESSAGE_MIN_Y;
        const covered = findCoveredParticipants(participants, left, right);
        if (covered.length === 0) continue;

        let placement;
        let refs;
        if (covered.length >= 2) {
            const first = covered[0];
            const last = covered[covered.length - 1];
            placement = `Note over ${idMap.get(first.id)},${idMap.get(last.id)}`;
            refs = [first.id, last.id];
        } else {
            const p = covered[0];
            const cx = getParticipantCenterX(p);
            const mid = left + width / 2;
            if (mid > cx + LANE_WIDTH * 0.45) {
                placement = `Note right of ${idMap.get(p.id)}`;
            } else if (mid < cx - LANE_WIDTH * 0.45) {
                placement = `Note left of ${idMap.get(p.id)}`;
            } else {
                placement = `Note over ${idMap.get(p.id)}`;
            }
            refs = [p.id];
        }

        events.push({
            kind: "note",
            y,
            priority: 2,
            placement,
            text: escapeMermaidText(node.text || "Note"),
            refs
        });
    }

    // Add `ref` fragments as notes (Mermaid has no native `ref` block keyword)
    const blockFragments = [];
    for (const node of nodes) {
        if (node.type !== TYPE_FRAGMENT) continue;
        const op = (node.operator || "opt").toLowerCase();
        const y = node.y ?? MESSAGE_MIN_Y;
        const height = node.height ?? 140;
        const compartments = Array.isArray(node.compartments) && node.compartments.length > 0
            ? node.compartments
            : [{ guard: "" }];

        if (op === "ref") {
            const covered = findCoveredParticipants(participants, node.x ?? 0, (node.x ?? 0) + (node.width ?? 280));
            if (covered.length > 0) {
                const span = covered.length >= 2
                    ? `${idMap.get(covered[0].id)},${idMap.get(covered[covered.length - 1].id)}`
                    : idMap.get(covered[0].id);
                const guard = escapeMermaidText(compartments[0]?.guard || "ref");
                events.push({
                    kind: "note",
                    y,
                    priority: 2,
                    placement: `Note over ${span}`,
                    text: `ref ${guard}`,
                    refs: covered.map((p) => p.id)
                });
            }
            continue;
        }

        const dividerYs = compartments.slice(0, -1).map((c, idx) => {
            const ratio = typeof c.dividerRatio === "number" ? c.dividerRatio : (idx + 1) / compartments.length;
            return y + height * ratio;
        });

        blockFragments.push({
            id: node.id,
            operator: op,
            parentFragmentId: node.parentFragmentId || null,
            topY: y,
            bottomY: y + height,
            compartments: compartments.map((c, idx) => ({
                guard: escapeMermaidText(c.guard || ""),
                topY: idx === 0 ? y : dividerYs[idx - 1],
                bottomY: idx < dividerYs.length ? dividerYs[idx] : y + height,
                children: [],
                events: []
            }))
        });
    }

    // Determine which participants can safely use inline `create participant`
    // (only if no earlier event references that participant before its EDGE_CREATE).
    const earliestRefY = new Map();
    for (const ev of events) {
        for (const pid of ev.refs || []) {
            if (!earliestRefY.has(pid) || ev.y < earliestRefY.get(pid)) {
                earliestRefY.set(pid, ev.y);
            }
        }
    }

    const inlineCreateTargets = new Set();
    for (const [targetId, createEdge] of createEdgeByTarget.entries()) {
        const createY = createEdge.data?.y ?? MESSAGE_MIN_Y;
        const firstRef = earliestRefY.get(targetId);
        if (firstRef == null || firstRef >= createY) {
            inlineCreateTargets.add(targetId);
        }
    }

    // Build nested fragment interval tree (outermost first)
    blockFragments.sort((a, b) => a.topY - b.topY || (b.bottomY - b.topY) - (a.bottomY - a.topY));
    const rootFragments = [];

    const findContainingCompartment = (list, frag) => {
        for (const candidate of list) {
            if (frag.topY >= candidate.topY && frag.topY < candidate.bottomY) {
                for (const comp of candidate.compartments) {
                    if (frag.topY >= comp.topY && frag.topY < comp.bottomY) {
                        const deeper = findContainingCompartment(comp.children, frag);
                        return deeper || comp;
                    }
                }
            }
        }
        return null;
    };

    for (const frag of blockFragments) {
        const parentComp = findContainingCompartment(rootFragments, frag);
        if (parentComp) {
            // Clamp partial overlaps so Mermaid blocks are always strictly nested
            if (frag.bottomY > parentComp.bottomY) {
                frag.bottomY = parentComp.bottomY;
                frag.compartments.forEach((c) => {
                    c.topY = Math.min(c.topY, frag.bottomY);
                    c.bottomY = Math.min(c.bottomY, frag.bottomY);
                });
            }
            parentComp.children.push(frag);
        } else {
            // If a root fragment partially overlaps the previous root fragment, clamp previous end
            const prev = rootFragments[rootFragments.length - 1];
            if (prev && frag.topY < prev.bottomY) {
                prev.bottomY = frag.topY;
                prev.compartments.forEach((c) => {
                    c.topY = Math.min(c.topY, prev.bottomY);
                    c.bottomY = Math.min(c.bottomY, prev.bottomY);
                });
            }
            rootFragments.push(frag);
        }
    }

    // Assign each timeline event to the deepest enclosing compartment (or root)
    events.sort((a, b) => a.y - b.y || a.priority - b.priority);
    const rootEvents = [];

    const findEventCompartment = (list, y) => {
        for (const frag of list) {
            if (y >= frag.topY && y <= frag.bottomY) {
                for (const comp of frag.compartments) {
                    if (y >= comp.topY && y <= comp.bottomY) {
                        return findEventCompartment(comp.children, y) || comp;
                    }
                }
            }
        }
        return null;
    };

    for (const ev of events) {
        const comp = findEventCompartment(rootFragments, ev.y);
        if (comp) {
            comp.events.push(ev);
        } else {
            rootEvents.push(ev);
        }
    }

    // Emit Mermaid lines
    const lines = ["sequenceDiagram"];
    if (autoNumber) {
        lines.push("    autonumber");
    }

    for (const p of participants) {
        if (!inlineCreateTargets.has(p.id)) {
            lines.push(`    ${formatDecl(p)}`);
        }
    }

    const activeCounts = new Map();
    const createdInline = new Set();

    const arrowForEdge = (edgeType) => {
        switch (edgeType) {
            case EDGE_REPLY:
                return "-->>";
            case EDGE_ASYNC:
                return "-)";
            case EDGE_CREATE:
                return "-->>";
            case EDGE_SYNC:
            default:
                return "->>";
        }
    };

    const emitEvent = (ev, indent) => {
        if (ev.kind === "activate") {
            const count = activeCounts.get(ev.participantId) || 0;
            activeCounts.set(ev.participantId, count + 1);
            lines.push(`${indent}activate ${idMap.get(ev.participantId)}`);
        } else if (ev.kind === "deactivate") {
            const count = activeCounts.get(ev.participantId) || 0;
            if (count > 0) {
                activeCounts.set(ev.participantId, count - 1);
                lines.push(`${indent}deactivate ${idMap.get(ev.participantId)}`);
            }
        } else if (ev.kind === "note") {
            lines.push(`${indent}${ev.placement}: ${ev.text}`);
        } else if (ev.kind === "edge") {
            if (
                ev.edgeType === EDGE_CREATE &&
                inlineCreateTargets.has(ev.targetId) &&
                !createdInline.has(ev.targetId)
            ) {
                createdInline.add(ev.targetId);
                const p = participantById.get(ev.targetId);
                lines.push(`${indent}${formatDecl(p, "create ")}`);
            }
            for (const destroyId of ev.destroyTargets || []) {
                lines.push(`${indent}destroy ${idMap.get(destroyId)}`);
            }
            const src = idMap.get(ev.sourceId);
            const tgt = idMap.get(ev.targetId);
            const arrow = arrowForEdge(ev.edgeType);
            lines.push(`${indent}${src}${arrow}${tgt}: ${ev.label}`);
        }
    };

    const emitSequence = (evList, fragList, depth) => {
        const indent = "    ".repeat(depth);
        const items = [
            ...evList.map((e) => ({ sortY: e.y, isFrag: false, item: e })),
            ...fragList.map((f) => ({ sortY: f.topY, isFrag: true, item: f }))
        ].sort((a, b) => a.sortY - b.sortY || (a.isFrag ? 1 : -1) - (b.isFrag ? 1 : -1));

        for (const entry of items) {
            if (!entry.isFrag) {
                emitEvent(entry.item, indent);
            } else {
                const frag = entry.item;
                const op = ["alt", "opt", "loop", "par", "break"].includes(frag.operator)
                    ? frag.operator
                    : "opt";
                const dividerKeyword = op === "par" ? "and" : "else";

                frag.compartments.forEach((comp, idx) => {
                    const kw = idx === 0 ? op : dividerKeyword;
                    const guardSuffix = comp.guard ? ` ${comp.guard}` : "";
                    lines.push(`${indent}${kw}${guardSuffix}`);
                    emitSequence(comp.events, comp.children, depth + 1);
                });
                lines.push(`${indent}end`);
            }
        }
    };

    emitSequence(rootEvents, rootFragments, 1);

    // Close any remaining unbalanced activations at EOF
    for (const [pid, count] of activeCounts.entries()) {
        let remaining = count;
        while (remaining > 0) {
            lines.push(`    deactivate ${idMap.get(pid)}`);
            remaining--;
        }
    }

    return lines.join("\n") + "\n";
}

/**
 * Parses Mermaid `sequenceDiagram` syntax into a VisuallyJS sequence diagram
 * dataset `{ groups, nodes, edges }` with clean automatic layout geometry.
 */
export function importMermaid(text) {
    const rawLines = String(text ?? "").split(/\r?\n/);
    const warnings = [];
    let autoNumber = false;

    const participantOrder = [];
    const participantMap = new Map();
    const pendingCreateTargets = new Set();
    const pendingDestroyTargets = new Set();

    const ensureParticipant = (id, { name, stereotype } = {}) => {
        const cleanId = id.trim();
        if (!cleanId) return null;
        if (!participantMap.has(cleanId)) {
            const p = {
                id: cleanId,
                type: TYPE_PARTICIPANT,
                x: LANE_START_X,
                y: LANE_START_Y,
                width: LANE_WIDTH,
                height: DEFAULT_LIFELINE_HEIGHT,
                order: participantOrder.length,
                name: name || cleanId,
                stereotype: stereotype || "service"
            };
            participantMap.set(cleanId, p);
            participantOrder.push(p);
        } else {
            const existing = participantMap.get(cleanId);
            if (name) existing.name = name;
            if (stereotype) existing.stereotype = stereotype;
        }
        return participantMap.get(cleanId);
    };

    const edges = [];
    const nodes = [];
    const activationStacks = new Map(); // participantId -> [{ startY }]
    const fragmentStack = [];
    const completedFragments = [];

    let cursorY = MESSAGE_MIN_Y;
    let edgeSeq = 1;
    let actSeq = 1;
    let fragSeq = 1;
    let noteSeq = 1;

    const recordParticipantInFragments = (pid) => {
        for (const f of fragmentStack) {
            f.participantIds.add(pid);
        }
    };

    const openActivation = (pid, y) => {
        if (!activationStacks.has(pid)) activationStacks.set(pid, []);
        activationStacks.get(pid).push({ startY: y });
        recordParticipantInFragments(pid);
    };

    const closeActivation = (pid, y) => {
        const stack = activationStacks.get(pid);
        if (!stack || stack.length === 0) return;
        const { startY } = stack.pop();
        const height = Math.max(36, Math.round(y - startY));
        nodes.push({
            id: `act-${actSeq++}`,
            type: TYPE_ACTIVATION,
            group: pid,
            x: Math.round((LANE_WIDTH - ACTIVATION_WIDTH) / 2),
            y: Math.max(70, Math.round(startY - LANE_START_Y)),
            width: ACTIVATION_WIDTH,
            height
        });
    };

    // Regexes for line-oriented Mermaid sequenceDiagram grammar
    const RE_DECL = /^(create\s+)?(participant|actor)\s+([^\s]+)(?:\s+as\s+(.+))?$/i;
    const RE_DESTROY = /^destroy\s+([^\s]+)$/i;
    const RE_ACTIVATE = /^activate\s+([^\s]+)$/i;
    const RE_DEACTIVATE = /^deactivate\s+([^\s]+)$/i;
    const RE_BLOCK_START = /^(alt|opt|loop|par|break|critical)\b\s*(.*)$/i;
    const RE_BLOCK_DIVIDER = /^(else|and|option)\b\s*(.*)$/i;
    const RE_BLOCK_END = /^end$/i;
    const RE_NOTE = /^Note\s+(left of|right of|over)\s+([^:]+):\s*(.*)$/i;
    const RE_ARROW = /^([^\s:]+?)\s*(-->>|-->|->>|->|--\)|-\)|--x|-x)([+-])?\s*([^\s:]+?)\s*:\s*(.*)$/;

    for (let i = 0; i < rawLines.length; i++) {
        const line = rawLines[i].trim();
        if (!line || line.startsWith("%%") || /^sequenceDiagram$/i.test(line)) {
            continue;
        }
        if (/^autonumber$/i.test(line)) {
            autoNumber = true;
            continue;
        }
        if (/^title\s+/i.test(line) || /^box\b/i.test(line) || /^rect\b/i.test(line)) {
            // Gracefully skip non-structural directives
            continue;
        }

        // Participant / Actor declaration (with optional `create`)
        const declMatch = line.match(RE_DECL);
        if (declMatch) {
            const isCreate = Boolean(declMatch[1]);
            const kind = declMatch[2].toLowerCase();
            const id = declMatch[3];
            const label = declMatch[4] ? unescapeMermaidText(declMatch[4]) : id;
            ensureParticipant(id, {
                name: label,
                stereotype: kind === "actor" ? "actor" : "service"
            });
            if (isCreate) {
                pendingCreateTargets.add(id);
            }
            continue;
        }

        // Destroy (in Mermaid, applies to the next message involving this participant)
        const destroyMatch = line.match(RE_DESTROY);
        if (destroyMatch) {
            const p = ensureParticipant(destroyMatch[1]);
            if (p) {
                pendingDestroyTargets.add(p.id);
                recordParticipantInFragments(p.id);
            }
            continue;
        }

        // Activate / Deactivate
        const actMatch = line.match(RE_ACTIVATE);
        if (actMatch) {
            const p = ensureParticipant(actMatch[1]);
            if (p) openActivation(p.id, Math.max(MESSAGE_MIN_Y - 12, cursorY - 10));
            continue;
        }
        const deactMatch = line.match(RE_DEACTIVATE);
        if (deactMatch) {
            const p = ensureParticipant(deactMatch[1]);
            if (p) closeActivation(p.id, cursorY - 12);
            continue;
        }

        // Fragment block start
        const blockStart = line.match(RE_BLOCK_START);
        if (blockStart) {
            const rawOp = blockStart[1].toLowerCase();
            const operator = rawOp === "critical" ? "opt" : rawOp;
            const guard = unescapeMermaidText(blockStart[2] || "");
            const parent = fragmentStack[fragmentStack.length - 1] || null;
            const frag = {
                id: `frag-${fragSeq++}`,
                operator,
                parentFragmentId: parent ? parent.id : null,
                topY: cursorY,
                bottomY: cursorY + 80,
                participantIds: new Set(),
                compartments: [{ guard, startY: cursorY }],
                children: []
            };
            if (parent) {
                parent.children.push(frag);
            }
            fragmentStack.push(frag);
            cursorY += 38;
            continue;
        }

        // Fragment divider (else / and / option)
        const blockDiv = line.match(RE_BLOCK_DIVIDER);
        if (blockDiv) {
            const current = fragmentStack[fragmentStack.length - 1];
            if (current) {
                const guard = unescapeMermaidText(blockDiv[2] || "");
                current.compartments.push({ guard, startY: cursorY });
                cursorY += 34;
            } else {
                warnings.push(`Line ${i + 1}: unexpected '${blockDiv[1]}' outside of a block`);
            }
            continue;
        }

        // Fragment block end
        if (RE_BLOCK_END.test(line)) {
            const finished = fragmentStack.pop();
            if (finished) {
                finished.bottomY = Math.max(finished.topY + 70, cursorY);
                completedFragments.push(finished);
                cursorY += 26;
            }
            continue;
        }

        // Note
        const noteMatch = line.match(RE_NOTE);
        if (noteMatch) {
            const placement = noteMatch[1].toLowerCase();
            const targetIds = noteMatch[2].split(",").map((s) => s.trim()).filter(Boolean);
            const noteText = unescapeMermaidText(noteMatch[3]);
            targetIds.forEach((tid) => {
                ensureParticipant(tid);
                recordParticipantInFragments(tid);
            });
            nodes.push({
                id: `note-${noteSeq++}`,
                type: TYPE_NOTE,
                _placement: placement,
                _targetIds: targetIds,
                x: LANE_START_X,
                y: Math.round(cursorY - 12),
                width: 175,
                height: Math.max(56, 36 + noteText.split("\n").length * 16),
                text: noteText
            });
            cursorY += 66;
            continue;
        }

        // Message arrow
        const arrowMatch = line.match(RE_ARROW);
        if (arrowMatch) {
            const [, srcRaw, arrow, modifier, tgtRaw, labelRaw] = arrowMatch;
            const src = ensureParticipant(srcRaw);
            const tgt = ensureParticipant(tgtRaw);
            if (!src || !tgt) continue;

            // A note may already have declared the participant. In that case the
            // exporter uses a dashed message with the standard creation label.
            const isCreate = pendingCreateTargets.has(tgt.id) ||
                (arrow === "-->>" && labelRaw.trim() === "<<create>>");
            let edgeType = EDGE_SYNC;
            if (isCreate) {
                edgeType = EDGE_CREATE;
                pendingCreateTargets.delete(tgt.id);
                tgt.createdAtY = Math.max(0, Math.round(cursorY - HEADER_HEIGHT / 2));
            } else if (arrow === "-->>" || arrow === "-->") {
                edgeType = EDGE_REPLY;
            } else if (arrow === "-)" || arrow === "--)") {
                edgeType = EDGE_ASYNC;
            }

            const label = unescapeMermaidText(labelRaw);
            const y = Math.round(cursorY);
            const isSelf = src.id === tgt.id;

            edges.push({
                id: `e${edgeSeq++}`,
                source: src.id,
                target: tgt.id,
                type: edgeType,
                data: {
                    y,
                    label: label || (edgeType === EDGE_CREATE ? "<<create>>" : "call()"),
                    ...(isSelf ? { loopGap: SELF_LOOP_GAP } : {})
                }
            });

            recordParticipantInFragments(src.id);
            recordParticipantInFragments(tgt.id);

            if (modifier === "+") {
                openActivation(tgt.id, y);
            } else if (modifier === "-") {
                closeActivation(src.id, y);
            }

            if (pendingDestroyTargets.has(src.id)) {
                pendingDestroyTargets.delete(src.id);
                closeActivation(src.id, y + 12);
                src.destroyedAtY = Math.round(y + 28);
            }
            if (pendingDestroyTargets.has(tgt.id)) {
                pendingDestroyTargets.delete(tgt.id);
                closeActivation(tgt.id, y + 12);
                tgt.destroyedAtY = Math.round(y + 28);
            }

            cursorY += isSelf ? MESSAGE_STEP_Y + SELF_LOOP_GAP : MESSAGE_STEP_Y;
            continue;
        }

        warnings.push(`Line ${i + 1}: unrecognized syntax "${line}"`);
    }

    // Close any unclosed fragments or activations gracefully
    while (fragmentStack.length > 0) {
        const unclosed = fragmentStack.pop();
        unclosed.bottomY = Math.max(unclosed.topY + 70, cursorY);
        completedFragments.push(unclosed);
        warnings.push(`Auto-closed unclosed '${unclosed.operator}' block`);
    }
    for (const pid of pendingDestroyTargets) {
        const p = participantMap.get(pid);
        if (p) {
            closeActivation(pid, cursorY);
            p.destroyedAtY = Math.round(cursorY);
        }
    }
    for (const [pid, stack] of activationStacks.entries()) {
        while (stack.length > 0) {
            closeActivation(pid, cursorY);
        }
    }

    // Assign final participant column X positions & required height
    const requiredHeight = Math.max(DEFAULT_LIFELINE_HEIGHT, MIN_LIFELINE_HEIGHT, Math.round(cursorY + 60));
    participantOrder.forEach((p, idx) => {
        p.order = idx;
        p.x = LANE_START_X + idx * LANE_SPACING;
        p.y = LANE_START_Y;
        p.width = LANE_WIDTH;
        p.height = typeof p.destroyedAtY === "number"
            ? Math.max(p.destroyedAtY + 24, MIN_LIFELINE_HEIGHT)
            : requiredHeight;
    });

    // Resolve Note X positions now that participant columns are placed
    for (const node of nodes) {
        if (node.type !== TYPE_NOTE) continue;
        const targets = (node._targetIds || []).map((id) => participantMap.get(id)).filter(Boolean);
        if (targets.length >= 2) {
            const xs = targets.map((p) => getParticipantCenterX(p));
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            node.x = Math.round(minX - 24);
            node.width = Math.max(175, Math.round(maxX - minX + 48));
        } else if (targets.length === 1) {
            const cx = getParticipantCenterX(targets[0]);
            if (node._placement === "left of") {
                node.x = Math.max(10, Math.round(cx - node.width - 18));
            } else if (node._placement === "right of") {
                node.x = Math.round(cx + 18);
            } else {
                node.x = Math.max(10, Math.round(cx - node.width / 2));
            }
        }
        delete node._placement;
        delete node._targetIds;
    }

    // Build fragment nodes bottom-up so parent fragments enclose children
    const fragNodeById = new Map();
    for (const frag of completedFragments) {
        const covered = frag.participantIds.size > 0
            ? [...frag.participantIds].map((id) => participantMap.get(id)).filter(Boolean)
            : participantOrder;

        const centers = covered.length > 0
            ? covered.map((p) => getParticipantCenterX(p))
            : [LANE_START_X + LANE_WIDTH / 2];

        let left = Math.min(...centers) - 56;
        let right = Math.max(...centers) + 56;
        let top = frag.topY;
        let bottom = frag.bottomY;

        for (const child of frag.children) {
            const childNode = fragNodeById.get(child.id);
            if (childNode) {
                left = Math.min(left, childNode.x - 16);
                right = Math.max(right, childNode.x + childNode.width + 16);
                top = Math.min(top, childNode.y - 28);
                bottom = Math.max(bottom, childNode.y + childNode.height + 16);
            }
        }

        const height = Math.max(80, Math.round(bottom - top));
        const compartments = frag.compartments.map((comp, idx) => {
            if (idx < frag.compartments.length - 1) {
                const nextStart = frag.compartments[idx + 1].startY;
                const ratio = Math.max(0.15, Math.min(0.85, (nextStart - top) / height));
                return { guard: comp.guard, dividerRatio: Number(ratio.toFixed(2)) };
            }
            return { guard: comp.guard };
        });

        const fragNode = {
            id: frag.id,
            type: TYPE_FRAGMENT,
            x: Math.max(10, Math.round(left)),
            y: Math.round(top),
            width: Math.max(220, Math.round(right - Math.max(10, left))),
            height,
            operator: frag.operator,
            ...(frag.parentFragmentId ? { parentFragmentId: frag.parentFragmentId } : {}),
            compartments
        };

        fragNodeById.set(frag.id, fragNode);
        nodes.push(fragNode);
    }

    return {
        data: {
            groups: participantOrder,
            nodes,
            edges
        },
        autoNumber,
        warnings
    };
}
