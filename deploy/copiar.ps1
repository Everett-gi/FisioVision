# Copia o backup mais novo do banco e os PDFs e vídeos para uma pasta com a data de hoje.
#   powershell -ExecutionPolicy Bypass -File deploy\copiar.ps1 -Destino "E:\copias"
# Um não serve sem o outro: a chave dos arquivos fica dentro do banco. Restaurar: docs/OPERATIONS.md.
param([string]$Destino = (Join-Path $HOME 'Documents/FisioVision-copias'))
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$pasta = Join-Path $Destino (Get-Date -Format 'yyyy-MM-dd_HHmm')
$banco = docker compose exec -T api bash -c 'mkdir -p /data/media/fontes; ls /data/backups/fisiovision-*.db | tail -n 1'
if ($LASTEXITCODE -ne 0 -or -not $banco) { throw 'Ainda não há backup. O primeiro sai às 9h, com o computador ligado.' }
New-Item -ItemType Directory -Force $pasta | Out-Null
docker compose cp "api:$($banco.Trim())" $pasta
if ($LASTEXITCODE -ne 0) { throw 'A cópia do banco falhou.' }
docker compose cp api:/data/media/fontes (Join-Path $pasta 'fontes')
if ($LASTEXITCODE -ne 0) { throw 'A cópia dos arquivos falhou.' }
Write-Host "Cópia pronta: $pasta"
