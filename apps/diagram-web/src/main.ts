import { initTracker } from '@digitalscopelab/analytics'
import '@digitalscopelab/ui'

import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from './App.vue'
import { publicConfig } from './config'
import router from './router'

initTracker({ endpoint: publicConfig.analyticsEndpoint })

createApp(App).use(createPinia()).use(router).mount('#app')
