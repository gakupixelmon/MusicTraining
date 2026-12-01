import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function offlinePlugin():Plugin {
  return {name:'oto-offline-shell',generateBundle(_options,bundle){
    const assets=Object.keys(bundle).filter((file)=>/\.(?:js|css|svg|png|webp|woff2?)$/.test(file)).map((file)=>`/${file}`)
    const precache=['/','/manifest.webmanifest','/icon.svg','/pitch-capture-processor.js',...assets]
    const source=`const CACHE='oto-shell-v2';const PRECACHE=${JSON.stringify(precache)};self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(PRECACHE)).then(()=>self.skipWaiting())));self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));self.addEventListener('fetch',event=>{if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;event.respondWith(caches.match(event.request,{ignoreVary:true}).then(cached=>cached||fetch(event.request).then(response=>{if(response.ok)caches.open(CACHE).then(cache=>cache.put(event.request,response.clone()));return response}).catch(()=>event.request.mode==='navigate'?caches.match('/'):Promise.reject(new Error('offline')))))});`
    this.emitFile({type:'asset',fileName:'sw.js',source})
  }}
}
export default defineConfig({
  plugins: [react(),offlinePlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/vexflow/') && (id.includes('bravura') || id.includes('common_metrics'))) return 'vexflow-bravura'
          if (id.includes('/node_modules/vexflow/')) return 'vexflow-core'
          if (id.includes('/node_modules/@tonejs/midi/')) return 'tone-midi'
          if (id.includes('/node_modules/tone/')) return 'tone'
          if (id.includes('/node_modules/@tonaljs/')) return 'tonal'
          return undefined
        },
      },
    },
  },
})
