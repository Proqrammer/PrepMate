# `npm run lectures --prefix server`: text from lecture recordings (Whisper large-v3-turbo, OpenAI, MIT licence).
# Downloads the model (about 1.6 GB, huggingface.co) and the PyAV sound reader (about 30 MB, pypi.org).
# Uses the Python of the native voices, so `npm run voices:native --prefix server` has to be done first.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$server = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$voices = if ($env:VOICES_DIR) { $env:VOICES_DIR } else { "$server\uploads\voices" }
$python = "$voices\omnivoice\env\Scripts\python.exe"
if (-not (Test-Path $python)) { throw 'Install the native voices first: npm run voices:native --prefix server' }
$work = Join-Path $env:TEMP 'prepmate-lectures-setup'
New-Item -ItemType Directory -Force $work, "$voices\whisper" | Out-Null

$zip = 'https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip'
curl.exe -sSL --fail -o "$work\uv.zip" $zip
curl.exe -sSL --fail -o "$work\uv.zip.sha256" "$zip.sha256"
$want = ((Get-Content "$work\uv.zip.sha256") -split '\s+')[0]
if ((Get-FileHash "$work\uv.zip" -Algorithm SHA256).Hash -ne $want) { throw 'uv: wrong checksum' }
Expand-Archive "$work\uv.zip" $work -Force

$ErrorActionPreference = 'Continue' # the tools write their progress to stderr
$env:UV_CACHE_DIR = "$work\cache"
$env:UV_LINK_MODE = 'copy'
& "$work\uv.exe" pip install --python $python --only-binary ':all:' av
if ($LASTEXITCODE) { throw 'The sound reader could not be installed.' }
$env:HF_HUB_DISABLE_TELEMETRY = '1'
& $python -c "import sys; from huggingface_hub import snapshot_download; snapshot_download('openai/whisper-large-v3-turbo', local_dir=sys.argv[1], allow_patterns=['*.json', '*.txt', 'model.safetensors'])" "$voices\whisper"
if ($LASTEXITCODE) { throw 'The model could not be downloaded.' }
Remove-Item $work -Recurse -Force
"Lecture recordings can be read now. Restart PrepMate."
