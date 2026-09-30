import { initTracker } from '@digitalscopelab/analytics'
import '@digitalscopelab/ui'
import './styles/motion.css'

import { createApp } from 'vue'

import App from './App.vue'
import { publicConfig } from './config'
import router from './router'

initTracker({ endpoint: publicConfig.analyticsEndpoint })

createApp(App).use(router).mount('#app')
