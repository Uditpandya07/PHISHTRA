import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Play, Pause, RotateCcw, Download, ArrowLeft } from 'lucide-react';

const BEATS = [
  { id: 1, label: '01 Hook', time: 0 },
  { id: 2, label: '02 Intercept', time: 4.0 },
  { id: 3, label: '03 Pipeline', time: 9.5 },
  { id: 4, label: '04 WASM', time: 15.0 },
  { id: 5, label: '05 Privacy', time: 20.5 },
  { id: 6, label: '06 Lockup', time: 25.5 },
];

export default function YoutubePromo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [activeBeat, setActiveBeat] = useState(1);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play();
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const restart = () => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = 0;
    v.play();
    setIsPlaying(true);
    setActiveBeat(1);
  };

  const jumpToBeat = (id: number, time: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = time;
    v.play();
    setIsPlaying(true);
    setActiveBeat(id);
  };

  const handleTimeUpdate = () => {
    const t = videoRef.current?.currentTime ?? 0;
    let current = 1;
    for (const b of BEATS) {
      if (t >= b.time) current = b.id;
    }
    setActiveBeat(current);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#050810',
        color: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {/* Top Bar */}
      <div
        style={{
          width: '100%',
          maxWidth: '1120px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        <Link
          to="/"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            color: 'rgba(255,255,255,0.72)',
            textDecoration: 'none',
            fontSize: '13px',
            fontFamily: 'var(--font-mono)',
          }}
        >
          <ArrowLeft size={15} /> Back to Phishtra
        </Link>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: '#94a3b8' }}>
            1920x1080 · 60fps · 30s Launch Film
          </span>
          <a
            href="/phishtra-launch.mp4"
            download="phishtra-launch-1080p60.mp4"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '8px 16px',
              borderRadius: '999px',
              background: '#00e1ff',
              color: '#040812',
              fontWeight: 700,
              fontSize: '12.5px',
              textDecoration: 'none',
            }}
          >
            <Download size={14} /> Download MP4
          </a>
        </div>
      </div>

      {/* Video Player Frame */}
      <div
        style={{
          width: '100%',
          maxWidth: '1120px',
          aspectRatio: '16 / 9',
          borderRadius: '14px',
          overflow: 'hidden',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          background: '#020308',
          boxShadow: '0 30px 90px rgba(0, 0, 0, 0.7)',
        }}
      >
        <video
          ref={videoRef}
          src="/phishtra-launch.mp4"
          autoPlay
          loop
          muted
          playsInline
          controls
          onTimeUpdate={handleTimeUpdate}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      </div>

      {/* Beat Scrubber Controls */}
      <div
        style={{
          width: '100%',
          maxWidth: '1120px',
          marginTop: '16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          padding: '12px 16px',
          borderRadius: '12px',
          background: '#0a0f1a',
          border: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={togglePlay}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 14px',
              borderRadius: '8px',
              background: 'rgba(0, 225, 255, 0.12)',
              border: '1px solid rgba(0, 225, 255, 0.35)',
              color: '#00e1ff',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={restart}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 12px',
              borderRadius: '8px',
              background: 'transparent',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              color: '#cbd5e1',
              fontSize: '12px',
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={13} /> Replay
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {BEATS.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => jumpToBeat(b.id, b.time)}
              style={{
                padding: '6px 11px',
                borderRadius: '7px',
                fontSize: '11.5px',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                cursor: 'pointer',
                border: activeBeat === b.id ? '1px solid #00e1ff' : '1px solid rgba(255, 255, 255, 0.08)',
                background: activeBeat === b.id ? 'rgba(0, 225, 255, 0.16)' : '#0d1322',
                color: activeBeat === b.id ? '#00e1ff' : '#94a3b8',
              }}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
