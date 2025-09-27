# Live Monitoring Dashboard Replication Solution

## Objectives
- Connect the existing Oracle middleware schema to a replication pipeline feeding a dedicated dashboard schema.
- Deliver sub-minute synchronization so the dashboard reflects live production activity without impacting the source workload.
- Provide a scoped data model tailored to the monitoring use cases plus custom user management.
- Expose secure authentication flows with token issuance for dashboard and API clients.

## Target Architecture
- Source: production Oracle database, middleware schema (read-only access for replication user).
- Change capture: preferred Oracle GoldenGate; alternatives include Oracle Data Guard logical standby or the Debezium Oracle connector (LogMiner or XStream) if licensing is constrained.
- Transport: replication extracts filtered tables/columns, pushes change events through GoldenGate trail, Data Guard apply, or Debezium Kafka topics.
- Target: dedicated Oracle schema ("DASHBOARD") sized for dashboard-specific tables, materialized views, and user/auth tables.
- Service layer: REST/GraphQL API or microservice polling the target schema, issuing tokens, and serving the dashboard UI; optional WebSocket/SSE for live updates.
- Monitoring: replication lag metrics, heartbeat table, alerting hooks, and nightly validation jobs comparing source vs target row counts and checksums.

## Data Scope & Modeling
- Mirror only tables and columns the dashboard consumes; consider aggregated/materialized views for time-series metrics.
- Introduce staging tables if transformation or denormalization is needed before loading final presentation tables.
- Index dashboard fact tables on primary filter fields (timestamp, status, asset id, etc.) to keep UI queries sub-second.
- Create supporting dimension tables (ex: equipment, regions) within the target schema to avoid cross-database joins.

## User & Authentication Design
- User table fields: id (sequence or GUID), username, email, password_hash, salt, role, status, created_at, updated_at, last_login, locked_until.
- Hash passwords with Argon2id, bcrypt, or PBKDF2 (minimum 310,000 iterations); enforce strong password policy and rotation.
- Store refresh tokens (opaque random strings) in a user_sessions table: token_id, user_id, issued_at, expires_at, revoked_at, client_fingerprint.
- Issue short-lived JWT access tokens (5-15 minutes) signed with HS256 or RS256; keep signing keys in a secure vault (HashiCorp Vault, Oracle Wallet, or KMS).
- Implement session revocation, login rate limiting, IP/device audit logging, and optional MFA hooks.

## Security & Compliance Considerations
- Restrict replication user to minimal privileges (SELECT on needed tables, FLASHBACK if using LogMiner, EXECUTE on dbms_logmnr packages).
- Encrypt replication trails and service-to-database traffic (Oracle Native Network Encryption or TLS).
- Segment the dashboard schema on separate tablespaces with frequent backups and retention aligned to compliance requirements.
- Log every authentication event and privileged data access for audit readiness.

## Step-by-Step Implementation Guide

### Step 0. Project Kickoff & Access
1. Confirm stakeholders, data owners, and dashboard use cases.
2. Obtain documentation for the middleware schema (DDL, ERDs, growth rates).
3. Provision accounts for DBAs, replication engineers, and developers with least-privilege access.

### Step 1. Requirements & Data Mapping
1. List the dashboard KPIs, widgets, and latency targets.
2. Build a data inventory: source tables/columns, filters, transformations, retention windows.
3. Define the target schema DDL (tables, indexes, views, sequences) and user/auth tables.
4. Validate the model with business owners before implementation.

### Step 2. Environment Preparation
1. Create the DASHBOARD schema (or separate Oracle instance) with dedicated tablespaces and quotas.
2. Set up network connectivity, firewall rules, and service accounts between source and target environments.
3. Install replication tooling:
   - GoldenGate hub or Microservices Architecture on a middle-tier host.
   - For Data Guard: configure logical standby; for Debezium: deploy Kafka/connect, enable supplemental logging on source.
4. Configure monitoring stack (OEM, Prometheus exporters, or custom scripts) to collect lag and error metrics.

### Step 3. Initial Load
1. Take a consistent snapshot of required tables (Oracle Data Pump, GoldenGate initial load, or custom export scripts).
2. Load snapshot into staging tables within the target schema.
3. Run validation queries (row counts, checksums) against source to confirm baseline consistency.
4. Switch application reads to final target tables only after validation passes.

### Step 4. Continuous Replication
1. Enable supplemental logging and necessary redo retention on the source tables.
2. Start capture processes (GoldenGate extract, Data Guard apply, or Debezium connector) filtered to target tables/columns.
3. Apply changes to target tables through integrated replicat, SQL apply, or Kafka consumer service with idempotent upserts.
4. Implement conflict handling (primary key dedupe, heartbeat reconciliation) and alerting when lag exceeds SLA thresholds.
5. Document runbooks for starting/stopping extract and apply processes, failover, and schema evolution.

### Step 5. Dashboard Service Layer
1. Build API service (Java/Spring, Node.js/Nest, .NET, etc.) connecting to the target schema using read-only credentials for dashboard queries.
2. Implement data access layer with prepared statements, caching, and pagination to handle bursty UI traffic.
3. Expose endpoints for metrics, filters, and time-series data; optionally provide WebSocket/SSE for push updates based on triggers.
4. Add integration tests to ensure queries return expected structures and latency.

### Step 6. Authentication & User Management
1. Implement registration/admin provisioning workflows writing to the users table; enforce email verification if applicable.
2. Add password hashing, credential validation, account lockout, and audit logging.
3. Build token issuance endpoints: /auth/login, /auth/refresh, /auth/logout, with rotating refresh tokens stored in user_sessions.
4. Protect dashboard and API routes with middleware validating JWT access tokens and checking user roles/permissions.
5. Schedule periodic key rotation and automate revocation when credentials are compromised or roles change.

### Step 7. Validation & Performance Testing
1. Run end-to-end replication tests by generating sample transactions in the middleware schema and timing propagation.
2. Execute load testing on the dashboard API (JMeter, k6) to ensure queries stay within SLA under expected concurrency.
3. Perform security testing: OWASP ASVS checks, SQL injection tests, and credential brute-force simulations.
4. Document testing results, fix defects, and re-run until acceptance criteria pass.

### Step 8. Go-Live & Operations
1. Schedule production cutover window to enable live replication and point the dashboard service to the target schema.
2. Enable observability dashboards alerting on replication lag, API latency, authentication failures, and database health.
3. Train support/on-call teams on runbooks for replication restarts, schema migrations, and security incidents.
4. Establish a quarterly review for schema changes, capacity planning, and security posture.

## Operational Runbooks & Maintenance
- **Schema changes:** coordinate DDL via upgrade scripts applied first to source, then target; version-control using Liquibase/Flyway.
- **Disaster recovery:** ensure target schema backups plus replication trail retention; test restore/rewind procedures regularly.
- **Key rotation:** maintain automated process for JWT signing keys and database credentials; audit every rotation.
- **Compliance reporting:** generate monthly audit reports from authentication logs and replication monitoring data.

## Risk & Mitigation Highlights
- **Replication lag:** mitigate with tuned extract/apply parameters, adequate network bandwidth, and alert thresholds at 30/60 seconds.
- **Source impact:** use minimal privileges, supplemental logging only on required tables, and monitor redo growth.
- **Security breaches:** enforce MFA for admin accounts, encrypt tokens at rest, and maintain rapid revocation workflows.
- **Schema drift:** implement contract tests validating source-to-target mappings; run nightly checksum comparisons.

## Deliverables Checklist
- Signed-off architecture diagram and data mapping workbook.
- Infrastructure as code (Terraform/Ansible) for replication hosts and schema provisioning.
- Target schema DDL scripts and stored procedures (where needed) under version control.
- Backend service repository with auth module, API endpoints, and automated tests.
- Operational playbooks, monitoring dashboards, and knowledge transfer documentation.
