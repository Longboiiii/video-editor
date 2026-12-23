# Video Editor

A browser-based, timeline-focused video editor built with Next.js, React, Zustand, FFmpeg, Express, PostgreSQL, and Redis. It supports importing video, audio, and image media, arranging clips across multiple layers, editing timing and transform properties, and exporting MP4, WebM, or MOV files.

## Features

- Import video and image files with metadata detection
- Add and rearrange clips on a multi-layer timeline
- Play and seek through the project
- Trim clip start and duration
- Split clips at the playhead
- Adjust clip speed and volume
- Control position, scale, rotation, crop, and opacity
- Copy and paste clips
- Choose from 1:1, 3:4, 4:3, 16:9, 9:16, and 21:9 canvases
- Extract audio from a video clip
- Export MP4, WebM, and MOV files with configurable quality
- Persist editor state in browser storage
- Render server-side through FFmpeg and BullMQ

## Tech Stack

- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS
- **Editor state:** Zustand
- **In-browser media processing:** FFmpeg WebAssembly
- **API and uploads:** Express, Multer
- **Rendering:** FFmpeg, BullMQ workers
- **Infrastructure:** PostgreSQL, Redis
- **Testing:** Vitest, React Testing Library

## Project Structure

```text
video-editor/
├── public/
│   └── ffmpeg/             Browser FFmpeg assets
├── src/
│   ├── app/                Next.js pages and API routes
│   ├── components/         Editor UI components
│   ├── hooks/              Timeline and playback hooks
│   ├── server/             Express API, database, queue, and worker
│   ├── store/              Zustand editor store
│   ├── types/              Shared render types
│   └── utils/              FFmpeg, timing, transform, and export helpers
└── package.json
```

## Prerequisites

- Node.js 20 or newer
- npm
- FFmpeg
- PostgreSQL
- Redis

The project includes `ffmpeg-static`, so a system FFmpeg installation is only required if you want to override the bundled binary. Set `FFMPEG_PATH` to use a specific executable.

## Installation

```powershell
cd "C:\dev\video editor\video-editor"
npm install
```

If PostgreSQL or Redis are not already running, start local instances before using the backend. A Docker Compose setup can use these example values:

- PostgreSQL: `postgresql://postgres:postgres@localhost:5432/video-editor`
- Redis: `redis://localhost:6379`

Create the PostgreSQL database:

```sql
CREATE DATABASE "video-editor";
```

## Configuration

Copy the example environment file:

```powershell
Copy-Item .env.example .env.local
```

Available variables:

```dotenv
# Frontend
NEXT_PUBLIC_API_URL=http://localhost:3001

# Express backend
BACKEND_PORT=3001
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/video-editor
REDIS_URL=redis://localhost:6379

# Optional: override the FFmpeg executable
FFMPEG_PATH=C:\ffmpeg\bin\ffmpeg.exe
```

The backend loads `.env.local` and `.env`, while frontend variables from `.env.local` are used by Next.js.

## Running the App

### Development

Start the Next.js frontend and Express backend together:

```powershell
npm run dev
```

Open `http://localhost:3000`.

Start the BullMQ render worker in a separate terminal:

```powershell
npm run dev:worker
```

The services run on these addresses by default:

- Next.js: `http://localhost:3000`
- Express API: `http://localhost:3001`
- Health check: `http://localhost:3001/health`

You can also run each process separately:

```powershell
npm run dev:frontend
npm run dev:backend
npm run dev:worker
```

### Production

Build the Next.js app:

```powershell
npm run build
```

Start the frontend and backend in separate terminals:

```powershell
npm start
npm run start:backend
npm run start:worker
```

## Using the Editor

1. Import a video or image file from the Media panel.
2. Drag clips on the timeline to change their position or layer.
3. Select a clip to trim, rotate, crop, scale, move, change opacity, or adjust volume.
4. Use the playhead and split control to cut clips.
5. Choose a project canvas from the toolbar.
6. Open Export, select a format and quality preset, then download the rendered file.

Rendered files and upload files are stored in `public/renders/` and `public/uploads/`.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` | Play or pause |
| `<` / `,` | Move the playhead back 1/30 second |
| `>` / `.` | Move the playhead forward 1/30 second |
| `Ctrl/Cmd + C` | Copy the selected clip |
| `Ctrl/Cmd + V` | Paste the clipboard clip |
| `Ctrl/Cmd + S` | Split the clip at the playhead |
| `Delete` / `Backspace` | Delete the selected clip |
| `Arrow Left/Right` | Nudge the selected clip by 1/30 second |
| `Shift + Arrow Left/Right` | Nudge the selected clip by 10 frames |
| `Escape` | Deselect the current clip |

## API Overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Backend health check |
| `POST` | `/api/upload` | Upload a media file |
| `POST` | `/api/extract-audio` | Extract an audio clip |
| `POST` | `/api/render` | Create a render job |
| `GET` | `/api/render/:jobId` | Get render job status |

## Testing and Quality Checks

Run the test suite:

```powershell
npm test
```

Run tests in watch mode:

```powershell
npm run test:watch
```

Run linting:

```powershell
npm run lint
```

## Notes

- Editor state is stored in browser local storage.
- PostgreSQL and Redis are used by the Express rendering infrastructure.
- Rendering progress is reported as FFmpeg processes the output.
- Uploaded media and generated render files are local filesystem artifacts and should not be committed to source control.
