import React from 'react';
import Head from '@docusaurus/Head';
import Link from '@docusaurus/Link';
import Translate, {translate} from '@docusaurus/Translate';
import Layout from '@theme/Layout';
import HomepageFeatures from '@site/src/components/HomepageFeatures';
import HomepageProblems from '@site/src/components/HomepageProblems';
import identityLinks from '@site/static/identity/links.json';
import stableReleases from '@site/static/stable-releases.json';
import styles from './index.module.css';

const sdkLanguages = [
  ['go', 'Go'],
  ['php', 'PHP'],
  ['python', 'Python'],
  ['rust', 'Rust'],
  ['typescript', 'TypeScript'],
];

const softwareApplication = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Durable Workflow',
  url: identityLinks.home,
  description: 'An open source, self-hosted durable execution engine with first-party SDKs for Go, PHP, Python, Rust, and TypeScript.',
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'Linux',
  softwareVersion: stableReleases.artifacts.server,
  softwareHelp: {'@type': 'CreativeWork', url: identityLinks.docs},
  license: 'https://github.com/durable-workflow/server/blob/main/LICENSE',
  isAccessibleForFree: true,
  offers: {'@type': 'Offer', price: '0', priceCurrency: 'USD'},
  publisher: {'@type': 'Organization', name: 'Durable Workflow', url: identityLinks.home, sameAs: [identityLinks.github]},
};

function HomepageHeader() {
  return (
    <header className={styles.heroBanner}>
      <div className={`container ${styles.heroGrid}`}>
        <div>
          <p className="dw-eyebrow"><Translate id="identity.durableExecution">Durable execution</Translate></p>
          <h1><Translate id="identity.heroTitle">Work that keeps going.</Translate></h1>
          <p className={styles.lede}><Translate id="homepage.problemLede">Write a process with many steps as ordinary code. After a crash, a deploy or a three-day wait, it carries on where it stopped.</Translate></p>
          <p className={styles.description}><Translate id="homepage.problemDescription">An open source durable execution engine for Go, PHP, Python, Rust, and TypeScript. Host the Server yourself and connect workers over plain HTTP.</Translate></p>
          <div className={styles.buttons}>
            <Link className="button button--primary" data-homepage-action="get-started" data-action-priority="primary" to="/docs/introduction/">
              <Translate id="homepage.getStarted">Get started</Translate><span aria-hidden="true"> →</span>
            </Link>
          </div>
        </div>
        <div className={styles.startCard}>
          <p className="dw-eyebrow"><Translate id="identity.startEyebrow">Your next step</Translate></p>
          <h2><Translate id="identity.startTitle">Start where you build.</Translate></h2>
          {sdkLanguages.map(([language, label]) => (
            <Link key={language} className={styles.startLink} to={identityLinks[language]}>
              <span><strong>{label}</strong><small><Translate id="identity.sdkGuide">SDK guide and API reference</Translate></small></span><span aria-hidden="true">↗</span>
            </Link>
          ))}
        </div>
      </div>
    </header>
  );
}

export default function Home() {
  const description = translate({id: 'homepage.problemDescription', message: 'An open source durable execution engine for Go, PHP, Python, Rust, and TypeScript. Host the Server yourself and connect workers over plain HTTP.'});
  return (
    <Layout title={translate({id: 'identity.heroTitle', message: 'Work that keeps going.'})} description={description}>
      <Head><meta property="og:title" content="Durable Workflow" /><meta name="twitter:title" content="Durable Workflow" /><script type="application/ld+json">{JSON.stringify(softwareApplication)}</script></Head>
      <main>
        <HomepageHeader />
        <HomepageProblems />
        <HomepageFeatures />
      </main>
    </Layout>
  );
}
