import { useEffect, useRef } from "react";
import thinkFirstVideo from "../assets/think_first_android.mp4";
import { exit } from "@tauri-apps/plugin-process";

function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;
    video.play().then(() => {
      // Hide the black overlay
      if (overlayRef.current) {
        overlayRef.current.style.display = "none";
      }
      setTimeout(() => {
        video.muted = false;
      }, 300);
    }).catch((err) => {
      console.error("Play failed:", err);
    });
  }, []);

  return (
    <div style={{
      position: "fixed",
      top: 0, left: 0, right: 0, bottom: 0,
      background: "#000"
    }}>
      <div
        ref={overlayRef}
        style={{
          position: "absolute",
          top: 0, left: 0, right: 0, bottom: 0,
          background: "#000",
          zIndex: 10,
        }}
      />
      <video
        onEnded={() => exit(0)}
        ref={videoRef}
        playsInline
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
        src={thinkFirstVideo}
      />
    </div>
  );
}

export default App;