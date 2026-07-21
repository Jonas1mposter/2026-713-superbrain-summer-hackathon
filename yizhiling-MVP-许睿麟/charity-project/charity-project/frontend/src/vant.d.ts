// 让 vue-tsc 在模板中识别全局注册的 Vant 组件（app.use(Vant) 方式）。
// 仅作为类型兜底，不影响运行时。
import 'vue'

declare module 'vue' {
  interface GlobalComponents {
    [name: string]: any
  }
}
