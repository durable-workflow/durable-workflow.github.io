import React from 'react';
import Link from '@docusaurus/Link';
import Translate from '@docusaurus/Translate';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {useLocation} from '@docusaurus/router';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import links from '@site/static/identity/links.json';

const sdkLanguages = [
  ['go', 'Go'],
  ['php', 'PHP'],
  ['python', 'Python'],
  ['rust', 'Rust'],
  ['typescript', 'TypeScript'],
];

export default function Footer() {
  const {i18n: {currentLocale, defaultLocale}} = useDocusaurusContext();
  const {pathname} = useLocation();
  const prefix = currentLocale === defaultLocale ? '/docs/' : `/${currentLocale}/docs/`;
  const currentDocs = pathname.startsWith(prefix) && !pathname.startsWith(`${prefix}1.x/`);
  const llmDocs = currentDocs ? '/llms-full-2.0.txt' : '/llms-full.txt';
  return (
    <footer className="dw-footer">
      <div className="container">
        <div className="dw-footer-grid">
          <div>
            <Link to="/" className="dw-footer-brand"><span className="dw-logo-chip"><img src={useBaseUrl('/img/logo.svg')} width="28" height="28" alt="" /></span>Durable Workflow</Link>
            <p><Translate id="homepage.tagline">Durable execution for Go, PHP, Python, Rust, and TypeScript.</Translate></p>
          </div>
          <div><h2>SDKs</h2><ul>{sdkLanguages.map(([name, label]) => <li key={name}><a href={links[name]}>{label}</a></li>)}</ul></div>
          <div>
            <h2><Translate id="identity.run">Run</Translate></h2>
            <ul>
              <li><Link to="/docs/polyglot/server/"><Translate id="identity.selfHosted">Self-hosted Server</Translate></Link></li>
              <li><a href={`https://durable-workflow.com${llmDocs}`}>LLM Docs</a></li>
            </ul>
          </div>
          <div>
            <h2><Translate id="identity.project">Project</Translate></h2>
            <ul>
              <li><a href={links.github}>GitHub</a></li>
              <li><Link to="/docs/compatibility/"><Translate id="identity.compatibility">Version compatibility</Translate></Link></li>
              <li><a href="https://discord.gg/xu5aDDpqVy">Discord</a> · <a href="https://x.com/DurableWorkflow">X</a></li>
              <li><Link to="/blog/">Blog</Link></li>
            </ul>
          </div>
        </div>
        <div className="dw-footer-bottom"><span>© {new Date().getFullYear()} Durable Workflow</span></div>
      </div>
    </footer>
  );
}
