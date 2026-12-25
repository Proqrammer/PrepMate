# `npm run lectures --prefix server`: text from lecture recordings (Whisper large-v3-turbo, OpenAI, MIT licence).
# Downloads the model (about 1.6 GB, huggingface.co) and the PyAV sound reader (about 30 MB, pypi.org).
# Reuses uploads\voices\voxcpm\env if present, or creates that Python 3.12 environment automatically.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$server = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$voices = if ($env:VOICES_DIR) { $env:VOICES_DIR } else { "$server\uploads\voices" }
$voxHome = "$voices\voxcpm"
$python = "$voxHome\env\Scripts\python.exe"
$work = Join-Path $env:TEMP 'prepmate-lectures-setup'
New-Item -ItemType Directory -Force $work, $voxHome, "$voices\whisper" | Out-Null

$zip = 'https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip'
curl.exe -sSL --fail -o "$work\uv.zip" $zip
curl.exe -sSL --fail -o "$work\uv.zip.sha256" "$zip.sha256"
$want = ((Get-Content "$work\uv.zip.sha256") -split '\s+')[0]
if ((Get-FileHash "$work\uv.zip" -Algorithm SHA256).Hash -ne $want) { throw 'uv: wrong checksum' }
Expand-Archive "$work\uv.zip" $work -Force

$ErrorActionPreference = 'Continue' # the tools write their progress to stderr
$env:UV_CACHE_DIR = "$work\cache"
$env:UV_PYTHON_INSTALL_DIR = "$voxHome\python"
$env:UV_LINK_MODE = 'copy'
if (-not (Test-Path $python)) {
  & "$work\uv.exe" venv --python 3.12 --managed-python "$voxHome\env"
  & "$work\uv.exe" pip install --python $python 'torch==2.8.0+cu128' 'transformers' 'safetensors' 'huggingface_hub' 'soundfile' 'soxr' --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match
  if ($LASTEXITCODE) { throw 'The Python runtime for Whisper could not be installed.' }
}
& "$work\uv.exe" pip install --python $python --only-binary ':all:' av 'transformers' 'huggingface_hub' 'soundfile' 'soxr'
if ($LASTEXITCODE) { throw 'The sound reader could not be installed.' }
$env:HF_HUB_DISABLE_TELEMETRY = '1'
& $python -c "import sys; from huggingface_hub import snapshot_download; snapshot_download('openai/whisper-large-v3-turbo', local_dir=sys.argv[1], allow_patterns=['*.json', '*.txt', 'model.safetensors'])" "$voices\whisper"
if ($LASTEXITCODE) { throw 'The model could not be downloaded.' }
Remove-Item $work -Recurse -Force
"Lecture recordings can be read now. Restart PrepMate."
