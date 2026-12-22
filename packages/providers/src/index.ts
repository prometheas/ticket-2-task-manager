import { Registry } from '@t2tm/core';
import { githubIssues } from './sources/github-issues';
import { jiraCloud } from './sources/jira-cloud';
import { omnifocus } from './sinks/omnifocus';
import { things } from './sinks/things';
import { todoist } from './sinks/todoist';

export { githubIssues, jiraCloud, omnifocus, things, todoist };

export function createRegistry(): Registry {
  return new Registry()
    .addSource(jiraCloud)
    .addSource(githubIssues)
    .addSink(omnifocus)
    .addSink(things)
    .addSink(todoist);
}
