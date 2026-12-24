import {execFileSync} from 'node:child_process'
import {join} from 'node:path'

// Use Windows DPAPI for the current Windows account. Only pipes carry the value.
export function windowsVault(mode:'protect'|'reveal',input:string) {
  if (process.platform!=='win32') throw Error('此命令仅用于 Windows 本地演示')
  const op=mode==='protect'
    ? '$secret = ConvertTo-SecureString -String $value -AsPlainText -Force; ConvertFrom-SecureString -SecureString $secret'
    : '$secret = ConvertTo-SecureString -String $value; [Net.NetworkCredential]::new("",$secret).Password'
  const exe=join(process.env.SystemRoot!,'System32/WindowsPowerShell/v1.0/powershell.exe')
  // Windows PowerShell must not load PowerShell 7's module directory.
  const env = {...process.env}
  for (const name of Object.keys(env)) {
    if (['psmodulepath','admin_init_password','order_demo_deepseek_key','order_ding_app_secret','order_ding_app_key'].includes(name.toLowerCase())) delete env[name]
  }
  return execFileSync(exe,['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; $value=[Console]::In.ReadToEnd(); "+op],
    {input,encoding:'utf8',windowsHide:true,env,timeout:12000,stdio:['pipe','pipe','ignore']}).trim()
}
