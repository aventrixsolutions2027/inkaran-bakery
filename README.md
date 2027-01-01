# ஐங்கரன் வெதுப்பகம் — INKARAN BAKERY POS & Sales System

Point-of-Sale, Dot-Matrix Customer Billing, and Daily / Monthly / Yearly Sales Analytics web application built for **Inkaran Bakery** (`Reg. No: VE/BR/REV/504`, Point Pedro Road, Kopay Junction, Tel: `0779352917`).

## Tech Stack & Structure

- **Frontend (`frontend/`)**: React + Vite (builds to `frontend/build/`), styled with the **Ivory & Espresso** palette (`#FAF7F2`, `#3B2A20`, `#9C7650`, `#E9E1D6`)
- **Backend (`backend/`)**: Node.js + Express.js + MySQL (`mysql2`)
- **Database**: MySQL (`backend/database/schema.sql`, includes all 177 products & prices from `Inkaran-Bakery-Products.xlsx`)

## Quick Start (Local / Server)

1. **Create MySQL Database & Import Schema**:
   - Create a database in MySQL / cPanel (e.g. `inkaranb_bakery`) and a user with `ALL PRIVILEGES`.
   - Import `backend/database/schema.sql` in **phpMyAdmin** (creates tables `users`, `products`, `bills`, `bill_items` and loads all 177 products & prices).

2. **Configure & Start Backend API** (`http://localhost:5000`):
   ```bash
   cd backend
   cp .env.example .env   # Fill DB_HOST, DB_NAME, DB_USER, DB_PASSWORD, JWT_SECRET
   npm install
   npm run seed           # Optional: resets & re-seeds default users + all 177 Excel products
   npm start
   ```

3. **Build / Start Frontend**:
   ```bash
   cd frontend
   npm install
   npm run build          # Builds production files into frontend/build/
   ```
   When `frontend/build/` exists (or is copied to `backend/public/`), `backend/server.js` serves both the frontend UI and `/api/*` together — ideal for **cPanel Application Manager (Phusion Passenger)**.

## Default Login Credentials

- **Admin**: `admin` / `admin123`
- **Counter User**: `user` / `user123`

*(Default users are automatically created on first server startup if the `users` table is empty.)*

## Dot-Matrix Printing Support

- Switchable **76mm Roll (42 Col)** (e.g., Epson TM-U220) and **Tractor Feed (80 Col)** (e.g., Epson LX-310 / LQ-310) receipt formats.
- Pure solid-black monospace `@media print` isolation (`window.print()`) plus `.TXT` raw export and clipboard copy.
