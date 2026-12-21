export const LANE_WIDTH = 160;
export const LANE_SPACING = 220;
export const LANE_START_X = 40;
export const LANE_START_Y = 60;
export const HEADER_HEIGHT = 58;
export const DEFAULT_LIFELINE_HEIGHT = 680;
export const MIN_LIFELINE_HEIGHT = 460;
export const ACTIVATION_WIDTH = 14;
export const SELF_LOOP_GAP = 32;
export const MESSAGE_MIN_Y = LANE_START_Y + HEADER_HEIGHT + 28;
export const MESSAGE_STEP_Y = 52;

export const TYPE_PARTICIPANT = "participant";
export const TYPE_ACTIVATION = "activation";
export const TYPE_FRAGMENT = "fragment";
export const TYPE_NOTE = "note";

export const EDGE_SYNC = "sync";
export const EDGE_REPLY = "reply";
export const EDGE_ASYNC = "async";
export const EDGE_CREATE = "create";

export const STEREOTYPES = [
    { id: "service", label: "Service" },
    { id: "actor", label: "Actor" },
    { id: "database", label: "Database" },
    { id: "boundary", label: "Boundary" },
    { id: "control", label: "Control" },
    { id: "entity", label: "Entity" }
];

export const FRAGMENT_OPERATORS = ["alt", "opt", "loop", "par", "break", "ref"];
