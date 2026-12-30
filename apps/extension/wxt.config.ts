import { defineConfig } from 'wxt';
import { MATCHES } from './utils/manifest';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Ticket → Task',
    short_name: 'Ticket2Task',
    description: 'Send the ticket on this page to your task app.',
    permissions: ['storage'],
    host_permissions: MATCHES,
  },
});
