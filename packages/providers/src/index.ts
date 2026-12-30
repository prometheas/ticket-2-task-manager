import { Registry } from '@t2tm/core';
import { omnifocus } from './sinks/omnifocus';
import { jiraCloud } from './sources/jira-cloud';

export { omnifocus } from './sinks/omnifocus';
export { qs } from './sinks/url-scheme';
export { adfToText } from './sources/adf';
export { JiraApiError, jiraCloud } from './sources/jira-cloud';

export function createRegistry(): Registry {
  return new Registry().addSource(jiraCloud).addSink(omnifocus);
}
