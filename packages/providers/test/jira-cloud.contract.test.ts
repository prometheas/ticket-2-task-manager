// @vitest-environment jsdom
import type { Detected } from '@t2tm/core';
import { sourceContract, type SourceFixtures } from '@t2tm/core/testing';
import { jiraCloud } from '../src/sources/jira-cloud';

const detected: Detected = {
  instance: 'acme.atlassian.net',
  key: 'ACME-12',
  url: 'https://acme.atlassian.net/browse/ACME-12',
};

const fixtures: SourceFixtures = {
  detect: [
    { url: detected.url, expect: detected },
    {
      url: 'https://jira.corp.example/browse/OPS-1',
      instances: ['jira.corp.example'],
      expect: { instance: 'jira.corp.example', key: 'OPS-1', url: 'https://jira.corp.example/browse/OPS-1' },
    },
    { url: 'https://jira.corp.example/browse/OPS-1', expect: null },
    { url: 'https://acme.atlassian.net/jira/dashboards', expect: null },
  ],
  page: {
    html:
      '<h1 data-testid="issue.views.issue-base.foundation.summary.heading"> Fix login </h1>' +
      '<span data-testid="issue.views.issue-base.foundation.status.status-field-wrapper">In Progress</span>',
    detected,
    expect: { title: 'Fix login', status: 'In Progress' },
  },
  api: {
    response: {
      key: 'ACME-12',
      fields: {
        summary: 'Fix login',
        status: { name: 'In Progress' },
        issuetype: { name: 'Bug' },
        priority: { name: 'High' },
        assignee: {
          accountId: 'abc',
          displayName: 'Demo User',
          emailAddress: 'demo@example.com',
          avatarUrls: { '48x48': 'https://x.test/demo.png' },
        },
        reporter: null,
        labels: ['frontend', 'safari'],
        duedate: '2027-01-15',
        project: { key: 'ACME', name: 'Acme' },
        description: null,
      },
    },
    detected,
    expect: { title: 'Fix login', status: 'In Progress', labels: ['frontend', 'safari'] },
  },
};

sourceContract(jiraCloud, fixtures);
