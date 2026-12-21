@echo off
chcp 65001 >nul
title Deploy AI Billiards Coach -> https://bida.pinber.win/
cd /d "d:\Phoenix\ai-billiards-coach\apps\mobile"

set PROJECT_NAME=bida-pinber

echo ============================================================
echo   DEPLOY TU DONG: AI Billiards Coach -> https://bida.pinber.win/
echo ============================================================
echo.

echo [1/3] Kiem tra loi TypeScript...
call npm run typecheck
if errorlevel 1 (
    echo [LOI] Code dang co loi TypeScript. Da dung deploy!
    pause
    exit /b 1
)

echo [2/3] Dang build ban Web PWA production (dist/)...
call npm run build:web
if errorlevel 1 (
    echo [LOI] Build Web that bai!
    pause
    exit /b 1
)

echo [3/3] Dang day len Cloudflare Pages (%PROJECT_NAME%)...
cd /d "d:\Phoenix\ai-billiards-coach"
set CI=true
set WRANGLER_HIDE_BANNER=true
call npx --yes wrangler pages deploy "d:\Phoenix\ai-billiards-coach\apps\mobile\dist" --project-name=%PROJECT_NAME% --branch=main --commit-dirty=true
if errorlevel 1 (
    echo [CANH BAO] Chua day duoc qua Wrangler CLI. Hay kiem tra dang nhap 'npx wrangler login' hoac tao project '%PROJECT_NAME%' tren Cloudflare Pages.
    pause
    exit /b 1
)

echo.
echo [HOAN TAT] Mo web/PWA tren iPhone hoac PC tai: https://bida.pinber.win/
pause
