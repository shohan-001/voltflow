import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const OUT_DIR = __dirname;

const logoLightSvg = fs.readFileSync(
  path.join(REPO_ROOT, 'docs/brand/logo/voltflow-horizontal.svg'),
  'utf8'
);
const logoDarkSvg = fs.readFileSync(
  path.join(REPO_ROOT, 'docs/brand/logo/voltflow-horizontal-reversed.svg'),
  'utf8'
);

const manrope600 = path
  .join(REPO_ROOT, 'node_modules/@fontsource/manrope/files/manrope-latin-600-normal.woff2')
  .replace(/\\/g, '/');
const manrope700 = path
  .join(REPO_ROOT, 'node_modules/@fontsource/manrope/files/manrope-latin-700-normal.woff2')
  .replace(/\\/g, '/');
const manrope800 = path
  .join(REPO_ROOT, 'node_modules/@fontsource/manrope/files/manrope-latin-800-normal.woff2')
  .replace(/\\/g, '/');
const inter400 = path
  .join(REPO_ROOT, 'node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2')
  .replace(/\\/g, '/');
const inter500 = path
  .join(REPO_ROOT, 'node_modules/@fontsource/inter/files/inter-latin-500-normal.woff2')
  .replace(/\\/g, '/');
const inter600 = path
  .join(REPO_ROOT, 'node_modules/@fontsource/inter/files/inter-latin-600-normal.woff2')
  .replace(/\\/g, '/');
const jetbrains500 = path
  .join(REPO_ROOT, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2')
  .replace(/\\/g, '/');

const desktopLightImg = `file:///${path
  .join(REPO_ROOT, 'docs/design/phase4-dashboard-light.png')
  .replace(/\\/g, '/')}`;
const mobileDarkImg = `file:///${path
  .join(REPO_ROOT, 'docs/design/phase3-390-dark.png')
  .replace(/\\/g, '/')}`;
const desktopMetricsImg = `file:///${path
  .join(REPO_ROOT, 'docs/design/phase3-1440-light.png')
  .replace(/\\/g, '/')}`;
const hardwareDeviceImg = `file:///${path
  .join(__dirname, 'assets/device-render.jpg')
  .replace(/\\/g, '/')}`;

const SHARED_FONTS_CSS = `
  @font-face { font-family: 'Manrope'; font-weight: 600; src: url('file:///${manrope600}') format('woff2'); }
  @font-face { font-family: 'Manrope'; font-weight: 700; src: url('file:///${manrope700}') format('woff2'); }
  @font-face { font-family: 'Manrope'; font-weight: 800; src: url('file:///${manrope800}') format('woff2'); }
  @font-face { font-family: 'Inter'; font-weight: 400; src: url('file:///${inter400}') format('woff2'); }
  @font-face { font-family: 'Inter'; font-weight: 500; src: url('file:///${inter500}') format('woff2'); }
  @font-face { font-family: 'Inter'; font-weight: 600; src: url('file:///${inter600}') format('woff2'); }
  @font-face { font-family: 'JetBrains Mono'; font-weight: 500; src: url('file:///${jetbrains500}') format('woff2'); }
`;

const lightFlyerHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  ${SHARED_FONTS_CSS}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px;
    height: 1080px;
    overflow: hidden;
    font-family: 'Inter', sans-serif;
    background: #F2F2EE;
    color: #242725;
  }
  .canvas {
    position: relative;
    width: 1080px;
    height: 1080px;
    background:
      linear-gradient(128deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0.0) 24%, rgba(216,220,213,0.38) 24.5%, rgba(216,220,213,0.0) 48%, rgba(255,255,255,0.48) 48.5%, rgba(255,255,255,0.0) 74%, rgba(216,220,213,0.3) 74.5%, transparent 100%),
      radial-gradient(circle at 82% 16%, rgba(217, 83, 30, 0.08), transparent 45%),
      linear-gradient(180deg, #F7F7F4 0%, #ECECE6 100%);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 36px 48px 0 48px;
  }
  .logo-wrap svg { height: 42px; width: auto; display: block; }
  .pill-spec {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
    border-radius: 999px;
    background: #FDFDFB;
    border: 1px solid #D8DCD5;
    font-family: 'JetBrains Mono', monospace;
    font-size: 13px;
    font-weight: 500;
    color: #242725;
    box-shadow: 0 4px 12px rgba(25,28,30,0.05);
  }
  .dot-live {
    width: 8px; height: 8px; border-radius: 50%; background: #00C853;
    box-shadow: 0 0 0 3px rgba(0, 200, 83, 0.18);
  }
  .hero-copy {
    text-align: center;
    padding: 6px 64px 0 64px;
    position: relative;
    z-index: 4;
  }
  .eyebrow {
    font-family: 'JetBrains Mono', monospace;
    font-size: 13px;
    letter-spacing: 0.16em;
    color: #B94620;
    font-weight: 500;
    margin-bottom: 6px;
  }
  h1 {
    font-family: 'Manrope', sans-serif;
    line-height: 1.0;
    letter-spacing: -0.03em;
    color: #242725;
  }
  .h1-top { display: block; font-size: 46px; font-weight: 600; color: #363B38; }
  .h1-main {
    display: block;
    font-size: 74px;
    font-weight: 800;
    letter-spacing: -0.035em;
    color: #D9531E;
    margin: 2px 0;
  }
  .h1-bottom { display: block; font-size: 48px; font-weight: 700; color: #242725; }
  .sub {
    margin-top: 10px;
    font-size: 20px;
    font-weight: 500;
    color: #555B58;
  }
  .stage {
    position: relative;
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-top: 4px;
  }
  .accent-circle {
    position: absolute;
    width: 468px;
    height: 468px;
    border-radius: 50%;
    background: radial-gradient(circle at 32% 30%, #FF6B2B 0%, #D9531E 58%, #B83D11 100%);
    top: 45%;
    left: 50%;
    transform: translate(-50%, -50%);
    box-shadow: 0 28px 65px rgba(217, 83, 30, 0.24);
  }
  .arrow-note {
    position: absolute;
    top: 18px;
    right: 90px;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    z-index: 6;
  }
  .arrow-label {
    background: #FDFDFB;
    border: 1px solid #E3C9BC;
    color: #9E3614;
    font-family: 'JetBrains Mono', monospace;
    font-size: 12px;
    font-weight: 500;
    padding: 6px 11px;
    border-radius: 999px;
    box-shadow: 0 6px 16px rgba(25,28,30,0.08);
  }
  /* Center Desktop iMac Frame */
  .imac {
    position: relative;
    z-index: 2;
    width: 480px;
    transform: translate(12px, -14px);
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .imac-screen {
    width: 480px;
    height: 300px;
    background: #141718;
    border-radius: 16px 16px 4px 4px;
    padding: 12px 12px 10px 12px;
    box-shadow: 0 24px 54px rgba(17, 20, 22, 0.34);
    border: 1px solid #353B39;
  }
  .imac-screen img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
    border-radius: 6px;
    display: block;
    background: #FDFDFB;
  }
  .imac-chin {
    width: 480px;
    height: 32px;
    background: linear-gradient(180deg, #E2E4DF 0%, #CFD2CC 100%);
    border-radius: 0 0 14px 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 12px 24px rgba(25,28,30,0.16);
  }
  .imac-chin span {
    width: 10px; height: 10px; border-radius: 50%; background: #D9531E;
  }
  .imac-stand-neck {
    width: 78px;
    height: 44px;
    background: linear-gradient(180deg, #B9BDB7 0%, #DCDFD9 65%, #C6C9C3 100%);
    clip-path: polygon(10% 0%, 90% 0%, 100% 100%, 0% 100%);
  }
  .imac-stand-foot {
    width: 158px;
    height: 10px;
    background: linear-gradient(180deg, #E4E6E1 0%, #B8BCB6 100%);
    border-radius: 4px 4px 10px 10px;
    box-shadow: 0 8px 18px rgba(25,28,30,0.22);
  }
  /* Floating Hardware Smart Outlet Card */
  .hardware-pod {
    position: absolute;
    left: 68px;
    bottom: 24px;
    z-index: 5;
    width: 242px;
    background: #1E2224;
    border-radius: 18px;
    padding: 8px;
    border: 1px solid #3C4341;
    box-shadow: 0 26px 48px rgba(17, 20, 22, 0.36);
    transform: rotate(-3.5deg);
  }
  .hardware-crop {
    width: 100%;
    height: 152px;
    border-radius: 12px;
    overflow: hidden;
    background: #142727;
  }
  .hardware-crop img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
    transform: scale(1.26);
    display: block;
  }
  .hardware-caption {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 6px 2px 6px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 10.5px;
    color: #E3E6E0;
    white-space: nowrap;
  }
  .hardware-caption b { color: #FF7A45; font-weight: 500; }

  /* Floating Smartphone Left-Upper */
  .phone {
    position: absolute;
    left: 118px;
    top: 38px;
    z-index: 4;
    width: 118px;
    height: 236px;
    background: #151819;
    border-radius: 22px;
    padding: 7px;
    border: 2px solid #414745;
    box-shadow: 0 22px 40px rgba(17, 20, 22, 0.35);
    transform: rotate(-8deg);
  }
  .phone-notch {
    position: absolute;
    top: 10px; left: 50%; transform: translateX(-50%);
    width: 34px; height: 7px; border-radius: 99px; background: #0C0E0F;
    z-index: 3;
  }
  .phone img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
    border-radius: 15px;
    display: block;
  }

  /* Laptop Bottom Right */
  .laptop {
    position: absolute;
    right: 52px;
    bottom: 22px;
    z-index: 5;
    width: 304px;
    display: flex;
    flex-direction: column;
    align-items: center;
    transform: rotate(2.5deg);
  }
  .laptop-lid {
    width: 266px;
    height: 170px;
    background: #181B1D;
    border-radius: 12px 12px 2px 2px;
    padding: 8px 8px 7px 8px;
    border: 1px solid #414745;
    box-shadow: 0 18px 36px rgba(17, 20, 22, 0.3);
  }
  .laptop-lid img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top left;
    border-radius: 4px;
    display: block;
  }
  .laptop-base {
    width: 304px;
    height: 14px;
    background: linear-gradient(180deg, #D5D8D2 0%, #AEB3AD 100%);
    border-radius: 2px 2px 10px 10px;
    box-shadow: 0 12px 24px rgba(25,28,30,0.24);
    position: relative;
  }
  .laptop-base::after {
    content: '';
    position: absolute;
    top: 0; left: 50%; transform: translateX(-50%);
    width: 52px; height: 4px; border-radius: 0 0 4px 4px; background: #8F948E;
  }

  /* CTA + Footer */
  .cta-wrap {
    text-align: center;
    padding: 0 48px 18px 48px;
    z-index: 6;
  }
  .cta-btn {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 15px 34px;
    border-radius: 999px;
    background: linear-gradient(180deg, #D9531E 0%, #C24615 100%);
    color: #FFFFFF;
    font-family: 'Manrope', sans-serif;
    font-size: 21px;
    font-weight: 700;
    letter-spacing: -0.01em;
    box-shadow: 0 12px 28px rgba(194, 70, 21, 0.32);
  }
  .footer {
    border-top: 2px solid #D9531E;
    background: #FDFDFB;
    padding: 16px 48px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 14px;
    font-weight: 600;
    color: #242725;
  }
  .footer-left {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .footer-meta {
    display: flex;
    align-items: center;
    gap: 18px;
    color: #555B58;
    font-weight: 500;
    font-family: 'JetBrains Mono', monospace;
    font-size: 13px;
  }
  .footer-badge {
    background: #C24615;
    color: #FFFFFF;
    padding: 7px 16px;
    border-radius: 999px;
    font-family: 'Manrope', sans-serif;
    font-weight: 700;
    font-size: 13px;
    letter-spacing: 0.02em;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="topbar">
      <div class="logo-wrap">${logoLightSvg}</div>
      <div class="pill-spec"><span class="dot-live"></span>230 V · 50 Hz · SRI LANKA GRID</div>
    </div>

    <div class="hero-copy">
      <div class="eyebrow">SMART WALL OUTLET ENERGY METER</div>
      <h1>
        <span class="h1-top">Know What</span>
        <span class="h1-main">EVERY OUTLET</span>
        <span class="h1-bottom">Actually Uses.</span>
      </h1>
      <p class="sub">1 Hz Live Telemetry, Statutory Grid Alerts &amp; Remote Relay Control</p>
    </div>

    <div class="stage">
      <div class="accent-circle"></div>

      <div class="arrow-note">
        <svg width="52" height="58" viewBox="0 0 52 58" fill="none">
          <path d="M40 6 C46 24, 38 42, 16 50" stroke="#C24615" stroke-width="3" stroke-linecap="round"/>
          <path d="M23 43 L14 51 L25 53" stroke="#C24615" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <div class="arrow-label">Auto-Trip >= 4,000 W</div>
      </div>

      <div class="phone">
        <div class="phone-notch"></div>
        <img src="${mobileDarkImg}" alt="VoltFlow Mobile" />
      </div>

      <div class="imac">
        <div class="imac-screen">
          <img src="${desktopLightImg}" alt="VoltFlow Web Dashboard" />
        </div>
        <div class="imac-chin"><span></span></div>
        <div class="imac-stand-neck"></div>
        <div class="imac-stand-foot"></div>
      </div>

      <div class="hardware-pod">
        <div class="hardware-crop">
          <img src="${hardwareDeviceImg}" alt="VoltFlow Hardware Smart Outlet" />
        </div>
        <div class="hardware-caption"><span>Smart Outlet</span><b>16 A Safe-OFF</b></div>
      </div>

      <div class="laptop">
        <div class="laptop-lid">
          <img src="${desktopMetricsImg}" alt="VoltFlow 9-Metric Telemetry View" />
        </div>
        <div class="laptop-base"></div>
      </div>
    </div>

    <div class="cta-wrap">
      <div class="cta-btn">Monitor Live at voltflow.isharaka.tech &rarr;</div>
    </div>

    <div class="footer">
      <div class="footer-left">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#D9531E" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        <span>https://voltflow.isharaka.tech</span>
      </div>
      <div class="footer-meta">
        <span>9 Core Metrics</span>
        <span>&middot;</span>
        <span>ESP32 + PZEM-004T v3</span>
        <span>&middot;</span>
        <span>MQTT TLS 8883</span>
      </div>
      <div class="footer-badge">Group G04 Launch</div>
    </div>
  </div>
</body>
</html>`;

const darkFlyerHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  ${SHARED_FONTS_CSS}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px;
    height: 1350px;
    overflow: hidden;
    font-family: 'Inter', sans-serif;
    background: #191C1E;
    color: #F1F1E9;
  }
  .canvas {
    position: relative;
    width: 1080px;
    height: 1350px;
    background:
      linear-gradient(132deg, rgba(255,255,255,0.03) 0%, transparent 28%, rgba(255,102,0,0.04) 28.5%, transparent 56%, rgba(255,255,255,0.025) 56.5%, transparent 82%),
      radial-gradient(circle at 50% 56%, rgba(255, 102, 0, 0.16), transparent 48%),
      linear-gradient(180deg, #191C1E 0%, #121517 100%);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 44px 52px 0 52px;
  }
  .logo-wrap svg { height: 44px; width: auto; display: block; }
  .pill-spec {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 9px 18px;
    border-radius: 999px;
    background: #232729;
    border: 1px solid #414745;
    font-family: 'JetBrains Mono', monospace;
    font-size: 13px;
    font-weight: 500;
    color: #F1F1E9;
  }
  .dot-live {
    width: 8px; height: 8px; border-radius: 50%; background: #00E676;
    box-shadow: 0 0 8px #00E676;
  }
  .hero-copy {
    text-align: center;
    padding: 10px 64px 0 64px;
    z-index: 4;
  }
  .eyebrow {
    font-family: 'JetBrains Mono', monospace;
    font-size: 14px;
    letter-spacing: 0.18em;
    color: #FF8243;
    font-weight: 500;
    margin-bottom: 10px;
  }
  h1 {
    font-family: 'Manrope', sans-serif;
    line-height: 1.02;
    letter-spacing: -0.03em;
  }
  .h1-top { display: block; font-size: 48px; font-weight: 600; color: #D4D7D0; }
  .h1-main {
    display: block;
    font-size: 78px;
    font-weight: 800;
    letter-spacing: -0.035em;
    color: #FF6600;
    margin: 4px 0;
  }
  .h1-bottom { display: block; font-size: 50px; font-weight: 700; color: #F1F1E9; }
  .sub {
    margin-top: 14px;
    font-size: 21px;
    font-weight: 400;
    color: #BCC1BC;
  }
  .stage {
    position: relative;
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .accent-circle {
    position: absolute;
    width: 500px;
    height: 500px;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 30%, #FF7722 0%, #D9531E 58%, #9B330C 100%);
    top: 46%;
    left: 50%;
    transform: translate(-50%, -50%);
    box-shadow: 0 30px 90px rgba(255, 102, 0, 0.35);
  }
  .arrow-note-dark {
    position: absolute;
    top: 24px;
    right: 76px;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    z-index: 6;
  }
  .arrow-label-dark {
    background: #232729;
    border: 1px solid #6B3C26;
    color: #FF9F70;
    font-family: 'JetBrains Mono', monospace;
    font-size: 12px;
    font-weight: 500;
    padding: 6px 12px;
    border-radius: 999px;
    box-shadow: 0 8px 20px rgba(0,0,0,0.4);
  }
  .imac {
    position: relative;
    z-index: 2;
    width: 520px;
    transform: translate(18px, -24px);
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .imac-screen {
    width: 520px;
    height: 325px;
    background: #0F1214;
    border-radius: 16px 16px 4px 4px;
    padding: 12px 12px 10px 12px;
    box-shadow: 0 30px 64px rgba(0, 0, 0, 0.65);
    border: 1px solid #414745;
  }
  .imac-screen img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
    border-radius: 6px;
    display: block;
  }
  .imac-chin {
    width: 520px;
    height: 32px;
    background: linear-gradient(180deg, #32373A 0%, #232729 100%);
    border-radius: 0 0 14px 14px;
    border-top: 1px solid #414745;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .imac-chin span { width: 10px; height: 10px; border-radius: 50%; background: #FF6600; }
  .imac-stand-neck {
    width: 82px;
    height: 46px;
    background: linear-gradient(180deg, #2B3033 0%, #3E4548 70%, #2B3033 100%);
    clip-path: polygon(10% 0%, 90% 0%, 100% 100%, 0% 100%);
  }
  .imac-stand-foot {
    width: 168px;
    height: 10px;
    background: linear-gradient(180deg, #414745 0%, #232729 100%);
    border-radius: 4px 4px 10px 10px;
  }
  .phone {
    position: absolute;
    left: 72px;
    top: 46px;
    z-index: 4;
    width: 136px;
    height: 274px;
    background: #0F1214;
    border-radius: 24px;
    padding: 7px;
    border: 2px solid #4A524F;
    box-shadow: 0 26px 50px rgba(0, 0, 0, 0.6);
    transform: rotate(-7deg);
  }
  .phone img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
    border-radius: 17px;
    display: block;
  }
  .hardware-pod {
    position: absolute;
    left: 60px;
    bottom: 24px;
    z-index: 5;
    width: 280px;
    background: #232729;
    border-radius: 18px;
    padding: 9px;
    border: 1px solid #414745;
    box-shadow: 0 28px 54px rgba(0, 0, 0, 0.65);
    transform: rotate(-3deg);
  }
  .hardware-crop {
    width: 100%;
    height: 174px;
    border-radius: 12px;
    overflow: hidden;
    background: #142727;
  }
  .hardware-crop img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
    transform: scale(1.26);
    display: block;
  }
  .hardware-caption {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 6px 2px 6px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 12px;
    color: #F1F1E9;
  }
  .hardware-caption b { color: #FF8243; font-weight: 500; }

  .laptop {
    position: absolute;
    right: 48px;
    bottom: 26px;
    z-index: 5;
    width: 316px;
    display: flex;
    flex-direction: column;
    align-items: center;
    transform: rotate(2.5deg);
  }
  .laptop-lid {
    width: 278px;
    height: 176px;
    background: #121517;
    border-radius: 12px 12px 2px 2px;
    padding: 8px 8px 7px 8px;
    border: 1px solid #4A524F;
    box-shadow: 0 22px 44px rgba(0, 0, 0, 0.55);
  }
  .laptop-lid img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top left;
    border-radius: 4px;
    display: block;
  }
  .laptop-base {
    width: 316px;
    height: 14px;
    background: linear-gradient(180deg, #525957 0%, #2D3234 100%);
    border-radius: 2px 2px 10px 10px;
  }

  .features {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
    padding: 0 52px 22px 52px;
    z-index: 6;
  }
  .feat-card {
    background: #232729;
    border: 1px solid #414745;
    border-radius: 14px;
    padding: 16px 18px;
  }
  .feat-kicker {
    font-family: 'JetBrains Mono', monospace;
    font-size: 12px;
    color: #FF8243;
    margin-bottom: 4px;
  }
  .feat-title {
    font-family: 'Manrope', sans-serif;
    font-size: 17px;
    font-weight: 700;
    color: #F1F1E9;
    margin-bottom: 4px;
  }
  .feat-desc {
    font-size: 13px;
    line-height: 1.4;
    color: #BCC1BC;
  }

  .cta-wrap {
    text-align: center;
    padding: 4px 52px 24px 52px;
    z-index: 6;
  }
  .cta-btn {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 16px 38px;
    border-radius: 999px;
    background: linear-gradient(180deg, #FF6B1A 0%, #D9531E 100%);
    color: #FFFFFF;
    font-family: 'Manrope', sans-serif;
    font-size: 22px;
    font-weight: 700;
    box-shadow: 0 14px 36px rgba(255, 102, 0, 0.35);
  }
  .footer {
    border-top: 2px solid #D9531E;
    background: #141718;
    padding: 18px 52px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 14px;
    font-weight: 600;
    color: #F1F1E9;
  }
  .footer-left { display: flex; align-items: center; gap: 10px; }
  .footer-meta {
    display: flex; align-items: center; gap: 18px; color: #BCC1BC;
    font-family: 'JetBrains Mono', monospace; font-size: 13px;
  }
  .footer-badge {
    background: #D9531E; color: #FFFFFF; padding: 7px 16px;
    border-radius: 999px; font-family: 'Manrope', sans-serif; font-weight: 700; font-size: 13px;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="topbar">
      <div class="logo-wrap">${logoDarkSvg}</div>
      <div class="pill-spec"><span class="dot-live"></span>CEB / LECO · 230 V / 50 Hz</div>
    </div>

    <div class="hero-copy">
      <div class="eyebrow">SMART WALL OUTLET ENERGY METER</div>
      <h1>
        <span class="h1-top">Know What</span>
        <span class="h1-main">EVERY OUTLET</span>
        <span class="h1-bottom">Actually Uses.</span>
      </h1>
      <p class="sub">Real-Time Monitoring, Statutory Grid Alerts &amp; Safe-OFF Relay Control</p>
    </div>

    <div class="stage">
      <div class="accent-circle"></div>

      <div class="arrow-note-dark">
        <svg width="52" height="58" viewBox="0 0 52 58" fill="none">
          <path d="M40 6 C46 24, 38 42, 16 50" stroke="#FF7A33" stroke-width="3" stroke-linecap="round"/>
          <path d="M23 43 L14 51 L25 53" stroke="#FF7A33" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <div class="arrow-label-dark">Auto-Trip >= 4,000 W</div>
      </div>

      <div class="phone">
        <img src="${mobileDarkImg}" alt="VoltFlow Mobile" />
      </div>

      <div class="imac">
        <div class="imac-screen">
          <img src="${desktopLightImg}" alt="VoltFlow Dashboard" />
        </div>
        <div class="imac-chin"><span></span></div>
        <div class="imac-stand-neck"></div>
        <div class="imac-stand-foot"></div>
      </div>

      <div class="hardware-pod">
        <div class="hardware-crop">
          <img src="${hardwareDeviceImg}" alt="VoltFlow Smart Outlet Device" />
        </div>
        <div class="hardware-caption"><span>Type-G Smart Outlet</span><b>16 A · 4,000 W</b></div>
      </div>

      <div class="laptop">
        <div class="laptop-lid">
          <img src="${desktopMetricsImg}" alt="VoltFlow 9-Metric Telemetry View" />
        </div>
        <div class="laptop-base"></div>
      </div>
    </div>

    <div class="features">
      <div class="feat-card">
        <div class="feat-kicker">01 · 1 HZ TELEMETRY</div>
        <div class="feat-title">9 Electrical Metrics</div>
        <div class="feat-desc">Vrms, Irms, Hz, P, |Q|, S, PF &amp; kWh streamed over TLS MQTT 8883.</div>
      </div>
      <div class="feat-card">
        <div class="feat-kicker">02 · GRID PROTECTION</div>
        <div class="feat-title">Sag &amp; Surge Alerts</div>
        <div class="feat-desc">Detects &lt; 207 V sags, &gt; 253 V surges &amp; overload excursions live.</div>
      </div>
      <div class="feat-card">
        <div class="feat-kicker">03 · HARDWARE SAFE</div>
        <div class="feat-title">Safe-OFF Relay</div>
        <div class="feat-desc">Boots strictly OFF, confirms commands &amp; trips automatically at 4,000 W.</div>
      </div>
    </div>

    <div class="cta-wrap">
      <div class="cta-btn">Launch Dashboard · voltflow.isharaka.tech &rarr;</div>
    </div>

    <div class="footer">
      <div class="footer-left">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FF6600" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        <span>https://voltflow.isharaka.tech</span>
      </div>
      <div class="footer-meta">
        <span>ESP32</span><span>&middot;</span><span>PZEM-004T v3</span><span>&middot;</span><span>TFT + Touch</span>
      </div>
      <div class="footer-badge">University Group G04</div>
    </div>
  </div>
</body>
</html>`;

const lightHtmlPath = path.join(OUT_DIR, 'flyer-light-1080x1080.html');
const darkHtmlPath = path.join(OUT_DIR, 'flyer-dark-1080x1350.html');
fs.writeFileSync(lightHtmlPath, lightFlyerHtml, 'utf8');
fs.writeFileSync(darkHtmlPath, darkFlyerHtml, 'utf8');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Windows\\Temp', 'vf-flyer-chrome');

const renders = [
  {
    html: lightHtmlPath,
    png: path.join(OUT_DIR, 'voltflow-launch-light-1080x1080.png'),
    size: '1080,1080',
  },
  {
    html: darkHtmlPath,
    png: path.join(OUT_DIR, 'voltflow-launch-dark-1080x1350.png'),
    size: '1080,1350',
  },
];

for (const item of renders) {
  const fileUrl = `file:///${item.html.replace(/\\/g, '/')}`;
  execFileSync(
    chromePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      `--user-data-dir=${tmpProfile}`,
      `--window-size=${item.size}`,
      `--screenshot=${item.png}`,
      fileUrl,
    ],
    { stdio: 'inherit' }
  );
}

fs.rmSync(tmpProfile, { recursive: true, force: true });
console.log('Rendered VoltFlow launch flyers into', OUT_DIR);
