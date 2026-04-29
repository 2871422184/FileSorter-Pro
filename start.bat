@echo off
chcp 65001 >nul 2>&1
title FileSorter Pro - 文件管理专家

echo.
echo  ╔══════════════════════════════════════════════╗
echo  ║     FileSorter Pro - 文件管理专家            ║
echo  ╚══════════════════════════════════════════════╝
echo.

:: Check Python
python --version >nul 2>&1
if errorlevel 1 (
    echo  [错误] 未检测到 Python，请先安装 Python 3.8+
    echo  下载地址: https://www.python.org/downloads/
    echo.
    pause
    exit /b 1
)

:: Check and install dependencies
echo  [1/2] 检查依赖...
pip install -r requirements.txt -q

echo  [2/2] 启动应用...
echo.
echo  浏览器将自动打开，如未自动打开请访问:
echo  http://localhost:5000
echo.
echo  按 Ctrl+C 停止服务
echo.

python app.py
pause
