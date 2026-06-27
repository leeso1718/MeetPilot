"use client";

export function KakaoMap() {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
      }}
    >
      <header
        style={{
          padding: "1rem 1.25rem",
          borderBottom: "1px solid #2a2d35",
        }}
      >
        <h2 style={{ fontSize: "1.125rem", fontWeight: 600 }}>지도</h2>
        <p style={{ fontSize: "0.875rem", color: "#9aa0a6", marginTop: "0.25rem" }}>
          Kakao Maps SDK 연동 예정
        </p>
      </header>
      <div
        id="kakao-map"
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#1a1d24",
          color: "#9aa0a6",
          fontSize: "0.875rem",
        }}
      >
        NEXT_PUBLIC_KAKAO_JS_KEY 설정 후 지도가 표시됩니다
      </div>
    </div>
  );
}
