"use client";
import { useCallback, useRef, useState } from "react";
import {
  connectors,
  webrtc,
  streams,
  type WebRTCOutputData,
} from "@roboflow/inference-sdk";
import { CurrentEmotionBars } from "./components/CurrentEmotionBars";
import { EmotionTrendChart, type TrendRow } from "./components/EmotionTrendChart";
import { formatEmotionLabel } from "@/lib/emotion-labels";
import { parseEmotionFrame } from "@/lib/parse-roboflow-emotions";

const WRTC_BASE = {
  workspaceName: "chisoms-workspace",
  workflowId: "face-emotion-analysis-pipeline-1774906559556",
  dataOutputNames: ["emotion_predictions", "tracked_detections"] as string[],
  processingTimeout: 3600,
  requestedPlan: "webrtc-gpu-medium",
  requestedRegion: "us",
};

const MAX_CHART_POINTS = 120;
const MAX_LINE_KEYS = 10;

export default function Page() {
  const videoRef = useRef(null);
  const connectionRef = useRef<webrtc.RFWebRTCConnection | null>(null);
  const lineKeysRef = useRef<string[]>([]);

  const [streaming, setStreaming] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">(
    "environment"
  );
  const [lastInference, setLastInference] = useState<WebRTCOutputData | null>(
    null
  );
  const [streamOutputsMode, setStreamOutputsMode] = useState<
    "none" | "visualized_image"
  >("none");

  const [lineKeys, setLineKeys] = useState<string[]>([]);
  const [chartData, setChartData] = useState<TrendRow[]>([]);
  const [sessionByEmotion, setSessionByEmotion] = useState<
    Record<string, number>
  >({});
  const [latestPeople, setLatestPeople] = useState<number | null>(null);
  /** Display label, e.g. "Happy" */
  const [latestTopEmotionLabel, setLatestTopEmotionLabel] = useState<
    string | null
  >(null);
  const [perPersonEmotions, setPerPersonEmotions] = useState<string[]>([]);
  const [latestDistribution, setLatestDistribution] = useState<
    Record<string, number>
  >({});

  const resetSessionCharts = useCallback(() => {
    lineKeysRef.current = [];
    setLineKeys([]);
    setChartData([]);
    setSessionByEmotion({});
    setLatestPeople(null);
    setLatestTopEmotionLabel(null);
    setPerPersonEmotions([]);
    setLatestDistribution({});
  }, []);

  const onData = useCallback(
    (data: WebRTCOutputData) => {
      setLastInference(data);
      const raw = data.serialized_output_data as
        | Record<string, unknown>
        | null
        | undefined;
      const parsed = parseEmotionFrame(raw);
      if (!parsed) return;

      let capturedAt = Date.now();
      if (data.video_metadata?.received_at != null) {
        const parsed = Date.parse(data.video_metadata.received_at);
        if (Number.isFinite(parsed)) capturedAt = parsed;
      }

      const nextKeys = Array.from(
        new Set([
          ...lineKeysRef.current,
          ...Object.keys(parsed.distribution),
        ])
      )
        .sort((a, b) => a.localeCompare(b))
        .slice(0, MAX_LINE_KEYS);
      lineKeysRef.current = nextKeys;
      setLineKeys(nextKeys);

      const row: TrendRow = {
        t: capturedAt,
        peopleCount: parsed.peopleCount,
      };
      for (const k of nextKeys) {
        const p = parsed.distribution[k];
        const pct = p != null ? p * 100 : 0;
        row[k] = Math.round(pct * 10) / 10;
      }

      setChartData((prev) => [...prev, row].slice(-MAX_CHART_POINTS));
      setLatestPeople(parsed.peopleCount);
      setLatestTopEmotionLabel(parsed.topEmotionLabel);
      setPerPersonEmotions(parsed.perPersonEmotions);
      setLatestDistribution(parsed.distribution);

      const top = parsed.topEmotion;
      if (top) {
        setSessionByEmotion((prev) => ({
          ...prev,
          [top]: (prev[top] ?? 0) + 1,
        }));
      }
    },
    []
  );

  async function start() {
    setConnecting(true);
    setLastInference(null);
    resetSessionCharts();
    const connector = connectors.withApiKey("lyxkqho2xx34OgtphEsC", {
      serverUrl: "https://serverless.roboflow.com",
    });
    const stream = await streams.useCamera({
      video: { facingMode: cameraFacing },
    });

    try {
      connectionRef.current = await webrtc.useStream({
        source: stream,
        connector,
        wrtcParams: {
          ...WRTC_BASE,
          streamOutputNames: [],
        },
        onData,
      });
      setStreamOutputsMode("none");
    } catch (firstError) {
      console.warn(
        "[RF] Data-only stream outputs failed; retrying with visualized_image.",
        firstError
      );
      connectionRef.current = await webrtc.useStream({
        source: stream,
        connector,
        wrtcParams: {
          ...WRTC_BASE,
          streamOutputNames: ["visualized_image"],
        },
        onData,
      });
      setStreamOutputsMode("visualized_image");
    }

    const local = connectionRef.current?.localStream();
    if (videoRef.current && local) {
      (videoRef.current as HTMLVideoElement).srcObject = local;
    }
    setStreaming(true);
    setConnecting(false);
  }

  function stop() {
    connectionRef.current?.cleanup();
    connectionRef.current = null;
    if (videoRef.current) {
      (videoRef.current as HTMLVideoElement).srcObject = null;
    }
    setStreaming(false);
    setLastInference(null);
    setStreamOutputsMode("none");
    resetSessionCharts();
  }

  const uniqueEmotions = Object.keys(sessionByEmotion).length;
  const totalFramesCaptured = Object.values(sessionByEmotion).reduce(
    (a, b) => a + b,
    0
  );

  const sessionBreakdown = Object.entries(sessionByEmotion)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Live emotion analysis
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Low-latency camera preview with Roboflow inference overlays.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {streaming && (
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-950/50 px-3 py-1 text-xs font-medium text-emerald-300">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                Live
              </span>
            )}
            <div className="inline-flex overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900/80 p-1 ring-1 ring-white/5">
              <button
                type="button"
                onClick={() => setCameraFacing("user")}
                disabled={streaming || connecting}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  cameraFacing === "user"
                    ? "bg-white text-zinc-900"
                    : "text-zinc-300 hover:bg-zinc-800"
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                Front
              </button>
              <button
                type="button"
                onClick={() => setCameraFacing("environment")}
                disabled={streaming || connecting}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  cameraFacing === "environment"
                    ? "bg-white text-zinc-900"
                    : "text-zinc-300 hover:bg-zinc-800"
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                Back
              </button>
            </div>
            <button
              type="button"
              onClick={streaming ? stop : start}
              disabled={connecting}
              className="rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-zinc-900 shadow-lg shadow-zinc-900/40 transition hover:bg-zinc-100 disabled:opacity-50"
            >
              {connecting ? "Connecting…" : streaming ? "Stop camera" : "Start camera"}
            </button>
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <section className="space-y-4">
            <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-black shadow-2xl shadow-black/50 ring-1 ring-white/5">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="aspect-video w-full object-cover"
              />
            </div>
            {streaming && (
              <p className="text-xs text-zinc-500">
                Pipeline:{" "}
                {streamOutputsMode === "none"
                  ? "data only (fastest)"
                  : "visualized_image fallback"}
              </p>
            )}
          </section>

          <section className="flex flex-col gap-4">
            <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-950/50 to-zinc-900/80 p-5 ring-1 ring-emerald-500/10">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400/90">
                Detected emotions
              </p>
              {perPersonEmotions.length === 0 &&
              latestTopEmotionLabel == null ? (
                <p className="mt-3 text-sm text-zinc-500">
                  No face or emotion data yet. Start the camera and stay in frame.
                </p>
              ) : perPersonEmotions.length <= 1 ? (
                <p
                  className="mt-2 text-4xl font-bold tracking-tight text-white sm:text-5xl"
                  aria-live="polite"
                >
                  {perPersonEmotions[0] ?? latestTopEmotionLabel ?? "—"}
                </p>
              ) : (
                <ul className="mt-3 space-y-2.5" aria-live="polite">
                  {perPersonEmotions.map((emotion, i) => (
                    <li
                      key={`${i}-${emotion}`}
                      className="flex items-center justify-between gap-4 border-b border-zinc-800/80 pb-2 last:border-0 last:pb-0"
                    >
                      <span className="text-sm text-zinc-400">
                        Person {i + 1}
                      </span>
                      <span className="text-lg font-semibold text-white">
                        {emotion}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {latestTopEmotionLabel != null && perPersonEmotions.length > 1 && (
                <p className="mt-3 text-xs text-zinc-500">
                  Overall lead:{" "}
                  <span className="font-medium text-emerald-300">
                    {latestTopEmotionLabel}
                  </span>
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 ring-1 ring-white/5">
                <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                  People in frame
                </p>
                <p className="mt-1 text-3xl font-semibold tabular-nums text-white">
                  {latestPeople ?? "—"}
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 ring-1 ring-white/5">
                <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                  Leading emotion
                </p>
                <p className="mt-1 truncate text-xl font-semibold text-emerald-400">
                  {latestTopEmotionLabel ?? "—"}
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 ring-1 ring-white/5">
                <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                  Emotions seen (session)
                </p>
                <p className="mt-1 text-3xl font-semibold tabular-nums text-white">
                  {uniqueEmotions}
                </p>
                <p className="text-xs text-zinc-500">distinct labels</p>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 ring-1 ring-white/5">
                <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                  Frames with data
                </p>
                <p className="mt-1 text-3xl font-semibold tabular-nums text-white">
                  {totalFramesCaptured}
                </p>
                <p className="text-xs text-zinc-500">dominant-emotion ticks</p>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/30 p-4 ring-1 ring-white/5">
              <h2 className="text-sm font-medium text-zinc-300">
                Average confidence (current frame)
              </h2>
              <CurrentEmotionBars distribution={latestDistribution} />
            </div>

            {sessionBreakdown.length > 0 && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/30 p-4 ring-1 ring-white/5">
                <h2 className="mb-3 text-sm font-medium text-zinc-300">
                  Session totals (leading emotion per frame)
                </h2>
                <div className="flex flex-wrap gap-2">
                  {sessionBreakdown.map(([canonical, count]) => (
                    <span
                      key={canonical}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950/80 px-2.5 py-1 text-xs text-zinc-200"
                    >
                      <span>{formatEmotionLabel(canonical)}</span>
                      <span className="tabular-nums text-zinc-400">{count}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/20 p-5 ring-1 ring-white/5">
          <h2 className="mb-1 text-sm font-medium text-zinc-300">
            Emotion trends over time
          </h2>
          <p className="mb-4 text-xs text-zinc-500">
            Model confidence (0–100%) per emotion, averaged across faces. X axis is
            capture time (server time when available). Last {MAX_CHART_POINTS}{" "}
            samples.
          </p>
          <EmotionTrendChart data={chartData} emotionKeys={lineKeys} />
        </section>

        {lastInference && lastInference.errors.length > 0 && (
          <div className="mt-6 rounded-xl border border-amber-600/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-100">
            <p className="font-medium">Inference warnings</p>
            <ul className="mt-2 list-inside list-disc text-amber-200/90">
              {lastInference.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        <details className="mt-6 rounded-xl border border-zinc-800 bg-zinc-950/50 p-4 text-sm">
          <summary className="cursor-pointer font-medium text-zinc-400">
            Raw Roboflow payload (debug)
          </summary>
          <pre className="mt-3 max-h-64 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-300">
            {lastInference?.serialized_output_data != null
              ? JSON.stringify(lastInference.serialized_output_data, null, 2)
              : "—"}
          </pre>
        </details>
      </div>
    </div>
  );
}
