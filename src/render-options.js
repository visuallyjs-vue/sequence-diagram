import {
    EVENT_CANVAS_CLICK,
    EVENT_NODE_MOVE_END,
    EVENT_VERTICES_REORDERED,
    ResizingToolsPlugin
} from "@visuallyjs/browser-ui";
import { TYPE_ACTIVATION, TYPE_FRAGMENT, TYPE_NOTE, TYPE_PARTICIPANT } from "./sequence/constants.js";

export function createRenderOptions(seq) {
    return {
        plugins: [
            {
                type: ResizingToolsPlugin.type,
                options: {
                    onEdit: (vertex) => {
                        if (vertex.type === TYPE_FRAGMENT) {
                            seq.syncParentFragments(vertex);
                        }
                        if (vertex.type === TYPE_ACTIVATION) {
                            seq.ensureLifelineHeights();
                            seq.repaintAllEdges();
                        }
                    },
                    canResizeFilter: (v) => v.type !== TYPE_PARTICIPANT
                }
            }
        ],
        events: {
            [EVENT_CANVAS_CLICK]: (surface) => {
                surface.model.clearSelection();
            },
            [EVENT_VERTICES_REORDERED]: () => {
                seq.repaintAllEdges();
            },
            [EVENT_NODE_MOVE_END]: (p) => {
                if (p?.vertex?.type === TYPE_FRAGMENT) {
                    seq.syncParentFragments(p.vertex);
                } else if (p?.vertex?.type === TYPE_ACTIVATION) {
                    seq.ensureLifelineHeights();
                    seq.repaintAllEdges();
                }
            }
        },
        vertices: {
            dragOptions: {
                cssFilter: ".seq-lifeline-connect, [data-vjs-source]",
                filter: ({ vertex, e }) => {
                    if (vertex?.type === TYPE_PARTICIPANT) {
                        return Boolean(e.target?.closest?.(".seq-participant-header"));
                    }
                    return true;
                },
                canDrop: (candidate, target, onCanvas) => {
                    if (candidate?.type === TYPE_ACTIVATION) {
                        return !onCanvas && target?.type === TYPE_PARTICIPANT;
                    }
                    if (candidate?.type === TYPE_PARTICIPANT) {
                        // Never drop a participant inside another participant group,
                        // and ignore sibling participant groups so drops fall through to the canvas
                        // for horizontal live-slot reordering.
                        if (onCanvas) return true;
                        return target?.type === TYPE_PARTICIPANT ? "ignore" : false;
                    }
                    if (candidate?.type === TYPE_NOTE || candidate?.type === TYPE_FRAGMENT) {
                        // Notes and fragments live on the canvas and overlap participant lanes;
                        // ignore groups so drops fall through to the canvas instead of reverting.
                        return onCanvas === true ? true : "ignore";
                    }
                    return true;
                }
            }
        },
        consumeRightClick: false
    };
}
