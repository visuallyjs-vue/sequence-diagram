import { defineComponent, shallowRef } from 'vue';
import { useSurface } from "@visuallyjs/browser-ui-vue";
const FragmentComponent = defineComponent({
  name: "FragmentComponent",
  inheritAttrs: false,
  props: ["ctx", "seq"],
  setup(props) {
    const {
      vertex
    } = props.ctx;
    const surface = useSurface();
    const rootRef = shallowRef(null);
    return () => {
      const data = props.ctx.data;
      const width = data.width ?? 280;
      const height = data.height ?? 140;
      const operator = data.operator || "opt";
      const compartments = Array.isArray(data.compartments) && data.compartments.length > 0 ? data.compartments : [{
        guard: "[condition]"
      }];
      const startDividerDrag = (index, e) => {
        e.stopPropagation();
        e.preventDefault();
        const startClientY = e.clientY;
        const startRatio = compartments[index]?.dividerRatio ?? 0.5;
        const zoom = surface.value?.getZoom?.() || 1;
        let hasStarted = false;
        const onMove = ev => {
          const dy = (ev.clientY - startClientY) / zoom;
          const nextRatio = startRatio + dy / Math.max(80, height);
          props.seq.updateCompartmentDivider(vertex, index, nextRatio, hasStarted);
          hasStarted = true;
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      };
      const dividerRatios = compartments.slice(0, -1).map((c, idx) => typeof c.dividerRatio === "number" ? c.dividerRatio : (idx + 1) / compartments.length);
      return <div ref={rootRef} class="seq-fragment" style={{
        width: `${width}px`,
        height: `${height}px`
      }}>
            <div class="seq-fragment-edge seq-fragment-edge-t" />
            <div class="seq-fragment-edge seq-fragment-edge-r" />
            <div class="seq-fragment-edge seq-fragment-edge-b" />
            <div class="seq-fragment-edge seq-fragment-edge-l" />
            <div class="seq-fragment-tag">{operator}</div>

            {compartments.map((comp, idx) => {
          const topRatio = idx === 0 ? 0 : dividerRatios[idx - 1];
          return <div key={idx} class="seq-fragment-guard" style={{
            top: idx === 0 ? "6px" : `${topRatio * 100}%`
          }}>
                        <span>{comp.guard || ""}</span>
                    </div>;
        })}

            {dividerRatios.map((ratio, idx) => <div key={`div-${idx}`} class="seq-fragment-divider" style={{
          top: `${ratio * 100}%`
        }} onPointerdown={e => startDividerDrag(idx, e)} title="Drag to resize compartment" />)}
        </div>;
    };
  }
});
export default FragmentComponent;
