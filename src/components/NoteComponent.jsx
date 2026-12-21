import { defineComponent } from 'vue';
const NoteComponent = defineComponent({
  name: "NoteComponent",
  inheritAttrs: false,
  props: ["ctx"],
  setup(props) {
    return () => {
      const {
        data
      } = props.ctx;
      return <div class="seq-note" style={{
        width: `${data.width ?? 160}px`,
        minHeight: `${data.height ?? 56}px`
      }}>
            <div class="seq-note-fold" />
            <div class="seq-note-text">{data.text || "Note..."}</div>
        </div>;
    };
  }
});
export default NoteComponent;
