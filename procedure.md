**PROCEDURE: Project Setup & Run Instructions**

This document collects the main procedures for the project (backend + frontend), database setup and schema changes. Use the files in the `backend` and `frontend` folders as the canonical code; the most relevant files are [backend/schema.sql](backend/schema.sql), [backend/alter_schema.js](backend/alter_schema.js), [backend/alter_schema2.js](backend/alter_schema2.js), [backend/db.js](backend/db.js) and [backend/server.js](backend/server.js).

**Environment**:

- **.env**: Create a `.env` file in `backend/` with these variables: `PORT`, `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`.

**Local Setup (one-time)**:

- **Install deps (backend)**: Run `npm install` inside `backend/` to install Node dependencies.
- **Install deps (frontend)**: Run `npm install` inside `frontend/` to install the UI dependencies.

**Database: create schema for a fresh DB**:

- **Create database**: Create a fresh database (name used in code: `eros_db` or whatever you set in `.env`).
- **Apply canonical schema**: Import the canonical schema file to create tables and seed initial test data:  
  mysql -u <user> -p < backend/schema.sql
- **Verify**: Confirm tables exist and initial rows are inserted. `schema.sql` contains the current, canonical schema including `emergencies.status` with `admitted`.

**Existing DB: altering schema**:

- **When to run alter scripts**: If your existing DB was created earlier and its `emergencies.status` enum differs from the canonical schema, run the appropriate alter script to update the enum without dropping data.
  - To add `admitted` to `status`, run: `node backend/alter_schema2.js` (this executes an `ALTER TABLE ... MODIFY COLUMN` that adds `admitted`).
  - Do NOT run `node backend/alter_schema.js` unless you intentionally want to remove `admitted` (it changes the enum to a version without `admitted`).
- **Order**: Always prefer applying SQL changes that move the DB forward toward the canonical `schema.sql`. Use `schema.sql` for fresh installs and alter scripts for incremental updates.

**Connection & code**:

- **Connection pooling**: The project uses `mysql2/promise` and a connection helper in [backend/db.js](backend/db.js). Use that to run queries and migrations programmatically.
- **Running migration scripts**: The `alter_schema*.js` scripts are small Node scripts that connect to the DB and run a single ALTER statement. Run them with Node from the repo root:  
  `node backend/alter_schema2.js`

**Running the app**:

- **Backend (dev)**: From `backend/` run the script defined in `package.json` (commonly `npm start` or `npm run dev`). If no script exists, run `node server.js`.
- **Frontend (dev)**: From `frontend/` run its start script (commonly `npm run dev` or `npm start`).

**Seeding / test data**:

- `schema.sql` includes `INSERT IGNORE` lines for test users, driver_status and hospital_inventory. Re-importing `schema.sql` on an existing DB will not duplicate these rows due to `INSERT IGNORE`.

**Recommended workflow / best practices**:

- **Fresh environment**: Use `schema.sql` only — it is the full, canonical schema and seeds necessary test data.
- **Production / live DBs**: Use migration scripts (like `alter_schema2.js`) with care. Prefer a proper migration tool (e.g., `knex`, `sequelize-cli`, or `db-migrate`) when the project grows.
- **Versioning**: Keep `schema.sql` as the latest schema snapshot. Keep ordered, small migration scripts for incremental changes; name them with timestamps or increasing numbers.
- **Back up before altering**: Always back up the production DB before running alter scripts.

**Troubleshooting**:

- **Enum errors**: MySQL will reject values not present in the ENUM. If you get enum-related errors after changing code, confirm the DB enum includes the value the code uses (or update the DB using an alter script).
- **Permissions**: Ensure the DB user in `.env` has ALTER and CREATE privileges when running schema or alter scripts.

**Quick commands**:

- Import canonical schema:

```bash
mysql -u root -p < backend/schema.sql
```

- Run alter script to add `admitted`:

```bash
node backend/alter_schema2.js
```

- Run backend server (example):

```bash
cd backend
npm install
npm start
```

If you want, I can:

- add this file to the repo now (I will), and
- create simple migration naming conventions and a tiny README describing how to add new migrations.
