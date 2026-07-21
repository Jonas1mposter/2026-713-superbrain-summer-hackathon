import { createApp } from 'vue'
import { createPinia } from 'pinia'
import Vant from 'vant'
import 'vant/lib/index.css'
import App from './App.vue'
import router from './router'
import { APP_VERSION, BUILD_TIME } from './version'
import './styles/reset.css'

// 🚀 启动横幅：版本号 + build 时间（控制台一眼看到）
console.log(
  `%c🤖 志愿者导师 AI 匹配系统 %cv${APP_VERSION} %c(${BUILD_TIME})`,
  'background:#1989fa;color:#fff;padding:4px 8px;border-radius:4px 0 0 4px;font-weight:bold',
  'background:#fff;color:#1989fa;padding:4px 8px;border:1px solid #1989fa;font-weight:bold',
  'color:#969799;padding:4px 8px;border:1px solid #ebedf0;border-left:0;border-radius:0 4px 4px 0',
)

const app = createApp(App)

app.use(createPinia())
app.use(router)
app.use(Vant)

app.mount('#app')
