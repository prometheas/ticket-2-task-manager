import { defineConfig } from 'wxt';
import { buildManifest } from './utils/manifest';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: ({ browser, manifestVersion }) => buildManifest({ browser, manifestVersion }),
});
