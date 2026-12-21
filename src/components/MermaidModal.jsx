import { nextTick, defineComponent, Teleport, shallowRef } from 'vue';
import { exportMermaid, importMermaid } from "../sequence/mermaid-codec.js";
const MermaidModal = defineComponent({
  name: "MermaidModal",
  inheritAttrs: false,
  props: ["seq", "surfaceRef", "onClose"],
  setup(props) {
    const tab = shallowRef("export");
    const copied = shallowRef(false);
    const importText = shallowRef(exportMermaid(props.seq.model.exportData(), {
      autoNumber: props.seq.autoNumber
    }));
    const feedback = shallowRef(null);
    const fileInputRef = shallowRef(null);
    return () => {
      const exportedText = exportMermaid(props.seq.model.exportData(), {
        autoNumber: props.seq.autoNumber
      });
      const handleCopy = async () => {
        try {
          await navigator.clipboard.writeText(exportedText);
          copied.value = true;
          setTimeout(() => copied.value = false, 1800);
        } catch {
          feedback.value = {
            type: "error",
            message: "Clipboard copy failed — select and copy manually."
          };
        }
      };
      const handleDownload = () => {
        const blob = new Blob([exportedText], {
          type: "text/plain;charset=utf-8"
        });
        const href = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = href;
        a.download = "sequence-diagram.mmd";
        a.click();
        URL.revokeObjectURL(href);
      };
      const handleFileLoad = e => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
          importText.value = String(reader.result || "");
          feedback.value = null;
        };
        reader.readAsText(file);
        e.target.value = "";
      };
      const handleImport = async () => {
        const {
          data,
          autoNumber,
          warnings
        } = importMermaid(importText.value);
        if (data.groups.length === 0 && data.edges.length === 0 && data.nodes.length === 0) {
          feedback.value = {
            type: "error",
            message: "No participants, messages, or notes found in the Mermaid input."
          };
          return;
        }
        props.seq.setAutoNumber(autoNumber);
        props.seq.model.clear();
        await nextTick();
        props.seq.model.load({
          data
        });
        const surface = props.surfaceRef.value?.surface;
        if (surface) {
          setTimeout(() => surface.zoomToFit?.(), 0);
        }
        if (warnings.length > 0) {
          feedback.value = {
            type: "warning",
            message: `Imported with ${warnings.length} warning(s): ${warnings.slice(0, 3).join("; ")}`
          };
        } else {
          props.onClose();
        }
      };
      return <Teleport to="body">{<div class="seq-modal-backdrop" onClick={props.onClose} onWheel={e => e.stopPropagation()}>
            <div class="seq-modal" onClick={e => e.stopPropagation()}>
                <div class="seq-modal-header">
                    <h3>Mermaid Sequence Diagram</h3>
                    <button class="seq-modal-close" onClick={props.onClose} aria-label="Close">×</button>
                </div>

                <div class="seq-modal-tabs">
                    <button class={`seq-modal-tab ${tab.value === "export" ? "active" : ""}`} onClick={() => {
                tab.value = "export";
                feedback.value = null;
              }}>
                        Export
                    </button>
                    <button class={`seq-modal-tab ${tab.value === "import" ? "active" : ""}`} onClick={() => {
                tab.value = "import";
                feedback.value = null;
              }}>
                        Import
                    </button>
                </div>

                {tab.value === "export" ? <div class="seq-modal-body">
                        <textarea class="seq-mermaid-code" readOnly value={exportedText} rows={16} />
                        {feedback.value && <div class={`seq-modal-feedback ${feedback.value.type}`}>
                                {feedback.value.message}
                            </div>}
                        <div class="seq-modal-actions">
                            <button class="seq-btn" onClick={handleCopy}>
                                {copied.value ? "Copied!" : "Copy Mermaid"}
                            </button>
                            <button class="seq-btn seq-btn-primary" onClick={handleDownload}>
                                Download .mmd
                            </button>
                        </div>
                    </div> : <div class="seq-modal-body">
                        <textarea class="seq-mermaid-code" value={importText.value} onInput={e => {
                importText.value = e.target.value;
                feedback.value = null;
              }} placeholder={"sequenceDiagram\n    actor Alice\n    participant Bob\n    Alice->>Bob: Hello Bob"} rows={16} />
                        {feedback.value && <div class={`seq-modal-feedback ${feedback.value.type}`}>
                                {feedback.value.message}
                            </div>}
                        <div class="seq-modal-actions">
                            <input ref={fileInputRef} type="file" accept=".mmd,.mermaid,.txt" style={{
                  display: "none"
                }} onChange={handleFileLoad} />
                            <button class="seq-btn" onClick={() => fileInputRef.value?.click()}>
                                Load .mmd File
                            </button>
                            <button class="seq-btn seq-btn-primary" onClick={handleImport}>
                                Import to Canvas
                            </button>
                        </div>
                    </div>}
            </div>
        </div>}</Teleport>;
    };
  }
});
export default MermaidModal;
