import { Registry } from '@t2tm/core';
import { appleReminders } from './sinks/apple-reminders';
import { omnifocus } from './sinks/omnifocus';
import { githubIssues } from './sources/github-issues';
import { jiraCloud } from './sources/jira-cloud';

export { appleReminders, reminderPayload } from './sinks/apple-reminders';
export { omnifocus } from './sinks/omnifocus';
export { qs } from './sinks/url-scheme';
export { vtodo } from './sinks/vtodo';
export { adfToText } from './sources/adf';
export { GitHubApiError, githubIssues } from './sources/github-issues';
export { JiraApiError, jiraCloud } from './sources/jira-cloud';

export function createRegistry(): Registry {
  return new Registry()
    .addSource(jiraCloud)
    .addSource(githubIssues)
    .addSink(omnifocus)
    .addSink(appleReminders);
}
