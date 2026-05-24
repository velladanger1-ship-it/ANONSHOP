# VELTRON AI

> Voice-controlled social media creator software with cyberpunk UI and crypto payments.

VELTRON AI is a full-stack web application that lets creators edit video, audio, text, and effects entirely with their voice. Wake it with **"Hey Veltron"**, give it a command (over 200 are supported), and watch the AI respond out loud while it acts on your timeline.

---

## Features

- **Voice-first UX** — Web Speech API for STT + TTS. Wake-word activation, push-to-talk via spacebar, or click the floating mic button.
- **200+ voice commands** across navigation, video editing, audio mixing, text/titles, effects, publishing, and analytics.
- **Cyberpunk UI** — animated neon grid, floating particles, pulsing gradient orbs, glassmorphism panels, neon cyan/purple gradients.
- **Multi-page editor system** — dedicated pages for video, audio, text, and effects, all sharing one voice engine and a persistent session/wallet.
- **Crypto payments** via [NowPayments.io](https://nowpayments.io) — pay in USDC or BTC. Plans: Free, Creator ($19/mo), Pro ($49/mo), Studio ($99/mo). Annual billing gets 2 months free.
- **MongoDB persistence** for users, projects, command logs, and payments — with an in-memory fallback when Mongo isn't available.
- **Real-time updates** through Socket.io (live command feed, payment confirmations).

---

## Quick Start

```bash
cd veltron-ai
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

The app boots in **mock mode** if you haven't filled in API keys yet — you can click around, talk to it, and see fake invoices. Fill in `.env` to enable real payments and persistence.

### Environment Variables

Edit `.env`:

```
PORT=3000
MONGODB_URI=mongodb://localhost:27017/veltron
JWT_SECRET=change_me_to_a_long_random_string

NOWPAYMENTS_API_KEY=your_nowpayments_api_key_here
NOWPAYMENTS_IPN_SECRET=your_nowpayments_ipn_secret_here
NOWPAYMENTS_PUBLIC_URL=http://localhost:3000

OPENAI_API_KEY=your_openai_api_key_here
```

If `NOWPAYMENTS_API_KEY` is missing or still set to the placeholder, the server returns mock invoices so the UI keeps working end-to-end.

---

## Project Layout

```
veltron-ai/
├── package.json            # deps + npm run dev script
├── .env                    # API keys (do not commit)
├── server.js               # Express + Socket.io + Mongoose + NowPayments
└── public/
    ├── style.css           # cyberpunk / glassmorphism shared styles
    ├── voice-commands.js   # shared voice engine (200+ commands, TTS, wake word)
    ├── index.html          # dashboard, plans, live feed
    ├── editor-video.html   # video editor with timeline + properties
    ├── editor-audio.html   # audio studio with EQ + waveform
    ├── editor-text.html    # text & titles editor
    ├── editor-effects.html # effects library
    ├── publishing.html     # schedule + post manager
    └── analytics.html      # performance dashboard
```

---

## Voice Command Cheat Sheet

A few examples — say `help` for the full list.

| Category    | Examples                                                              |
|-------------|-----------------------------------------------------------------------|
| Navigation  | "go to video editor", "show analytics", "go home"                     |
| Video       | "cut three seconds", "speed up 2x", "crop to 16:9", "export in 4k"    |
| Audio       | "increase volume", "denoise", "fade in", "boost bass", "transcribe"   |
| Text        | "add a title", "bigger font", "change text color to cyan", "animate"  |
| Effects     | "add blur", "glitch effect", "vignette", "neon glow", "remove effect" |
| Publishing  | "post now", "schedule tomorrow at 6pm", "add hashtags", "write a caption" |
| Analytics   | "show performance", "best time to post", "how did my last post do"    |
| Utility     | "connect wallet", "upgrade my plan", "stop listening", "help"         |

> Wake word: **"Hey Veltron"**. Spacebar (when not typing) toggles listening too.

---

## Browser Support

Voice features require the Web Speech API. **Use Chrome or Edge** for the best experience. Firefox supports speech synthesis but not recognition.

---

## Production Notes

This project is a fully functional foundation. To take it to production add:

- FFmpeg server for actual render pipeline (the `video:export` event has a hook).
- Whisper or Deepgram for accurate transcription on the audio editor.
- OAuth flows for TikTok, Instagram, YouTube, X, Facebook, LinkedIn.
- Background workers for scheduled posts (BullMQ + Redis).
- Rate limiting + helmet middleware.
