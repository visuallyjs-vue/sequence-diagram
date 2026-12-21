import {
    APPEND_TO_CURRENT,
    EVENT_DATA_LOAD_END,
    EVENT_EDGE_ADDED,
    EVENT_EDGE_REMOVED
} from "@visuallyjs/browser-ui";
import {
    ACTIVATION_WIDTH,
    DEFAULT_LIFELINE_HEIGHT,
    EDGE_CREATE,
    HEADER_HEIGHT,
    LANE_SPACING,
    LANE_START_X,
    LANE_START_Y,
    LANE_WIDTH,
    MESSAGE_MIN_Y,
    MIN_LIFELINE_HEIGHT,
    SELF_LOOP_GAP,
    TYPE_ACTIVATION,
    TYPE_FRAGMENT,
    TYPE_NOTE,
    TYPE_PARTICIPANT
} from "./constants.js";

/**
 * Controller managing sequence diagram semantics on top of VisuallyJs model:
 * - Participant column ordering & drag-to-reorder
 * - Activation bar centering & lifeline bounds
 * - Message Y-bounds clamping, auto-numbering, and vertical push-down
 * - Combined fragment nesting bounds & compartment dividers
 */
export class SequenceModel {
    constructor(model, getSurface) {
        this.model = model;
        this.getSurface = getSurface;
        this.autoNumber = true;
        this.shiftSubsequentOnDrag = false;
        this._listeners = new Set();

        this.model.bind(EVENT_DATA_LOAD_END, () => {
            this.refreshDisplayLabels();
            this.ensureLifelineHeights();
        });

        this.model.bind(EVENT_EDGE_ADDED, ({ edge, addedByMouse }) => {
            if (!edge || !addedByMouse) return;
            this.model.transaction(() => {
                if (edge.target?.type === TYPE_ACTIVATION && edge.target.group) {
                    this.model.setTarget(edge, edge.target.group);
                }
                if (edge.data.y == null) {
                    const edges = this.model.getAllEdges().filter((e) => e.id !== edge.id);
                    const lastY = edges.reduce((max, e) => Math.max(max, e.data.y ?? MESSAGE_MIN_Y), MESSAGE_MIN_Y - 30);
                    this.model.updateEdge(edge, { y: lastY + 52 });
                }
                if (edge.source?.id === edge.target?.id && edge.data.loopGap == null) {
                    this.model.updateEdge(edge, { loopGap: SELF_LOOP_GAP });
                }
                if (edge.type === EDGE_CREATE && (!edge.data.label || edge.data.label === "call()")) {
                    this.model.updateEdge(edge, { label: "<<create>>" });
                } else if (!edge.data.label) {
                    this.model.updateEdge(edge, { label: "call()" });
                }
            }, APPEND_TO_CURRENT);
            this.refreshDisplayLabels();
            this.ensureLifelineHeights();
        });

        this.model.bind(EVENT_EDGE_REMOVED, () => {
            this.refreshDisplayLabels();
        });
    }

    subscribe(fn) {
        this._listeners.add(fn);
        return () => this._listeners.delete(fn);
    }

    emit() {
        this._listeners.forEach((fn) => fn());
    }

    setAutoNumber(enabled) {
        this.autoNumber = enabled;
        this.refreshDisplayLabels();
        this.emit();
    }

    setShiftSubsequent(enabled) {
        this.shiftSubsequentOnDrag = enabled;
        this.emit();
    }

    getParticipants() {
        return this.model
            .getGroups()
            .filter((g) => g.type === TYPE_PARTICIPANT)
            .sort((a, b) => (a.data.x ?? 0) - (b.data.x ?? 0) || (a.data.order ?? 0) - (b.data.order ?? 0));
    }

    /**
     * Returns horizontal offset from lifeline center if an activation bar is active at `y`
     * on the given participant, so arrows snap cleanly to the activation bar's border.
     */
    getActivationOffsetX(participantId, y, direction) {
        const group = this.model.getGroup(participantId);
        if (!group) return 0;
        const groupY = group.data.y ?? 0;
        const members = group.getMembers().filter((m) => m.type === TYPE_ACTIVATION);
        for (const act of members) {
            const top = groupY + (act.data.y ?? 0);
            const bottom = top + (act.data.height ?? 60);
            if (y >= top - 4 && y <= bottom + 4) {
                return direction * (ACTIVATION_WIDTH / 2);
            }
        }
        return 0;
    }

    /**
     * Computes valid [minY, maxY] for a message edge based on its endpoints' creation/destruction bounds.
     */
    getMessageBounds(edge) {
        let minY = MESSAGE_MIN_Y;
        let maxY = Infinity;

        const checkEndpoint = (vertex) => {
            if (!vertex || vertex.dummy) return;
            const createdAtY = vertex.data?.createdAtY;
            const destroyedAtY = vertex.data?.destroyedAtY;
            if (typeof createdAtY === "number" && edge.type !== EDGE_CREATE) {
                minY = Math.max(minY, createdAtY + HEADER_HEIGHT + 16);
            }
            if (typeof destroyedAtY === "number") {
                maxY = Math.min(maxY, destroyedAtY - 16);
            }
        };

        checkEndpoint(edge.source);
        checkEndpoint(edge.target);

        if (edge.source?.id && edge.source.id === edge.target?.id) {
            const gap = edge.data.loopGap ?? SELF_LOOP_GAP;
            if (Number.isFinite(maxY)) {
                maxY -= gap;
            }
        }

        if (maxY < minY) {
            maxY = minY;
        }
        return { minY, maxY };
    }

    /**
     * Ensures lifelines are tall enough to cover all messages, activations, and fragments.
     */
    computeRequiredLifelineHeight() {
        let maxY = MIN_LIFELINE_HEIGHT;
        for (const edge of this.model.getAllEdges()) {
            const y = (edge.data.y ?? MESSAGE_MIN_Y) + (edge.data.loopGap ?? 0);
            maxY = Math.max(maxY, y + 90);
        }
        for (const node of this.model.getNodes()) {
            if (node.type === TYPE_ACTIVATION) {
                maxY = Math.max(maxY, (node.data.y ?? 0) + (node.data.height ?? 60) + 80);
            } else if (node.type === TYPE_FRAGMENT) {
                maxY = Math.max(maxY, (node.data.y ?? 0) + (node.data.height ?? 120) + 60);
            }
        }
        return Math.max(DEFAULT_LIFELINE_HEIGHT, maxY);
    }

    /**
     * Snaps participants into evenly spaced columns in X-order, and centers activation bars.
     */
    reorderParticipants() {
        const participants = this.getParticipants();
        const requiredHeight = this.computeRequiredLifelineHeight();

        this.model.transaction(() => {
            participants.forEach((p, idx) => {
                const targetX = LANE_START_X + idx * LANE_SPACING;
                const targetHeight = typeof p.data.destroyedAtY === "number"
                    ? Math.max(p.data.destroyedAtY + 24, MIN_LIFELINE_HEIGHT)
                    : requiredHeight;

                this.model.updateGroup(p, {
                    order: idx,
                    x: targetX,
                    y: LANE_START_Y,
                    width: LANE_WIDTH,
                    height: targetHeight
                });

                p.getMembers()
                    .filter((m) => m.type === TYPE_ACTIVATION)
                    .forEach((act) => {
                        const actX = (LANE_WIDTH - ACTIVATION_WIDTH) / 2;
                        if (act.data.x !== actX) {
                            this.model.updateNode(act, { x: actX });
                        }
                    });
            });
        });

        this.repaintAllEdges();
        this.emit();
    }

    /**
     * Recomputes sequential message numbering (`1.`, `2.`, ...) from vertical Y order.
     */
    refreshDisplayLabels() {
        const edges = [...this.model.getAllEdges()].sort(
            (a, b) => (a.data.y ?? 0) - (b.data.y ?? 0)
        );
        this.model.transaction(() => {
            edges.forEach((edge, idx) => {
                const sequenceNumber = this.autoNumber ? `${idx + 1}. ` : "";
                if (edge.data.sequenceNumber !== sequenceNumber) {
                    this.model.updateEdge(edge, { sequenceNumber });
                }
            });
        }, APPEND_TO_CURRENT);
    }

    /**
     * Commits a vertical message move (clamped), optionally pushing subsequent items down
     * when overlapping or when `shiftSubsequentOnDrag` is enabled.
     */
    commitMessageMove(edge, newY) {
        const { minY, maxY } = this.getMessageBounds(edge);
        const clampedY = Math.round(Math.max(minY, Math.min(maxY, newY)));
        const oldY = edge.data.y ?? clampedY;
        const delta = clampedY - oldY;

        this.model.transaction(() => {
            this.model.updateEdge(edge, { y: clampedY });

            if (edge.type === EDGE_CREATE && edge.target && !edge.target.dummy) {
                this.model.updateGroup(edge.target, {
                    createdAtY: Math.max(0, clampedY - HEADER_HEIGHT / 2)
                });
            }

            if (this.shiftSubsequentOnDrag && delta > 0) {
                const minGap = 34;
                const others = this.model
                    .getAllEdges()
                    .filter((e) => e.id !== edge.id && (e.data.y ?? 0) >= clampedY - minGap)
                    .sort((a, b) => (a.data.y ?? 0) - (b.data.y ?? 0));

                let cursor = clampedY + (edge.source?.id === edge.target?.id ? (edge.data.loopGap ?? SELF_LOOP_GAP) : 0);
                for (const other of others) {
                    const oy = other.data.y ?? 0;
                    if (oy < cursor + minGap) {
                        const shifted = cursor + minGap;
                        this.model.updateEdge(other, { y: shifted });
                        cursor = shifted + (other.source?.id === other.target?.id ? (other.data.loopGap ?? SELF_LOOP_GAP) : 0);
                    } else {
                        break;
                    }
                }
            }
        }, APPEND_TO_CURRENT);

        this.refreshDisplayLabels();
        this.ensureLifelineHeights();
        this.repaintAllEdges();
        this.emit();
    }

    ensureLifelineHeights() {
        const requiredHeight = this.computeRequiredLifelineHeight();
        this.model.transaction(() => {
            this.getParticipants().forEach((p) => {
                if (typeof p.data.destroyedAtY !== "number" && (p.data.height ?? 0) < requiredHeight) {
                    this.model.updateGroup(p, { height: requiredHeight });
                }
            });
        }, APPEND_TO_CURRENT);
    }

    /**
     * Expands any parent combined fragment if a nested child fragment extends beyond its bounds.
     */
    syncParentFragments(childFragment) {
        const parentId = childFragment.data.parentFragmentId;
        if (!parentId) return;
        const parent = this.model.getNode(parentId);
        if (!parent) return;

        const pad = 16;
        const cx = childFragment.data.x ?? 0;
        const cy = childFragment.data.y ?? 0;
        const cw = childFragment.data.width ?? 200;
        const ch = childFragment.data.height ?? 100;

        const px = parent.data.x ?? 0;
        const py = parent.data.y ?? 0;
        const pw = parent.data.width ?? 260;
        const ph = parent.data.height ?? 180;

        const nx = Math.min(px, cx - pad);
        const ny = Math.min(py, cy - 28);
        const right = Math.max(px + pw, cx + cw + pad);
        const bottom = Math.max(py + ph, cy + ch + pad);

        this.model.updateNode(parent, {
            x: nx,
            y: ny,
            width: right - nx,
            height: bottom - ny
        });

        this.syncParentFragments(parent);
    }

    setMessageType(edge, nextType) {
        if (!edge || edge.type === nextType) return;
        const prevType = edge.type;
        this.model.transaction(() => {
            this.model.setEdgeType(edge, nextType);
            if (edge.target && !edge.target.dummy && edge.target.type === TYPE_PARTICIPANT) {
                if (nextType === EDGE_CREATE) {
                    const y = edge.data.y ?? MESSAGE_MIN_Y;
                    this.model.updateGroup(edge.target, {
                        createdAtY: Math.max(0, y - HEADER_HEIGHT / 2)
                    });
                } else if (prevType === EDGE_CREATE) {
                    this.model.updateGroup(edge.target, { createdAtY: null });
                }
            }
        });
        this.refreshDisplayLabels();
        this.repaintAllEdges();
        this.emit();
    }

    updateCompartmentDivider(fragmentNode, index, newRatio, appendToCurrent = false) {
        const compartments = Array.isArray(fragmentNode.data.compartments)
            ? fragmentNode.data.compartments.map((c) => ({ ...c }))
            : [];
        if (!compartments[index]) return;
        compartments[index].dividerRatio = Math.max(0.15, Math.min(0.85, newRatio));
        this.model.transaction(() => {
            this.model.updateNode(fragmentNode, { compartments });
        }, appendToCurrent ? APPEND_TO_CURRENT : undefined);
        this.emit();
    }

    repaintAllEdges() {
        const surface = this.getSurface?.();
        if (!surface) return;
        surface.repaintEdges(this.model.getAllEdges());
    }
}
