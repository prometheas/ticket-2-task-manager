import { Registry } from '@t2tm/core';
import { jiraCloud } from './sources/jira-cloud';

export { adfToText } from './sources/adf';
export { JiraApiError, jiraCloud } from './sources/jira-cloud';

export function createRegistry(): Registry {
  return new Registry().addSource(jiraCloud);
}
