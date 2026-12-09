const { Pool } = require('pg');
const ssl = process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl });
async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS gp_projects (
      id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, location TEXT DEFAULT '',
      building_type TEXT DEFAULT 'Residential', floor_area NUMERIC(14,2) DEFAULT 0,
      grid_factor NUMERIC(12,5) DEFAULT 0.716, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS gp_materials (
      id BIGSERIAL PRIMARY KEY, project_id BIGINT NOT NULL REFERENCES gp_projects(id) ON DELETE CASCADE,
      material_name TEXT NOT NULL, category TEXT DEFAULT 'Other', quantity NUMERIC(16,3) NOT NULL DEFAULT 0,
      unit TEXT DEFAULT 'kg', factor NUMERIC(16,6) NOT NULL DEFAULT 0,
      stage TEXT NOT NULL DEFAULT 'A1-A3', notes TEXT DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS gp_operations (
      id BIGSERIAL PRIMARY KEY, project_id BIGINT NOT NULL UNIQUE REFERENCES gp_projects(id) ON DELETE CASCADE,
      annual_energy_kwh NUMERIC(16,2) NOT NULL DEFAULT 0, study_years INTEGER NOT NULL DEFAULT 50,
      grid_factor NUMERIC(12,5) NOT NULL DEFAULT 0.716, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS gp_material_files (
      id BIGSERIAL PRIMARY KEY, project_id BIGINT NOT NULL REFERENCES gp_projects(id) ON DELETE CASCADE,
      material_id BIGINT NOT NULL REFERENCES gp_materials(id) ON DELETE CASCADE,
      original_name TEXT NOT NULL, stored_name TEXT NOT NULL, mime_type TEXT NOT NULL,
      size_bytes BIGINT NOT NULL DEFAULT 0, document_type TEXT NOT NULL DEFAULT 'Supporting document',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS gp_materials_project_idx ON gp_materials(project_id);
    CREATE INDEX IF NOT EXISTS gp_material_files_material_idx ON gp_material_files(material_id);
  `);
}
module.exports = { pool, initDb };
