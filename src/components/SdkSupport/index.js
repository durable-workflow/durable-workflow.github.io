import React from 'react';
import {translate} from '@docusaurus/Translate';

const {FEATURE_LABELS, SDKS, describe, featureNames, inlineText} = require('./support');

function localizedWords() {
  return {
    sdk: translate({id: 'sdkSupport.sdk', message: 'SDK'}),
    yes: translate({id: 'sdkSupport.yes', message: 'Yes'}),
    no: translate({id: 'sdkSupport.no', message: 'No'}),
    since: translate({id: 'sdkSupport.since', message: '{version} and later'}),
    optIn: translate({id: 'sdkSupport.optIn', message: 'opt-in'}),
    comma: translate({id: 'sdkSupport.comma', message: ', '}),
    colon: translate({id: 'sdkSupport.colon', message: ': '}),
    open: translate({id: 'sdkSupport.open', message: ' ('}),
    close: translate({id: 'sdkSupport.close', message: ')'}),
    features: {
      local_activities: translate({id: 'sdkSupport.localActivities', message: 'Local activities'}),
      worker_sessions: translate({id: 'sdkSupport.workerSessions', message: 'Worker sessions'}),
      sticky_execution: translate({id: 'sdkSupport.stickyExecution', message: 'Sticky execution'}),
      update_validators: translate({id: 'sdkSupport.updateValidators', message: 'Update validators'}),
      service_calls: translate({id: 'sdkSupport.serviceCalls', message: 'Cross-namespace service calls'}),
      timeout_cleanup_on_start: translate({id: 'sdkSupport.timeoutCleanupOnStart', message: 'Timeout cleanup on a start'}),
    },
  };
}

// <SdkSupport feature="local_activities" /> writes one line, for a table cell.
// <SdkSupport features="local_activities worker_sessions" /> writes a table.
export default function SdkSupport({feature, features}) {
  const words = localizedWords();
  if (feature) return <span>{inlineText(featureNames(feature)[0], words)}</span>;
  const names = featureNames(features);
  return (
    <table>
      <thead>
        <tr>
          <th>{words.sdk}</th>
          {names.map(name => <th key={name}>{words.features[name] ?? FEATURE_LABELS[name]}</th>)}
        </tr>
      </thead>
      <tbody>
        {Object.entries(SDKS).map(([sdk, label]) => (
          <tr key={sdk}>
            <td>{label}</td>
            {names.map(name => {
              const {text, option} = describe(name, sdk, words);
              return <td key={name}>{text}{option && <>{words.colon}<code>{option}</code></>}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
