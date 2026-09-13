import { initTracker } from '@digitalscopelab/analytics'
import '@digitalscopelab/ui'

import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from './App.vue'
import { publicConfig } from './config'
import { installBrowserTextMeasurer } from './geometry/text-measure'
import router from './router'

initTracker({ endpoint: publicConfig.analyticsEndpoint })

// T04/D05：等待字体就绪后切换到真实字体测量（启发式先兜底，保证首屏布局可用）
void installBrowserTextMeasurer()

createApp(App).use(createPinia()).use(router).mount('#app')
