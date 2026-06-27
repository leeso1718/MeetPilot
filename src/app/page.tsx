import { ChatPanel } from "@/components/chat/ChatPanel";
import { KakaoMap } from "@/components/map/KakaoMap";

export default function HomePage() {
  return (
    <main
      style={{
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        height: "100vh",
        gap: "1px",
        background: "#2a2d35",
      }}
    >
      <section style={{ background: "#0f1117", overflow: "hidden" }}>
        <ChatPanel />
      </section>
      <section style={{ background: "#0f1117", overflow: "hidden" }}>
        <KakaoMap />
      </section>
    </main>
  );
}
