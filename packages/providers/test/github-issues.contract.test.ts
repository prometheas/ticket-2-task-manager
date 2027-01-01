// @vitest-environment jsdom
import type { Detected } from '@t2tm/core';
import { sourceContract, type SourceFixtures } from '@t2tm/core/testing';
import { githubIssues } from '../src/sources/github-issues';

const detected: Detected = {
  instance: 'github.com',
  key: 'octo/demo#7',
  url: 'https://github.com/octo/demo/issues/7',
};

const fixtures: SourceFixtures = {
  detect: [
    { url: detected.url, expect: detected },
    {
      url: 'https://github.com/octo/demo/pull/12?diff=split#x',
      expect: { instance: 'github.com', key: 'octo/demo#12', url: 'https://github.com/octo/demo/pull/12' },
    },
    { url: 'https://github.com/octo/demo', expect: null },
    { url: 'https://github.com/orgs/acme/issues/3', expect: null },
    {
      url: 'http://localhost:4173/octo/demo/issues/7',
      expect: { instance: 'localhost:4173', key: 'octo/demo#7', url: 'http://localhost:4173/octo/demo/issues/7' },
    },
  ],
  page: {
    html: '<bdi class="js-issue-title"> Checkout fails </bdi><span class="State">Open</span>',
    detected,
    expect: { title: 'Checkout fails', status: 'Open' },
  },
  api: {
    response: {
      number: 7,
      title: 'Checkout fails',
      state: 'open',
      user: { login: 'octocat', id: 1, avatar_url: 'https://x.test/octocat.png' },
      assignee: { login: 'hubot', id: 2, avatar_url: 'https://x.test/hubot.png' },
      labels: [{ name: 'bug' }, { name: 'checkout' }],
      milestone: { due_on: '2027-01-15T07:00:00Z' },
      body: 'Steps to reproduce',
    },
    detected,
    expect: {
      title: 'Checkout fails',
      status: 'Open',
      type: 'Issue',
      labels: ['bug', 'checkout'],
      dueDate: '2027-01-15',
    },
  },
};

sourceContract(githubIssues, fixtures);
