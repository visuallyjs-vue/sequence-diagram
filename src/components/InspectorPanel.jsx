import { defineComponent, shallowRef, watch, onMounted, triggerRef } from 'vue';
import { isEdge, isGroup } from "@visuallyjs/browser-ui";
import { InspectorComponent } from "@visuallyjs/browser-ui-vue";
import { EDGE_ASYNC, EDGE_CREATE, EDGE_REPLY, EDGE_SYNC, FRAGMENT_OPERATORS, STEREOTYPES, TYPE_ACTIVATION, TYPE_FRAGMENT, TYPE_NOTE, TYPE_PARTICIPANT } from "../sequence/constants.js";
const InspectorPanel = defineComponent({
  name: "InspectorPanel",
  inheritAttrs: false,
  props: ["seq"],
  setup(props) {
    const revision = shallowRef(0);
    onMounted(() => watch([() => props.seq], (_, __, onCleanup) => {
      const cleanup = (() => {
        if (!props.seq) return;
        return props.seq.subscribe(() => revision.value = revision.value + 1);
      })();
      if (typeof cleanup === "function") onCleanup(cleanup);
    }, {
      immediate: true,
      flush: "post"
    }));
    const renderEmptyContent = () => <>
            <h3>Inspector</h3>
            <p class="seq-inspector-empty">
                Select a participant, message, activation bar, fragment, or note to edit its properties.
            </p>
            <div class="seq-inspector-toggles">
                <label>
                    <input type="checkbox" checked={props.seq.autoNumber} onChange={e => props.seq.setAutoNumber(e.target.checked)} />
                    Auto-number messages
                </label>
                <label>
                    <input type="checkbox" checked={props.seq.shiftSubsequentOnDrag} onChange={e => props.seq.setShiftSubsequent(e.target.checked)} />
                    Push subsequent messages on drag
                </label>
            </div>
        </>;
    const selection = shallowRef(null);
    function updateSelection(value) {
      selection.value = value;
      triggerRef(selection);
    }
    const renderSelection = (selected, model) => {
      const edgeSelected = isEdge(selected);
      const groupSelected = isGroup(selected);
      const nodeSelected = !edgeSelected && !groupSelected;
      const deleteSelected = () => {
        if (edgeSelected) model.removeEdge(selected);else if (groupSelected) model.removeGroup(selected);else model.removeNode(selected);
        model.clearSelection();
        props.seq.refreshDisplayLabels();
        props.seq.emit();
      };
      return <>
                        <div class="seq-inspector-header">
                            <h3>{selected.type}</h3>
                            <button class="seq-btn-danger" onClick={deleteSelected}>Delete</button>
                        </div>

                        {groupSelected && selected.type === TYPE_PARTICIPANT && <div class="seq-inspector-fields">
                                <label>
                                    Name
                                    <input type="text" vjs-att="name" />
                                </label>
                                <label>
                                    Stereotype
                                    <select vjs-att="stereotype">
                                        {STEREOTYPES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                                    </select>
                                </label>
                                <label class="seq-checkbox">
                                    <input type="checkbox" checked={typeof selected.data.destroyedAtY === "number"} onChange={e => {
              model.updateGroup(selected, {
                destroyedAtY: e.target.checked ? (selected.data.height ?? 600) - 40 : null
              });
              props.seq.emit();
            }} />
                                    Destroyed (X stop)
                                </label>
                            </div>}

                        {edgeSelected && <div class="seq-inspector-fields">
                                <label>
                                    Message Label
                                    <input type="text" vjs-att="label" />
                                </label>
                                <label>
                                    Message Type
                                    <select value={selected.type} onChange={e => props.seq.setMessageType(selected, e.target.value)}>
                                        <option value={EDGE_SYNC}>Synchronous Call</option>
                                        <option value={EDGE_REPLY}>Reply (Dashed)</option>
                                        <option value={EDGE_ASYNC}>Asynchronous</option>
                                        <option value={EDGE_CREATE}>Create (&laquo;create&raquo;)</option>
                                    </select>
                                </label>
                                <label>
                                    Y Position
                                    <input type="number" value={Math.round(selected.data.y ?? 100)} onInput={e => props.seq.commitMessageMove(selected, Number(e.target.value))} />
                                </label>
                            </div>}

                        {nodeSelected && selected.type === TYPE_FRAGMENT && <div class="seq-inspector-fields">
                                <label>
                                    Operator
                                    <select vjs-att="operator">
                                        {FRAGMENT_OPERATORS.map(op => <option key={op} value={op}>{op}</option>)}
                                    </select>
                                </label>
                                {(selected.data.compartments || []).map((comp, idx) => <label key={idx}>
                                        Guard {idx + 1}
                                        <input type="text" value={comp.guard || ""} onInput={e => {
              const next = (selected.data.compartments || []).map((c, i) => i === idx ? {
                ...c,
                guard: e.target.value
              } : c);
              model.updateNode(selected, {
                compartments: next
              });
              props.seq.emit();
            }} />
                                    </label>)}
                                <button class="seq-btn" onClick={() => {
            const next = [...(selected.data.compartments || []), {
              guard: "[else]"
            }];
            model.updateNode(selected, {
              compartments: next
            });
            props.seq.emit();
          }}>
                                    + Add Compartment
                                </button>
                            </div>}

                        {nodeSelected && selected.type === TYPE_NOTE && <div class="seq-inspector-fields">
                                <label>
                                    Note Text
                                    <textarea rows={4} vjs-att="text" />
                                </label>
                            </div>}

                        {nodeSelected && selected.type === TYPE_ACTIVATION && <div class="seq-inspector-fields">
                                <p class="seq-inspector-empty">
                                    Drag vertically along the lifeline or drag the top/bottom border handles to resize.
                                </p>
                            </div>}
                    </>;
    };
    return () => {
      void revision.value;
      return <InspectorComponent class="seq-inspector" multipleSelections={false} afterUpdate={() => props.seq.refreshDisplayLabels()} onUpdate:modelValue={updateSelection}>{() => selection.value != null ? renderSelection(selection.value, props.seq.model) : renderEmptyContent()}</InspectorComponent>;
    };
  }
});
export default InspectorPanel;
