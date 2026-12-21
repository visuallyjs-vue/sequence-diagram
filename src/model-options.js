import { EDGE_CREATE, EDGE_SYNC, MESSAGE_MIN_Y, TYPE_ACTIVATION, TYPE_PARTICIPANT } from "./sequence/constants.js";

export function createModelOptions(getActiveEdgeType = () => EDGE_SYNC) {
    return {
        beforeStartConnect: (source, _edgeType, canvasLocation) => {
            if (!source || source.type !== TYPE_PARTICIPANT) return false;
            const activeType = getActiveEdgeType() || EDGE_SYNC;
            const y = canvasLocation
                ? Math.round(Math.max(MESSAGE_MIN_Y, canvasLocation.y))
                : MESSAGE_MIN_Y;
            return {
                type: activeType,
                y,
                label: activeType === EDGE_CREATE ? "<<create>>" : "call()"
            };
        },
        beforeConnect: (source, target) => {
            if (!source || source.type !== TYPE_PARTICIPANT) return false;
            if (target && !target.dummy && target.type !== TYPE_PARTICIPANT && target.type !== TYPE_ACTIVATION) {
                return false;
            }
            return true;
        }
    };
}
