import { AbsoluteLayout, AnchorLocations, ArrowOverlay, CONNECTOR_TYPE_ORTHOGONAL, CONNECTOR_TYPE_STRAIGHT, DotOverlay, EVENT_TAP, PlainArrowOverlay } from "@visuallyjs/browser-ui";
import ParticipantComponent from "./components/ParticipantComponent.jsx";
import ActivationComponent from "./components/ActivationComponent.jsx";
import FragmentComponent from "./components/FragmentComponent.jsx";
import NoteComponent from "./components/NoteComponent.jsx";
import { EDGE_ASYNC, EDGE_CREATE, EDGE_REPLY, EDGE_SYNC, LANE_SPACING, LANE_START_X, LANE_START_Y, LANE_WIDTH, MESSAGE_MIN_Y, SELF_LOOP_GAP, TYPE_ACTIVATION, TYPE_FRAGMENT, TYPE_NOTE, TYPE_PARTICIPANT } from "./sequence/constants.js";
export function createViewOptions(seq) {
  const computeMessageAnchor = ctx => {
    const y = ctx.edgeData.y ?? MESSAGE_MIN_Y;
    const isSelf = ctx.edge.source?.id && ctx.edge.source.id === ctx.edge.target?.id;
    if (isSelf) {
      const targetY = ctx.endpoint === "source" ? y : y + (ctx.edgeData.loopGap ?? SELF_LOOP_GAP);
      const offsetX = seq.getActivationOffsetX(ctx.edge.source.id, targetY, 1);
      return {
        x: 0.5,
        y: 0,
        ox: 1,
        oy: 0,
        offsetX,
        offsetY: targetY - ctx.bounds.y
      };
    }
    const otherCenterX = ctx.otherBounds.x + ctx.otherBounds.width / 2;
    const thisCenterX = ctx.bounds.x + ctx.bounds.width / 2;
    const direction = otherCenterX >= thisCenterX ? 1 : -1;
    const vertex = ctx.endpoint === "source" ? ctx.edge.source : ctx.edge.target;
    if (ctx.edge.type === EDGE_CREATE && ctx.endpoint === "target" && vertex && !vertex.dummy) {
      return {
        x: direction === 1 ? 1 : 0,
        y: 0,
        ox: direction,
        oy: 0,
        offsetY: y - ctx.bounds.y
      };
    }
    const offsetX = vertex && !vertex.dummy ? seq.getActivationOffsetX(vertex.id, y, direction) : 0;
    return {
      x: 0.5,
      y: 0,
      ox: direction,
      oy: 0,
      offsetX,
      offsetY: y - ctx.bounds.y
    };
  };
  const messageAnchorSpec = {
    type: AnchorLocations.Assign,
    options: {
      assign: computeMessageAnchor
    }
  };
  const messageLabelDrag = {
    mode: "custom",
    constrainAxis: "y",
    constrain: input => {
      const startY = input.edge.data.y ?? MESSAGE_MIN_Y;
      const {
        minY,
        maxY
      } = seq.getMessageBounds(input.edge);
      const clampedY = Math.max(minY, Math.min(maxY, startY + input.proposedDelta.y));
      return {
        x: 0,
        y: clampedY - startY
      };
    },
    getEdgeUpdates: event => {
      const startY = event.edge.data.y ?? MESSAGE_MIN_Y;
      return [{
        edge: event.edge,
        updates: {
          y: Math.round(startY + event.acceptedDelta.y)
        }
      }];
    },
    commit: updates => {
      updates.forEach(({
        edge,
        updates: patch
      }) => {
        if (typeof patch.y === "number") {
          seq.commitMessageMove(edge, patch.y);
        }
      });
    }
  };
  const baseMessageEdge = {
    connector: {
      type: CONNECTOR_TYPE_ORTHOGONAL,
      options: {
        stub: 28,
        alwaysRespectStubs: true,
        cornerRadius: 4
      }
    },
    anchors: [messageAnchorSpec, messageAnchorSpec],
    allowUnattached: true,
    label: "{{sequenceNumber}}{{label}}",
    labelClass: "seq-message-label",
    labelDrag: messageLabelDrag,
    sourceMarker: {
      type: DotOverlay.type,
      options: {
        radius: 4,
        paintStyle: {
          fill: "#334155"
        },
        visible: false
      }
    },
    events: {
      [EVENT_TAP]: p => {
        p.model.setSelection(p.obj);
      }
    }
  };
  const vertices = {
    nodeTypes: {
      selectable: {
        events: {
          [EVENT_TAP]: p => {
            p.model.setSelection(p.obj);
          }
        }
      },
      [TYPE_ACTIVATION]: {
        parent: "selectable",
        maxConnections: -1,
        dragOptions: {
          constrainAxis: "y",
          constrainFunction: (desiredLoc, _el, _rect, _size, currentLoc) => ({
            x: currentLoc.x,
            y: Math.max(70, desiredLoc.y)
          })
        },
        component: {
          inheritAttrs: false,
          setup(ctx) {
            return () => <ActivationComponent ctx={{...ctx}} />;
          }
        }
      },
      [TYPE_FRAGMENT]: {
        parent: "selectable",
        component: {
          inheritAttrs: false,
          setup(ctx) {
            return () => <FragmentComponent ctx={{...ctx}} seq={seq} />;
          }
        }
      },
      [TYPE_NOTE]: {
        parent: "selectable",
        component: {
          inheritAttrs: false,
          setup(ctx) {
            return () => <NoteComponent ctx={{...ctx}} />;
          }
        }
      }
    },
    groupTypes: {
      [TYPE_PARTICIPANT]: {
        dragOptions: {
          constrainAxis: "x",
          constrainFunction: desiredLoc => ({
            x: Math.max(10, desiredLoc.x),
            y: LANE_START_Y
          }),
          reorder: {
            axis: "x",
            gap: LANE_SPACING - LANE_WIDTH,
            startOffset: LANE_START_X,
            orderProperty: "order"
          }
        },
        layout: {
          type: AbsoluteLayout.type
        },
        constrain: true,
        allowLoopback: true,
        maxConnections: -1,
        defaultSize: {
          width: LANE_WIDTH,
          height: 680
        },
        component: {
          inheritAttrs: false,
          setup(ctx) {
            return () => <ParticipantComponent ctx={{...ctx}} />;
          }
        },
        events: {
          [EVENT_TAP]: p => {
            p.model.setSelection(p.obj);
          }
        }
      }
    }
  };
  const edgeTypes = {
    default: {
      ...baseMessageEdge,
      connector: {
        type: CONNECTOR_TYPE_STRAIGHT,
        options: {
          constrain: "orthogonal",
          loopbackRadius: 42
        }
      },
      paintStyle: {
        stroke: "#1e293b",
        strokeWidth: 2
      },
      targetMarker: {
        type: PlainArrowOverlay.type,
        options: {
          width: 10,
          length: 10,
          location: 1
        }
      }
    },
    [EDGE_SYNC]: {
      parent: "default"
    },
    [EDGE_REPLY]: {
      parent: "default",
      paintStyle: {
        stroke: "#475569",
        strokeWidth: 1.75,
        dashstyle: "5 4"
      },
      targetMarker: {
        type: ArrowOverlay.type,
        options: {
          width: 10,
          length: 10,
          location: 1
        }
      }
    },
    [EDGE_ASYNC]: {
      parent: "default",
      paintStyle: {
        stroke: "#0284c7",
        strokeWidth: 2
      },
      targetMarker: {
        type: ArrowOverlay.type,
        options: {
          width: 10,
          length: 10,
          location: 1
        }
      }
    },
    [EDGE_CREATE]: {
      parent: "default",
      labelLocation: 0.42,
      paintStyle: {
        stroke: "#7c3aed",
        strokeWidth: 1.75,
        dashstyle: "5 4"
      },
      targetMarker: {
        type: ArrowOverlay.type,
        options: {
          width: 10,
          length: 10,
          location: 1
        }
      }
    }
  };
  return {
    vertices,
    edgeTypes
  };
}
