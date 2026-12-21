import React from "react";
import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

export default function RootHtml({ children }: PropsWithChildren) {
  return (
    <html lang="vi">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"
        />
        <title>AI Billiards Coach — Tính băng & Luyện tập Pool</title>
        <meta
          name="description"
          content="Trợ lý AI tính đường băng 1–4 băng, ép phê, điều bi 2D chuẩn WPA và luyện tập Pool 6 lỗ trực quan."
        />
        <meta name="theme-color" content="#0D1110" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="AI Bida Coach" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icon-512.png" />
        <link
          rel="preload"
          href="/fonts/Ionicons.ttf"
          as="font"
          type="font/ttf"
          crossOrigin="anonymous"
        />
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              @font-face {
                font-family: "ionicons";
                src: url("/fonts/Ionicons.ttf") format("truetype");
                font-display: block;
              }
              html, body, #root {
                background-color: #070A09;
                margin: 0;
                padding: 0;
                height: 100%;
                overscroll-behavior-y: none;
                -webkit-tap-highlight-color: transparent;
              }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
