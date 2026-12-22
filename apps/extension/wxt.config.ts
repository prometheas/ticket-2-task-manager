import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Ticket → Task (prototype)',
    short_name: 'Ticket2Task',
    description: 'Send tickets from Jira, GitHub and more to OmniFocus, Things, Todoist and more.',
    permissions: ['storage', 'activeTab', 'tabs', 'contextMenus', 'scripting'],
    host_permissions: [
      'https://*.atlassian.net/*',
      'https://github.com/*',
      'https://api.github.com/*',
      'https://api.todoist.com/*',
      'http://localhost/*',
      'http://127.0.0.1/*',
    ],
    optional_host_permissions: ['https://*/*'],
    commands: {
      'send-ticket': {
        suggested_key: { default: 'Alt+Shift+S' },
        description: 'Send the ticket on this page to your default task app',
      },
    },
    browser_specific_settings: {
      gecko: { id: 'ticket-2-task-manager@prometheas.com' },
    },
  },
});
