# Green Plus — VS Code Edition

A locally runnable Node.js + Express + PostgreSQL edition of Green Plus. It keeps the main workflow: project register, material/BOQ inputs, CSV and Excel BOQ import, material document attachments, operational electricity (B6), lifecycle-stage carbon totals and printable reports.

## 1. What you need

- Windows 10/11, macOS or Linux
- [Node.js 20 LTS or newer](https://nodejs.org/)
- [PostgreSQL 15 or newer](https://www.postgresql.org/download/)
- [Visual Studio Code](https://code.visualstudio.com/)

## 2. Open in VS Code

1. Extract `green-plus-vscode.zip` to a folder, e.g. `Documents/green-plus-vscode`.
2. Open VS Code → **File → Open Folder** → choose that folder.
3. Open **Terminal → New Terminal**.

## 3. Create the database

In pgAdmin, create a database named `green_plus`. Or use the PostgreSQL terminal:

```sql
CREATE DATABASE green_plus;
```

The application creates its tables automatically on first startup.

## 4. Configure and run

In the VS Code terminal:

```bash
npm install
```

Copy `.env.example` to `.env`, then edit `DATABASE_URL` with your PostgreSQL username/password and database name. Example:

```env
PORT=3000
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/green_plus
PGSSL=false
MAX_UPLOAD_MB=8
```

Start the application:

```bash
npm start
```

Open **http://localhost:3000** in your browser. Keep the terminal running while you use the app. Stop it with `Ctrl + C`.

For auto-restart while coding, use `npm run dev`.

## 5. Folder structure

```text
green-plus-vscode/
├── public/                 # Browser UI, styles, BOQ CSV template
│   ├── index.html
│   ├── app.js
│   ├── style.css
│   └── material-template.csv
├── src/
│   ├── server.js           # Express API and app server
│   └── db.js               # PostgreSQL connection and schema setup
├── uploads/                # Uploaded EPDs, certificates and datasheets
├── .env.example            # Local configuration template
├── package.json
└── README.md
```

## 6. Main calculations

- Material impact = quantity × emission factor.
- Embodied carbon = sum of A1–A3 + A4 + A5 material impacts.
- Operational B6 = annual electricity (kWh/year) × study years × grid factor (kgCO₂e/kWh).
- Assessed modules total = embodied carbon + B6.
- Carbon intensity = assessed modules total ÷ gross floor area (m²).
- Module D is reported separately and is not subtracted from the assessed total.

## 7. BOQ import format

CSV or Excel first worksheet must contain these column headings:

`material_name, category, quantity, unit, factor, stage, notes`

Required columns: `material_name`, `quantity`, `unit`, `factor`, `stage`. Valid stages: `A1-A3`, `A4`, `A5`, `B6`, `D`. Download the in-app CSV template for an example.

## 8. Important implementation notes

- This edition is independent of Hatchable at runtime. It uses Express and PostgreSQL directly.
- The live Hatchable app remains separate and unchanged.
- Uploaded files are stored in the local `uploads/` folder. Back up this folder together with your database.
- This starter edition has no login or role-based access control. Do not expose it to the public internet until authentication, authorization, HTTPS, upload scanning, backups and production hosting are configured.
- Starter emission factors are illustrative only. Replace them with verified EPD or other documented factors appropriate to the project, geography, year, units and system boundary.
- The Excel import library is loaded from jsDelivr in the browser; the server-side importer uses the installed `xlsx` npm package.
- This is a screening/educational carbon assessment tool, not a third-party verified LCA or regulatory certification.

## 9. Troubleshooting

**Cannot connect to database:** Check PostgreSQL is running, the `green_plus` database exists, and `.env` has the correct `DATABASE_URL`.

**Port already in use:** Change `PORT=3001` in `.env` and restart, then open `http://localhost:3001`.

**Upload rejected:** Supported attachments are PDF, JPG, PNG, WebP, DOC, DOCX and XLSX. Maximum size defaults to 8 MB; change `MAX_UPLOAD_MB` if needed.

**Excel import fails:** Ensure the first worksheet contains the required column headers and stage codes exactly as documented.
