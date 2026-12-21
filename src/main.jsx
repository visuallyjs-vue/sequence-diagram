import { createApp } from 'vue';
import { VisuallyJsPlugin } from '@visuallyjs/browser-ui-vue';
import './index.css';
import App from './App.jsx';
createApp(App, {
  url: '/dataset.json'
}).use(VisuallyJsPlugin).mount('#root');
