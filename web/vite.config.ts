import vinext from 'vinext';
import {defineConfig} from 'vite';
import {cloudflare} from '@cloudflare/vite-plugin';

export default defineConfig({
  server: {host:'127.0.0.1',port:5173,strictPort:true},
  plugins: [vinext(),cloudflare({
    viteEnvironment:{name:'rsc',childEnvironments:['ssr']},
    inspectorPort:false,
    config:{
      name:'mmi-local-demo',main:'./demo-worker.ts',compatibility_date:'2026-05-15',
      compatibility_flags:['nodejs_compat'],
      d1_databases:[{binding:'DB',database_name:'mmi-demo',database_id:'00000000-0000-4000-8000-000000000000'}],
      r2_buckets:[{binding:'BUCKET',bucket_name:'mmi-demo-media'}]
    }
  })]
});
