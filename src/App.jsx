import { newInstance, ControlsComponent, ExportControlsComponent, MiniviewComponent, PaletteComponent, SurfaceComponent, SurfaceProvider } from "@visuallyjs/browser-ui-vue";
import { defineComponent, shallowRef, computed } from 'vue';
import { SequenceModel } from "./sequence/sequence-model.js";
import { createViewOptions } from "./view-options.jsx";
import { createRenderOptions } from "./render-options.js";
import { createModelOptions } from "./model-options.js";
import InspectorPanel from "./components/InspectorPanel.jsx";
import MermaidModal from "./components/MermaidModal.jsx";
import { ACTIVATION_WIDTH, EDGE_ASYNC, EDGE_CREATE, EDGE_REPLY, EDGE_SYNC, LANE_WIDTH, STEREOTYPES, TYPE_ACTIVATION, TYPE_FRAGMENT, TYPE_NOTE, TYPE_PARTICIPANT } from "./sequence/constants.js";
const MESSAGE_MODES = [{
  id: EDGE_SYNC,
  label: "Sync Call"
}, {
  id: EDGE_REPLY,
  label: "Reply"
}, {
  id: EDGE_ASYNC,
  label: "Async"
}, {
  id: EDGE_CREATE,
  label: "Create"
}];
const App = defineComponent({
  name: "App",
  inheritAttrs: false,
  props: ["url"],
  setup(props) {
    const surfaceRef = shallowRef(null);
    const activeEdgeType = shallowRef(EDGE_SYNC);
    const mermaidOpen = shallowRef(false);
    const model = newInstance(createModelOptions(() => activeEdgeType.value));
    const seq = new SequenceModel(model, () => surfaceRef.value?.surface);
    const {
      vertices,
      edgeTypes
    } = createViewOptions(seq);
    const renderOptions = computed(() => createRenderOptions(seq));
    const paletteDataGenerator = el => {
      const type = el.getAttribute("data-vjs-type");
      if (type === TYPE_PARTICIPANT) {
        return {
          type: TYPE_PARTICIPANT,
          name: el.getAttribute("data-vjs-name") || "Service",
          stereotype: el.getAttribute("data-vjs-stereotype") || "service",
          width: LANE_WIDTH,
          height: seq.computeRequiredLifelineHeight(),
          order: seq.getParticipants().length
        };
      }
      if (type === TYPE_ACTIVATION) {
        return {
          type: TYPE_ACTIVATION,
          width: ACTIVATION_WIDTH,
          height: 80
        };
      }
      if (type === TYPE_FRAGMENT) {
        const op = el.getAttribute("data-vjs-operator") || "opt";
        const compartments = op === "alt" || op === "par" ? [{
          guard: "[condition]",
          dividerRatio: 0.5
        }, {
          guard: "[else]"
        }] : [{
          guard: op === "loop" ? "[i < n]" : "[condition]"
        }];
        return {
          type: TYPE_FRAGMENT,
          operator: op,
          width: 280,
          height: 150,
          compartments
        };
      }
      return {
        type: TYPE_NOTE,
        width: 165,
        height: 60,
        text: "Note..."
      };
    };
    const onVertexAdded = ({
      vertex
    }) => {
      if (vertex.type === TYPE_PARTICIPANT) {
        seq.reorderParticipants();
      } else if (vertex.type === TYPE_ACTIVATION && vertex.group) {
        seq.model.updateNode(vertex, {
          x: (LANE_WIDTH - ACTIVATION_WIDTH) / 2
        });
        seq.repaintAllEdges();
      }
    };
    const surfaceOptions = computed(() => ({
      ...renderOptions.value,
      vertices: {
        ...renderOptions.value.vertices,
        ...vertices
      },
      edges: {
        ...renderOptions.value.edges,
        types: edgeTypes
      }
    }));
    return () => <div class="seq-app">
            <SurfaceProvider>{() => <>
                <aside class="seq-sidebar-left">
                    <div class="seq-section">
                        <div class="seq-section-title">Message Type</div>
                        <div class="seq-edge-mode-grid">
                            {MESSAGE_MODES.map(m => <button key={m.id} class={`seq-mode-btn ${activeEdgeType.value === m.id ? "active" : ""}`} onClick={() => activeEdgeType.value = m.id}>
                                    {m.label}
                                </button>)}
                        </div>
                        <p class="seq-hint">Drag along any dashed lifeline to connect.</p>
                    </div>

                    <div class="seq-section">
                        <div class="seq-section-title">Mermaid</div>
                        <button class="seq-btn seq-btn-full" onClick={() => mermaidOpen.value = true}>
                            Import / Export Mermaid
                        </button>
                    </div>

                    <PaletteComponent class="seq-palette" dataGenerator={paletteDataGenerator} groupIdentifier={d => d.type === TYPE_PARTICIPANT} onVertexAdded={onVertexAdded}>{() => <>
                        <div class="seq-section-title">Participants</div>
                        <div class="seq-palette-grid">
                            {STEREOTYPES.slice(0, 4).map(s => <div key={s.id} class="seq-palette-item" data-vjs-type={TYPE_PARTICIPANT} data-vjs-stereotype={s.id} data-vjs-name={s.label}>
                                    {s.label}
                                </div>)}
                        </div>

                        <div class="seq-section-title">Elements</div>
                        <div class="seq-palette-grid">
                            <div class="seq-palette-item" data-vjs-type={TYPE_ACTIVATION}>
                                Activation
                            </div>
                            <div class="seq-palette-item" data-vjs-type={TYPE_NOTE}>
                                Note
                            </div>
                            <div class="seq-palette-item" data-vjs-type={TYPE_FRAGMENT} data-vjs-operator="alt">
                                alt / else
                            </div>
                            <div class="seq-palette-item" data-vjs-type={TYPE_FRAGMENT} data-vjs-operator="loop">
                                loop
                            </div>
                            <div class="seq-palette-item" data-vjs-type={TYPE_FRAGMENT} data-vjs-operator="opt">
                                opt
                            </div>
                            <div class="seq-palette-item" data-vjs-type={TYPE_FRAGMENT} data-vjs-operator="par">
                                par
                            </div>
                        </div>
                    </>}</PaletteComponent>
                </aside>

                <main class="seq-canvas-wrap">
                    <SurfaceComponent ref={surfaceRef} model={model} options={surfaceOptions.value} url={props.url} class="seq-surface">{() => <>
                        <ControlsComponent />
                        <ExportControlsComponent />
                        <MiniviewComponent typeFunction={v => v.type} elementFilter={v => v.type !== TYPE_NOTE} />
                    </>}</SurfaceComponent>
                </main>

                <aside class="seq-sidebar-right">
                    <InspectorPanel seq={seq} />
                </aside>
            </>}</SurfaceProvider>

            {mermaidOpen.value && <MermaidModal seq={seq} surfaceRef={surfaceRef} onClose={() => mermaidOpen.value = false} />}
        </div>;
  }
});
export default App;
