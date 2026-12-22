# Deploying Verse2

This is a Node API plus a Python librosa sidecar. There is no payment layer.

## VPS

```bash
sudo apt update
sudo apt install -y nginx python3-venv python3-pip libsndfile1 ffmpeg
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt install -y nodejs

git clone https://github.com/ruzkypazzy/verse2.git /opt/verse2
cd /opt/verse2
cp .env.example .env
nano .env   # set OPENAI_API_KEY and PUBLIC_BASE_URL

python3 -m venv .venv
. .venv/bin/activate
pip install -r sidecar/requirements.txt
npm install
npm run build
```

Run both processes under systemd, or use Docker Compose.

Nginx should proxy to port 3000 and allow long requests:

```
proxy_read_timeout 300s;
proxy_send_timeout 300s;
client_max_body_size 45m;
```

Persist `/opt/verse2/data`.

## Docker

```bash
docker compose up -d --build
curl http://127.0.0.1:3000/health
```

## Checks

- `/health` should report `sidecar: true` and `model_key: true`
- Upload a short song from a phone-sized browser
- Confirm lyrics review, reading review, three directions, and export links

If the key is missing, starting a song returns a clear error. That is expected.
