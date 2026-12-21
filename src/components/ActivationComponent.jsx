import { defineComponent } from 'vue';
const ActivationComponent = defineComponent({
  name: "ActivationComponent",
  inheritAttrs: false,
  props: ["ctx"],
  setup(props) {
    return () => {
      const {
        data
      } = props.ctx;
      return <div class="seq-activation" data-vjs-target="true" data-vjs-resizable-x="false" style={{
        width: `${data.width ?? 14}px`,
        height: `${data.height ?? 80}px`
      }} title="Drag vertically or resize top/bottom borders" />;
    };
  }
});
export default ActivationComponent;
