# `npm run voices:native --prefix server`: 48 kHz studio Turkish & Azerbaijani GPU voices.
# - openbmb/VoxCPM2 (Apache-2.0)
# - Anadilorg/Anadil_Azerbaijani_TTS (MIT LoRA adapter; no human reference samples downloaded)
# Needs an NVIDIA graphics card (~5-6 GB VRAM) and ~6 GB disk space in uploads\voices\voxcpm.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$server = (Resolve-Path "$PSScriptRoot\..\..\..\..").Path
$target = if ($env:VOICES_DIR) { "$env:VOICES_DIR\voxcpm" } else { "$server\uploads\voices\voxcpm" }
$work = Join-Path $env:TEMP 'prepmate-voices-setup'
New-Item -ItemType Directory -Force $target, $work | Out-Null

$zip = 'https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip'
curl.exe -sSL --fail -o "$work\uv.zip" $zip
curl.exe -sSL --fail -o "$work\uv.zip.sha256" "$zip.sha256"
$want = ((Get-Content "$work\uv.zip.sha256") -split '\s+')[0]
if ((Get-FileHash "$work\uv.zip" -Algorithm SHA256).Hash -ne $want) { throw 'uv: wrong checksum' }
Expand-Archive "$work\uv.zip" $work -Force

$ErrorActionPreference = 'Continue' # the tools write their progress to stderr
$env:UV_CACHE_DIR = "$work\cache"
$env:UV_PYTHON_INSTALL_DIR = "$target\python"
$env:UV_LINK_MODE = 'copy'
$python = "$target\env\Scripts\python.exe"
# `av` reads the sound files of lecture recordings and spoken answers (lecture\worker.py uses this Python too).
if (-not (Test-Path $python)) { & "$work\uv.exe" venv --python 3.12 --managed-python "$target\env" }
& "$work\uv.exe" pip install --python $python 'torch==2.8.0+cu128' 'torchaudio==2.8.0+cu128' 'voxcpm==2.0.3' 'av' 'soundfile' 'soxr' 'num2words==0.5.14' 'safetensors' 'huggingface_hub' --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match
if ($LASTEXITCODE) { throw 'The Python packages could not be installed.' }

$env:HF_HUB_DISABLE_TELEMETRY = '1'
$voxRev = '7936080b41163874f38610f46f438e2c0757f9fd'
$azRev = 'e62cfeae1928a9e8a89f0d071b876ab1af02817b'
& $python -c "import sys; from huggingface_hub import snapshot_download; snapshot_download('openbmb/VoxCPM2', revision=sys.argv[2], local_dir=sys.argv[1], allow_patterns=['*.json', '*.py', '*.pth', 'model.safetensors'])" "$target\model" $voxRev
if ($LASTEXITCODE) { throw 'VoxCPM2 could not be downloaded.' }
& $python -c "import sys; from huggingface_hub import snapshot_download; snapshot_download('Anadilorg/Anadil_Azerbaijani_TTS', revision=sys.argv[2], local_dir=sys.argv[1], allow_patterns=['LICENSE', 'config.json', 'lora_config.json', 'lora_weights.safetensors'])" "$target\az-lora" $azRev
if ($LASTEXITCODE) { throw 'Anadil Azerbaijani LoRA could not be downloaded.' }

Remove-Item $work -Recurse -Force
"The commercial-safe studio voices (VoxCPM2 + Anadil Azerbaijani LoRA) are ready in $target. Restart PrepMate."
