import React from 'react';
import Link from '@docusaurus/Link';
import Translate from '@docusaurus/Translate';
import styles from './styles.module.css';

const problems = [
  {
    to: '/docs/queues-vs-workflows/#partial-failures',
    title: <Translate id="homepage.problems.queue.title">My job retries, and charges the card twice</Translate>,
    answer: <Translate id="homepage.problems.queue.answer">Save each finished step, so a retry repeats only the one that failed.</Translate>,
  },
  {
    to: '/docs/workflow-patterns/#status-column-and-cron',
    title: <Translate id="homepage.problems.status.title">A cron job sweeps my status column</Translate>,
    answer: <Translate id="homepage.problems.status.answer">Give each record a process that waits, reminds and finishes on its own.</Translate>,
  },
  {
    to: '/docs/workflow-patterns/#approval-with-deadline',
    title: <Translate id="homepage.problems.approval.title">Someone has to approve this first</Translate>,
    answer: <Translate id="homepage.problems.approval.answer">Wait for days without holding a worker, then ask the next person.</Translate>,
  },
  {
    to: '/docs/workflow-patterns/#ai-agent-loop',
    title: <Translate id="homepage.problems.agent.title">My AI agent crashed on turn 14</Translate>,
    answer: <Translate id="homepage.problems.agent.answer">Carry on from the last recorded turn instead of paying for them all again.</Translate>,
  },
  {
    to: '/docs/workflow-patterns/#distributed-saga',
    title: <Translate id="homepage.problems.saga.title">One service failed after two succeeded</Translate>,
    answer: <Translate id="homepage.problems.saga.answer">Undo the finished steps in reverse, across services and languages.</Translate>,
  },
  {
    to: '/docs/workflow-patterns/#serverless-timeout',
    title: <Translate id="homepage.problems.serverless.title">My function runs out of time</Translate>,
    answer: <Translate id="homepage.problems.serverless.answer">Start the work, return at once, and let a worker finish it.</Translate>,
  },
];

export default function HomepageProblems() {
  return (
    <section className={styles.problems} aria-labelledby="homepage-problems">
      <div className="container">
        <h2 id="homepage-problems"><Translate id="homepage.problems.heading">Start from the problem you have.</Translate></h2>
        <ul className={styles.grid}>
          {problems.map(({to, title, answer}) => (
            <li key={to}>
              <Link className={styles.problem} to={to}>
                <strong>{title}</strong>
                <span>{answer}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className={styles.guides}>
          <Link to="/docs/queues-vs-workflows/"><Translate id="homepage.problems.queuesGuide">Do I need a workflow, or is a queue enough?</Translate></Link>
          <Link to="/docs/comparing-workflow-engines/"><Translate id="homepage.problems.compareGuide">Compare with Temporal, Airflow and others</Translate></Link>
        </p>
      </div>
    </section>
  );
}
