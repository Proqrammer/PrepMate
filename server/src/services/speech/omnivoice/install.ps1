# `npm run voices:native --prefix server`: the native Turkish, Azerbaijani and Lithuanian voices (OmniVoice).
# Needs an NVIDIA graphics card (about 4 GB of its memory) and 11 GB of disk space. Everything goes into
# uploads\voices\omnivoice (own Python; nothing in PATH or the registry). Weights: CC-BY-NC, personal use only.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$server = (Resolve-Path "$PSScriptRoot\..\..\..\..").Path
$target = if ($env:VOICES_DIR) { "$env:VOICES_DIR\omnivoice" } else { "$server\uploads\voices\omnivoice" }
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
if (-not (Test-Path $python)) { & "$work\uv.exe" venv --python 3.12 --managed-python "$target\env" }
& "$work\uv.exe" pip install --python $python 'torch==2.8.0+cu128' 'torchaudio==2.8.0+cu128' 'omnivoice==0.2.1' 'num2words==0.5.14' --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match
if ($LASTEXITCODE) { throw 'The Python packages could not be installed.' }
$env:HF_HUB_DISABLE_TELEMETRY = '1'
& $python -c "import sys; from huggingface_hub import snapshot_download; snapshot_download('k2-fsa/OmniVoice', local_dir=sys.argv[1])" "$target\model"
if ($LASTEXITCODE) { throw 'The model could not be downloaded.' }
Remove-Item $work -Recurse -Force
"The native voices are ready in $target. Restart PrepMate."
