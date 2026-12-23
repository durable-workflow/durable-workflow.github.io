import React from 'react';
import CodeBlock from '@theme/CodeBlock';
import TabItem from '@theme/TabItem';
import Tabs from '@theme/Tabs';
import Translate from '@docusaurus/Translate';
import excerpts from '@site/src/data/homepage-code.json';
import styles from './styles.module.css';

// scripts/sync-homepage-code.js copies the code from the SDK repositories.
// The language switch shares its choice with the quickstart.
export default function HomepageCode() {
  return (
    <div className={styles.code} data-homepage-code>
      <div className={styles.panel}>
        <Tabs groupId="quickstart-language" className={styles.tabs}>
          {excerpts.map(({language, label, code}) => (
            <TabItem key={language} value={language} label={label}>
              <CodeBlock language={language} className={styles.block}>{code}</CodeBlock>
            </TabItem>
          ))}
        </Tabs>
      </div>
      <p className={styles.caption}>
        <Translate id="homepage.code.caption">Stop the worker during the wait and start it again: the order ships, and nobody is charged twice.</Translate>
      </p>
    </div>
  );
}
