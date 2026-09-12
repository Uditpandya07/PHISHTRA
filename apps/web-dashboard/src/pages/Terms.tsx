import SEO from '../components/SEO';
import { Scale } from 'lucide-react';

export default function Terms() {
  return (
    <div style={{ minHeight: '100vh', paddingTop: '100px', paddingBottom: '100px', background: '#030712' }}>
      <SEO 
        title="Terms of Service & Enterprise EULA" 
        description="Phishtra Enterprise Terms of Service, Master Services Agreement, and End User License Agreement." 
      />
      
      <div style={{ maxWidth: '900px', margin: '0 auto', padding: '0 24px', fontFamily: 'var(--font-sans)', color: '#94a3b8' }}>
        {/* Header Badge */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 16px', borderRadius: '9999px', background: 'rgba(6, 182, 212, 0.1)', border: '1px solid rgba(6, 182, 212, 0.25)', color: '#22d3ee', fontSize: '13px', fontWeight: 600, marginBottom: '20px' }}>
          <Scale style={{ width: '16px', height: '16px' }} />
          Enterprise Master Services Agreement & EULA
        </div>

        <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '42px', color: '#f8fafc', marginBottom: '12px', letterSpacing: '-0.02em', lineHeight: 1.2 }}>
          Terms of Service & Software License Agreement
        </h1>
        <p style={{ fontSize: '14px', color: '#64748b', marginBottom: '40px' }}>
          <strong>Last Revised:</strong> September 3, 2026 | <strong>Standard Form:</strong> Phishtra Enterprise EULA v2.4
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '36px', lineHeight: 1.8, fontSize: '15px' }}>
          
          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px' }}>
              1. Acceptance and Agreement
            </h2>
            <p>
              By accessing, installing, downloading, or deploying any component of the Phishtra Zero-Trust Anti-Phishing ecosystem (including browser extensions, desktop agent, mobile applications, rulepacks, or management APIs), you or the legal corporate entity you represent (&ldquo;Customer&rdquo; or &ldquo;Licensee&rdquo;) agree to be irrevocably bound by this Master Services Agreement (&ldquo;Agreement&rdquo;). If you do not agree to these terms, do not install or use the software.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px' }}>
              2. Enterprise License Grant & Restrictions
            </h2>
            <p>
              Subject to Customer&rsquo;s timely payment of applicable subscription fees and continuous compliance with this Agreement, Phishtra grants Customer a non-exclusive, non-transferable, revocable license to deploy and execute the software solely within Customer&rsquo;s internal corporate network and devices, up to the authorized seat quota.
            </p>
            <div style={{ background: 'rgba(255, 255, 255, 0.02)', border: '1px solid rgba(255, 255, 255, 0.06)', borderRadius: '8px', padding: '16px', marginTop: '12px' }}>
              <p style={{ color: '#e2e8f0', fontWeight: 600, marginBottom: '8px' }}>Prohibited Usages:</p>
              <ul style={{ paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <li>Decompiling, disassembling, or reverse engineering binary detection rules or cryptographic license algorithms, except to the extent permitted by applicable law.</li>
                <li>Redistributing, sublicensing, leasing, or providing Phishtra as a multi-tenant managed service bureau without prior written enterprise authorization.</li>
                <li>Bypassing or modifying offline cryptographic validation routines, Ed25519 signature checks, or hardware device binding controls.</li>
              </ul>
            </div>
          </section>

          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px' }}>
              3. Service Level Agreement (SLA) & Air-Gap Resilience
            </h2>
            <p>
              For enterprise licensing management infrastructure, Phishtra commits to an operational uptime of <strong>99.99%</strong>. Furthermore, because all detection heuristics and rule evaluation execute 100% locally on the endpoint, Customer&rsquo;s endpoints experience <strong>zero degradation or downtime</strong> during external network interruptions or cloud provider outages. Offline license grace periods guarantee uninterrupted endpoint security during air-gapped operations.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px' }}>
              4. Intellectual Property & Rulepack Ownership
            </h2>
            <p>
              All patents, copyrights, trade secrets, trademarks, heuristic rule models, neural network weights, and proprietary detection algorithms in Phishtra remain the sole and exclusive intellectual property of Phishtra Inc. and its licensors. Customer retains exclusive ownership of its own internal corporate policies and custom user whitelist/blacklist rules.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px' }}>
              5. Warranty Disclaimer & Limitation of Liability
            </h2>
            <p>
              Phishtra provides cutting-edge probabilistic and heuristic defense against deceptive links and zero-day phishing attacks. However, given the evolving nature of social engineering and adversary tactics, Phishtra does not warrant that the software will detect 100% of all potential cyber threats or that operation will be error-free.
            </p>
            <p style={{ marginTop: '12px' }}>
              TO THE MAXIMUM EXTENT PERMITTED BY LAW, IN NO EVENT SHALL PHISHTRA INC. BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR LOSS OF PROFITS, DATA, USE, OR GOODWILL. IN NO EVENT SHALL PHISHTRA&rsquo;S AGGREGATE LIABILITY EXCEED THE TOTAL SUBSCRIPTION FEES PAID BY CUSTOMER IN THE PRECEDING TWELVE (12) MONTHS.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px' }}>
              6. Export Control & Sanctions Compliance
            </h2>
            <p>
              The software and related cryptographic materials are subject to United States Export Administration Regulations (EAR) and international export laws. Customer certifies that it is not located in any embargoed destination, is not identified on denied party lists, and will not use the software for unauthorized proliferation activities.
            </p>
          </section>

          <section>
            <h2 style={{ color: '#f8fafc', fontSize: '22px', fontWeight: 600, marginBottom: '14px' }}>
              7. Governing Law & Dispute Resolution
            </h2>
            <p>
              This Agreement shall be governed by and construed in accordance with the laws of the State of Delaware, United States, without regard to conflicts of law principles. Any dispute arising out of this Agreement shall be resolved through binding commercial arbitration administered by JAMS.
            </p>
          </section>

        </div>
      </div>
    </div>
  );
}
