'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';

type Turn = { id: string; index: number; speaker: string; language: string; responded: boolean };
type AttemptState = {
  id: string;
  status: string;
  targetLanguage: string;
  targetName: string;
  consented: boolean;
  consentText: string;
  englishRequired: boolean;
  englishSegmentId: string | null;
  englishQuestion: string | null;
  englishDone: boolean;
  minEnglishSeconds: number;
  scenarioState: 'PREPARING' | 'READY' | 'FAILED';
  turns: Turn[];
};

type Phase = 'loading' | 'intro' | 'english' | 'prepare' | 'interpret' | 'submitting' | 'done' | 'closed' | 'error';

const VOICE_THRESHOLD = 0.02; // RMS level that counts as speech
const MAX_ENGLISH_MS = 4 * 60 * 1000;
const MAX_TURN_MS = 90 * 1000;

function pickMime(video: boolean): string {
  const candidates = video
    ? ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
    : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const c of candidates) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c;
  return '';
}

async function withRetry<T>(fn: () => Promise<T>, tries = 6): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, Math.min(1000 * 2 ** i, 15000)));
    }
  }
  throw lastErr;
}

export default function AssessmentClient({ attemptId }: { attemptId: string }) {
  const [state, setState] = useState<AttemptState | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState('');
  const [agree, setAgree] = useState(false);
  const [deviceOk, setDeviceOk] = useState(false);
  const [level, setLevel] = useState(0);
  const [recording, setRecording] = useState(false);
  const [pendingUploads, setPendingUploads] = useState(0);
  const [uploadWarning, setUploadWarning] = useState(false);

  // per-step UI
  const [voicedMs, setVoicedMs] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [turnStage, setTurnStage] = useState<'idle' | 'playing' | 'recording' | 'uploading'>('idle');
  const [turnIndex, setTurnIndex] = useState(0);
  const [notes, setNotes] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const meterRaf = useRef<number | null>(null);
  const levelRef = useRef(0);

  // session recorder
  const sessionRecRef = useRef<MediaRecorder | null>(null);
  const partRef = useRef<number | null>(null);
  const seqRef = useRef(0);
  const sessionStartRef = useRef(0);
  const uploadsRef = useRef(0);

  // clip recorder
  const clipRecRef = useRef<MediaRecorder | null>(null);
  const clipChunksRef = useRef<Blob[]>([]);
  const clipStartRef = useRef(0);
  const clipVoicedRef = useRef(0);
  const clipTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastTickRef = useRef(0);
  const clipResolveRef = useRef<(() => void) | null>(null);

  const stateRef = useRef<AttemptState | null>(null);
  stateRef.current = state;

  const refresh = useCallback(async (): Promise<AttemptState | null> => {
    const res = await fetch(`/api/onboarding/attempts/${attemptId}`, { cache: 'no-store' });
    if (!res.ok) {
      setError(res.status === 404 ? 'This assessment could not be found.' : 'Could not load the assessment.');
      setPhase('error');
      return null;
    }
    const s = (await res.json()) as AttemptState;
    setState(s);
    return s;
  }, [attemptId]);

  // ---------- recording helpers ----------
  const trackUpload = (delta: number) => {
    uploadsRef.current += delta;
    setPendingUploads(uploadsRef.current);
  };

  const uploadChunk = async (blob: Blob, part: number, seq: number) => {
    trackUpload(1);
    try {
      await withRetry(async () => {
        const r = await fetch(`/api/onboarding/attempts/${attemptId}/recording?part=${part}&seq=${seq}`, { method: 'PUT', body: blob });
        if (!r.ok) throw new Error(String(r.status));
      });
      setUploadWarning(false);
    } catch {
      setUploadWarning(true);
    } finally {
      trackUpload(-1);
    }
  };

  const startSessionRecording = async () => {
    const stream = streamRef.current;
    if (!stream) throw new Error('No camera stream');
    const res = await fetch(`/api/onboarding/attempts/${attemptId}/recording`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start' }),
    });
    if (!res.ok) throw new Error('Could not start recording');
    const { part } = await res.json();
    partRef.current = part;
    seqRef.current = 0;
    sessionStartRef.current = Date.now();
    const mime = pickMime(true);
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 200_000, audioBitsPerSecond: 64_000 } : undefined);
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0 && partRef.current != null) void uploadChunk(e.data, partRef.current, seqRef.current++);
    };
    rec.start(10_000);
    sessionRecRef.current = rec;
    setRecording(true);
  };

  const stopSessionRecording = async () => {
    const rec = sessionRecRef.current;
    const part = partRef.current;
    if (!rec || part == null) return;
    await new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
      if (rec.state !== 'inactive') rec.stop();
      else resolve();
    });
    sessionRecRef.current = null;
    setRecording(false);
    // wait for in-flight chunk uploads (bounded)
    const deadline = Date.now() + 60_000;
    while (uploadsRef.current > 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 300));
    await withRetry(async () => {
      const r = await fetch(`/api/onboarding/attempts/${attemptId}/recording`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'complete', part, mimeType: rec.mimeType || 'video/webm', durationMs: Date.now() - sessionStartRef.current }),
      });
      if (!r.ok) throw new Error('complete failed');
    }, 4).catch(() => {});
    partRef.current = null;
  };

  // ---------- media / meter ----------
  const startMeter = (stream: MediaStream) => {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    audioCtxRef.current = ctx;
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    analyserRef.current = analyser;
    const buf = new Float32Array(analyser.fftSize);
    const loop = () => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      levelRef.current = rms;
      setLevel(Math.min(1, rms * 6));
      meterRaf.current = requestAnimationFrame(loop);
    };
    loop();
  };

  const openDevices = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot access the camera. Please use an up-to-date Chrome, Edge, Firefox, or Safari, and open the site over https.');
      return;
    }
    const attempts: MediaStreamConstraints[] = [
      {
        video: { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 15 } },
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true },
      },
      { video: true, audio: true },
    ];
    let lastErr: unknown = null;
    for (const constraints of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        startMeter(stream);
        setDeviceOk(true);
        return;
      } catch (e) {
        lastErr = e;
        const name = (e as { name?: string })?.name;
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotFoundError') break; // retrying will not help
      }
    }
    const name = (lastErr as { name?: string })?.name ?? 'Error';
    const detail =
      name === 'NotAllowedError' || name === 'SecurityError'
        ? 'Access was blocked. Click the camera/lock icon in the address bar, set Camera and Microphone to Allow, then reload this page. Also check your computer\u2019s privacy settings allow this browser to use the camera and microphone.'
        : name === 'NotFoundError'
          ? 'No camera or microphone was found. Connect one and try again.'
          : name === 'NotReadableError' || name === 'AbortError'
            ? 'Your camera or microphone is being used by another app (for example Zoom, Teams, or another browser tab). Close it and try again.'
            : 'We could not access your camera and microphone.';
    setError(`${detail} (${name})`);
    setDeviceOk(false);
  };

  const closeDevices = useCallback(() => {
    if (meterRaf.current) cancelAnimationFrame(meterRaf.current);
    audioCtxRef.current?.close().catch(() => {});
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  // ---------- clip recording (one per segment) ----------
  const beginClip = () => {
    const stream = streamRef.current;
    if (!stream) throw new Error('No microphone');
    const audioStream = new MediaStream(stream.getAudioTracks().map((t) => t.clone()));
    const mime = pickMime(false);
    const rec = new MediaRecorder(audioStream, mime ? { mimeType: mime, audioBitsPerSecond: 64_000 } : undefined);
    clipChunksRef.current = [];
    rec.ondataavailable = (e) => e.data.size > 0 && clipChunksRef.current.push(e.data);
    rec.onstop = () => {
      audioStream.getTracks().forEach((t) => t.stop());
      clipResolveRef.current?.();
    };
    rec.start(1000);
    clipRecRef.current = rec;
    clipStartRef.current = Date.now();
    clipVoicedRef.current = 0;
    lastTickRef.current = Date.now();
    setVoicedMs(0);
    setElapsedMs(0);
    clipTimerRef.current = setInterval(() => {
      const now = Date.now();
      const dt = now - lastTickRef.current;
      lastTickRef.current = now;
      if (levelRef.current > VOICE_THRESHOLD) clipVoicedRef.current += dt;
      setVoicedMs(clipVoicedRef.current);
      setElapsedMs(now - clipStartRef.current);
    }, 200);
  };

  const endClip = async (): Promise<{ blob: Blob; durationMs: number; voicedMs: number; mime: string }> => {
    const rec = clipRecRef.current;
    if (clipTimerRef.current) clearInterval(clipTimerRef.current);
    const done = new Promise<void>((resolve) => (clipResolveRef.current = resolve));
    if (rec && rec.state !== 'inactive') rec.stop();
    else clipResolveRef.current?.();
    await done;
    const mime = rec?.mimeType || 'audio/webm';
    const blob = new Blob(clipChunksRef.current, { type: mime });
    return { blob, durationMs: Date.now() - clipStartRef.current, voicedMs: clipVoicedRef.current, mime };
  };

  const uploadClip = async (segId: string, clip: { blob: Blob; durationMs: number; voicedMs: number; mime: string }) => {
    await withRetry(async () => {
      const r = await fetch(`/api/onboarding/attempts/${attemptId}/segments/${segId}/response?durationMs=${Math.round(clip.durationMs)}&voicedMs=${Math.round(clip.voicedMs)}`, {
        method: 'POST',
        headers: { 'Content-Type': clip.mime.split(';')[0] },
        body: clip.blob,
      });
      if (!r.ok) throw new Error(String(r.status));
    });
  };

  // ---------- flow ----------
  const goNext = useCallback(
    (s: AttemptState) => {
      if (s.status !== 'IN_PROGRESS') return setPhase('closed');
      if (!s.englishDone) return setPhase('english');
      const remaining = s.turns.filter((t) => !t.responded);
      if (s.scenarioState !== 'READY' && s.turns.length === 0) return setPhase('prepare');
      if (remaining.length > 0) {
        setTurnIndex(s.turns.findIndex((t) => !t.responded));
        return setPhase('interpret');
      }
      setPhase('submitting');
    },
    []
  );

  useEffect(() => {
    refresh().then((s) => {
      if (!s) return;
      setPhase(s.status !== 'IN_PROGRESS' ? 'closed' : 'intro');
    });
    return () => {
      closeDevices();
      if (clipTimerRef.current) clearInterval(clipTimerRef.current);
    };
  }, [refresh, closeDevices]);

  // Attach the stream to the <video> whenever the element mounts in a later phase.
  useEffect(() => {
    if (videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  });

  // Warn before leaving while recording.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (recording) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [recording]);

  const beginAssessment = async () => {
    setError('');
    try {
      if (!state?.consented) {
        const r = await fetch(`/api/onboarding/attempts/${attemptId}/consent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ agree: true }),
        });
        if (!r.ok) throw new Error((await r.json()).error || 'Could not save consent');
      }
      await startSessionRecording();
      const s = await refresh();
      if (s) goNext(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the assessment');
    }
  };

  // --- English test ---
  const [englishActive, setEnglishActive] = useState(false);
  const startEnglish = () => {
    beginClip();
    setEnglishActive(true);
  };
  const finishEnglish = useCallback(async () => {
    const s = stateRef.current;
    if (!s?.englishSegmentId) return;
    setEnglishActive(false);
    setPhase('submitting');
    try {
      const clip = await endClip();
      await uploadClip(s.englishSegmentId, clip);
      const ns = await refresh();
      if (ns) goNext(ns);
    } catch {
      setError('We could not upload your answer. Check your connection and try again.');
      setPhase('english');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, goNext]);

  useEffect(() => {
    if (englishActive && elapsedMs >= MAX_ENGLISH_MS) void finishEnglish();
  }, [englishActive, elapsedMs, finishEnglish]);

  // --- scenario preparation polling ---
  useEffect(() => {
    if (phase !== 'prepare') return;
    const t = setInterval(async () => {
      const s = await refresh();
      if (s && s.turns.length > 0) {
        clearInterval(t);
        goNext(s);
      }
    }, 3000);
    return () => clearInterval(t);
  }, [phase, refresh, goNext]);

  // --- interpreting turns ---
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const turnBusyRef = useRef(false);

  const playTurn = useCallback(async () => {
    const s = stateRef.current;
    if (!s || turnBusyRef.current) return;
    const turn = s.turns[turnIndex];
    if (!turn) return;
    turnBusyRef.current = true;
    setError('');
    setNotes((n) => n); // keep notes across the pause
    setTurnStage('playing');
    try {
      const res = await fetch(`/api/onboarding/attempts/${attemptId}/segments/${turn.id}/prompt`, { cache: 'no-store' });
      if (!res.ok) throw new Error('prompt');
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      audioElRef.current = audio;
      await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('audio'));
        audio.play().catch(reject);
      });
      URL.revokeObjectURL(url);
      beginClip();
      setTurnStage('recording');
    } catch {
      setError('We could not play the next audio segment. Check your sound and connection, then press "Play" again.');
      setTurnStage('idle');
    } finally {
      turnBusyRef.current = false;
    }
  }, [attemptId, turnIndex]);

  const finishTurn = useCallback(async () => {
    const s = stateRef.current;
    const turn = s?.turns[turnIndex];
    if (!s || !turn) return;
    setTurnStage('uploading');
    try {
      const clip = await endClip();
      await uploadClip(turn.id, clip);
      const ns = await refresh();
      setTurnStage('idle');
      setNotes('');
      if (ns) goNext(ns);
    } catch {
      setError('We could not upload your interpretation. Check your connection; your recording is kept, press "Retry upload".');
      setTurnStage('idle');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnIndex, refresh, goNext]);

  useEffect(() => {
    if (turnStage === 'recording' && elapsedMs >= MAX_TURN_MS) void finishTurn();
  }, [turnStage, elapsedMs, finishTurn]);

  // --- submit ---
  useEffect(() => {
    if (phase !== 'submitting') return;
    const s = stateRef.current;
    if (!s || !s.englishDone || s.turns.some((t) => !t.responded) || s.turns.length === 0) return;
    (async () => {
      try {
        await stopSessionRecording();
        const r = await withRetry(async () => {
          const res = await fetch(`/api/onboarding/attempts/${attemptId}/submit`, { method: 'POST' });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'submit');
          return res;
        }, 4);
        void r;
        closeDevices();
        setPhase('done');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not submit your assessment. Please try again.');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, state]);

  // ---------- render ----------
  const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

  const Preview = (
    <div className="relative rounded-xl overflow-hidden bg-slate-900 aspect-video max-w-md w-full mx-auto">
      <video ref={videoRef} muted playsInline className="w-full h-full object-cover -scale-x-100" />
      {recording && (
        <div className="absolute top-2 left-2 flex items-center gap-2 bg-black/60 text-white text-xs px-2 py-1 rounded-full" role="status">
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" aria-hidden /> Recording
        </div>
      )}
    </div>
  );

  const Meter = (
    <div className="max-w-md mx-auto w-full" aria-label="Microphone level">
      <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
        <div className="h-full bg-green-500 transition-[width] duration-75" style={{ width: `${Math.round(level * 100)}%` }} />
      </div>
    </div>
  );

  if (phase === 'loading') return <div className="text-slate-600">Loading…</div>;
  if (phase === 'error') return <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700">{error}</div>;

  if (phase === 'closed' || phase === 'done') {
    return (
      <div className="p-8 bg-white border border-slate-200 rounded-xl text-center space-y-3">
        <div className="text-4xl" aria-hidden>✓</div>
        <h1 className="text-2xl font-bold text-slate-900">{phase === 'done' ? 'Assessment submitted' : 'This assessment is closed'}</h1>
        <p className="text-slate-600 max-w-md mx-auto">
          {phase === 'done'
            ? 'Thank you! Your recording is being processed and our team will review your results. We will email you when the review is complete. You can leave this page.'
            : 'This assessment has already been submitted. You can follow its progress from your onboarding page.'}
        </p>
        <Link href="/onboarding" className="inline-block px-5 py-2.5 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700">Back to onboarding</Link>
      </div>
    );
  }

  const header = (
    <div className="mb-6">
      <h1 className="text-2xl font-bold text-slate-900">English ↔ {state?.targetName} assessment</h1>
    </div>
  );

  const banner = (
    <>
      {uploadWarning && (
        <div role="alert" className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
          We are having trouble uploading your recording. Keep this page open; we will keep retrying while you continue.
        </div>
      )}
      {error && <div role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
    </>
  );

  if (phase === 'intro') {
    return (
      <div className="space-y-6">
        {header}
        {banner}
        <section className="p-5 bg-white rounded-xl border border-slate-200 space-y-4">
          <h2 className="font-semibold text-slate-900">Before you begin</h2>
          <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1">
            <li>Find a quiet room with good lighting. Use headphones if you can.</li>
            <li>The assessment has two parts: a short English speaking test, then a <strong>consecutive interpreting</strong> exercise.</li>
            <li>Your video and audio are recorded for the entire assessment. Do not close or refresh this page.</li>
            <li>Plan for about 15–20 minutes. If your connection drops, return to this page to resume.</li>
          </ul>
          <div className="p-4 rounded-xl bg-brand-50 border border-brand-200 space-y-2">
            <h3 className="font-semibold text-brand-900">How the interpreting test works</h3>
            <p className="text-sm text-brand-900">This is a <strong>consecutive</strong> interpreting test, not simultaneous. You never interpret while the speaker is talking. Each segment has two steps:</p>
            <ol className="list-decimal pl-5 text-sm text-brand-900 space-y-1">
              <li><strong>Listen.</strong> Press Press &ldquo;Play segment&rdquo; and listenldquo;Play the speaker&rdquo; and listen to the speaker. The audio plays only once. Take notes in the notes box or on paper if you need to.</li>
              <li><strong>Interpret.</strong> When the speaker finishes, your recording starts automatically. Interpret what the speaker said into the other language, as if you were interpreting for both people. Press &ldquo;I&apos;m done interpreting&rdquo; when you finish.</li>
            </ol>
            <p className="text-sm text-brand-900">There are 6 segments. The speakers alternate between English and the other language, so you will interpret in both directions.</p>
          </div>
          <div className="space-y-3">
            {Preview}
            {deviceOk && Meter}
            <div className="text-center">
              {!deviceOk ? (
                <button onClick={openDevices} className="px-5 py-2.5 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700">Test camera and microphone</button>
              ) : (
                <p className="text-sm text-slate-600">Say a few words — the bar above should move. If you can see yourself and the bar moves, you are ready.</p>
              )}
            </div>
          </div>
        </section>

        <section className="p-5 bg-white rounded-xl border border-slate-200 space-y-3">
          <h2 className="font-semibold text-slate-900">Recording and evaluation consent</h2>
          <p className="text-sm text-slate-700 leading-relaxed">{state?.consentText}</p>
          <label className="flex items-start gap-2 text-sm text-slate-800">
            <input type="checkbox" className="mt-1" checked={agree || !!state?.consented} disabled={!!state?.consented} onChange={(e) => setAgree(e.target.checked)} />
            <span>I consent to the video and audio recording of this assessment and to its review and evaluation, as described above.</span>
          </label>
          <button
            onClick={beginAssessment}
            disabled={!deviceOk || !(agree || state?.consented)}
            className="px-6 py-3 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700 disabled:opacity-50"
          >
            {state?.consented ? 'Resume assessment' : 'Start assessment'}
          </button>
          {!deviceOk && <p className="text-xs text-slate-500">Test your camera and microphone first.</p>}
        </section>
      </div>
    );
  }

  if (phase === 'english' && state) {
    const secsNeeded = state.minEnglishSeconds;
    const voicedSecs = Math.floor(voicedMs / 1000);
    const canFinish = englishActive && voicedSecs >= secsNeeded;
    return (
      <div className="space-y-6">
        {header}
        {banner}
        <section className="p-5 bg-white rounded-xl border border-slate-200 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Part 1 — English speaking</p>
          <h2 className="text-lg font-semibold text-slate-900">{state.englishQuestion}</h2>
          <p className="text-sm text-slate-600">
            Answer in English in your own words. Speak for at least <strong>{secsNeeded} seconds</strong> — silence is not counted, so keep talking naturally. Any accent is fine.
          </p>
          {Preview}
          {Meter}
          {!englishActive ? (
            <div className="text-center">
              <button onClick={startEnglish} className="px-6 py-3 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700">Start answering</button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-3 rounded-full bg-slate-200 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={secsNeeded} aria-valuenow={Math.min(voicedSecs, secsNeeded)}>
                <div className="h-full bg-brand-600 transition-all" style={{ width: `${Math.min(100, (voicedSecs / secsNeeded) * 100)}%` }} />
              </div>
              <p className="text-sm text-slate-600 text-center">
                Speaking time: <strong>{voicedSecs}s</strong> of {secsNeeded}s · Elapsed {fmt(elapsedMs)}
              </p>
              <div className="text-center">
                <button onClick={finishEnglish} disabled={!canFinish} className="px-6 py-3 bg-green-600 text-white rounded-xl font-semibold hover:bg-green-700 disabled:opacity-40">
                  {canFinish ? 'Finish answer' : `Keep speaking (${secsNeeded - voicedSecs}s left)`}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (phase === 'prepare') {
    return (
      <div className="space-y-6">
        {header}
        {banner}
        <div className="p-8 bg-white rounded-xl border border-slate-200 text-center space-y-3">
          <div className="mx-auto w-10 h-10 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin" aria-hidden />
          <h2 className="font-semibold text-slate-900">Preparing your interpreting scenario…</h2>
          <p className="text-sm text-slate-600">This usually takes under a minute. Please keep this page open.</p>
          {state?.scenarioState === 'FAILED' && <p className="text-sm text-amber-700">Retrying…</p>}
        </div>
      </div>
    );
  }

  if (phase === 'interpret' && state) {
    const turn = state.turns[turnIndex];
    if (!turn) return null;
    const total = state.turns.length;
    const doneCount = state.turns.filter((t) => t.responded).length;
    const targetLang = turn.language === 'en' ? state.targetName : 'English';
    const minTurnSecs = 3;
    return (
      <div className="space-y-6">
        {header}
        {banner}
        <section className="p-5 bg-white rounded-xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Part 2 — Live interpreting</p>
            <p className="text-sm text-slate-600">Segment {doneCount + 1} of {total}</p>
          </div>
          <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
            <div className="h-full bg-brand-600" style={{ width: `${(doneCount / total) * 100}%` }} />
          </div>

          <ol className="grid grid-cols-2 gap-2 text-sm" aria-label="Steps">
            <li className={`p-3 rounded-lg border ${turnStage === 'idle' || turnStage === 'playing' ? 'bg-brand-50 border-brand-300 text-brand-900 font-medium' : 'bg-white border-slate-200 text-slate-500'}`}>1. Listen to the speaker and take notes</li>
            <li className={`p-3 rounded-lg border ${turnStage === 'recording' || turnStage === 'uploading' ? 'bg-green-50 border-green-300 text-green-900 font-medium' : 'bg-white border-slate-200 text-slate-500'}`}>2. Interpret what you heard</li>
          </ol>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-1">
            <p className="text-sm text-slate-600">{turn.speaker === 'PROVIDER' ? 'The service provider' : 'The client'} will speak in <strong>{turn.language === 'en' ? 'English' : state.targetName}</strong>.</p>
            <p className="font-semibold text-slate-900">Afterwards, you will interpret into {targetLang}.</p>
          </div>

          {Preview}
          {Meter}

          {turnStage === 'idle' && (
            <div className="text-center space-y-2">
              <p className="text-xs text-slate-500">The speaker talks first and the audio plays only once. Take notes while you listen. When the speaker finishes, your recording starts and you interpret.</p>
              <button onClick={playTurn} className="px-6 py-3 bg-brand-600 text-white rounded-xl font-semibold hover:bg-brand-700">▶ Play the speaker</button>
            </div>
          )}
          {turnStage === 'playing' && <p className="text-center text-slate-700 font-medium" role="status">Listening… do not interpret yet. Take notes if you need to.</p>}
          {turnStage === 'recording' && (
            <div className="space-y-3 text-center">
              <p className="text-green-700 font-semibold" role="status">🎙 The speaker has finished. Now interpret what you heard ({fmt(elapsedMs)})</p>
              <button onClick={finishTurn} disabled={elapsedMs < minTurnSecs * 1000} className="px-6 py-3 bg-green-600 text-white rounded-xl font-semibold hover:bg-green-700 disabled:opacity-40">
                I&apos;m done interpreting
              </button>
              <p className="text-xs text-slate-500">Maximum {Math.round(MAX_TURN_MS / 1000)} seconds per segment.</p>
            </div>
          )}
          {turnStage === 'uploading' && <p className="text-center text-slate-600" role="status">Saving your interpretation…</p>}

          <div>
            <label htmlFor="notes" className="block text-sm font-medium text-slate-700 mb-1">Notes (for your use only — not graded)</label>
            <textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600" placeholder="Jot down names, numbers, dates…" />
          </div>
        </section>
      </div>
    );
  }

  // submitting
  return (
    <div className="p-8 bg-white rounded-xl border border-slate-200 text-center space-y-3">
      <div className="mx-auto w-10 h-10 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin" aria-hidden />
      <h2 className="font-semibold text-slate-900">Finalizing your assessment…</h2>
      <p className="text-sm text-slate-600">
        {pendingUploads > 0 ? `Uploading your recording (${pendingUploads} part${pendingUploads > 1 ? 's' : ''} left). ` : ''}Please do not close this page.
      </p>
      {error && <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
    </div>
  );
}
