require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const XLSX = require('xlsx');
const { pool, initDb } = require('./db');
const app = express();
const PORT = Number(process.env.PORT || 3000);
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-origin' } }));
app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(morgan('dev'));
app.use(express.static(path.join(__dirname, '..', 'public')));
const allowedStages = new Set(['A1-A3','A4','A5','B6','D']);
const upload = multer({ storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (req,file,cb) => cb(null, `${Date.now()}-${Math.random().toString(16).slice(2)}${path.extname(file.originalname).toLowerCase()}`) }), limits: { fileSize: Number(process.env.MAX_UPLOAD_MB || 8) * 1024 * 1024 }, fileFilter: (req,file,cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  cb(null, ['.pdf','.jpg','.jpeg','.png','.webp','.doc','.docx','.xlsx'].includes(ext));
}});
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const projectExists = async id => (await pool.query('SELECT id FROM gp_projects WHERE id=$1',[id])).rowCount > 0;
app.get('/api/health', (req,res) => res.json({ ok:true, app:'Green Plus', database:'connected-if-this-endpoint-loaded' }));
app.get('/api/projects', asyncRoute(async (req,res) => {
 const { rows } = await pool.query(`SELECT p.*, COALESCE((SELECT SUM(m.quantity*m.factor) FROM gp_materials m WHERE m.project_id=p.id AND m.stage NOT IN ('D','B6')),0) AS embodied_kg FROM gp_projects p ORDER BY p.created_at DESC`);
 res.json({projects:rows});
}));
app.post('/api/projects', asyncRoute(async (req,res) => {
 const b=req.body||{}; if(!String(b.name||'').trim()) return res.status(400).json({error:'Project name is required.'});
 const vals=[String(b.name).trim(),b.location||'',b.building_type||'Residential',Math.max(0,Number(b.floor_area)||0),Math.max(0,Number(b.grid_factor)||0.716)];
 const {rows}=await pool.query('INSERT INTO gp_projects(name,location,building_type,floor_area,grid_factor) VALUES($1,$2,$3,$4,$5) RETURNING *',vals); res.status(201).json({project:rows[0]});
}));
app.get('/api/materials', asyncRoute(async (req,res) => {
 const id=Number(req.query.project_id); if(!id) return res.status(400).json({error:'project_id is required.'});
 const {rows}=await pool.query('SELECT * FROM gp_materials WHERE project_id=$1 ORDER BY id DESC',[id]); res.json({materials:rows});
}));
app.post('/api/materials', asyncRoute(async (req,res) => {
 const b=req.body||{}, projectId=Number(b.project_id), quantity=Number(b.quantity), factor=Number(b.factor);
 if(!projectId || !await projectExists(projectId) || !String(b.material_name||'').trim() || !Number.isFinite(quantity) || quantity<0 || !Number.isFinite(factor) || (factor<0 && b.stage!=='D')) return res.status(400).json({error:'Valid project, material, non-negative quantity and factor are required.'});
 const stage=allowedStages.has(b.stage)?b.stage:'A1-A3';
 const {rows}=await pool.query('INSERT INTO gp_materials(project_id,material_name,category,quantity,unit,factor,stage,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[projectId,String(b.material_name).trim(),b.category||'Other',quantity,b.unit||'kg',factor,stage,b.notes||'']); res.status(201).json({material:rows[0]});
}));
app.delete('/api/materials/:id', asyncRoute(async (req,res) => {
 const id=Number(req.params.id); const files=await pool.query('SELECT stored_name FROM gp_material_files WHERE material_id=$1',[id]);
 for(const f of files.rows){const p=path.join(UPLOAD_DIR,f.stored_name);if(fs.existsSync(p))fs.unlinkSync(p)}
 await pool.query('DELETE FROM gp_materials WHERE id=$1',[id]); res.json({ok:true});
}));
app.get('/api/operations', asyncRoute(async (req,res) => {const id=Number(req.query.project_id);if(!id)return res.status(400).json({error:'project_id is required.'});const {rows}=await pool.query('SELECT * FROM gp_operations WHERE project_id=$1',[id]);res.json({operations:rows[0]||null});}));
app.post('/api/operations', asyncRoute(async (req,res) => {
 const b=req.body||{},id=Number(b.project_id),energy=Number(b.annual_energy_kwh),years=Number(b.study_years),grid=Number(b.grid_factor);
 if(!id||!await projectExists(id)||!Number.isFinite(energy)||energy<0||!Number.isInteger(years)||years<1||years>100||!Number.isFinite(grid)||grid<0)return res.status(400).json({error:'Enter valid energy, study years (1–100), and grid factor.'});
 const {rows}=await pool.query(`INSERT INTO gp_operations(project_id,annual_energy_kwh,study_years,grid_factor) VALUES($1,$2,$3,$4) ON CONFLICT(project_id) DO UPDATE SET annual_energy_kwh=EXCLUDED.annual_energy_kwh,study_years=EXCLUDED.study_years,grid_factor=EXCLUDED.grid_factor,updated_at=NOW() RETURNING *`,[id,energy,years,grid]);res.json({operations:rows[0]});
}));
app.get('/api/report', asyncRoute(async (req,res) => {
 const id=Number(req.query.project_id);if(!id)return res.status(400).json({error:'project_id is required.'});
 const p=await pool.query('SELECT * FROM gp_projects WHERE id=$1',[id]);if(!p.rowCount)return res.status(404).json({error:'Project not found.'});
 const mats=await pool.query('SELECT stage,SUM(quantity*factor) AS kgco2e FROM gp_materials WHERE project_id=$1 GROUP BY stage ORDER BY stage',[id]);const op=await pool.query('SELECT * FROM gp_operations WHERE project_id=$1',[id]);
 const embodied=mats.rows.filter(x=>!['B6','D'].includes(x.stage)).reduce((a,x)=>a+Number(x.kgco2e||0),0);const b6=Number(op.rows[0]?.annual_energy_kwh||0)*Number(op.rows[0]?.study_years||0)*Number(op.rows[0]?.grid_factor||0);const d=mats.rows.filter(x=>x.stage==='D').reduce((a,x)=>a+Number(x.kgco2e||0),0);const area=Number(p.rows[0].floor_area||0);
 res.json({project:p.rows[0],stage_totals:mats.rows,embodied_kgco2e:embodied,operational_b6_kgco2e:b6,module_d_kgco2e:d,assessed_modules_kgco2e:embodied+b6,kgco2e_per_m2:area?(embodied+b6)/area:null,operations:op.rows[0]||null});
}));
app.get('/api/material-files', asyncRoute(async (req,res) => {
 const projectId=Number(req.query.project_id),materialId=Number(req.query.material_id);const owns=await pool.query('SELECT id FROM gp_materials WHERE id=$1 AND project_id=$2',[materialId,projectId]);if(!owns.rowCount)return res.status(404).json({error:'Material not found in this project.'});
 const {rows}=await pool.query('SELECT id,original_name,mime_type,size_bytes,document_type,created_at FROM gp_material_files WHERE project_id=$1 AND material_id=$2 ORDER BY created_at DESC',[projectId,materialId]);res.json({files:rows.map(f=>({...f,download_url:`/api/material-files/${f.id}/download`}))});
}));
app.post('/api/material-files', upload.single('file'), asyncRoute(async (req,res) => {
 const projectId=Number(req.body.project_id),materialId=Number(req.body.material_id);if(!req.file)return res.status(400).json({error:'Select a supported file.'});const owns=await pool.query('SELECT id FROM gp_materials WHERE id=$1 AND project_id=$2',[materialId,projectId]);if(!owns.rowCount){fs.unlinkSync(req.file.path);return res.status(404).json({error:'Material not found in this project.'});}
 const {rows}=await pool.query('INSERT INTO gp_material_files(project_id,material_id,original_name,stored_name,mime_type,size_bytes,document_type) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,original_name,mime_type,size_bytes,document_type,created_at',[projectId,materialId,req.file.originalname,req.file.filename,req.file.mimetype,req.file.size,req.body.document_type||'Supporting document']);res.status(201).json({file:{...rows[0],download_url:`/api/material-files/${rows[0].id}/download`}});
}));
app.get('/api/material-files/:id/download', asyncRoute(async (req,res) => {const {rows}=await pool.query('SELECT * FROM gp_material_files WHERE id=$1',[Number(req.params.id)]);if(!rows.length)return res.status(404).json({error:'File not found.'});const f=rows[0],p=path.join(UPLOAD_DIR,f.stored_name);if(!fs.existsSync(p))return res.status(404).json({error:'Stored file is missing.'});res.download(p,f.original_name);}));
app.delete('/api/material-files/:id', asyncRoute(async (req,res) => {const {rows}=await pool.query('SELECT stored_name FROM gp_material_files WHERE id=$1',[Number(req.params.id)]);if(!rows.length)return res.status(404).json({error:'File not found.'});const p=path.join(UPLOAD_DIR,rows[0].stored_name);if(fs.existsSync(p))fs.unlinkSync(p);await pool.query('DELETE FROM gp_material_files WHERE id=$1',[Number(req.params.id)]);res.json({ok:true});}));
app.post('/api/import-boq', upload.single('file'), asyncRoute(async (req,res) => {
 const projectId=Number(req.body.project_id);if(!projectId||!await projectExists(projectId))return res.status(400).json({error:'Select a valid project.'});if(!req.file)return res.status(400).json({error:'Upload a CSV or Excel file.'});
 try {const wb=XLSX.readFile(req.file.path),sheet=wb.Sheets[wb.SheetNames[0]],data=XLSX.utils.sheet_to_json(sheet,{defval:''});const required=['material_name','quantity','unit','factor','stage'];if(!data.length)throw new Error('The BOQ sheet has no material rows.');const cols=Object.keys(data[0]).map(x=>x.trim().toLowerCase());for(const c of required)if(!cols.includes(c))throw new Error(`Missing required column: ${c}`);let count=0;
  for(const raw of data){const row={};for(const [k,v] of Object.entries(raw))row[k.trim().toLowerCase()]=v;const q=Number(row.quantity),f=Number(row.factor),stage=String(row.stage).trim();if(!row.material_name||!Number.isFinite(q)||q<0||!Number.isFinite(f)||f<0||!allowedStages.has(stage))throw new Error(`Invalid BOQ row: ${row.material_name||'unnamed material'}`);await pool.query('INSERT INTO gp_materials(project_id,material_name,category,quantity,unit,factor,stage,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[projectId,String(row.material_name),row.category||'Other',q,row.unit||'kg',f,stage,row.notes||'']);count++;}res.json({ok:true,imported:count});
 } finally {if(fs.existsSync(req.file.path))fs.unlinkSync(req.file.path);}
}));
app.use((err,req,res,next)=>{console.error(err);if(err instanceof multer.MulterError)return res.status(413).json({error:`Upload failed: ${err.message}`});res.status(500).json({error:err.message||'Internal server error.'});});
(async()=>{try{await initDb();app.listen(PORT,()=>console.log(`Green Plus running at http://localhost:${PORT}`));}catch(e){console.error('Startup failed. Check DATABASE_URL and PostgreSQL status.',e);process.exit(1);}})();
