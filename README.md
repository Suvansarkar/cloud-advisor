# Cloud Cost Advisor

A full-stack web app that recommends the best cloud provider (AWS, GCP, Azure) based on your compute, storage, GPU, and egress requirements using real pricing data.

## Quick Start

### Backend
```bash
cd backend
npm install
# Optional: set GCP_API_KEY in .env
npm run dev
```
Server runs on http://localhost:3001

### Frontend
```bash
cd frontend
npm install
npm run dev
```
App runs on http://localhost:5173

## Architecture

- **Backend**: Node.js + Express with SQLite caching
- **Frontend**: React + Tailwind CSS + Vite
- **Pricing Sources**: Azure Retail API, AWS Bulk JSON (streamed), GCP Cloud Billing API

## API Endpoints

- `POST /api/recommend` — Get provider recommendations based on requirements
- `POST /api/refresh-prices` — Invalidate cache and re-fetch pricing
- `GET /api/health` — Health check

## Environment Variables

| Variable | Description |
|----------|-------------|
| `GCP_API_KEY` | Google Cloud Billing API key |
| `PORT` | Backend port (default: 3001) |
