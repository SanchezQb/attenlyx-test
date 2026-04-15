"use client";
import { useRef, useState } from "react";
import { connectors, webrtc, streams } from "@roboflow/inference-sdk";

export default function Page() {
  const videoRef = useRef(null);
  const connectionRef = useRef<webrtc.RFWebRTCConnection | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [connecting, setConnecting] = useState(false);

  async function start() {
    setConnecting(true);
    // ⚠️ Testing only - exposes API key in frontend. Use a backend proxy in production (see Step 4)
    const connector = connectors.withApiKey("lyxkqho2xx34OgtphEsC", { serverUrl: "https://serverless.roboflow.com" });
    const stream = await streams.useCamera({ video: { facingMode: "environment" } });

    connectionRef.current = await webrtc.useStream({
      source: stream,
      connector,
      wrtcParams: {
        workspaceName: "chisoms-workspace",
        workflowId: "face-emotion-analysis-pipeline-1774906559556",
        streamOutputNames: ["visualized_image"],
        dataOutputNames: ["emotion_predictions", "tracked_detections"],
        processingTimeout: 3600,
        requestedPlan: "webrtc-gpu-medium",  // Options: webrtc-gpu-small, webrtc-gpu-medium, webrtc-gpu-large
        requestedRegion: "us"  // Options: us, eu, ap
      },
      onData: (data) => console.log("Predictions:", data)
    });

    if (videoRef.current) {
      (videoRef.current as HTMLVideoElement).srcObject = await connectionRef.current?.remoteStream();
    }
    setStreaming(true);
    setConnecting(false);
  }

  function stop() {
    connectionRef.current?.cleanup();
    if (videoRef.current) {
      (videoRef.current as HTMLVideoElement).srcObject = null;
    }
    setStreaming(false);
  }

  return (
    <div>
      <video ref={videoRef} autoPlay playsInline muted style={{ width: 640, height: 480 }} />
      <button onClick={streaming ? stop : start} disabled={connecting}>
        {connecting ? "Connecting..." : streaming ? "Stop" : "Start"}
      </button>
    </div>
  );
}
