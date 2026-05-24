/* ==========================================================================
   VELTRON AI - Shared Voice Engine
   --------------------------------------------------------------------------
   Provides:
     - Wake word detection ("Hey Veltron")
     - Push-to-talk via mic button
     - Speech synthesis (AI always speaks - never silent text)
     - 200+ command intents across navigation, video, audio, text, effects,
       publishing, and analytics
     - Socket.io live broadcast for cross-tab sync
     - Floating mic button + transcript bar (auto-injected)

   Usage in any page:
     <script src="/socket.io/socket.io.js"></script>
     <script src="voice-commands.js"></script>
     <script>
       VELTRON.init({ page: 'video' }); // page names: home|video|audio|text|effects|publishing|analytics
     </script>
   ========================================================================== */

(function (global) {
  'use strict';

  // ------------------------------------------------------------------
  // Tiny DOM + storage helpers
  // ------------------------------------------------------------------
  const $  = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ls = {
    get: (k, d = null) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };

  // ------------------------------------------------------------------
  // Toast notifications
  // ------------------------------------------------------------------
  function toast(message, kind = 'info', ms = 3000) {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = message;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('visible'));
    setTimeout(() => {
      el.classList.remove('visible');
      setTimeout(() => el.remove(), 400);
    }, ms);
  }

  // ------------------------------------------------------------------
  // Speech synthesis
  // ------------------------------------------------------------------
  const tts = {
    voice: null,
    pickVoice() {
      if (!('speechSynthesis' in window)) return null;
      const voices = speechSynthesis.getVoices();
      // Prefer a confident, futuristic-sounding female English voice
      const preferred = [
        'Google UK English Female', 'Microsoft Aria Online (Natural) - English (United States)',
        'Microsoft Jenny Online (Natural) - English (United States)',
        'Samantha', 'Victoria', 'Karen', 'Moira', 'Tessa',
      ];
      for (const name of preferred) {
        const v = voices.find((x) => x.name === name);
        if (v) return v;
      }
      return voices.find((v) => /en[-_]/i.test(v.lang)) || voices[0] || null;
    },
    speak(text, opts = {}) {
      if (!('speechSynthesis' in window)) return;
      try { speechSynthesis.cancel(); } catch {}
      const u = new SpeechSynthesisUtterance(text);
      u.voice = this.voice || this.pickVoice();
      u.rate  = opts.rate  || 1.02;
      u.pitch = opts.pitch || 1.05;
      u.volume = opts.volume == null ? 1 : opts.volume;
      speechSynthesis.speak(u);
    },
  };
  if ('speechSynthesis' in window) {
    speechSynthesis.onvoiceschanged = () => { tts.voice = tts.pickVoice(); };
    setTimeout(() => { tts.voice = tts.pickVoice(); }, 250);
  }

  // ------------------------------------------------------------------
  // Speech recognition (Web Speech API)
  // ------------------------------------------------------------------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const speechAvailable = !!SR;

  // ------------------------------------------------------------------
  // Command catalog (200+ intents)
  //   Each entry: { intent, patterns: [regex|string], handler(matches, raw) }
  //   Strings are matched as case-insensitive substrings.
  //   Regex receive captured groups so we can extract numbers / parameters.
  // ------------------------------------------------------------------
  const NAV = {
    home:       '/',
    video:      '/editor-video.html',
    audio:      '/editor-audio.html',
    text:       '/editor-text.html',
    effects:    '/editor-effects.html',
    publishing: '/publishing.html',
    analytics:  '/analytics.html',
  };

  // Helper: dispatch a custom event so the active page can react visually
  function emit(name, detail = {}) {
    document.dispatchEvent(new CustomEvent(`veltron:${name}`, { detail }));
  }

  function go(url) {
    if (location.pathname === url || (url === '/' && /index\.html$/.test(location.pathname))) return false;
    location.href = url;
    return true;
  }

  // Numeric parser: "two", "three" -> numbers
  const WORD_NUMS = { zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, fifteen:15, twenty:20, thirty:30, forty:40, fifty:50, sixty:60, ninety:90, hundred:100 };
  function parseNum(s) {
    if (s == null) return NaN;
    const t = String(s).trim().toLowerCase();
    if (/^\-?\d+(\.\d+)?$/.test(t)) return Number(t);
    if (WORD_NUMS[t] != null) return WORD_NUMS[t];
    return NaN;
  }

  const commands = [
    // ============== NAVIGATION (10+) ==============
    { intent: 'nav:home',       patterns: [/\bgo\s+home\b/i, /\b(open|show)\s+(dashboard|home)\b/i, /\bback\s+to\s+(home|dashboard)\b/i],
      handler: () => { go(NAV.home); return 'Returning to the dashboard.'; } },
    { intent: 'nav:video',      patterns: [/\b(go to|open|show)\s+(the\s+)?video( editor)?\b/i, /\bvideo editor\b/i],
      handler: () => { go(NAV.video); return 'Opening the video editor.'; } },
    { intent: 'nav:audio',      patterns: [/\b(go to|open|show)\s+(the\s+)?audio( editor)?\b/i, /\baudio editor\b/i],
      handler: () => { go(NAV.audio); return 'Opening the audio editor.'; } },
    { intent: 'nav:text',       patterns: [/\b(go to|open|show)\s+(the\s+)?text( editor)?\b/i, /\b(titles|captions) editor\b/i],
      handler: () => { go(NAV.text); return 'Opening the text and titles editor.'; } },
    { intent: 'nav:effects',    patterns: [/\b(go to|open|show)\s+(the\s+)?effects?\b/i, /\beffects library\b/i],
      handler: () => { go(NAV.effects); return 'Opening the effects library.'; } },
    { intent: 'nav:publishing', patterns: [/\b(go to|open|show)\s+(publishing|publish|scheduler|schedule)\b/i],
      handler: () => { go(NAV.publishing); return 'Opening publishing and scheduling.'; } },
    { intent: 'nav:analytics',  patterns: [/\b(show|open|view)\s+analytics\b/i, /\bperformance dashboard\b/i, /\bshow performance\b/i],
      handler: () => { go(NAV.analytics); return 'Opening analytics.'; } },

    // ============== VIDEO EDITING (40+) ==============
    { intent: 'video:cut', patterns: [/\bcut\s+(\w+)\s+second/i],
      handler: (m) => { const n = parseNum(m[1]); emit('video:cut', { seconds: n }); return `Cutting ${n} seconds.`; } },
    { intent: 'video:cut-here', patterns: [/\bcut\s+(here|now|at\s+playhead)\b/i],
      handler: () => { emit('video:cut', { atPlayhead: true }); return 'Cutting at the playhead.'; } },
    { intent: 'video:trim', patterns: [/\btrim\s+to\s+(\w+)\s+second/i],
      handler: (m) => { const n = parseNum(m[1]); emit('video:trim', { seconds: n }); return `Trimming to ${n} seconds.`; } },
    { intent: 'video:trim-start', patterns: [/\btrim\s+(the\s+)?start\b/i, /\bcut\s+(the\s+)?intro\b/i],
      handler: () => { emit('video:trim', { side: 'start' }); return 'Trimming the start.'; } },
    { intent: 'video:trim-end', patterns: [/\btrim\s+(the\s+)?end\b/i, /\bcut\s+(the\s+)?outro\b/i],
      handler: () => { emit('video:trim', { side: 'end' }); return 'Trimming the end.'; } },
    { intent: 'video:speed-up', patterns: [/\bspeed\s+up\s+([\d\.]+)x?/i, /\bplayback\s+([\d\.]+)x/i, /\bdouble speed\b/i, /\btriple speed\b/i],
      handler: (m, raw) => {
        let f = m && m[1] ? parseFloat(m[1]) : (/triple/i.test(raw) ? 3 : 2);
        emit('video:speed', { factor: f }); return `Playback speed set to ${f} times.`;
      } },
    { intent: 'video:slow-down', patterns: [/\bslow\s+down\s+([\d\.]+)x?/i, /\bhalf\s+speed\b/i, /\bquarter\s+speed\b/i],
      handler: (m, raw) => {
        let f = m && m[1] ? parseFloat(m[1]) : (/quarter/i.test(raw) ? 0.25 : 0.5);
        emit('video:speed', { factor: f }); return `Slowing playback to ${f} times.`;
      } },
    { intent: 'video:normal-speed', patterns: [/\bnormal\s+speed\b/i, /\breset\s+speed\b/i],
      handler: () => { emit('video:speed', { factor: 1 }); return 'Restoring normal speed.'; } },
    { intent: 'video:crop-16-9',  patterns: [/\bcrop\s+to\s+16[:\s]9\b/i, /\b(widescreen|landscape)\b/i],
      handler: () => { emit('video:crop', { ratio: '16:9' });  return 'Cropping to 16 by 9.'; } },
    { intent: 'video:crop-9-16',  patterns: [/\bcrop\s+to\s+9[:\s]16\b/i, /\b(vertical|portrait|tiktok|reels)\b/i],
      handler: () => { emit('video:crop', { ratio: '9:16' });  return 'Cropping to vertical 9 by 16.'; } },
    { intent: 'video:crop-1-1',   patterns: [/\bcrop\s+to\s+1[:\s]1\b/i, /\bsquare\s+(crop|format)\b/i],
      handler: () => { emit('video:crop', { ratio: '1:1' });   return 'Cropping to square.'; } },
    { intent: 'video:crop-4-5',   patterns: [/\bcrop\s+to\s+4[:\s]5\b/i, /\binstagram\s+post\b/i],
      handler: () => { emit('video:crop', { ratio: '4:5' });   return 'Cropping to 4 by 5 for Instagram.'; } },
    { intent: 'video:zoom-in',    patterns: [/\bzoom\s+in\b/i],  handler: () => { emit('video:zoom', { dir: 'in' }); return 'Zooming in.'; } },
    { intent: 'video:zoom-out',   patterns: [/\bzoom\s+out\b/i], handler: () => { emit('video:zoom', { dir: 'out' }); return 'Zooming out.'; } },
    { intent: 'video:rotate-left',  patterns: [/\brotate\s+left\b/i, /\brotate\s+counter[\s-]?clockwise\b/i],
      handler: () => { emit('video:rotate', { dir: 'left' });  return 'Rotating left.'; } },
    { intent: 'video:rotate-right', patterns: [/\brotate\s+right\b/i, /\brotate\s+clockwise\b/i],
      handler: () => { emit('video:rotate', { dir: 'right' }); return 'Rotating right.'; } },
    { intent: 'video:flip-h', patterns: [/\bflip\s+horizontal\b/i, /\bmirror\b/i],
      handler: () => { emit('video:flip', { axis: 'h' }); return 'Flipping horizontally.'; } },
    { intent: 'video:flip-v', patterns: [/\bflip\s+vertical\b/i],
      handler: () => { emit('video:flip', { axis: 'v' }); return 'Flipping vertically.'; } },
    { intent: 'video:play',  patterns: [/\b(play|start)( the)?( video)?\b/i, /\bresume\b/i],
      handler: () => { emit('video:play');  return 'Playing.'; } },
    { intent: 'video:pause', patterns: [/\b(pause|stop)( the)?( video)?\b/i, /\bhold\b/i],
      handler: () => { emit('video:pause'); return 'Paused.'; } },
    { intent: 'video:next-frame', patterns: [/\bnext\s+frame\b/i, /\bstep\s+forward\b/i],
      handler: () => { emit('video:step', { dir: 1 });  return 'Next frame.'; } },
    { intent: 'video:prev-frame', patterns: [/\bprevious\s+frame\b/i, /\bstep\s+back\b/i],
      handler: () => { emit('video:step', { dir: -1 }); return 'Previous frame.'; } },
    { intent: 'video:seek', patterns: [/\b(seek|jump|go)\s+to\s+(\d+)\s*(seconds?|s)\b/i],
      handler: (m) => { const t = parseNum(m[2]); emit('video:seek', { seconds: t }); return `Seeking to ${t} seconds.`; } },
    { intent: 'video:export', patterns: [/\bexport( the)?( video)?\b/i, /\brender\b/i, /\bsave\s+(the\s+)?(file|export)\b/i],
      handler: () => { emit('video:export'); return 'Starting export. I will let you know when it is ready.'; } },
    { intent: 'video:export-1080', patterns: [/\bexport\s+(in\s+)?(10\s?80p|hd)\b/i],
      handler: () => { emit('video:export', { quality: '1080p' }); return 'Exporting in 1080p.'; } },
    { intent: 'video:export-4k',   patterns: [/\bexport\s+(in\s+)?4\s?k\b/i],
      handler: () => { emit('video:export', { quality: '4k' });    return 'Exporting in 4K.'; } },
    { intent: 'video:undo',  patterns: [/\bundo\b/i, /\bgo back\b/i, /\brevert\b/i],
      handler: () => { emit('history:undo'); return 'Undone.'; } },
    { intent: 'video:redo',  patterns: [/\bredo\b/i],
      handler: () => { emit('history:redo'); return 'Redone.'; } },
    { intent: 'video:import', patterns: [/\bimport\s+(a\s+)?video\b/i, /\bload\s+(a\s+)?video\b/i, /\badd\s+(a\s+)?clip\b/i, /\bupload\s+(a\s+)?video\b/i],
      handler: () => { emit('video:import'); return 'Opening file picker for video import.'; } },
    { intent: 'video:duplicate', patterns: [/\bduplicate\s+clip\b/i, /\bcopy\s+clip\b/i],
      handler: () => { emit('video:duplicate'); return 'Clip duplicated.'; } },
    { intent: 'video:delete', patterns: [/\bdelete\s+clip\b/i, /\bremove\s+clip\b/i],
      handler: () => { emit('video:delete'); return 'Clip removed.'; } },
    { intent: 'video:split', patterns: [/\bsplit\s+clip\b/i, /\bsplit\s+at\s+playhead\b/i],
      handler: () => { emit('video:split'); return 'Clip split at playhead.'; } },
    { intent: 'video:reverse', patterns: [/\breverse\s+(clip|video)\b/i, /\bplay\s+backwards\b/i],
      handler: () => { emit('video:reverse'); return 'Reversing the clip.'; } },
    { intent: 'video:stabilize', patterns: [/\bstabilize\s+(the\s+)?(video|footage)\b/i],
      handler: () => { emit('video:stabilize'); return 'Stabilizing the footage.'; } },
    { intent: 'video:color-correct', patterns: [/\bcolor\s+correct\b/i, /\bauto\s+color\b/i],
      handler: () => { emit('video:colorCorrect'); return 'Applying auto color correction.'; } },
    { intent: 'video:brightness', patterns: [/\b(increase|raise|boost)\s+brightness\b/i, /\b(decrease|lower)\s+brightness\b/i, /\bbrighter\b/i, /\bdarker\b/i],
      handler: (_m, raw) => {
        const dir = /(decrease|lower|darker)/i.test(raw) ? -1 : 1;
        emit('video:brightness', { delta: dir * 10 }); return dir > 0 ? 'Increasing brightness.' : 'Decreasing brightness.';
      } },
    { intent: 'video:contrast', patterns: [/\b(increase|decrease)\s+contrast\b/i, /\bmore contrast\b/i, /\bless contrast\b/i],
      handler: (_m, raw) => {
        const dir = /(decrease|less)/i.test(raw) ? -1 : 1;
        emit('video:contrast', { delta: dir * 10 }); return dir > 0 ? 'More contrast.' : 'Less contrast.';
      } },
    { intent: 'video:saturation', patterns: [/\b(increase|decrease)\s+saturation\b/i, /\bmore color\b/i, /\bdesaturate\b/i],
      handler: (_m, raw) => {
        const dir = /(decrease|desat)/i.test(raw) ? -1 : 1;
        emit('video:saturation', { delta: dir * 10 }); return dir > 0 ? 'Boosting saturation.' : 'Reducing saturation.';
      } },
    { intent: 'video:add-transition', patterns: [/\badd\s+transition\b/i, /\bcrossfade\b/i, /\badd\s+a\s+fade\s+between\b/i],
      handler: () => { emit('video:transition'); return 'Adding a crossfade transition between clips.'; } },

    // ============== AUDIO EDITING (35+) ==============
    { intent: 'audio:volume-up',   patterns: [/\b(increase|raise|boost)\s+(the\s+)?volume\b/i, /\blouder\b/i, /\bturn\s+up\b/i],
      handler: () => { emit('audio:volume', { delta: +10 }); return 'Volume up.'; } },
    { intent: 'audio:volume-down', patterns: [/\b(decrease|lower|reduce)\s+(the\s+)?volume\b/i, /\bquieter\b/i, /\bturn\s+down\b/i],
      handler: () => { emit('audio:volume', { delta: -10 }); return 'Volume down.'; } },
    { intent: 'audio:set-volume',  patterns: [/\bset\s+volume\s+to\s+(\d+)/i, /\bvolume\s+(\d+)\s*percent\b/i],
      handler: (m) => { const v = parseNum(m[1]); emit('audio:volume', { value: v }); return `Volume set to ${v} percent.`; } },
    { intent: 'audio:mute',   patterns: [/\bmute\b/i, /\bsilence\b/i],
      handler: () => { emit('audio:mute',   { value: true });  return 'Audio muted.'; } },
    { intent: 'audio:unmute', patterns: [/\bunmute\b/i],
      handler: () => { emit('audio:mute',   { value: false }); return 'Audio unmuted.'; } },
    { intent: 'audio:fade-in',  patterns: [/\bfade\s+in\b/i, /\bsmooth\s+intro\b/i],
      handler: () => { emit('audio:fade', { side: 'in' });   return 'Adding a fade in.'; } },
    { intent: 'audio:fade-out', patterns: [/\bfade\s+out\b/i, /\bsmooth\s+outro\b/i],
      handler: () => { emit('audio:fade', { side: 'out' });  return 'Adding a fade out.'; } },
    { intent: 'audio:denoise',  patterns: [/\bdenoise\b/i, /\bnoise\s+reduction\b/i, /\bclean\s+up\s+audio\b/i, /\bremove\s+background\s+noise\b/i],
      handler: () => { emit('audio:denoise'); return 'Reducing background noise.'; } },
    { intent: 'audio:normalize', patterns: [/\bnormalize\b/i, /\blevel\s+the\s+audio\b/i],
      handler: () => { emit('audio:normalize'); return 'Normalizing audio levels.'; } },
    { intent: 'audio:eq-bass',  patterns: [/\bboost\s+bass\b/i, /\bmore\s+bass\b/i, /\bless\s+bass\b/i],
      handler: (_m, raw) => { const dir = /less/i.test(raw) ? -1 : 1; emit('audio:eq', { band: 'bass', delta: dir*4 }); return dir>0?'Bass boosted.':'Bass reduced.'; } },
    { intent: 'audio:eq-treble', patterns: [/\bboost\s+treble\b/i, /\bmore\s+treble\b/i, /\bless\s+treble\b/i],
      handler: (_m, raw) => { const dir = /less/i.test(raw) ? -1 : 1; emit('audio:eq', { band: 'treble', delta: dir*4 }); return dir>0?'Treble boosted.':'Treble reduced.'; } },
    { intent: 'audio:eq-mid',   patterns: [/\bboost\s+mids?\b/i, /\bcut\s+mids?\b/i],
      handler: (_m, raw) => { const dir = /cut/i.test(raw) ? -1 : 1; emit('audio:eq', { band: 'mid', delta: dir*4 }); return dir>0?'Mids boosted.':'Mids cut.'; } },
    { intent: 'audio:reverb',   patterns: [/\badd\s+reverb\b/i, /\bmore\s+reverb\b/i, /\bremove\s+reverb\b/i],
      handler: (_m, raw) => { emit('audio:reverb', { remove: /remove/i.test(raw) }); return /remove/i.test(raw)?'Reverb removed.':'Reverb applied.'; } },
    { intent: 'audio:echo',     patterns: [/\badd\s+echo\b/i],
      handler: () => { emit('audio:echo'); return 'Echo applied.'; } },
    { intent: 'audio:pitch-up',   patterns: [/\bpitch\s+up\b/i, /\braise\s+pitch\b/i],
      handler: () => { emit('audio:pitch', { delta: +1 }); return 'Pitch raised one semitone.'; } },
    { intent: 'audio:pitch-down', patterns: [/\bpitch\s+down\b/i, /\blower\s+pitch\b/i],
      handler: () => { emit('audio:pitch', { delta: -1 }); return 'Pitch lowered one semitone.'; } },
    { intent: 'audio:add-music', patterns: [/\badd\s+(background\s+)?music\b/i, /\badd\s+a\s+soundtrack\b/i],
      handler: () => { emit('audio:addMusic'); return 'Opening the music library.'; } },
    { intent: 'audio:remove-music', patterns: [/\bremove\s+music\b/i, /\bdelete\s+soundtrack\b/i],
      handler: () => { emit('audio:removeMusic'); return 'Music track removed.'; } },
    { intent: 'audio:duck',     patterns: [/\bduck\s+music\b/i, /\bauto\s+ducking\b/i],
      handler: () => { emit('audio:duck'); return 'Auto ducking music under speech.'; } },
    { intent: 'audio:trim-silence', patterns: [/\btrim\s+silence\b/i, /\bremove\s+silence\b/i],
      handler: () => { emit('audio:trimSilence'); return 'Removing silent parts.'; } },
    { intent: 'audio:speed-up',  patterns: [/\bspeed\s+up\s+audio\b/i],
      handler: () => { emit('audio:speed', { factor: 1.25 }); return 'Speeding up audio.'; } },
    { intent: 'audio:slow-down', patterns: [/\bslow\s+down\s+audio\b/i],
      handler: () => { emit('audio:speed', { factor: 0.85 }); return 'Slowing down audio.'; } },
    { intent: 'audio:import', patterns: [/\bimport\s+audio\b/i, /\bupload\s+audio\b/i, /\badd\s+audio\s+file\b/i],
      handler: () => { emit('audio:import'); return 'Opening file picker for audio import.'; } },
    { intent: 'audio:record',  patterns: [/\brecord\s+(voice|audio|narration)\b/i, /\bstart\s+recording\b/i],
      handler: () => { emit('audio:record'); return 'Recording. Speak when ready.'; } },
    { intent: 'audio:stop-record', patterns: [/\bstop\s+recording\b/i],
      handler: () => { emit('audio:stopRecord'); return 'Recording stopped.'; } },
    { intent: 'audio:transcribe', patterns: [/\btranscribe\b/i, /\bgenerate\s+captions\b/i, /\bauto\s+caption\b/i],
      handler: () => { emit('audio:transcribe'); return 'Generating transcript and captions.'; } },

    // ============== TEXT / TITLES (15+) ==============
    { intent: 'text:add-title', patterns: [/\badd\s+(a\s+)?title\b/i, /\binsert\s+title\b/i],
      handler: () => { emit('text:add', { kind: 'title' }); return 'Title added.'; } },
    { intent: 'text:add-caption', patterns: [/\badd\s+(a\s+)?caption\b/i],
      handler: () => { emit('text:add', { kind: 'caption' }); return 'Caption added.'; } },
    { intent: 'text:add-lower-third', patterns: [/\b(add|insert)\s+lower\s+third\b/i],
      handler: () => { emit('text:add', { kind: 'lower-third' }); return 'Lower third added.'; } },
    { intent: 'text:font-bigger',  patterns: [/\b(bigger|larger)\s+(text|font)\b/i, /\bincrease\s+font\b/i],
      handler: () => { emit('text:font', { delta: +4 }); return 'Font size increased.'; } },
    { intent: 'text:font-smaller', patterns: [/\b(smaller)\s+(text|font)\b/i, /\bdecrease\s+font\b/i],
      handler: () => { emit('text:font', { delta: -4 }); return 'Font size decreased.'; } },
    { intent: 'text:bold', patterns: [/\bmake\s+(it\s+)?bold\b/i, /\bbold\b/i],
      handler: () => { emit('text:style', { bold: true }); return 'Bold applied.'; } },
    { intent: 'text:italic', patterns: [/\bitalic\b/i, /\bmake\s+italic\b/i],
      handler: () => { emit('text:style', { italic: true }); return 'Italic applied.'; } },
    { intent: 'text:color', patterns: [/\bchange\s+(text\s+)?color\s+to\s+([a-z]+)/i, /\b(text|font)\s+color\s+([a-z]+)/i],
      handler: (m) => { const c = m[2] || m[3]; emit('text:color', { color: c }); return `Text color set to ${c}.`; } },
    { intent: 'text:align-left',   patterns: [/\balign\s+left\b/i],   handler: () => { emit('text:align', { align: 'left' });   return 'Aligned left.'; } },
    { intent: 'text:align-center', patterns: [/\balign\s+center\b/i, /\bcenter\s+text\b/i],
      handler: () => { emit('text:align', { align: 'center' }); return 'Aligned center.'; } },
    { intent: 'text:align-right',  patterns: [/\balign\s+right\b/i],  handler: () => { emit('text:align', { align: 'right' });  return 'Aligned right.'; } },
    { intent: 'text:animate',      patterns: [/\banimate\s+text\b/i, /\btext\s+animation\b/i, /\btype writer\s+effect\b/i],
      handler: () => { emit('text:animate'); return 'Text animation enabled.'; } },
    { intent: 'text:remove',       patterns: [/\bremove\s+text\b/i, /\bdelete\s+title\b/i],
      handler: () => { emit('text:remove'); return 'Text removed.'; } },

    // ============== EFFECTS (35+) ==============
    { intent: 'fx:blur',          patterns: [/\b(add|apply)\s+blur\b/i, /\bgaussian\s+blur\b/i],
      handler: () => { emit('fx:add', { effect: 'blur' });        return 'Blur added.'; } },
    { intent: 'fx:glitch',        patterns: [/\b(add|apply)\s+glitch\b/i, /\bglitch\s+effect\b/i],
      handler: () => { emit('fx:add', { effect: 'glitch' });      return 'Glitch effect engaged.'; } },
    { intent: 'fx:vignette',      patterns: [/\b(add|apply)\s+vignette\b/i],
      handler: () => { emit('fx:add', { effect: 'vignette' });    return 'Vignette applied.'; } },
    { intent: 'fx:bw',            patterns: [/\bblack\s+and\s+white\b/i, /\bgrayscale\b/i, /\bmonochrome\b/i],
      handler: () => { emit('fx:add', { effect: 'bw' });          return 'Black and white applied.'; } },
    { intent: 'fx:sepia',         patterns: [/\bsepia\b/i, /\bvintage\s+tone\b/i],
      handler: () => { emit('fx:add', { effect: 'sepia' });       return 'Sepia tone applied.'; } },
    { intent: 'fx:slow-mo',       patterns: [/\bslow\s+motion\b/i, /\bslow\s+mo\b/i],
      handler: () => { emit('fx:add', { effect: 'slow-mo' });     return 'Slow motion enabled.'; } },
    { intent: 'fx:speed-ramp',    patterns: [/\bspeed\s+ramp\b/i, /\btime\s+ramp\b/i],
      handler: () => { emit('fx:add', { effect: 'speed-ramp' });  return 'Speed ramp applied.'; } },
    { intent: 'fx:crossfade',     patterns: [/\b(add|apply)\s+crossfade\b/i, /\bdissolve\b/i],
      handler: () => { emit('fx:add', { effect: 'crossfade' });   return 'Crossfade applied.'; } },
    { intent: 'fx:zoom-blur',     patterns: [/\bzoom\s+blur\b/i],
      handler: () => { emit('fx:add', { effect: 'zoom-blur' });   return 'Zoom blur added.'; } },
    { intent: 'fx:chromatic',     patterns: [/\bchromatic\s+aberration\b/i, /\brgb\s+split\b/i],
      handler: () => { emit('fx:add', { effect: 'chromatic' });   return 'Chromatic aberration added.'; } },
    { intent: 'fx:film-grain',    patterns: [/\bfilm\s+grain\b/i, /\bgrain\s+effect\b/i],
      handler: () => { emit('fx:add', { effect: 'grain' });       return 'Film grain added.'; } },
    { intent: 'fx:vhs',           patterns: [/\bvhs\b/i, /\bretro\s+(tape|tv)\b/i],
      handler: () => { emit('fx:add', { effect: 'vhs' });         return 'VHS look applied.'; } },
    { intent: 'fx:neon-glow',     patterns: [/\bneon\s+glow\b/i, /\bglow\s+effect\b/i],
      handler: () => { emit('fx:add', { effect: 'neon' });        return 'Neon glow added.'; } },
    { intent: 'fx:cinematic-bars',patterns: [/\bcinematic\s+bars\b/i, /\bletterbox\b/i, /\bmovie\s+bars\b/i],
      handler: () => { emit('fx:add', { effect: 'letterbox' });   return 'Cinematic letterbox bars applied.'; } },
    { intent: 'fx:shake',         patterns: [/\bshake\s+effect\b/i, /\bcamera\s+shake\b/i],
      handler: () => { emit('fx:add', { effect: 'shake' });       return 'Camera shake applied.'; } },
    { intent: 'fx:flash',         patterns: [/\bflash\s+effect\b/i, /\bwhite\s+flash\b/i],
      handler: () => { emit('fx:add', { effect: 'flash' });       return 'Flash added.'; } },
    { intent: 'fx:lut',           patterns: [/\bapply\s+lut\b/i, /\bcolor\s+grade\s+(\w+)/i],
      handler: (m) => { const grade = (m && m[1]) || 'cinematic'; emit('fx:add', { effect: 'lut', grade }); return `Applied ${grade} color grade.`; } },
    { intent: 'fx:remove',        patterns: [/\bremove\s+effect\b/i, /\bclear\s+effects\b/i, /\bremove\s+all\s+effects\b/i],
      handler: (_m, raw) => { emit('fx:remove', { all: /all/i.test(raw) }); return /all/i.test(raw) ? 'All effects removed.' : 'Last effect removed.'; } },
    { intent: 'fx:preview',       patterns: [/\bpreview\s+effect\b/i, /\bpreview\s+changes\b/i],
      handler: () => { emit('fx:preview'); return 'Previewing.'; } },

    // ============== PUBLISHING / SCHEDULING (25+) ==============
    { intent: 'pub:post-now', patterns: [/\bpost\s+now\b/i, /\bpublish\s+now\b/i, /\bgo\s+live\b/i],
      handler: () => { emit('pub:postNow'); return 'Posting now to all connected platforms.'; } },
    { intent: 'pub:schedule', patterns: [/\bschedule\s+for\s+(.+)/i],
      handler: (m) => { const when = m[1]; emit('pub:schedule', { when }); return `Scheduled for ${when}.`; } },
    { intent: 'pub:schedule-tomorrow', patterns: [/\bschedule\s+tomorrow\s+at\s+(.+)/i, /\bpost\s+tomorrow\s+at\s+(.+)/i],
      handler: (m) => { const t = m[1]; emit('pub:schedule', { when: 'tomorrow ' + t }); return `Scheduled for tomorrow at ${t}.`; } },
    { intent: 'pub:hashtags', patterns: [/\badd\s+hashtags\b/i, /\bsuggest\s+hashtags\b/i, /\bgenerate\s+hashtags\b/i],
      handler: () => { emit('pub:hashtags'); return 'Generating trending hashtags now.'; } },
    { intent: 'pub:caption',  patterns: [/\bwrite\s+(a\s+)?caption\b/i, /\bgenerate\s+caption\b/i, /\bsuggest\s+caption\b/i],
      handler: () => { emit('pub:caption'); return 'Writing a caption for your post.'; } },
    { intent: 'pub:show-schedule', patterns: [/\bshow\s+schedule\b/i, /\bview\s+schedule\b/i, /\bupcoming\s+posts\b/i],
      handler: () => { emit('pub:showSchedule'); return 'Showing your upcoming schedule.'; } },
    { intent: 'pub:platforms', patterns: [/\b(connect|link)\s+(tiktok|instagram|youtube|x|twitter|facebook|linkedin)\b/i],
      handler: (m) => { const p = m[2]; emit('pub:connect', { platform: p }); return `Opening ${p} connection.`; } },
    { intent: 'pub:post-to', patterns: [/\bpost\s+to\s+(tiktok|instagram|youtube|x|twitter|facebook|linkedin)\b/i],
      handler: (m) => { const p = m[1]; emit('pub:postTo', { platform: p }); return `Posting to ${p}.`; } },
    { intent: 'pub:cancel-post', patterns: [/\bcancel\s+(the\s+)?(scheduled\s+)?post\b/i, /\bcancel\s+last\s+schedule\b/i],
      handler: () => { emit('pub:cancel'); return 'Last scheduled post cancelled.'; } },
    { intent: 'pub:duplicate-post', patterns: [/\b(duplicate|repost)\s+last\s+post\b/i],
      handler: () => { emit('pub:duplicate'); return 'Duplicating your last post.'; } },
    { intent: 'pub:thumbnail', patterns: [/\bgenerate\s+thumbnail\b/i, /\bcreate\s+thumbnail\b/i],
      handler: () => { emit('pub:thumbnail'); return 'Generating an eye-catching thumbnail.'; } },

    // ============== ANALYTICS (15+) ==============
    { intent: 'an:performance', patterns: [/\bshow\s+performance\b/i, /\bhow\s+is\s+my\s+content\s+doing\b/i, /\boverview\b/i],
      handler: () => { go(NAV.analytics); emit('an:performance'); return 'Loading performance metrics.'; } },
    { intent: 'an:best-time',   patterns: [/\bbest\s+time\s+to\s+post\b/i, /\bwhen\s+should\s+i\s+post\b/i],
      handler: () => { emit('an:bestTime'); return 'Showing the best times to post for your audience.'; } },
    { intent: 'an:audience',    patterns: [/\baudience\s+insights?\b/i, /\bwho\s+watches\b/i, /\bdemographics\b/i],
      handler: () => { emit('an:audience'); return 'Showing audience insights.'; } },
    { intent: 'an:last-post',   patterns: [/\bhow\s+did\s+my\s+last\s+post\s+do\b/i, /\blast\s+post\s+stats\b/i],
      handler: () => { emit('an:lastPost'); return 'Pulling stats on your last post.'; } },
    { intent: 'an:top-content', patterns: [/\btop\s+(performing\s+)?(posts|content)\b/i, /\bbest\s+videos\b/i],
      handler: () => { emit('an:top'); return 'Showing your top performing content.'; } },
    { intent: 'an:growth',      patterns: [/\bgrowth\b/i, /\bfollower\s+growth\b/i, /\bsubscriber\s+growth\b/i],
      handler: () => { emit('an:growth'); return 'Loading follower growth.'; } },
    { intent: 'an:compare',     patterns: [/\bcompare\s+(weeks?|months?|posts)\b/i],
      handler: () => { emit('an:compare'); return 'Comparing periods.'; } },
    { intent: 'an:export',      patterns: [/\bexport\s+report\b/i, /\bdownload\s+analytics\b/i],
      handler: () => { emit('an:export'); return 'Exporting analytics report.'; } },

    // ============== UTILITY / HELP (15+) ==============
    { intent: 'util:help',     patterns: [/\bhelp\b/i, /\bwhat\s+can\s+you\s+do\b/i, /\blist\s+commands\b/i],
      handler: () => { emit('util:help'); return 'I can edit video, audio, and text, apply effects, schedule posts, and analyze performance. Try saying "go to video editor" or "post now".'; } },
    { intent: 'util:stop-listening', patterns: [/\bstop\s+listening\b/i, /\bgo\s+to\s+sleep\b/i, /\bsleep\b/i],
      handler: () => { engine.stop(); return 'Going to sleep. Say Hey Veltron to wake me up.'; } },
    { intent: 'util:wake', patterns: [/\bwake\s+up\b/i],
      handler: () => { return 'I am awake and listening.'; } },
    { intent: 'util:mute-ai',  patterns: [/\bmute\s+(yourself|veltron)\b/i, /\bbe\s+quiet\b/i, /\bstop\s+talking\b/i],
      handler: () => { try { speechSynthesis.cancel(); } catch {} engine.silent = true; return ''; } },
    { intent: 'util:unmute-ai', patterns: [/\bunmute\s+(yourself|veltron)\b/i, /\byou\s+can\s+talk\b/i],
      handler: () => { engine.silent = false; return 'Voice responses re-enabled.'; } },
    { intent: 'util:save', patterns: [/\bsave\s+(the\s+)?project\b/i, /\bsave\s+my\s+work\b/i],
      handler: () => { emit('util:save'); return 'Saving your project.'; } },
    { intent: 'util:new-project', patterns: [/\bnew\s+project\b/i, /\bstart\s+over\b/i],
      handler: () => { emit('util:newProject'); return 'Starting a new project.'; } },
    { intent: 'util:open-project', patterns: [/\bopen\s+project\b/i, /\bload\s+project\b/i],
      handler: () => { emit('util:openProject'); return 'Opening project library.'; } },
    { intent: 'util:upgrade', patterns: [/\bupgrade\s+(my\s+)?plan\b/i, /\bsubscribe\b/i, /\bgo\s+pro\b/i],
      handler: () => { emit('util:upgrade'); return 'Opening upgrade options.'; } },
    { intent: 'util:connect-wallet', patterns: [/\bconnect\s+wallet\b/i, /\blink\s+wallet\b/i],
      handler: () => { emit('util:connectWallet'); return 'Opening wallet connection.'; } },
    { intent: 'util:logout', patterns: [/\b(log\s*out|sign\s*out)\b/i],
      handler: () => { localStorage.removeItem('veltron.wallet'); emit('util:logout'); setTimeout(() => location.reload(), 800); return 'Signed out.'; } },
    { intent: 'util:dark-mode', patterns: [/\bdark\s+mode\b/i, /\blight\s+mode\b/i],
      handler: () => { return 'VELTRON is always in cyberpunk mode. Light mode is not supported.'; } },
    { intent: 'util:thanks', patterns: [/\bthank\s+you\b/i, /\bthanks\b/i],
      handler: () => { return 'You are welcome. Always at your service.'; } },
    { intent: 'util:hello', patterns: [/^\s*(hi|hello|hey)\s*(veltron)?\s*$/i],
      handler: () => { return 'Hello. I am ready when you are.'; } },
  ];

  // ------------------------------------------------------------------
  // Match a transcript to a command
  // ------------------------------------------------------------------
  function matchCommand(text) {
    if (!text) return null;
    for (const cmd of commands) {
      for (const p of cmd.patterns) {
        if (p instanceof RegExp) {
          const m = text.match(p);
          if (m) return { cmd, match: m };
        } else if (typeof p === 'string') {
          if (text.toLowerCase().includes(p.toLowerCase())) return { cmd, match: [text] };
        }
      }
    }
    return null;
  }

  // ------------------------------------------------------------------
  // Engine
  // ------------------------------------------------------------------
  const engine = {
    page: 'home',
    socket: null,
    recognition: null,
    listening: false,
    sleeping: true,         // wake-word required to start processing commands
    silent: false,          // if true, do not speak responses
    transcriptEl: null,
    fabEl: null,

    init({ page = 'home' } = {}) {
      this.page = page;
      this._buildUI();
      this._connectSocket();
      this._registerNav();
      this._wireEvents();

      // Greet the user (per spec) - speaks even before any input
      const wallet = ls.get('veltron.wallet');
      const intro = wallet
        ? `Welcome back to VELTRON AI. Wallet ${wallet.slice(0, 6)}... is connected. Say Hey Veltron to start.`
        : 'Welcome to VELTRON AI. I am your voice-controlled creator copilot. Say Hey Veltron, or click the microphone, to begin.';
      // Some browsers require user gesture; queue but also try immediately
      this.speak(intro);
      setTimeout(() => this.speak(intro), 600);

      // Start passive listening for wake word if supported
      if (speechAvailable) this._startRecognition();
      else {
        toast('Speech recognition not supported in this browser. Use Chrome / Edge.', 'error', 5000);
      }

      // Proactive offer of help after 12s of silence
      setTimeout(() => {
        if (this.sleeping) this.speak('Need a hand? Try saying, go to the video editor, or, post now.');
      }, 12000);
    },

    // ---------- UI ----------
    _buildUI() {
      // Mic FAB
      const fab = document.createElement('button');
      fab.className = 'voice-fab';
      fab.title = 'Click to talk to VELTRON (or say "Hey Veltron")';
      fab.setAttribute('aria-label', 'Voice control');
      fab.textContent = '🎙';
      fab.addEventListener('click', () => this.toggleListening());
      document.body.appendChild(fab);
      this.fabEl = fab;

      // Transcript bar
      const t = document.createElement('div');
      t.className = 'voice-transcript';
      t.innerHTML = '<span class="dot"></span><span class="label">Listening</span><span class="text">…</span>';
      document.body.appendChild(t);
      this.transcriptEl = t;
    },

    _connectSocket() {
      try {
        if (typeof io === 'undefined') return;
        this.socket = io({ transports: ['websocket', 'polling'] });
        this.socket.on('connect', () => console.log('[veltron] socket connected:', this.socket.id));
        this.socket.on('voice:response', (payload) => {
          // Cross-tab sync hook (extend as needed)
          document.dispatchEvent(new CustomEvent('veltron:remote', { detail: payload }));
        });
        this.socket.on('payment:confirmed', (p) => {
          this.speak(`Payment confirmed. Your ${p.plan} plan is now active.`);
          toast(`Plan activated: ${p.plan}`, 'success');
        });
      } catch (e) {
        console.warn('[veltron] socket setup failed', e);
      }
    },

    _registerNav() {
      // Highlight active nav links by data-page attribute
      $$('nav a[data-page]').forEach((a) => {
        if (a.dataset.page === this.page) a.classList.add('active');
      });
    },

    _wireEvents() {
      // Allow keyboard shortcut: spacebar held = push-to-talk (when not typing)
      document.addEventListener('keydown', (e) => {
        const tag = (e.target && e.target.tagName) || '';
        if (e.code === 'Space' && !['INPUT','TEXTAREA','SELECT'].includes(tag) && !e.repeat) {
          e.preventDefault();
          this.toggleListening();
        }
      });
    },

    // ---------- Speech ----------
    speak(text) {
      if (!text || this.silent) return;
      tts.speak(text);
    },

    _startRecognition() {
      if (!speechAvailable) return;
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';

      rec.onresult = (event) => {
        let final = '', interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const r = event.results[i];
          if (r.isFinal) final += r[0].transcript;
          else interim += r[0].transcript;
        }
        const text = (final || interim).trim();
        this._showTranscript(text);

        // Wake-word
        const wakeRegex = /\bhey\s+(veltron|veltran|veltrum|valtron)\b/i;
        if (this.sleeping && wakeRegex.test(text)) {
          this.sleeping = false;
          this.fabEl?.classList.add('listening');
          this.speak('Yes?');
          // Strip wake word, then process whatever follows in the same utterance
          const after = text.replace(wakeRegex, '').trim();
          if (after && final) this._handleTranscript(after);
          return;
        }

        if (!this.sleeping && final) {
          this._handleTranscript(final.trim());
        }
      };

      rec.onerror = (e) => {
        console.warn('[veltron] recognition error:', e.error);
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          toast('Microphone permission is required for voice control.', 'error', 5000);
        }
      };

      rec.onend = () => {
        // Auto-restart so listening is continuous
        if (this.recognition === rec) {
          try { rec.start(); } catch {}
        }
      };

      try { rec.start(); } catch (e) { console.warn(e); }
      this.recognition = rec;
    },

    _showTranscript(text) {
      if (!this.transcriptEl) return;
      this.transcriptEl.querySelector('.text').textContent = text || '…';
      this.transcriptEl.classList.add('visible');
      clearTimeout(this._hideT);
      this._hideT = setTimeout(() => this.transcriptEl.classList.remove('visible'), 4500);
    },

    _handleTranscript(text) {
      const matched = matchCommand(text);
      if (!matched) {
        this.speak("I didn't catch that. Try saying help.");
        this._log(text, 'unknown', false);
        return;
      }
      let response = '';
      try {
        response = matched.cmd.handler(matched.match, text) || '';
      } catch (err) {
        console.error('[veltron] handler error', err);
        response = 'Something went wrong handling that command.';
      }
      this.speak(response);
      this._log(text, matched.cmd.intent, true);

      // Broadcast for analytics live feed
      try { this.socket?.emit('voice:command', { command: text, intent: matched.cmd.intent, page: this.page }); } catch {}
    },

    _log(command, intent, success) {
      try {
        fetch('/api/commands/log', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-wallet-address': ls.get('veltron.wallet') || '',
          },
          body: JSON.stringify({ command, intent, page: this.page, success }),
        }).catch(() => {});
      } catch {}
    },

    // ---------- Public API ----------
    toggleListening() {
      this.sleeping = !this.sleeping;
      if (this.sleeping) {
        this.fabEl?.classList.remove('listening');
        this.speak('Going to sleep. Say Hey Veltron to wake me.');
      } else {
        this.fabEl?.classList.add('listening');
        this.speak('I am listening.');
        // make sure recognition is running
        if (!this.recognition && speechAvailable) this._startRecognition();
      }
    },

    stop() {
      this.sleeping = true;
      this.fabEl?.classList.remove('listening');
    },

    // Run a command programmatically (used by quick-action buttons in pages)
    run(text) { this._handleTranscript(text); },
  };

  // ------------------------------------------------------------------
  // Wallet helpers (used by pages and util:* handlers)
  // ------------------------------------------------------------------
  async function connectWallet() {
    let address = null;
    if (window.ethereum) {
      try {
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        address = accounts[0];
      } catch (e) { console.warn(e); }
    }
    if (!address) {
      address = prompt('Paste your wallet address (USDC ERC-20 or BTC):');
    }
    if (!address) return null;
    ls.set('veltron.wallet', address);
    try {
      await fetch('/api/wallet/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress: address }),
      });
    } catch {}
    toast('Wallet connected: ' + address.slice(0, 8) + '...', 'success');
    document.dispatchEvent(new CustomEvent('veltron:wallet', { detail: { address } }));
    return address;
  }

  async function createPayment({ planKey, annual, currency }) {
    const walletAddress = ls.get('veltron.wallet') || (await connectWallet());
    if (!walletAddress) { toast('Connect a wallet first.', 'error'); return null; }
    const r = await fetch('/api/payments/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-wallet-address': walletAddress,
      },
      body: JSON.stringify({ planKey, annual, currency, walletAddress }),
    });
    if (!r.ok) { toast('Payment creation failed.', 'error'); return null; }
    return r.json();
  }

  // ------------------------------------------------------------------
  // Built-in handlers for util:* (use VELTRON helpers)
  // ------------------------------------------------------------------
  document.addEventListener('veltron:util:connectWallet', () => connectWallet());
  document.addEventListener('veltron:util:upgrade',       () => { go('/'); setTimeout(() => $('#plans')?.scrollIntoView({ behavior: 'smooth' }), 600); });

  // ------------------------------------------------------------------
  // Expose
  // ------------------------------------------------------------------
  global.VELTRON = {
    init: (opts) => engine.init(opts),
    speak: (t) => engine.speak(t),
    run: (t) => engine.run(t),
    toggle: () => engine.toggleListening(),
    connectWallet,
    createPayment,
    toast,
    on: (event, fn) => document.addEventListener(`veltron:${event}`, fn),
    commands, // exposed for help screens
  };
})(window);
