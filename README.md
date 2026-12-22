# Verse2

Verse2 is a music video creative director. You give it a song. It listens to that recording, shows you the lyrics and its reading of the song, then writes an original script for that song.

It does not generate images or video. A later project can turn the exported JSON into AI video.

## What you get

1. Upload an audio file, or paste an audio URL. Title, artist, and notes are optional.
2. Lyrics with timings, including Pidgin, Yoruba, and slang. You can correct or paste lyrics. Instrumentals and failed transcriptions are labeled honestly.
3. A reading of the song: meaning, story, emotion, narrator, key lines, subtext, and how the sound changes. You can correct it.
4. Three different directions. Pick one, edit it, or ask for new ones.
5. A full script: characters, want, obstacle, turning point, ending, visual motif, and shots timed to lyrics and beats.
6. A readable HTML script and structured JSON for a future video pipeline.

Without a working `OPENAI_API_KEY`, Verse2 shows a clear error. It never returns a canned or mock script.

## Setup

You need Node 20+, Python 3.11+, ffmpeg, and libsndfile.

```bash
git clone https://github.com/ruzkypazzy/verse2.git
cd verse2
cp .env.example .env
# put your OpenAI key in OPENAI_API_KEY

python3 -m venv .venv
. .venv/bin/activate
pip install -r sidecar/requirements.txt

npm install
npm run build
```

Start the audio sidecar and the app:

```bash
# terminal 1
. .venv/bin/activate
uvicorn server:app --host 127.0.0.1 --port 8077 --app-dir sidecar

# terminal 2
npm start
```

Open [http://localhost:3000](http://localhost:3000). The layout is built for a phone.

Docker:

```bash
cp .env.example .env
# set OPENAI_API_KEY
docker compose up -d --build
```

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `PUBLIC_BASE_URL` | `http://localhost:3000` | Public URL, for your own notes |
| `OPENAI_API_KEY` | empty | Required for transcription, listening, and writing |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible base URL |
| `TRANSCRIBE_MODEL` | `gpt-transcribe` | Accurate lyric transcription |
| `TIMESTAMP_MODEL` | `whisper-1` | Segment timings (`whisper-1` still supports timestamps) |
| `LISTEN_MODEL` | `gpt-6.3-astra` | Model that can hear the audio |
| `WRITE_MODEL` | `gpt-6.3-astra` | Directions, script, critique, rewrite |
| `SIDECAR_URL` | `http://127.0.0.1:8077` | librosa analysis service |
| `SIDECAR_TIMEOUT_MS` | `180000` | Analysis timeout |
| `DATA_DIR` | `./data` | Uploads and SQLite |
| `DB_PATH` | `./data/verse2.db` | Session store |
| `RATE_LIMIT_PER_HOUR` | `6` | New songs per IP+browser per hour |
| `RATE_LIMIT_PER_DAY` | `16` | New songs per IP+browser per day |
| `MAX_AUDIO_SECONDS` | `480` | Longest accepted song |
| `MAX_AUDIO_BYTES` | `41943040` | 40 MB upload cap |

Get a key at [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys). One OpenAI key covers transcription, listening, and writing.

## Architecture

```
phone UI
  -> POST /api/sessions          upload or URL
  -> librosa sidecar             tempo, beats, sections, energy
  -> gpt-transcribe + whisper-1  lyrics + timings
  -> user reviews lyrics
  -> gpt-6.3-astra hears audio   song reading
  -> user reviews reading
  -> writing model               three directions
  -> user picks / edits / refreshes
  -> writing model               script, critique, rewrite
  -> HTML + JSON export
```

The librosa sidecar is local and does not call a model. Creative steps refuse to run without `OPENAI_API_KEY`.

Sessions are stored in SQLite. Each browser gets an anonymous cookie so later scripts can be compared against earlier ones from the same person. That comparison is there to stop repeated openings, settings, plots, and characters.

Prompts do not contain location lists, genre-to-place maps, or example settings.

## Cost

A typical 3-minute song, using the default models, is estimated at about **$0.70–$1.40**. Most of that is the writing, critique, and rewrite on `gpt-6.3-astra`. Transcription is a few cents. The health endpoint reports the current 3-minute estimate.

To spend less, set `WRITE_MODEL=gpt-6.2-sol`. Listening still needs a model that accepts audio; today that is `gpt-6.3-astra`.

## API

- `GET /health` — sidecar and key status
- `GET /api/meta` — models, limits, missing-key message
- `POST /api/sessions` — multipart `audio` file, or `audio_url`, plus optional `title`, `artist`, `notes`
- `GET /api/sessions/:id` — poll stage and payload
- `POST /api/sessions/:id/lyrics` — `{ full_text }` or `{ instrumental: true }`
- `POST /api/sessions/:id/reading` — `{ corrections }`
- `POST /api/sessions/:id/directions/refresh`
- `POST /api/sessions/:id/directions/choose` — `{ direction_id, edits }`
- `GET /api/sessions/:id/export.html`
- `GET /api/sessions/:id/export.json`

## Tests

```bash
npm test
```

## Deployment

Do not assume any previous host is still live. Deploy this repo as a Node + Python service:

1. Set the environment variables above, especially `OPENAI_API_KEY`.
2. Run the sidecar and `node dist/server.js`, or use the Dockerfile, which starts both.
3. Put HTTPS in front with nginx or the host's proxy. Raise proxy timeouts: listening and writing can take several minutes.
4. Persist `./data` so sessions and uploads survive restarts.
5. Keep rate limits on. This app spends model credit.

See [DEPLOY.md](DEPLOY.md) for a plain VPS layout.

## License

MIT
