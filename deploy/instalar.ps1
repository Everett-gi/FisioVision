# Põe o FisioVision no ar neste computador, pelo túnel da Cloudflare. Passo a passo: docs/COMPUTADOR.md.
#   powershell -ExecutionPolicy Bypass -File deploy\instalar.ps1
# Pode rodar de novo: só pergunta o que falta e atualiza o app. Não apaga nada.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$arquivo = Join-Path (Get-Location) '.env'

docker info *> $null
if ($LASTEXITCODE -ne 0) { throw 'O Docker não respondeu. Abra o Docker Desktop, espere ele ficar pronto e rode de novo.' }

function Get-Valor($nome) {
  $linha = Get-Content $arquivo -Encoding UTF8 | Where-Object { $_ -like "$nome=*" } | Select-Object -Last 1
  if ($linha) { $linha.Substring($nome.Length + 1).Trim("'") } else { '' }
}
function Set-Valor($nome, $valor) {
  if ($valor.Contains("'")) { throw "Não use aspa simples em $nome." }
  $linhas = @(Get-Content $arquivo -Encoding UTF8 | Where-Object { $_ -notlike "$nome=*" }) + "$nome='$valor'"
  # Sem a marca BOM, que o Docker leria como parte da primeira linha.
  [IO.File]::WriteAllText($arquivo, ($linhas -join "`n") + "`n", (New-Object Text.UTF8Encoding $false))
}
function Request-Valor($nome, $texto) {
  if (Get-Valor $nome) { return }
  $resposta = "$(Read-Host $texto)".Trim()
  if ($resposta) { Set-Valor $nome $resposta }
}

if (-not (Test-Path $arquivo)) {
  Copy-Item .env.example $arquivo
  Set-Valor 'FISIOVISION_SITE' ''
}
Set-Valor 'COMPOSE_PATH_SEPARATOR' ','
Set-Valor 'COMPOSE_FILE' 'docker-compose.yml,deploy/tunel.yml'
if (-not (Get-Valor 'FISIOVISION_JAVA_OPCOES')) { Set-Valor 'FISIOVISION_JAVA_OPCOES' '-Xmx512m' }

# 12h no relógio do contêiner (UTC), 9h em Brasília: de madrugada o computador pode estar dormindo.
if (-not (Get-Valor 'FISIOVISION_BACKUP_CRON')) { Set-Valor 'FISIOVISION_BACKUP_CRON' '0 0 12 * * *' }

# O .env abre o banco e o túnel. Pasta criada em C:\ deixa qualquer conta do computador ler e mudar: aqui, só a sua.
if ($env:OS -eq 'Windows_NT') {
  icacls $arquivo /inheritance:r /grant:r "${env:USERDOMAIN}\${env:USERNAME}:(F)" '*S-1-5-18:(F)' | Out-Null
  if ($LASTEXITCODE -ne 0) { Write-Warning 'Não consegui restringir o .env. Confira quem mais usa este computador.' }
}

Write-Host 'Enter sozinho pula a pergunta. Rode de novo para responder depois.'
Request-Valor 'FISIOVISION_SITE' 'Endereço do site, sem https'
Request-Valor 'FISIOVISION_TUNNEL_TOKEN' 'Token do túnel da Cloudflare (começa com eyJ)'
Request-Valor 'FISIOVISION_ADMIN_EMAIL' 'E-mail da sua conta de administração'
Request-Valor 'FISIOVISION_PRIVACY_CONTROLLER' 'Nome de quem responde pelos dados (aparece no aviso de privacidade)'
Request-Valor 'FISIOVISION_PRIVACY_CONTACT' 'E-mail de contato sobre privacidade (aparece no aviso)'
Request-Valor 'FISIOVISION_SMTP_HOST' 'Servidor de e-mail (Brevo: smtp-relay.brevo.com)'
if (Get-Valor 'FISIOVISION_SMTP_HOST') {
  Request-Valor 'FISIOVISION_SMTP_USER' 'Login SMTP'
  Request-Valor 'FISIOVISION_SMTP_PASSWORD' 'Chave SMTP'
  Request-Valor 'FISIOVISION_MAIL_FROM' 'Remetente (ex.: nao-responda@seudominio.com.br)'
}
Request-Valor 'FISIOVISION_GOOGLE_CLIENT_ID' 'ID do cliente Google'
if (Get-Valor 'FISIOVISION_GOOGLE_CLIENT_ID') {
  Request-Valor 'FISIOVISION_GOOGLE_CLIENT_SECRET' 'Chave secreta do cliente Google'
}
if (-not (Get-Valor 'FISIOVISION_SITE') -or -not (Get-Valor 'FISIOVISION_TUNNEL_TOKEN')) {
  throw 'Faltou o endereço do site ou o token do túnel. Rode de novo com os dois em mãos.'
}

if (-not (Get-Valor 'FISIOVISION_DB_KEY')) {
  $bytes = New-Object byte[] 32
  $sorteio = [Security.Cryptography.RandomNumberGenerator]::Create()
  $sorteio.GetBytes($bytes)
  Set-Valor 'FISIOVISION_DB_KEY' (-join ($bytes | ForEach-Object { $_.ToString('x2') }))
  Write-Host 'GUARDE ESTA CHAVE num gerenciador de senhas. Sem ela, ninguém abre o banco nem as cópias:'
  Write-Host (Get-Valor 'FISIOVISION_DB_KEY')
  Read-Host 'Guardou? Aperte Enter' | Out-Null
}

Write-Host 'Construindo e subindo. A primeira vez demora.'
docker compose up --build --detach --wait --wait-timeout 600
if ($LASTEXITCODE -ne 0) { throw 'Não subiu. Veja o motivo com: docker compose logs --tail 50' }
Write-Host "No ar: https://$(Get-Valor 'FISIOVISION_SITE')"
